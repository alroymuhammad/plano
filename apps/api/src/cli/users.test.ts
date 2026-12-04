import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, describe, it } from 'node:test'
import { createDb, schema } from '@plano/db'
import { inArray } from 'drizzle-orm'
import { Hono } from 'hono'
import { createAuth, createAuthRouter } from '../auth'
import {
  createAnalystAccount,
  deleteAnalystAccount,
  parseCreateUserArgs,
  parseDeleteUserArgs,
} from './users'

describe('CLI argument parsers', () => {
  it('parses create user flags with optional name and tolerates a leading --', () => {
    assert.deepEqual(
      parseCreateUserArgs(['--email', 'nadia@plano.id', '--password', 'secret123']),
      {
        email: 'nadia@plano.id',
        password: 'secret123',
        name: undefined,
      },
    )

    assert.deepEqual(
      parseCreateUserArgs([
        '--',
        '--email',
        'nadia@plano.id',
        '--password',
        'secret123',
        '--name',
        'Nadia Kusuma',
      ]),
      {
        email: 'nadia@plano.id',
        password: 'secret123',
        name: 'Nadia Kusuma',
      },
    )
  })

  it('rejects missing required flags for create and delete', () => {
    assert.throws(() => parseCreateUserArgs(['--email', 'nadia@plano.id']), /--password/)
    assert.throws(() => parseCreateUserArgs(['--password', 'secret123']), /--email/)
    assert.throws(() => parseDeleteUserArgs([]), /--email/)
  })

  it('parses delete user email flag', () => {
    assert.deepEqual(parseDeleteUserArgs(['--email', 'nadia@plano.id']), {
      email: 'nadia@plano.id',
    })
  })
})

describe('Analyst provisioning CLI', () => {
  const db = createDb(process.env.DATABASE_URL!)
  const createdEmails: string[] = []

  function uniqueEmail(label: string) {
    const email = `${label}-${randomUUID()}@test.plano`
    createdEmails.push(email)

    return email
  }

  function buildLockedApp() {
    const auth = createAuth({
      db,
      trustedOrigins: ['http://localhost:5173'],
      disableSignUp: true,
    })

    return new Hono().route('/auth', createAuthRouter({ auth, disableSignUp: true }))
  }

  after(async () => {
    if (createdEmails.length > 0) {
      await db.delete(schema.user).where(inArray(schema.user.email, createdEmails))
    }

    await db.$client.end()
  })

  it('creates an Analyst that can sign in when sign-up is disabled, then deletes it so sign-in fails', async () => {
    const email = uniqueEmail('cli-analyst')
    const created = await createAnalystAccount({
      db,
      email,
      password: 'password123',
    })

    assert.equal(created.email, email)
    assert.equal(created.name, email.split('@')[0])

    const app = buildLockedApp()

    const signInBeforeDelete = await app.request('/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'password123',
      }),
    })

    assert.equal(signInBeforeDelete.status, 200)

    const deleted = await deleteAnalystAccount({ db, email })
    assert.equal(deleted.email, email)

    const signInAfterDelete = await app.request('/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'password123',
      }),
    })

    assert.equal(signInAfterDelete.status, 401)
  })

  it('rejects duplicate email, invalid email, short password, and deleting a missing email', async () => {
    const email = uniqueEmail('cli-dup')

    await createAnalystAccount({
      db,
      email,
      password: 'password123',
      name: 'Nadia Kusuma',
    })

    await assert.rejects(
      () => createAnalystAccount({ db, email, password: 'password123' }),
      /already exists/i,
    )

    await assert.rejects(
      () => createAnalystAccount({ db, email: 'not-an-email', password: 'password123' }),
      /email/i,
    )

    await assert.rejects(
      () => createAnalystAccount({ db, email: uniqueEmail('short-pw'), password: 'short' }),
      /8 characters/i,
    )

    await assert.rejects(
      () => deleteAnalystAccount({ db, email: uniqueEmail('missing-user') }),
      /not found/i,
    )
  })
})
