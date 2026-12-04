import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, describe, it } from 'node:test'
import { createDb, schema } from '@plano/db'
import { inArray } from 'drizzle-orm'
import { Hono } from 'hono'
import { createAuth, createAuthRouter, isSignUpDisabled } from './auth'

describe('isSignUpDisabled', () => {
  it('returns true only when DISABLE_SIGNUP is the string "true"', () => {
    assert.equal(isSignUpDisabled({ DISABLE_SIGNUP: 'true' }), true)
    assert.equal(isSignUpDisabled({ DISABLE_SIGNUP: 'false' }), false)
    assert.equal(isSignUpDisabled({ DISABLE_SIGNUP: '' }), false)
    assert.equal(isSignUpDisabled({}), false)
  })
})

describe('auth router', () => {
  const db = createDb(process.env.DATABASE_URL!)
  const createdEmails: string[] = []

  function uniqueEmail(label: string) {
    const email = `${label}-${randomUUID()}@test.plano`
    createdEmails.push(email)

    return email
  }

  function buildApp(disableSignUp: boolean) {
    const auth = createAuth({
      db,
      trustedOrigins: ['http://localhost:5173'],
      disableSignUp,
    })

    return new Hono().route('/auth', createAuthRouter({ auth, disableSignUp }))
  }

  after(async () => {
    if (createdEmails.length > 0) {
      await db.delete(schema.user).where(inArray(schema.user.email, createdEmails))
    }

    await db.$client.end()
  })

  it('allows sign-up and reports signUpEnabled true when DISABLE_SIGNUP is false', async () => {
    const app = buildApp(false)

    const configResponse = await app.request('/auth/config')
    assert.equal(configResponse.status, 200)
    assert.deepEqual(await configResponse.json(), { signUpEnabled: true })

    const email = uniqueEmail('signup-enabled')
    const signUpResponse = await app.request('/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Open Analyst',
        email,
        password: 'password123',
      }),
    })

    assert.equal(signUpResponse.status, 200)
  })

  it('rejects sign-up while allowing sign-in and reporting signUpEnabled false when DISABLE_SIGNUP is true', async () => {
    const openApp = buildApp(false)
    const invitedEmail = uniqueEmail('invited-analyst')
    const seedResponse = await openApp.request('/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Invited Analyst',
        email: invitedEmail,
        password: 'password123',
      }),
    })

    assert.equal(seedResponse.status, 200)

    const lockedApp = buildApp(true)

    const configResponse = await lockedApp.request('/auth/config')
    assert.equal(configResponse.status, 200)
    assert.deepEqual(await configResponse.json(), { signUpEnabled: false })

    const blockedEmail = uniqueEmail('blocked-signup')
    const blockedSignUpResponse = await lockedApp.request('/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Uninvited User',
        email: blockedEmail,
        password: 'password123',
      }),
    })

    assert.equal(blockedSignUpResponse.status, 400)

    const blockedSignInResponse = await lockedApp.request('/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: blockedEmail,
        password: 'password123',
      }),
    })

    assert.equal(blockedSignInResponse.status, 401)

    const signInResponse = await lockedApp.request('/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: invitedEmail,
        password: 'password123',
      }),
    })

    assert.equal(signInResponse.status, 200)
  })
})
