import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { schema } from '@plano/db'
import type { Db } from '@plano/db'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { createAuth } from '../auth'

const emailSchema = z.email()
const MIN_PASSWORD_LENGTH = 8

export type CreateUserArgs = {
  email: string
  password: string
  name?: string
}

export type DeleteUserArgs = {
  email: string
}

export type CreateAnalystInput = {
  db: Db
  email: string
  password: string
  name?: string
}

export type DeleteAnalystInput = {
  db: Db
  email: string
}

function normalizeArgv(argv: string[]) {
  if (argv[0] === '--') {
    return argv.slice(1)
  }

  return argv
}

function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase()
  const parsed = emailSchema.safeParse(normalized)

  if (!parsed.success) {
    throw new Error(`Invalid email address: ${email}`)
  }

  return parsed.data
}

export function loadCliEnv() {
  if (process.env.DATABASE_URL) {
    return
  }

  const rootEnvPath = fileURLToPath(new URL('../../../../.env', import.meta.url))

  if (existsSync(rootEnvPath)) {
    process.loadEnvFile(rootEnvPath)
  }

  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set')
  }
}

export function parseCreateUserArgs(argv: string[]): CreateUserArgs {
  const { values } = parseArgs({
    args: normalizeArgv(argv),
    options: {
      email: { type: 'string' },
      password: { type: 'string' },
      name: { type: 'string' },
    },
    strict: true,
    allowPositionals: false,
  })

  if (!values.email) {
    throw new Error('Missing required flag: --email')
  }

  if (!values.password) {
    throw new Error('Missing required flag: --password')
  }

  return {
    email: values.email,
    password: values.password,
    name: values.name,
  }
}

export function parseDeleteUserArgs(argv: string[]): DeleteUserArgs {
  const { values } = parseArgs({
    args: normalizeArgv(argv),
    options: {
      email: { type: 'string' },
    },
    strict: true,
    allowPositionals: false,
  })

  if (!values.email) {
    throw new Error('Missing required flag: --email')
  }

  return {
    email: values.email,
  }
}

export async function createAnalystAccount({ db, email, password, name }: CreateAnalystInput) {
  const normalizedEmail = normalizeEmail(email)

  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
  }

  const trimmedName = name?.trim()
  const resolvedName = trimmedName || normalizedEmail.split('@')[0]
  const existing = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, normalizedEmail))
    .limit(1)

  if (existing.length > 0) {
    throw new Error(`Analyst account already exists for ${normalizedEmail}`)
  }

  const auth = createAuth({ db, disableSignUp: false })
  const result = await auth.api.signUpEmail({
    body: {
      email: normalizedEmail,
      password,
      name: resolvedName,
    },
  })

  return {
    id: result.user.id,
    email: result.user.email,
    name: result.user.name,
  }
}

export async function deleteAnalystAccount({ db, email }: DeleteAnalystInput) {
  const normalizedEmail = normalizeEmail(email)
  const deleted = await db
    .delete(schema.user)
    .where(eq(schema.user.email, normalizedEmail))
    .returning({
      id: schema.user.id,
      email: schema.user.email,
      name: schema.user.name,
    })

  if (deleted.length === 0) {
    throw new Error(`Analyst account not found for ${normalizedEmail}`)
  }

  return deleted[0]
}
