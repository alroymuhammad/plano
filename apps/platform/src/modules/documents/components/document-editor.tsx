import { Input } from '@plano/ui/components/input'
import type { Editor } from '@tiptap/react'
import { EditorContent, useEditor } from '@tiptap/react'
import { useEffect, useRef } from 'react'
import { documentExtensions } from '../document-extensions'
import {
  countWords,
  documentFromMarkdown,
  markdownOf,
  replaceChangedBlocks,
} from '../document-markdown'

const PLACEHOLDER =
  'Start writing your case overview, applicable RTRW/RDTR regulations, and compliance findings…'

export function DocumentEditor({
  title,
  content,
  hint,
  onTitleChange,
  onContentChange,
  onTitleCommit,
  onTitleFocusChange,
  onEditor,
}: {
  title: string
  content: string
  hint: string
  onTitleChange: (value: string) => void
  onContentChange: (value: string) => void
  onTitleCommit: () => void
  onTitleFocusChange: (focused: boolean) => void
  onEditor?: (editor: Editor | null) => void
}) {
  const words = countWords(content)
  const onContentChangeRef = useRef(onContentChange)
  const leaveRef = useRef({ onEditor, onTitleFocusChange })
  const loadedRef = useRef(false)
  const editor = useEditor({
    extensions: documentExtensions,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        'aria-label': 'Document content',
        class:
          'min-h-[360px] flex-1 whitespace-pre-wrap font-normal text-[16px] leading-[1.7] tracking-normal text-[#0F1E2E] outline-none print:text-black [&>:first-child]:mt-0 [&_h2]:mb-2 [&_h2]:mt-8 [&_h2]:text-[20px] [&_h2]:font-semibold [&_h2]:leading-[1.35] [&_h2]:tracking-[-0.01em] [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-3 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-6',
      },
    },
    onUpdate: ({ editor }) => {
      onContentChangeRef.current(markdownOf(editor))
    },
  })

  useEffect(() => {
    onContentChangeRef.current = onContentChange
  }, [onContentChange])

  useEffect(() => {
    onEditor?.(editor)
  }, [editor, onEditor])

  useEffect(() => {
    leaveRef.current = { onEditor, onTitleFocusChange }
  }, [onEditor, onTitleFocusChange])

  /* Leaving the page clears what the top bar was showing for it. */
  useEffect(
    () => () => {
      leaveRef.current.onEditor?.(null)
      leaveRef.current.onTitleFocusChange(false)
    },
    [],
  )

  useEffect(() => {
    if (!editor) {
      return
    }

    const firstLoad = !loadedRef.current

    loadedRef.current = true

    if (content === markdownOf(editor)) {
      return
    }

    if (!replaceChangedBlocks(editor, documentFromMarkdown(editor, content))) {
      return
    }

    if (!firstLoad && markdownOf(editor) !== content) {
      onContentChangeRef.current(markdownOf(editor))
    }
  }, [editor, content])

  return (
    <div className="flex min-h-[calc(100dvh-3rem)] flex-col print:min-h-0">
      <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col px-8 pt-16 pb-32 print:max-w-none print:p-0">
        <Input
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          onFocus={() => onTitleFocusChange(true)}
          onBlur={() => {
            onTitleFocusChange(false)
            onTitleCommit()
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              onTitleCommit()
            }
          }}
          placeholder="Untitled"
          aria-label="Document title"
          maxLength={200}
          className="mb-8 h-auto border-0 bg-transparent px-0 py-0 text-[30px] leading-[1.2] font-semibold tracking-[-0.02em] text-[#0F1E2E] shadow-none placeholder:text-[#8A9BAE] focus-visible:ring-0 print:text-black"
        />

        <div className="relative flex min-h-[360px] flex-1 flex-col print:min-h-0">
          {!content.trim() && (
            <p className="pointer-events-none absolute inset-x-0 top-0 text-[16px] leading-[1.7] text-[#8A9BAE] print:hidden">
              {PLACEHOLDER}
            </p>
          )}
          <EditorContent editor={editor} className="flex flex-1 flex-col" />
        </div>
      </div>

      <footer className="flex h-10 shrink-0 items-center justify-between border-t border-[#E6EDF4] px-6 text-xs text-[#5E7287] print:hidden">
        <span>{hint}</span>
        <span>{words === 1 ? '1 word' : `${words} words`}</span>
      </footer>
    </div>
  )
}
