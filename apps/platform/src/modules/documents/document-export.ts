import { Document, HeadingLevel, LevelFormat, Paragraph, TextRun } from 'docx'

const INVALID_FILE_NAME_CHARACTERS = /[\\/:*?"<>|\p{Cc}]/gu

/**
 * Inline Markdown the editor can write: escapes, bold, italic (`*` or `_`), and both together.
 * Anything else, such as an unmatched symbol or an inline citation `[1]`, stays as text.
 */
const INLINE =
  /\\([!-/:-@[-`{-~])|\*\*\*(?=\S)([\s\S]*?\S)\*\*\*|\*\*(?=\S)([\s\S]*?\S)\*\*|\*(?=\S)((?:\*\*[^*]+\*\*|[^*])+?)(?<!\s)\*|(?<!\w)_(?=\S)([\s\S]*?\S)_(?!\w)/g
const HEADING_LINE = /^ {0,3}#{1,6}\s+(.*)$/
const BULLET_LINE = /^(\s*)[-*+]\s+(.*)$/
const NUMBERED_LINE = /^(\s*)\d+[.)]\s+(.*)$/

const BULLETS = 'bullets'
const NUMBERS = 'numbers'
const LIST_DEPTH = 9
const LIST_INDENT = { left: 720, hanging: 360 }

type Style = { bold: boolean; italic: boolean }
type Run = Style & { text: string }
type Block =
  | { kind: 'subheading' | 'body'; runs: Run[] }
  | { kind: 'bullet'; runs: Run[]; level: number }
  | { kind: 'numbered'; runs: Run[]; level: number; list: number }

const PLAIN: Style = { bold: false, italic: false }

/** Removes characters that file names cannot contain. An empty name becomes `Untitled`. */
export function safeFileName(title: string): string {
  const name = title
    .replace(INVALID_FILE_NAME_CHARACTERS, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s.]+$/, '')
    .replace(/^\s+/, '')

  return name || 'Untitled'
}

/** The title as a level 1 heading, then the editor's Markdown. The title line is left out when blank. */
export function toMarkdownFile(title: string, markdown: string): string {
  const heading = title.trim() ? `# ${title.trim()}` : ''

  return [heading, markdown].filter(Boolean).join('\n\n') + '\n'
}

function append(runs: Run[], text: string, style: Style) {
  if (text === '') {
    return
  }

  const previous = runs.at(-1)

  if (previous && previous.bold === style.bold && previous.italic === style.italic) {
    previous.text += text

    return
  }

  runs.push({ text, ...style })
}

function runsOf(text: string, style: Style = PLAIN, runs: Run[] = []): Run[] {
  let last = 0

  for (const match of text.matchAll(INLINE)) {
    const [whole, escaped, boldItalic, bold, italic, underscored] = match
    const nested = (content: string, change: Style) =>
      runsOf(content, { ...style, ...change }, runs)

    append(runs, text.slice(last, match.index), style)
    last = match.index + whole.length

    if (escaped !== undefined) {
      append(runs, escaped, style)
      continue
    }

    if (boldItalic !== undefined) {
      nested(boldItalic, { bold: true, italic: true })
      continue
    }

    if (bold !== undefined) {
      nested(bold, { bold: true, italic: style.italic })
      continue
    }

    nested(italic ?? underscored, { bold: style.bold, italic: true })
  }

  append(runs, text.slice(last), style)

  return runs
}

/** Splits the editor's Markdown into the blocks Word has a style for. Every heading becomes a subheading. */
function blocksOf(markdown: string): Block[] {
  const blocks: Block[] = []
  let paragraph: string[] = []
  let lists = 0

  function flush() {
    if (paragraph.length === 0) {
      return
    }

    blocks.push({ kind: 'body', runs: runsOf(paragraph.join('\n')) })
    paragraph = []
  }

  for (const line of markdown.split('\n')) {
    const heading = HEADING_LINE.exec(line)
    const bullet = BULLET_LINE.exec(line)
    const numbered = NUMBERED_LINE.exec(line)

    if (line.trim() === '') {
      flush()
      continue
    }

    if (heading) {
      flush()
      blocks.push({ kind: 'subheading', runs: runsOf(heading[1]) })
      continue
    }

    if (bullet) {
      flush()
      blocks.push({ kind: 'bullet', runs: runsOf(bullet[2]), level: levelOf(bullet[1]) })
      continue
    }

    if (numbered) {
      flush()

      if (blocks.at(-1)?.kind !== 'numbered') {
        lists += 1
      }

      blocks.push({
        kind: 'numbered',
        runs: runsOf(numbered[2]),
        level: levelOf(numbered[1]),
        list: lists,
      })
      continue
    }

    paragraph.push(line.trim())
  }

  flush()

  return blocks
}

/** Two spaces of indentation per list level, as the editor writes nested lists. */
function levelOf(indent: string): number {
  return Math.min(Math.floor(indent.length / 2), LIST_DEPTH - 1)
}

/** One Word run per line of text, so a newline inside a paragraph becomes a line break. */
function childrenOf(runs: Run[]): TextRun[] {
  return runs.flatMap((run) =>
    run.text.split('\n').map((text, index) => runOf({ ...run, text }, index > 0)),
  )
}

function runOf(run: Run, lineBreak: boolean) {
  return new TextRun({
    text: run.text,
    bold: run.bold,
    italics: run.italic,
    break: lineBreak ? 1 : undefined,
  })
}

function paragraphOf(block: Block): Paragraph {
  const children = childrenOf(block.runs)

  if (block.kind === 'subheading') {
    return new Paragraph({ heading: HeadingLevel.HEADING_2, children })
  }

  if (block.kind === 'bullet') {
    return new Paragraph({ numbering: { reference: BULLETS, level: block.level }, children })
  }

  if (block.kind === 'numbered') {
    return new Paragraph({
      numbering: { reference: NUMBERS, level: block.level, instance: block.list },
      children,
    })
  }

  return new Paragraph({ children })
}

function listLevels(
  format: (typeof LevelFormat)[keyof typeof LevelFormat],
  text: (level: number) => string,
) {
  return Array.from({ length: LIST_DEPTH }, (_, level) => ({
    level,
    format,
    text: text(level),
    style: {
      paragraph: { indent: { left: LIST_INDENT.left * (level + 1), hanging: LIST_INDENT.hanging } },
    },
  }))
}

/** A Word document with the title in Title style, subheadings in Heading 2, and body text in Normal. */
export function toDocx(title: string, markdown: string): Document {
  const titleBlock = title.trim()
    ? [new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(title.trim())] })]
    : []

  return new Document({
    title: title.trim() || undefined,
    styles: {
      /* The editor's type scale in points (1px = 0.75pt): Normal 16px, Subheading 22px, Title 40px. */
      default: {
        document: {
          run: { size: 24 },
          paragraph: { spacing: { after: 180, line: 408 } },
        },
      },
      paragraphStyles: [
        {
          id: 'Title',
          name: 'Title',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: { size: 60, bold: true },
          paragraph: { spacing: { after: 480, line: 288 } },
        },
        {
          id: 'Heading2',
          name: 'Heading 2',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: { size: 33, bold: true },
          paragraph: { spacing: { before: 480, after: 120, line: 324 } },
        },
      ],
    },
    numbering: {
      config: [
        {
          reference: BULLETS,
          levels: listLevels(LevelFormat.BULLET, () => '•'),
        },
        {
          reference: NUMBERS,
          levels: listLevels(LevelFormat.DECIMAL, (level) => `%${level + 1}.`),
        },
      ],
    },
    sections: [{ children: [...titleBlock, ...blocksOf(markdown).map(paragraphOf)] }],
  })
}
