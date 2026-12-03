import assert from 'node:assert/strict'
import { inflateRawSync } from 'node:zlib'
import { describe, it } from 'node:test'
import { Packer } from 'docx'
import { safeFileName, toDocx, toMarkdownFile } from './document-export'

type Run = { text: string; bold: boolean; italic: boolean }
type Paragraph = {
  style: string
  numbering: 'bullet' | 'decimal' | null
  numId: string | null
  runs: Run[]
}

const DOCUMENT_XML = 'word/document.xml'
const NUMBERING_XML = 'word/numbering.xml'
const LOCAL_FILE_HEADER = 0x04034b50
const DEFLATED = 8

/** Reads the named parts out of a .docx zip. Stored entries are read as-is; deflated ones are inflated. */
function zipParts(bytes: Buffer): Map<string, string> {
  const parts = new Map<string, string>()
  let offset = 0

  while (bytes.readUInt32LE(offset) === LOCAL_FILE_HEADER) {
    const method = bytes.readUInt16LE(offset + 8)
    const size = bytes.readUInt32LE(offset + 18)
    const nameLength = bytes.readUInt16LE(offset + 26)
    const extraLength = bytes.readUInt16LE(offset + 28)
    const name = bytes.subarray(offset + 30, offset + 30 + nameLength).toString('utf8')
    const start = offset + 30 + nameLength + extraLength
    const data = bytes.subarray(start, start + size)

    parts.set(name, (method === DEFLATED ? inflateRawSync(data) : data).toString('utf8'))
    offset = start + size
  }

  return parts
}

/** numId -> numFmt ("bullet" or "decimal") of the list's first level. */
function listFormats(numbering: string): Map<string, string> {
  const formatByAbstract = new Map(
    [
      ...numbering.matchAll(
        /<w:abstractNum [^>]*w:abstractNumId="(\d+)"[\s\S]*?<w:numFmt w:val="([^"]+)"\/>/g,
      ),
    ].map(([, id, format]) => [id, format]),
  )

  return new Map(
    [
      ...numbering.matchAll(/<w:num w:numId="(\d+)"[^>]*>\s*<w:abstractNumId w:val="(\d+)"\/>/g),
    ].map(([, numId, abstractId]) => [numId, formatByAbstract.get(abstractId) ?? '']),
  )
}

function decode(text: string) {
  return text
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
}

function runsOf(paragraphXml: string): Run[] {
  return [...paragraphXml.matchAll(/<w:r>([\s\S]*?)<\/w:r>/g)].map(([, run]) => ({
    text: decode([...run.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join('')),
    bold: /<w:b\/>/.test(run),
    italic: /<w:i\/>/.test(run),
  }))
}

function paragraphsOf(xml: string, formats: Map<string, string>): Paragraph[] {
  return [...xml.matchAll(/<w:p>([\s\S]*?)<\/w:p>/g)].map(([, body]) => {
    const numbering = /<w:numId w:val="(\d+)"\/>/.exec(body)
    const style = /<w:pStyle w:val="([^"]+)"\/>/.exec(body)
    const numId = numbering ? numbering[1] : null

    return {
      style: style ? style[1] : 'Normal',
      numbering: numId ? (formats.get(numId) as Paragraph['numbering']) : null,
      numId,
      runs: runsOf(body),
    }
  })
}

async function paragraphs(title: string, markdown: string): Promise<Paragraph[]> {
  const parts = zipParts(await Packer.toBuffer(toDocx(title, markdown)))

  return paragraphsOf(parts.get(DOCUMENT_XML) ?? '', listFormats(parts.get(NUMBERING_XML) ?? ''))
}

/** The list level (`w:ilvl`) of each list paragraph, in document order. */
async function listLevels(markdown: string): Promise<number[]> {
  const xml = zipParts(await Packer.toBuffer(toDocx('', markdown))).get(DOCUMENT_XML) ?? ''

  return [...xml.matchAll(/<w:ilvl w:val="(\d+)"\/>/g)].map(([, level]) => Number(level))
}

function plain(text: string): Run {
  return { text, bold: false, italic: false }
}

describe('safeFileName', () => {
  it('removes characters that file names cannot contain', () => {
    assert.equal(
      safeFileName('Zoning: RTRW/RDTR? "draft" <v2> | a*b\\c'),
      'Zoning RTRWRDTR draft v2 abc',
    )
  })

  it('keeps ordinary punctuation inside the name', () => {
    assert.equal(
      safeFileName('Perda Kota Surabaya No. 8 (2018)'),
      'Perda Kota Surabaya No. 8 (2018)',
    )
  })

  it('exports an untitled document as Untitled', () => {
    assert.equal(safeFileName(''), 'Untitled')
    assert.equal(safeFileName('   '), 'Untitled')
    assert.equal(safeFileName('???'), 'Untitled')
  })

  it('drops trailing dots and spaces, which Windows does not allow in file names', () => {
    assert.equal(safeFileName('Memo.. '), 'Memo')
  })
})

describe('toMarkdownFile', () => {
  it('starts with the title as a level 1 heading, then the editor Markdown', () => {
    assert.equal(
      toMarkdownFile('Zoning memo', '## Scope\n\nThe site is **zoned** [1].'),
      '# Zoning memo\n\n## Scope\n\nThe site is **zoned** [1].\n',
    )
  })

  it('leaves out the title line when the document has no title', () => {
    assert.equal(toMarkdownFile('  ', 'Body text.'), 'Body text.\n')
  })

  it('writes the title alone when there is no content yet', () => {
    assert.equal(toMarkdownFile('Zoning memo', ''), '# Zoning memo\n')
  })
})

describe('toDocx', () => {
  const markdown = [
    '## Scope',
    '',
    'The site is **zoned** for *housing* per PBG [1].',
    '',
    '- First item',
    '- Second with _emphasis_',
    '',
    '1. One',
    '2. Two',
  ].join('\n')

  it('maps the title to Title, subheadings to Heading 2, and body text to Normal', async () => {
    const [title, subheading, body] = await paragraphs('Zoning memo', markdown)

    assert.deepEqual(title, {
      style: 'Title',
      numbering: null,
      numId: null,
      runs: [plain('Zoning memo')],
    })
    assert.deepEqual(subheading, {
      style: 'Heading2',
      numbering: null,
      numId: null,
      runs: [plain('Scope')],
    })
    assert.equal(body.style, 'Normal')
  })

  it('keeps bold and italic runs, and inline citations as plain text', async () => {
    const [, , body] = await paragraphs('Zoning memo', markdown)

    assert.deepEqual(body.runs, [
      plain('The site is '),
      { text: 'zoned', bold: true, italic: false },
      plain(' for '),
      { text: 'housing', bold: false, italic: true },
      plain(' per PBG [1].'),
    ])
  })

  it('writes bullet and numbered lists as Word lists', async () => {
    const items = (await paragraphs('Zoning memo', markdown)).slice(3)

    assert.deepEqual(
      items.map((item) => [item.numbering, item.runs.map((run) => run.text).join('')]),
      [
        ['bullet', 'First item'],
        ['bullet', 'Second with emphasis'],
        ['decimal', 'One'],
        ['decimal', 'Two'],
      ],
    )
    assert.deepEqual(items[1].runs[1], { text: 'emphasis', bold: false, italic: true })
  })

  it('starts each numbered list again at 1', async () => {
    const twoLists = await paragraphs('Memo', '1. One\n2. Two\n\nBetween.\n\n1. Again')
    const [first, second, third] = twoLists.filter((p) => p.numbering === 'decimal')

    assert.equal(first.numId, second.numId)
    assert.notEqual(first.numId, third.numId)
  })

  it('turns headings of any level into Heading 2, as the editor does', async () => {
    const [, heading] = await paragraphs('Memo', '# Pasted title\n\nBody.')

    assert.equal(heading.style, 'Heading2')
    assert.deepEqual(heading.runs, [plain('Pasted title')])
  })

  it('leaves out the Title paragraph for an untitled document', async () => {
    const [first] = await paragraphs('', 'Body text.')

    assert.equal(first.style, 'Normal')
    assert.deepEqual(first.runs, [plain('Body text.')])
  })

  it('reads escaped Markdown symbols as text', async () => {
    const [body] = await paragraphs('', 'Price \\* 2 and 3 \\_ 4.')

    assert.deepEqual(body.runs, [plain('Price * 2 and 3 _ 4.')])
  })

  it('reads italic text that holds bold as italic, with bold inside, and no stray symbols', async () => {
    const [body] = await paragraphs('', '*italic **and bold** end*')

    assert.deepEqual(body.runs, [
      { text: 'italic ', bold: false, italic: true },
      { text: 'and bold', bold: true, italic: true },
      { text: ' end', bold: false, italic: true },
    ])
  })

  it('keeps each nested list item one level deeper than its parent', async () => {
    const [parent, child, sibling] = await listLevels('- Parent\n  - Child\n- Sibling')

    assert.deepEqual([parent, child, sibling], [0, 1, 0])
  })

  it('keeps a single newline inside a paragraph as a line break', async () => {
    const [body] = await paragraphs('', 'Line 1\nLine 2')
    const xml = zipParts(await Packer.toBuffer(toDocx('', 'Line 1\nLine 2'))).get(DOCUMENT_XML)

    assert.deepEqual(body.runs, [plain('Line 1'), plain('Line 2')])
    assert.match(xml ?? '', /<w:br\/>/)
  })
})

describe('toDocx type scale', () => {
  /** The size in half-points of a named Word style, read from styles.xml. */
  function sizeOf(styles: string, styleId: string): number | null {
    const block = new RegExp(`<w:style [^>]*w:styleId="${styleId}"[\\s\\S]*?</w:style>`).exec(
      styles,
    )
    const size = block ? /<w:sz w:val="(\d+)"/.exec(block[0]) : null

    return size ? Number(size[1]) : null
  }

  it('sets Title, Heading 2 and Normal to 40, 22 and 16 px, in points', async () => {
    const parts = zipParts(await Packer.toBuffer(toDocx('Zoning memo', '## Scope\n\nBody.')))
    const styles = parts.get('word/styles.xml') ?? ''

    assert.equal(sizeOf(styles, 'Title'), 60)
    assert.equal(sizeOf(styles, 'Heading2'), 33)
    assert.equal(/<w:docDefaults>[\s\S]*?<w:sz w:val="(\d+)"/.exec(styles)?.[1], '24')
  })
})
