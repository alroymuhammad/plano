import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

/** The print rules of index.css. Print layout cannot be measured in happy-dom, so the rule is read as text. */
function printRules(): string {
  const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8')
  const start = css.indexOf('@media print {')

  assert.notEqual(start, -1, 'index.css has a print block')

  return css.slice(start, css.indexOf('\n}', start))
}

describe('print layout', () => {
  it('lets the scroll area viewport grow to the whole document, so a long document prints every page', () => {
    const rules = printRules()

    assert.ok(rules.includes("[data-slot='scroll-area-viewport']"))
    assert.ok(rules.includes('height: auto !important'))
    assert.ok(rules.includes('overflow: visible !important'))
  })
})
