import { Extension } from '@tiptap/react'
import { Markdown } from '@tiptap/markdown'
import StarterKit from '@tiptap/starter-kit'
import { Slice } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'
import { documentFromMarkdown } from './document-markdown'

/** Pasted text is read as Markdown, and pasted HTML headings of any level become Subheadings. */
const pasteAsSubheadings = Extension.create({
  name: 'pasteAsSubheadings',

  addProseMirrorPlugins() {
    const editor = this.editor

    return [
      new Plugin({
        props: {
          transformPastedHTML: (html) => html.replace(/<(\/?)h[1-6]\b/gi, '<$1h2'),
          clipboardTextParser: (text) => {
            const fragment = documentFromMarkdown(editor, text).content

            if (fragment.childCount === 1 && fragment.firstChild?.type.name === 'paragraph') {
              return Slice.maxOpen(fragment)
            }

            return new Slice(fragment, 0, 0)
          },
        },
      }),
    ]
  },
})

export const documentExtensions = [
  StarterKit.configure({
    heading: { levels: [2] },
    blockquote: false,
    code: false,
    codeBlock: false,
    hardBreak: false,
    horizontalRule: false,
    link: false,
    strike: false,
    underline: false,
  }),
  Markdown,
  pasteAsSubheadings,
]
