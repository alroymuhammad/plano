import { subheadingMarkdown } from '@plano/shared'
import type { Editor, JSONContent } from '@tiptap/react'
import { Fragment, Node as ProseMirrorNode } from '@tiptap/pm/model'

const SUBHEADING_LEVEL = 2
const INLINE_CODE = /`([^`\n]+)`/g
const FENCE_LINE = /^\s*(```|~~~)/
const TABLE_ROW = /^\s*\|(.*)\|\s*$/
const TABLE_RULE = /^\s*\|[\s|:-]*-[\s|:-]*\|\s*$/

/**
 * Inline code has no style in an Analysis Document (decision 0021), and the schema has no code mark,
 * so the parser would drop its text. Its text stays as plain text, with `*` and `_` escaped.
 */
function plainInlineCode(markdown: string): string {
  return markdown.replace(INLINE_CODE, (_match, code: string) => code.replace(/[*_]/g, '\\$&'))
}

/**
 * Fenced code and tables have no node in the schema, so the parser would drop them. Each code line
 * and each table row becomes a paragraph of its text, and the fence and the table rule are removed.
 */
function plainBlocks(markdown: string): string {
  const lines: string[] = []
  let inFence = false

  for (const line of markdown.split('\n')) {
    if (FENCE_LINE.test(line)) {
      inFence = !inFence

      continue
    }

    if (inFence) {
      lines.push(line.trim(), '')

      continue
    }

    if (TABLE_RULE.test(line)) {
      continue
    }

    if (TABLE_ROW.test(line)) {
      const cells = line
        .trim()
        .slice(1, -1)
        .split('|')
        .map((cell) => cell.trim())
        .filter(Boolean)

      lines.push(cells.join(' '), '')

      continue
    }

    lines.push(line)
  }

  return lines.join('\n')
}

export function subheadingsOnly(node: JSONContent): JSONContent {
  const next =
    node.type === 'heading' ? { ...node, attrs: { ...node.attrs, level: SUBHEADING_LEVEL } } : node

  if (!next.content) {
    return next
  }

  return { ...next, content: next.content.map(subheadingsOnly) }
}

/** The editor's Markdown, without the blank lines the serializer adds at the end. */
export function markdownOf(editor: Editor): string {
  return editor.getMarkdown().trimEnd()
}

/** The editor's document for a Markdown string, with every heading as a Subheading. The Markdown parser drops headings the schema doesn't allow, so the headings are rewritten to level 2 first. */
export function documentFromMarkdown(editor: Editor, markdown: string): ProseMirrorNode {
  const json = editor.storage.markdown.manager.parse(
    subheadingMarkdown(plainInlineCode(plainBlocks(markdown))),
  )
  const doc = ProseMirrorNode.fromJSON(editor.schema, subheadingsOnly(json))

  if (doc.childCount > 0) {
    return doc
  }

  return editor.schema.topNodeType.createAndFill() ?? doc
}

/**
 * Empty paragraphs after the first block are the Enter presses at the end of the document. Markdown
 * drops them, so they are kept after the new content, and the change never reaches the cursor's paragraph.
 */
function trailingEmptyBlocks(doc: ProseMirrorNode): ProseMirrorNode[] {
  const blocks = doc.content.content
  let index = blocks.length

  while (
    index > 1 &&
    blocks[index - 1].type.name === 'paragraph' &&
    blocks[index - 1].content.size === 0
  ) {
    index -= 1
  }

  return blocks.slice(index)
}

/**
 * Replaces only the part of the document that differs from `next`. Unchanged text keeps its
 * selection, and the change stays out of undo history, so the Analyst's own undo still works.
 */
export function replaceChangedBlocks(editor: Editor, next: ProseMirrorNode) {
  const current = editor.state.doc
  const target = next.copy(next.content.append(Fragment.from(trailingEmptyBlocks(current))))
  const start = current.content.findDiffStart(target.content)

  if (start === null) {
    return false
  }

  const end = current.content.findDiffEnd(target.content)

  if (!end) {
    return false
  }

  let endInCurrent = end.a
  let endInTarget = end.b
  const overlap = start - Math.min(endInCurrent, endInTarget)

  if (overlap > 0) {
    endInCurrent += overlap
    endInTarget += overlap
  }

  const transaction = editor.state.tr
    .replace(start, endInCurrent, target.slice(start, endInTarget))
    .setMeta('addToHistory', false)
    .setMeta('preventUpdate', true)

  editor.view.dispatch(transaction)

  return true
}

/** Words in the Markdown text, without heading, list and emphasis symbols. */
export function countWords(markdown: string): number {
  const text = markdown
    .replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|\d+\.\s+)/gm, '')
    .replace(/\*\*|__|\*|_/g, '')
    .trim()

  if (!text) {
    return 0
  }

  return text.split(/\s+/).length
}
