import { Input } from '@plano/ui/components/input'
import { Separator } from '@plano/ui/components/separator'
import { Textarea } from '@plano/ui/components/textarea'
import { useLayoutEffect, useRef } from 'react'

type FieldFocus = {
  field: 'title' | 'content'
  start: number | null
  end: number | null
}

let carriedFocus: FieldFocus | null = null

function countWords(text: string): number {
  const trimmed = text.trim()

  if (!trimmed) {
    return 0
  }

  return trimmed.split(/\s+/).length
}

export function DocumentEditor({
  title,
  content,
  hint,
  onTitleChange,
  onContentChange,
  onTitleCommit,
  continueFocus = false,
}: {
  title: string
  content: string
  hint: string
  onTitleChange: (value: string) => void
  onContentChange: (value: string) => void
  onTitleCommit: () => void
  continueFocus?: boolean
}) {
  const words = countWords(content)
  const titleRef = useRef<HTMLInputElement>(null)
  const contentRef = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const titleField = titleRef.current
    const contentField = contentRef.current

    if (continueFocus && carriedFocus) {
      const field = carriedFocus.field === 'title' ? titleField : contentField
      field?.focus()
      field?.setSelectionRange(carriedFocus.start, carriedFocus.end)
    }

    return () => {
      carriedFocus = null

      for (const [field, element] of [
        ['title', titleField],
        ['content', contentField],
      ] as const) {
        if (element && element === document.activeElement) {
          carriedFocus = { field, start: element.selectionStart, end: element.selectionEnd }
        }
      }
    }
  }, [continueFocus])

  return (
    <div className="flex min-h-[calc(100dvh-3rem)] flex-col">
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-8 py-10">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#1B3B5C]">Document</p>

        <Input
          ref={titleRef}
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          onBlur={onTitleCommit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              onTitleCommit()
            }
          }}
          placeholder="Untitled"
          aria-label="Document title"
          maxLength={200}
          className="mt-2 h-auto border-0 bg-transparent px-0 py-1 text-2xl font-semibold tracking-tight text-[#0F1E2E] shadow-none placeholder:text-[#8A9BAE] focus-visible:ring-0"
        />

        <Separator className="my-5 bg-[#E6EDF4]" />

        <Textarea
          ref={contentRef}
          value={content}
          onChange={(event) => onContentChange(event.target.value)}
          placeholder="Start writing your case overview, applicable RTRW/RDTR regulations, and compliance findings…"
          aria-label="Document content"
          className="min-h-[360px] flex-1 resize-none border-0 bg-transparent px-0 py-0 text-sm leading-relaxed text-[#0F1E2E] shadow-none placeholder:text-[#8A9BAE] focus-visible:ring-0"
        />
      </div>

      <footer className="flex h-10 shrink-0 items-center justify-between border-t border-[#E6EDF4] px-6 text-xs text-[#5E7287]">
        <span>{hint}</span>
        <span>{words === 1 ? '1 word' : `${words} words`}</span>
      </footer>
    </div>
  )
}
