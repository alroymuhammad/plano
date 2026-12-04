import type { Editor } from '@tiptap/react'
import { EditorContent, useEditor } from '@tiptap/react'
import { useEffect, useLayoutEffect, useRef } from 'react'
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
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const contentFocusRef = useRef(false)
  const editor = useEditor({
    extensions: documentExtensions,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        'aria-label': 'Document content',
        class:
          'min-h-[360px] min-w-0 flex-1 whitespace-pre-wrap wrap-anywhere font-normal text-[16px] leading-[1.75] tracking-normal text-[#0F1E2E] outline-none print:text-black [&>:first-child]:mt-0 [&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:text-[22px] [&_h2]:font-semibold [&_h2]:leading-[1.3] [&_h2]:tracking-[-0.01em] [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-3 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-6',
      },
    },
    onUpdate: ({ editor }) => {
      onContentChangeRef.current(markdownOf(editor))
    },
  })

  useLayoutEffect(() => {
    const field = titleRef.current

    if (!field) {
      return
    }

    field.style.height = 'auto'
    field.style.height = `${field.scrollHeight}px`
  }, [title])

  useEffect(() => {
    onContentChangeRef.current = onContentChange
  }, [onContentChange])

  useEffect(() => {
    onEditor?.(editor)
  }, [editor, onEditor])

  useEffect(() => {
    if (editor && contentFocusRef.current) {
      contentFocusRef.current = false
      editor.commands.focus('start')
    }
  }, [editor])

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
    <div className="flex min-h-[calc(100dvh-3rem)] min-w-0 flex-col bg-white @min-[858px]/main:bg-[#F3F5F8] @min-[858px]/main:pt-10 print:min-h-0 print:bg-white print:pt-0">
      <div className="flex w-full min-w-0 flex-1 flex-col bg-white px-6 py-6 @min-[858px]/main:mx-auto @min-[858px]/main:max-w-[794px] @min-[858px]/main:min-h-[1123px] @min-[858px]/main:flex-none @min-[858px]/main:rounded-[2px] @min-[858px]/main:px-[76px] @min-[858px]/main:py-[76px] @min-[858px]/main:shadow-[0_1px_2px_rgba(15,30,46,0.04),0_8px_24px_rgba(15,30,46,0.06)] @min-[858px]/main:ring-1 @min-[858px]/main:ring-[#E3E9EF] print:max-w-none print:min-h-0 print:p-0 print:shadow-none print:ring-0">
        <textarea
          ref={titleRef}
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

              if (editor) {
                editor.commands.focus('start')
              } else {
                contentFocusRef.current = true
              }
            }
          }}
          rows={1}
          placeholder="Untitled"
          aria-label="Document title"
          maxLength={200}
          className="mb-8 block w-full field-sizing-content resize-none overflow-hidden bg-transparent text-[40px] leading-[1.15] font-semibold tracking-[-0.025em] text-[#0F1E2E] outline-none placeholder:text-[#5E7287] print:hidden print:text-black"
        />
        <p className="hidden mb-8 break-words text-[40px] leading-[1.15] font-semibold tracking-[-0.025em] text-[#0F1E2E] print:block print:text-black">
          {title || 'Untitled'}
        </p>

        <div className="relative flex min-h-[360px] min-w-0 flex-1 flex-col print:min-h-0">
          {!content.trim() && (
            <p className="pointer-events-none absolute inset-x-0 top-0 text-[16px] leading-[1.75] text-[#5E7287] print:hidden">
              {PLACEHOLDER}
            </p>
          )}
          <EditorContent editor={editor} className="flex min-w-0 flex-1 flex-col" />
        </div>
      </div>

      <footer className="flex w-full shrink-0 items-center justify-between px-6 pt-4 pb-6 text-xs text-[#5E7287] @min-[858px]/main:mx-auto @min-[858px]/main:max-w-[794px] @min-[858px]/main:px-1 @min-[858px]/main:pb-24 print:hidden">
        <span>{hint}</span>
        <span className="tabular-nums">
          {words === 1 ? '1 word' : `${words.toLocaleString()} words`}
        </span>
      </footer>
    </div>
  )
}
