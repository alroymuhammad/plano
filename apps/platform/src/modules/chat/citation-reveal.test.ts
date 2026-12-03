import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { citationRevealPrefix } from './citations'

const text = 'KDB diatur dalam Pasal 12 [cite](#citation-1) dan [cite](#web-citation-2) selesai.'

function openTailIsPartial(visible: string) {
  const open = visible.lastIndexOf('[')

  return open !== -1 && !visible.slice(open).includes(')')
}

describe('citationRevealPrefix', () => {
  it('never shows a partial [cite](#…) link at any reveal length', () => {
    for (let length = 0; length <= text.length; length += 1) {
      const visible = citationRevealPrefix(text, length)

      assert.equal(text.startsWith(visible), true, `length ${length} is not a prefix`)
      assert.equal(
        openTailIsPartial(visible),
        false,
        `length ${length} shows ${visible.slice(-12)}`,
      )
    }
  })

  it('shows the whole link once the reveal reaches into it', () => {
    const start = text.indexOf('[cite](#citation-1)')

    assert.equal(
      citationRevealPrefix(text, start + 3),
      text.slice(0, start + '[cite](#citation-1)'.length),
    )
  })

  it('reveals plain text one character at a time', () => {
    assert.equal(citationRevealPrefix(text, 5), 'KDB d')
  })

  it('returns the whole text at full length', () => {
    assert.equal(citationRevealPrefix(text, text.length), text)
  })
})
