import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3'
import {
  createFileStoreFromEnv,
  createLocalFileStore,
  createR2FileStore,
  type R2S3Client,
} from './file-store'

describe('createLocalFileStore', () => {
  let dir: string

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'plano-file-store-'))
  })

  after(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('puts, checks existence, gets bytes, and deletes idempotently on local disk', async () => {
    const nestedDir = join(dir, 'nested')
    const store = createLocalFileStore(nestedDir)
    const payload = new TextEncoder().encode('%PDF-1.4\n% local test\n%%EOF\n')

    const uri = await store.put('doc-1.pdf', payload, 'application/pdf')

    assert.ok(uri.startsWith('file://'))
    assert.ok(uri.endsWith('/doc-1.pdf'))
    assert.equal(await store.exists(uri), true)

    const loaded = await store.get(uri)
    assert.deepEqual(Buffer.from(loaded), Buffer.from(payload))

    await store.delete(uri)
    assert.equal(await store.exists(uri), false)

    await store.delete(uri)
  })
})

function createFakeR2Client(options?: {
  onHeadError?: () => Error | null
  throwOnDeleteMissing?: boolean
}) {
  const objects = new Map<string, { body: Uint8Array; contentType?: string }>()

  const client: R2S3Client = {
    async send(command: unknown) {
      if (command instanceof PutObjectCommand) {
        const { Bucket, Key, Body, ContentType } = command.input

        if (!Bucket || !Key || !(Body instanceof Uint8Array)) {
          throw new Error('Invalid PutObjectCommand input')
        }

        objects.set(`${Bucket}/${Key}`, {
          body: new Uint8Array(Body),
          contentType: ContentType,
        })

        return {}
      }

      if (command instanceof GetObjectCommand) {
        const { Bucket, Key } = command.input
        const entry = objects.get(`${Bucket}/${Key}`)

        if (!entry) {
          const error = new Error('NoSuchKey') as Error & {
            name: string
            $metadata: { httpStatusCode: number }
          }
          error.name = 'NoSuchKey'
          error.$metadata = { httpStatusCode: 404 }
          throw error
        }

        return {
          Body: {
            transformToByteArray: async () => new Uint8Array(entry.body),
          },
        }
      }

      if (command instanceof HeadObjectCommand) {
        const customError = options?.onHeadError?.()

        if (customError) {
          throw customError
        }

        const { Bucket, Key } = command.input

        if (!objects.has(`${Bucket}/${Key}`)) {
          const error = new Error('NotFound') as Error & {
            name: string
            $metadata: { httpStatusCode: number }
          }
          error.name = 'NotFound'
          error.$metadata = { httpStatusCode: 404 }
          throw error
        }

        return {}
      }

      if (command instanceof DeleteObjectCommand) {
        const { Bucket, Key } = command.input
        const deleted = objects.delete(`${Bucket}/${Key}`)

        if (!deleted && options?.throwOnDeleteMissing) {
          const error = new Error('NoSuchKey') as Error & {
            name: string
            $metadata: { httpStatusCode: number }
          }
          error.name = 'NoSuchKey'
          error.$metadata = { httpStatusCode: 404 }
          throw error
        }

        return {}
      }

      throw new Error('Unexpected S3 command')
    },
  }

  return { client, objects }
}

describe('createR2FileStore', () => {
  it('puts, checks existence, gets bytes, and deletes idempotently via S3 client', async () => {
    const { client, objects } = createFakeR2Client({ throwOnDeleteMissing: true })
    const store = createR2FileStore({ bucket: 'plano-docs', client })
    const payload = new TextEncoder().encode('%PDF-1.4\n% r2 test\n%%EOF\n')

    const uri = await store.put('doc-1.pdf', payload, 'application/pdf')

    assert.equal(uri, 'r2://plano-docs/library/doc-1.pdf')
    assert.equal(objects.get('plano-docs/library/doc-1.pdf')?.contentType, 'application/pdf')
    assert.equal(await store.exists(uri), true)

    const loaded = await store.get(uri)
    assert.deepEqual(Buffer.from(loaded), Buffer.from(payload))

    await store.delete(uri)
    assert.equal(await store.exists(uri), false)

    await store.delete(uri)
  })

  it('rethrows non-404 HeadObject errors from exists and rejects non-r2 URIs', async () => {
    const serverError = Object.assign(new Error('InternalError'), {
      name: 'InternalError',
      $metadata: { httpStatusCode: 500 },
    })
    const { client } = createFakeR2Client({ onHeadError: () => serverError })
    const store = createR2FileStore({ bucket: 'plano-docs', client })

    await assert.rejects(store.exists('r2://plano-docs/library/doc-1.pdf'), /InternalError/)
    await assert.rejects(store.get('file:///tmp/doc-1.pdf'), /Invalid R2 URI/)
    await assert.rejects(store.get('r2://other-bucket/library/doc-1.pdf'), /Bucket mismatch/)
  })
})

describe('createFileStoreFromEnv', () => {
  let dir: string

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'plano-file-store-env-'))
  })

  after(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('falls back to local disk when all R2 env vars are unset', async () => {
    const store = createFileStoreFromEnv({ storageDir: dir, env: {} })
    const payload = new TextEncoder().encode('%PDF-1.4\n% fallback\n%%EOF\n')

    const uri = await store.put('fallback.pdf', payload, 'application/pdf')

    assert.ok(uri.startsWith('file://'))
    assert.deepEqual(Buffer.from(await store.get(uri)), Buffer.from(payload))
  })

  it('uses R2 when all four R2 env vars are set', async () => {
    const store = createFileStoreFromEnv({
      storageDir: dir,
      env: {
        R2_ACCOUNT_ID: 'acct-123',
        R2_ACCESS_KEY_ID: 'key-123',
        R2_SECRET_ACCESS_KEY: 'secret-123',
        R2_BUCKET: 'plano-prod',
      },
    })

    await assert.rejects(store.exists('file:///tmp/local.pdf'), /Invalid R2 URI/)
    await assert.rejects(store.exists('r2://wrong-bucket/library/doc.pdf'), /Bucket mismatch/)
  })

  it('throws a clear startup error when only a subset of R2 env vars is set', () => {
    assert.throws(
      () =>
        createFileStoreFromEnv({
          storageDir: dir,
          env: {
            R2_ACCOUNT_ID: 'acct-123',
            R2_BUCKET: 'plano-prod',
          },
        }),
      /R2_ACCESS_KEY_ID.*R2_SECRET_ACCESS_KEY/,
    )
  })
})
