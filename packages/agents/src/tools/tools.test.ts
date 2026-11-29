import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createChatTools } from './tools'

describe('createChatTools', () => {
  it('enables webSearch by default and excludes testingTool', () => {
    const names = createChatTools().map((tool) => tool.name)

    assert.deepEqual(names, ['webSearch'])
  })

  it('includes webSearch when enabled and omits it when disabled', () => {
    assert.deepEqual(
      createChatTools({ webSearch: true }).map((tool) => tool.name),
      ['webSearch'],
    )
    assert.deepEqual(
      createChatTools({ webSearch: false }).map((tool) => tool.name),
      [],
    )
  })
})
