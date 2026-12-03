import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { BASE_INSTRUCTION } from './instruction'

describe('BASE_INSTRUCTION', () => {
  it('does not list Find Documents as a chat capability', () => {
    assert.doesNotMatch(BASE_INSTRUCTION, /Find Documents/)
  })

  it('asks for paraphrase and compact Markdown', () => {
    assert.match(BASE_INSTRUCTION, /paraphrase/i)
    assert.match(BASE_INSTRUCTION, /headings only/i)
    assert.match(BASE_INSTRUCTION, /bold only for figures/i)
    assert.match(BASE_INSTRUCTION, /bullets/i)
    assert.match(BASE_INSTRUCTION, /Interpretation/)
  })

  it('abstains with one question and 2–4 keywords or titles, never a promise to find or import', () => {
    assert.match(BASE_INSTRUCTION, /one short question/i)
    assert.match(BASE_INSTRUCTION, /2–4 (search )?keywords or (likely )?(document )?titles/i)
    assert.match(BASE_INSTRUCTION, /never (say|promise|claim)[^.]*(find|import)/i)
  })

  it('suggests titles without double quotes, so an abstention copy does not fail quote-verbatim', () => {
    assert.doesNotMatch(BASE_INSTRUCTION, /"Perda Kota/)
    assert.match(BASE_INSTRUCTION, /such as Perda Kota Surabaya No\. 8 Tahun 2018 tentang RDTR\)/)
  })
})
