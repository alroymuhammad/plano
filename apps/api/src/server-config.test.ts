import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createHealthRouter, parsePort } from './server-config'

describe('parsePort', () => {
  it('defaults to 3000 when PORT is unset or blank', () => {
    assert.equal(parsePort(undefined), 3000)
    assert.equal(parsePort(''), 3000)
    assert.equal(parsePort('   '), 3000)
  })

  it('parses valid integer ports within 1..65535', () => {
    assert.equal(parsePort('1'), 1)
    assert.equal(parsePort('3000'), 3000)
    assert.equal(parsePort(' 8080 '), 8080)
    assert.equal(parsePort('65535'), 65535)
  })

  it('throws a clear error on invalid PORT values', () => {
    for (const invalid of ['0', '-1', '65536', '3.14', 'abc', '3000abc', '1e3']) {
      assert.throws(() => parsePort(invalid), /Invalid PORT/)
    }
  })
})

describe('health router', () => {
  it('returns text ok on GET / and JSON status ok on GET /health', async () => {
    const app = createHealthRouter()

    const rootResponse = await app.request('/')
    assert.equal(rootResponse.status, 200)
    assert.equal(await rootResponse.text(), 'ok')

    const healthResponse = await app.request('/health')
    assert.equal(healthResponse.status, 200)
    assert.deepEqual(await healthResponse.json(), { status: 'ok' })
  })
})
