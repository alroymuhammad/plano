import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createSearchLibraryTool } from './search-library'
import { createChatTools } from './tools'
import { createWebSearchTool } from './web-search'

describe('webSearch refs', () => {
  const sourceA = { title: 'A', url: 'https://a.example', content: 'Alpha' }
  const sourceB = { title: 'B', url: 'https://b.example', content: 'Beta' }
  const sourceC = { title: 'C', url: 'https://c.example', content: 'Gamma' }

  it('numbers results w1, w2 and keeps the number of a result returned again', async () => {
    const tool = createWebSearchTool(Infinity, async (query) =>
      query === 'first' ? { results: [sourceA, sourceB] } : { results: [sourceB, sourceC] },
    )

    const first = await tool.call({ query: 'first' })
    const second = await tool.call({ query: 'second' })

    assert.deepEqual(
      first.sources.map((source) => [source.url, source.ref]),
      [
        ['https://a.example', 1],
        ['https://b.example', 2],
      ],
    )
    assert.deepEqual(
      second.sources.map((source) => [source.url, source.ref]),
      [
        ['https://b.example', 2],
        ['https://c.example', 3],
      ],
    )
    assert.match(second.text, /\[w2\] B/)
    assert.match(second.text, /\[w3\] C/)
  })

  it('starts numbering again for each createChatTools call, so each turn has its own refs', async () => {
    const [firstTurn] = createChatTools({ librarySearch: false })
    const [secondTurn] = createChatTools({ librarySearch: false })

    assert.notEqual(firstTurn, secondTurn)
  })
})

describe('createChatTools', () => {
  it('enables webSearch by default and excludes searchLibrary', () => {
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
