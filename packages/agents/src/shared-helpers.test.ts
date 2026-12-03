import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { citationMarkers, subheadingMarkdown } from '@plano/shared'

describe('subheadingMarkdown', () => {
  it('rewrites every heading level to a Subheading', () => {
    assert.equal(subheadingMarkdown('# Satu\n## Dua\n###### Enam'), '## Satu\n## Dua\n## Enam')
  })

  it('leaves # lines inside a backtick fence alone', () => {
    assert.equal(
      subheadingMarkdown('# Judul\n```bash\n# komentar shell\n```\n## Bagian'),
      '## Judul\n```bash\n# komentar shell\n```\n## Bagian',
    )
  })

  it('leaves # lines inside a tilde fence alone', () => {
    assert.equal(
      subheadingMarkdown('~~~\n# komentar\n~~~\n# Lanjut'),
      '~~~\n# komentar\n~~~\n## Lanjut',
    )
  })
})

describe('citationMarkers', () => {
  it('reads a sentence range that uses an em-dash as starting at its first sentence', () => {
    assert.deepEqual(citationMarkers('Ketentuan ini berlaku [1.2—3].'), [{ ref: 1, sentence: 2 }])
  })

  it('still reads hyphen and en-dash sentence ranges', () => {
    assert.deepEqual(citationMarkers('[1.2-3][4.5–6]'), [
      { ref: 1, sentence: 2 },
      { ref: 4, sentence: 5 },
    ])
  })
})
