import { subheadingMarkdown } from '@plano/shared'
import type { Editor, JSONContent } from '@tiptap/react'
import { Node as ProseMirrorNode } from '@tiptap/pm/model'

const SUBHEADING_LEVEL = 2
const INLINE_CODE = /`([^`\n]+)`/g

/**
 * Inline code has no style in an Analysis Document (decision 0021), and the schema has no code mark,
 * so the parser would drop its text. Its text stays as plain text, with `*` and `_` escaped.
 */
function plainInlineCode(markdown: string): string {
  return markdown.replace(INLINE_CODE, (_match, code: string) => code.replace(/[*_]/g, '\\$&'))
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
  const json = editor.storage.markdown.manager.parse(subheadingMarkdown(plainInlineCode(markdown)))
  const doc = ProseMirrorNode.fromJSON(editor.schema, subheadingsOnly(json))

  if (doc.childCount > 0) {
    return doc
  }

  return editor.schema.topNodeType.createAndFill() ?? doc
}

/**
 * Replaces only the part of the document that differs from `next`. Unchanged text keeps its
 * selection, and the change stays out of undo history, so the Analyst's own undo still works.
 */
export function replaceChangedBlocks(editor: Editor, next: ProseMirrorNode) {
  const current = editor.state.doc
  const start = current.content.findDiffStart(next.content)

  if (start === null) {
    return false
  }

  const end = current.content.findDiffEnd(next.content)

  if (!end) {
    return false
  }

  let endInCurrent = end.a
  let endInNext = end.b
  const overlap = start - Math.min(endInCurrent, endInNext)

  if (overlap > 0) {
    endInCurrent += overlap
    endInNext += overlap
  }

  const transaction = editor.state.tr
    .replace(start, endInCurrent, next.slice(start, endInNext))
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
