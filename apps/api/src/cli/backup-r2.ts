import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import {
  DeleteObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'

export const BACKUP_PREFIX = 'backups/'
export const DEFAULT_RETENTION_DAYS = 14
const DAY_MS = 86_400_000
const R2_ENV_KEYS = [
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_BUCKET',
] as const

type BackupR2Command = PutObjectCommand | ListObjectsV2Command | DeleteObjectCommand

type ListObjectsV2Output = {
  Contents?: Array<{
    Key?: string
    LastModified?: Date
  }>
  IsTruncated?: boolean
  NextContinuationToken?: string
}

export type BackupR2Client = {
  send: (command: BackupR2Command) => Promise<unknown>
}

export type BackupR2Args = {
  key?: string
  retentionDays: number
  file?: string
}

export type R2BackupConfig = {
  accountId: string
  accessKeyId: string
  secretAccessKey: string
  bucket: string
}

export type BackupToR2Input = {
  client: BackupR2Client
  bucket: string
  payload: Uint8Array
  key?: string
  retentionDays?: number
  now?: Date
}

export type BackupToR2Result = {
  key: string
  bytes: number
  deletedKeys: string[]
}

function normalizeArgv(argv: string[]): string[] {
  if (argv[0] === '--') {
    return argv.slice(1)
  }

  return argv
}

function padTwo(value: number): string {
  return String(value).padStart(2, '0')
}

export function formatBackupKey(now: Date): string {
  const year = now.getUTCFullYear()
  const month = padTwo(now.getUTCMonth() + 1)
  const day = padTwo(now.getUTCDate())
  const hours = padTwo(now.getUTCHours())
  const minutes = padTwo(now.getUTCMinutes())
  const seconds = padTwo(now.getUTCSeconds())

  return `${BACKUP_PREFIX}plano-${year}${month}${day}T${hours}${minutes}${seconds}Z.sql.gz`
}

export function assertValidBackupKey(key: string): string {
  if (!key.startsWith(BACKUP_PREFIX) || key.length <= BACKUP_PREFIX.length) {
    throw new Error(`Backup key must start with "${BACKUP_PREFIX}" and include a filename: ${key}`)
  }

  return key
}

function assertValidRetentionDays(retentionDays: number): number {
  if (!Number.isInteger(retentionDays) || retentionDays <= 0) {
    throw new Error(`Retention days must be a positive integer: ${retentionDays}`)
  }

  return retentionDays
}

export function parseBackupR2Args(argv: string[]): BackupR2Args {
  const { values } = parseArgs({
    args: normalizeArgv(argv),
    options: {
      key: { type: 'string' },
      'retention-days': { type: 'string' },
      file: { type: 'string' },
    },
    strict: true,
    allowPositionals: false,
  })

  let key: string | undefined

  if (values.key !== undefined) {
    key = assertValidBackupKey(values.key)
  }

  let retentionDays = DEFAULT_RETENTION_DAYS

  if (values['retention-days'] !== undefined) {
    const raw = values['retention-days'].trim()

    if (!/^[1-9]\d*$/.test(raw)) {
      throw new Error(`--retention-days must be a positive integer: ${values['retention-days']}`)
    }

    retentionDays = Number.parseInt(raw, 10)
  }

  return {
    key,
    retentionDays,
    file: values.file,
  }
}

export function resolveR2BackupConfig(
  env: Record<string, string | undefined> = process.env,
): R2BackupConfig {
  const values = Object.fromEntries(
    R2_ENV_KEYS.map((envKey) => [envKey, env[envKey]?.trim() || '']),
  ) as Record<(typeof R2_ENV_KEYS)[number], string>
  const missing = R2_ENV_KEYS.filter((envKey) => !values[envKey])

  if (missing.length > 0) {
    throw new Error(`Missing required R2 environment variables: ${missing.join(', ')}`)
  }

  return {
    accountId: values.R2_ACCOUNT_ID,
    accessKeyId: values.R2_ACCESS_KEY_ID,
    secretAccessKey: values.R2_SECRET_ACCESS_KEY,
    bucket: values.R2_BUCKET,
  }
}

export function createR2BackupClient(config: Omit<R2BackupConfig, 'bucket'>): S3Client {
  return new S3Client({
    region: 'auto',
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  })
}

async function listExpiredBackupKeys({
  client,
  bucket,
  uploadedKey,
  cutoffMs,
}: {
  client: BackupR2Client
  bucket: string
  uploadedKey: string
  cutoffMs: number
}): Promise<string[]> {
  const expiredKeys: string[] = []
  let continuationToken: string | undefined

  for (;;) {
    const response = (await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: BACKUP_PREFIX,
        ContinuationToken: continuationToken,
      }),
    )) as ListObjectsV2Output

    for (const item of response.Contents ?? []) {
      const itemKey = item.Key

      if (!itemKey || !itemKey.startsWith(BACKUP_PREFIX) || itemKey === uploadedKey) {
        continue
      }

      if (!item.LastModified) {
        continue
      }

      if (item.LastModified.getTime() < cutoffMs) {
        expiredKeys.push(itemKey)
      }
    }

    if (!response.IsTruncated || !response.NextContinuationToken) {
      break
    }

    continuationToken = response.NextContinuationToken
  }

  return expiredKeys
}

export async function runBackupToR2({
  client,
  bucket,
  payload,
  key,
  retentionDays = DEFAULT_RETENTION_DAYS,
  now = new Date(),
}: BackupToR2Input): Promise<BackupToR2Result> {
  const resolvedKey = assertValidBackupKey(key ?? formatBackupKey(now))
  const validRetentionDays = assertValidRetentionDays(retentionDays)

  if (payload.byteLength === 0) {
    throw new Error('Backup payload is empty; refusing to upload')
  }

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: resolvedKey,
      Body: payload,
      ContentType: 'application/gzip',
    }),
  )

  const cutoffMs = now.getTime() - validRetentionDays * DAY_MS
  const expiredKeys = await listExpiredBackupKeys({
    client,
    bucket,
    uploadedKey: resolvedKey,
    cutoffMs,
  })

  for (const expiredKey of expiredKeys) {
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: expiredKey,
      }),
    )
  }

  return {
    key: resolvedKey,
    bytes: payload.byteLength,
    deletedKeys: expiredKeys,
  }
}

function loadBackupEnvIfNeeded() {
  const hasAllVars = R2_ENV_KEYS.every((envKey) => Boolean(process.env[envKey]?.trim()))

  if (hasAllVars) {
    return
  }

  const rootEnvPath = fileURLToPath(new URL('../../../../.env', import.meta.url))

  if (existsSync(rootEnvPath)) {
    process.loadEnvFile(rootEnvPath)
  }
}

async function readStdinBytes(): Promise<Uint8Array> {
  const chunks: Buffer[] = []

  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }

  return Buffer.concat(chunks)
}

async function main() {
  const args = parseBackupR2Args(process.argv.slice(2))
  loadBackupEnvIfNeeded()
  const config = resolveR2BackupConfig(process.env)
  const payload = args.file ? await readFile(args.file) : await readStdinBytes()
  const client = createR2BackupClient(config)
  const result = await runBackupToR2({
    client,
    bucket: config.bucket,
    payload,
    key: args.key,
    retentionDays: args.retentionDays,
  })

  console.log(
    `Uploaded r2://${config.bucket}/${result.key} (${result.bytes} bytes); pruned ${result.deletedKeys.length} expired backup(s)`,
  )
}

const isDirectRun =
  Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`Error: ${message}`)
    process.exitCode = 1
  })
}
