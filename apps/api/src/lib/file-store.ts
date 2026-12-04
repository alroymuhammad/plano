import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import type { FileStore } from '@plano/shared'

type R2Command = PutObjectCommand | GetObjectCommand | HeadObjectCommand | DeleteObjectCommand

export type R2S3Client = {
  send: (command: R2Command) => Promise<unknown>
}

type R2Body = {
  transformToByteArray: () => Promise<Uint8Array>
}

function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false
  }

  const candidate = error as { name?: unknown; $metadata?: { httpStatusCode?: unknown } }

  if (candidate.$metadata?.httpStatusCode === 404) {
    return true
  }

  return candidate.name === 'NotFound' || candidate.name === 'NoSuchKey'
}

function parseR2Uri(uri: string, expectedBucket: string): { bucket: string; key: string } {
  if (!uri.startsWith('r2://')) {
    throw new Error(`Invalid R2 URI: ${uri}`)
  }

  const rest = uri.slice('r2://'.length)
  const slashIndex = rest.indexOf('/')

  if (slashIndex <= 0 || slashIndex === rest.length - 1) {
    throw new Error(`Invalid R2 URI: ${uri}`)
  }

  const bucket = rest.slice(0, slashIndex)
  const key = rest.slice(slashIndex + 1)

  if (bucket !== expectedBucket) {
    throw new Error(`Bucket mismatch for R2 URI: expected ${expectedBucket}, got ${bucket}`)
  }

  return { bucket, key }
}

function normalizePrefix(prefix: string): string {
  if (!prefix) {
    return ''
  }

  return prefix.endsWith('/') ? prefix : `${prefix}/`
}

export function createLocalFileStore(storageDir: string): FileStore {
  return {
    async put(key, bytes) {
      const targetPath = join(storageDir, key)
      await mkdir(dirname(targetPath), { recursive: true })
      await writeFile(targetPath, bytes)

      return pathToFileURL(targetPath).href
    },

    async get(uri) {
      const data = await readFile(fileURLToPath(uri))

      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    },

    async exists(uri) {
      return access(fileURLToPath(uri)).then(
        () => true,
        () => false,
      )
    },

    async delete(uri) {
      await rm(fileURLToPath(uri), { force: true })
    },
  }
}

export function createR2FileStore({
  bucket,
  client,
  prefix = 'library/',
}: {
  bucket: string
  client: R2S3Client
  prefix?: string
}): FileStore {
  const normalizedPrefix = normalizePrefix(prefix)

  return {
    async put(key, bytes, contentType) {
      const objectKey = `${normalizedPrefix}${key.replace(/^\/+/, '')}`
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: objectKey,
          Body: bytes,
          ContentType: contentType,
        }),
      )

      return `r2://${bucket}/${objectKey}`
    },

    async get(uri) {
      const { bucket: targetBucket, key } = parseR2Uri(uri, bucket)
      const response = (await client.send(
        new GetObjectCommand({ Bucket: targetBucket, Key: key }),
      )) as { Body?: R2Body }

      if (!response.Body) {
        throw new Error(`Empty response body for R2 URI: ${uri}`)
      }

      return response.Body.transformToByteArray()
    },

    async exists(uri) {
      const { bucket: targetBucket, key } = parseR2Uri(uri, bucket)

      try {
        await client.send(new HeadObjectCommand({ Bucket: targetBucket, Key: key }))

        return true
      } catch (error) {
        if (isNotFoundError(error)) {
          return false
        }

        throw error
      }
    },

    async delete(uri) {
      const { bucket: targetBucket, key } = parseR2Uri(uri, bucket)

      try {
        await client.send(new DeleteObjectCommand({ Bucket: targetBucket, Key: key }))
      } catch (error) {
        if (isNotFoundError(error)) {
          return
        }

        throw error
      }
    },
  }
}

const R2_ENV_KEYS = [
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_BUCKET',
] as const

export function createFileStoreFromEnv({
  storageDir,
  env = process.env,
}: {
  storageDir: string
  env?: Record<string, string | undefined>
}): FileStore {
  const values = Object.fromEntries(
    R2_ENV_KEYS.map((key) => [key, env[key]?.trim() || '']),
  ) as Record<(typeof R2_ENV_KEYS)[number], string>
  const missing = R2_ENV_KEYS.filter((key) => !values[key])

  if (missing.length === R2_ENV_KEYS.length) {
    return createLocalFileStore(storageDir)
  }

  if (missing.length > 0) {
    throw new Error(
      `Incomplete R2 configuration: missing ${missing.join(', ')}. Set all four R2_* variables or leave all unset to use local disk.`,
    )
  }

  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${values.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: values.R2_ACCESS_KEY_ID,
      secretAccessKey: values.R2_SECRET_ACCESS_KEY,
    },
  })

  return createR2FileStore({
    bucket: values.R2_BUCKET,
    client,
  })
}
