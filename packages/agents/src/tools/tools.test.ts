import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createSearchLibraryTool } from './search-library'
import { createChatTools } from './tools'

describe('createChatTools', () => {
  it('enables webSearch by default and excludes testingTool and searchLibrary', () => {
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

  it('includes searchLibrary when librarySearch is enabled with an analystId', () => {
    assert.deepEqual(
      createChatTools({ webSearch: true, librarySearch: true, analystId: 'analyst-1' }).map(
        (tool) => tool.name,
      ),
      ['webSearch', 'searchLibrary'],
    )
    assert.deepEqual(
      createChatTools({ webSearch: false, librarySearch: true, analystId: 'analyst-1' }).map(
        (tool) => tool.name,
      ),
      ['searchLibrary'],
    )
  })

  it('omits searchLibrary when librarySearch is false even if analystId is provided', () => {
    assert.deepEqual(
      createChatTools({ webSearch: false, librarySearch: false, analystId: 'analyst-1' }).map(
        (tool) => tool.name,
      ),
      [],
    )
  })

  it('forwards the Library scope to searchLibrary', async () => {
    const [searchLibrary] = createChatTools({
      webSearch: false,
      librarySearch: true,
      analystId: 'analyst-1',
      libraryScope: {
        documentIds: [],
        mentionedDocuments: [
          {
            id: 'doc-1',
            title: 'Perda Surabaya 3/2025',
            type: 'Perda',
            number: '3',
            year: 2025,
            area: 'Kota Surabaya',
          },
        ],
      },
    })

    const definition = await searchLibrary.definition('')

    assert.match(definition.description, /"Perda Surabaya 3\/2025"/)
    assert.deepEqual(await searchLibrary.call({ query: 'KDB' }), [])
  })

  it('throws when librarySearch is enabled without an analystId', () => {
    assert.throws(
      () => createChatTools({ librarySearch: true }),
      /analystId is required when librarySearch is enabled/,
    )
  })

  it('maps downstream AbortError to LIBRARY_SEARCH_UNAVAILABLE when caller signal is not aborted', async () => {
    const tool = createSearchLibraryTool('analyst-1', {
      embeddingModel: {
        provider: 'test',
        modelId: 'test',
        dimensions: 1536,
        maxBatchSize: 100,
        embedTexts: async () => {
          throw new DOMException('Request timed out', 'AbortError')
        },
      },
    })
    const result = await tool.call({ query: 'KDB' })

    assert.ok(!Array.isArray(result))
    assert.equal(result.error, 'LIBRARY_SEARCH_UNAVAILABLE')
  })
})
