import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DeleteObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3'
import {
  formatBackupKey,
  parseBackupR2Args,
  resolveR2BackupConfig,
  runBackupToR2,
  type BackupR2Client,
} from './backup-r2'

type StoredObject = {
  body: Uint8Array
  contentType?: string
  lastModified: Date
}

function createFakeBackupR2Client(options?: {
  initialObjects?: Record<string, { body?: Uint8Array; lastModified: Date }>
  pageSize?: number
  onPutError?: () => Error | null
  onDeleteError?: (key: string) => Error | null
}) {
  const objects = new Map<string, StoredObject>()

  for (const [key, entry] of Object.entries(options?.initialObjects ?? {})) {
    objects.set(key, {
      body: entry.body ?? new Uint8Array([1, 2, 3]),
      lastModified: entry.lastModified,
    })
  }

  const calls: string[] = []
  const deletedKeys: string[] = []
  const pageSize = options?.pageSize ?? 1000

  const client: BackupR2Client = {
    async send(command: unknown) {
      if (command instanceof PutObjectCommand) {
        calls.push('PutObject')
        const putError = options?.onPutError?.()

        if (putError) {
          throw putError
        }

        const { Bucket, Key, Body, ContentType } = command.input

        if (!Bucket || !Key || !(Body instanceof Uint8Array)) {
          throw new Error('Invalid PutObjectCommand input')
        }

        objects.set(Key, {
          body: new Uint8Array(Body),
          contentType: ContentType,
          lastModified: new Date(),
        })

        return {}
      }

      if (command instanceof ListObjectsV2Command) {
        calls.push('ListObjectsV2')
        const prefix = command.input.Prefix ?? ''
        const matching = [...objects.entries()]
          .filter(([key]) => key.startsWith(prefix))
          .sort(([a], [b]) => a.localeCompare(b))
        const start = command.input.ContinuationToken
          ? Number.parseInt(command.input.ContinuationToken, 10)
          : 0
        const slice = matching.slice(start, start + pageSize)
        const nextIndex = start + slice.length
        const isTruncated = nextIndex < matching.length

        return {
          Contents: slice.map(([Key, entry]) => ({
            Key,
            LastModified: entry.lastModified,
          })),
          IsTruncated: isTruncated,
          NextContinuationToken: isTruncated ? String(nextIndex) : undefined,
        }
      }

      if (command instanceof DeleteObjectCommand) {
        calls.push('DeleteObject')
        const key = command.input.Key

        if (!key) {
          throw new Error('Invalid DeleteObjectCommand input')
        }

        const deleteError = options?.onDeleteError?.(key)

        if (deleteError) {
          throw deleteError
        }

        objects.delete(key)
        deletedKeys.push(key)

        return {}
      }

      throw new Error('Unexpected S3 command')
    },
  }

  return { client, objects, calls, deletedKeys }
}

describe('runBackupToR2', () => {
  it('uploads gzipped payload to backups/ prefix with application/gzip content type', async () => {
    const { client, objects } = createFakeBackupR2Client()
    const payload = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0x42])
    const now = new Date('2026-12-04T03:00:05.000Z')

    const result = await runBackupToR2({
      client,
      bucket: 'plano-prod',
      payload,
      now,
    })

    const expectedKey = 'backups/plano-20261204T030005Z.sql.gz'
    assert.equal(formatBackupKey(now), expectedKey)
    assert.equal(result.key, expectedKey)
    assert.equal(result.bytes, payload.byteLength)
    assert.deepEqual(result.deletedKeys, [])

    const stored = objects.get(expectedKey)
    assert.ok(stored)
    assert.equal(stored.contentType, 'application/gzip')
    assert.deepEqual(Buffer.from(stored.body), Buffer.from(payload))
  })

  it('fails fast on empty payload without calling S3', async () => {
    const { client, calls } = createFakeBackupR2Client()

    await assert.rejects(
      () =>
        runBackupToR2({
          client,
          bucket: 'plano-prod',
          payload: new Uint8Array(),
        }),
      /empty/i,
    )

    assert.deepEqual(calls, [])
  })

  it('rejects keys outside backups/ prefix without calling S3', async () => {
    const { client, calls } = createFakeBackupR2Client()
    const payload = new Uint8Array([0x1f, 0x8b, 0x08])

    await assert.rejects(
      () =>
        runBackupToR2({
          client,
          bucket: 'plano-prod',
          payload,
          key: 'library/doc-1.pdf',
        }),
      /backups\//,
    )

    await assert.rejects(
      () =>
        runBackupToR2({
          client,
          bucket: 'plano-prod',
          payload,
          key: 'backups/',
        }),
      /backups\//,
    )

    assert.deepEqual(calls, [])
  })

  it('propagates S3 upload failure', async () => {
    const { client } = createFakeBackupR2Client({
      onPutError: () => new Error('R2 AccessDenied'),
    })

    await assert.rejects(
      () =>
        runBackupToR2({
          client,
          bucket: 'plano-prod',
          payload: new Uint8Array([0x1f, 0x8b, 0x08]),
        }),
      /R2 AccessDenied/,
    )
  })

  it('prunes backups strictly older than retention window across paginated results while keeping recent backups, uploaded key, and library objects', async () => {
    const now = new Date('2026-12-20T03:00:00.000Z')
    const dayMs = 86_400_000
    const uploadedKey = 'backups/plano-20261220T030000Z.sql.gz'

    const { client, objects, calls, deletedKeys } = createFakeBackupR2Client({
      pageSize: 2,
      initialObjects: {
        'backups/plano-20261201T030000Z.sql.gz': {
          lastModified: new Date(now.getTime() - 19 * dayMs),
        },
        'backups/plano-20261205T030000Z.sql.gz': {
          lastModified: new Date(now.getTime() - 15 * dayMs),
        },
        'backups/plano-20261206T025959Z.sql.gz': {
          lastModified: new Date(now.getTime() - 14 * dayMs - 1000),
        },
        'backups/plano-20261206T030000Z.sql.gz': {
          lastModified: new Date(now.getTime() - 14 * dayMs),
        },
        'backups/plano-20261219T030000Z.sql.gz': {
          lastModified: new Date(now.getTime() - 1 * dayMs),
        },
        'library/perda-surabaya.pdf': {
          lastModified: new Date(now.getTime() - 365 * dayMs),
        },
      },
    })

    const result = await runBackupToR2({
      client,
      bucket: 'plano-prod',
      payload: new Uint8Array([0x1f, 0x8b, 0x08]),
      key: uploadedKey,
      retentionDays: 14,
      now,
    })

    assert.deepEqual(result.deletedKeys, [
      'backups/plano-20261201T030000Z.sql.gz',
      'backups/plano-20261205T030000Z.sql.gz',
      'backups/plano-20261206T025959Z.sql.gz',
    ])
    assert.deepEqual(deletedKeys, result.deletedKeys)
    assert.equal(objects.has(uploadedKey), true)
    assert.equal(objects.has('backups/plano-20261206T030000Z.sql.gz'), true)
    assert.equal(objects.has('backups/plano-20261219T030000Z.sql.gz'), true)
    assert.equal(objects.has('library/perda-surabaya.pdf'), true)
    assert.ok(calls.filter((name) => name === 'ListObjectsV2').length >= 3)
  })

  it('never deletes the newly uploaded key even if S3 reports an older LastModified', async () => {
    const now = new Date('2026-12-20T03:00:00.000Z')
    const uploadedKey = 'backups/plano-20261220T030000Z.sql.gz'
    const deleted: string[] = []

    const client: BackupR2Client = {
      async send(command: unknown) {
        if (command instanceof PutObjectCommand) {
          return {}
        }

        if (command instanceof ListObjectsV2Command) {
          return {
            Contents: [
              {
                Key: uploadedKey,
                LastModified: new Date('2020-01-01T00:00:00.000Z'),
              },
            ],
            IsTruncated: false,
          }
        }

        if (command instanceof DeleteObjectCommand) {
          deleted.push(command.input.Key ?? '')

          return {}
        }

        throw new Error('Unexpected command')
      },
    }

    const result = await runBackupToR2({
      client,
      bucket: 'plano-prod',
      payload: new Uint8Array([0x1f, 0x8b, 0x08]),
      key: uploadedKey,
      retentionDays: 14,
      now,
    })

    assert.deepEqual(result.deletedKeys, [])
    assert.deepEqual(deleted, [])
  })

  it('propagates prune deletion failure', async () => {
    const now = new Date('2026-12-20T03:00:00.000Z')
    const { client } = createFakeBackupR2Client({
      initialObjects: {
        'backups/plano-20261201T030000Z.sql.gz': {
          lastModified: new Date('2026-12-01T03:00:00.000Z'),
        },
      },
      onDeleteError: () => new Error('DeleteObject throttled'),
    })

    await assert.rejects(
      () =>
        runBackupToR2({
          client,
          bucket: 'plano-prod',
          payload: new Uint8Array([0x1f, 0x8b, 0x08]),
          retentionDays: 14,
          now,
        }),
      /DeleteObject throttled/,
    )
  })
})

describe('parseBackupR2Args', () => {
  it('uses defaults when no flags are provided and tolerates a leading --', () => {
    assert.deepEqual(parseBackupR2Args([]), {
      key: undefined,
      retentionDays: 14,
      file: undefined,
    })

    assert.deepEqual(
      parseBackupR2Args([
        '--',
        '--key',
        'backups/plano-20261204T030000Z.sql.gz',
        '--retention-days',
        '30',
        '--file',
        '/tmp/plano.sql.gz',
      ]),
      {
        key: 'backups/plano-20261204T030000Z.sql.gz',
        retentionDays: 30,
        file: '/tmp/plano.sql.gz',
      },
    )
  })

  it('rejects keys outside backups/ and non-positive retention days', () => {
    assert.throws(() => parseBackupR2Args(['--key', 'library/secret.pdf']), /backups\//)
    assert.throws(() => parseBackupR2Args(['--retention-days', '0']), /positive integer/i)
    assert.throws(() => parseBackupR2Args(['--retention-days=-7']), /positive integer/i)
    assert.throws(() => parseBackupR2Args(['--retention-days', '14.5']), /positive integer/i)
    assert.throws(() => parseBackupR2Args(['--retention-days', 'abc']), /positive integer/i)
  })
})

describe('resolveR2BackupConfig', () => {
  it('returns trimmed R2 config when all required env vars are present', () => {
    assert.deepEqual(
      resolveR2BackupConfig({
        R2_ACCOUNT_ID: ' acct-123 ',
        R2_ACCESS_KEY_ID: ' key-123 ',
        R2_SECRET_ACCESS_KEY: ' secret-123 ',
        R2_BUCKET: ' plano-prod ',
      }),
      {
        accountId: 'acct-123',
        accessKeyId: 'key-123',
        secretAccessKey: 'secret-123',
        bucket: 'plano-prod',
      },
    )
  })

  it('fails fast listing missing R2 env vars', () => {
    assert.throws(
      () => resolveR2BackupConfig({}),
      /R2_ACCOUNT_ID.*R2_ACCESS_KEY_ID.*R2_SECRET_ACCESS_KEY.*R2_BUCKET/,
    )

    assert.throws(
      () =>
        resolveR2BackupConfig({
          R2_ACCOUNT_ID: 'acct-123',
          R2_BUCKET: 'plano-prod',
        }),
      /R2_ACCESS_KEY_ID.*R2_SECRET_ACCESS_KEY/,
    )
  })
})
