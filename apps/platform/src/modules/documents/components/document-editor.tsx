import { Button } from '@plano/ui/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@plano/ui/components/dropdown-menu'
import { Input } from '@plano/ui/components/input'
import { Separator } from '@plano/ui/components/separator'
import { Toggle } from '@plano/ui/components/toggle'
import type { Editor } from '@tiptap/react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { Packer } from 'docx'
import { Download, Loader2Icon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { documentExtensions } from '../document-extensions'
import {
  countWords,
  documentFromMarkdown,
  markdownOf,
  replaceChangedBlocks,
} from '../document-markdown'
import { safeFileName, toDocx, toMarkdownFile } from '../document-export'

const PLACEHOLDER =
  'Start writing your case overview, applicable RTRW/RDTR regulations, and compliance findings…'

export function DocumentEditor({
  title,
  content,
  hint,
  onTitleChange,
  onContentChange,
  onTitleCommit,
  onEditor,
}: {
  title: string
  content: string
  hint: string
  onTitleChange: (value: string) => void
  onContentChange: (value: string) => void
  onTitleCommit: () => void
  onEditor?: (editor: Editor | null) => void
}) {
  const words = countWords(content)
  const onContentChangeRef = useRef(onContentChange)
  const loadedRef = useRef(false)
  const editor = useEditor({
    extensions: documentExtensions,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        'aria-label': 'Document content',
        class:
          'min-h-[360px] flex-1 whitespace-pre-wrap text-sm leading-relaxed text-[#0F1E2E] outline-none print:text-black [&_h2]:mb-2 [&_h2]:mt-6 [&_h2]:text-base [&_h2]:font-semibold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-6',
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
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-8 py-10 print:max-w-none print:p-0">
        <div className="flex items-center justify-between gap-3 print:hidden">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#1B3B5C]">Document</p>
          <DocumentExport title={title} markdown={content} />
        </div>

        <Input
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
          className="mt-2 h-auto border-0 bg-transparent px-0 py-1 text-2xl font-semibold tracking-tight text-[#0F1E2E] shadow-none placeholder:text-[#8A9BAE] focus-visible:ring-0 print:text-black"
        />

        <Separator className="my-5 bg-[#E6EDF4] print:hidden" />

        {editor && <DocumentToolbar editor={editor} />}

        <div className="relative flex min-h-[360px] flex-1 flex-col print:min-h-0">
          {!content.trim() && (
            <p className="pointer-events-none absolute inset-x-0 top-0 text-sm leading-relaxed text-[#8A9BAE] print:hidden">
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

type ExportSource = { title: string; markdown: string }

type ExportFormat = {
  label: string
  /** Builds the file from the current content and downloads it. A print-based format (PDF) can run its own flow here. */
  save: (source: ExportSource) => Promise<void>
}

type ExportState = { kind: 'idle' } | { kind: 'exporting' } | { kind: 'failed' }

function downloadFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

const EXPORT_FORMATS: ExportFormat[] = [
  {
    label: 'Word (.docx)',
    save: async ({ title, markdown }) => {
      const blob = await Packer.toBlob(toDocx(title, markdown))

      downloadFile(blob, `${safeFileName(title)}.docx`)
    },
  },
  {
    label: 'Markdown (.md)',
    save: async ({ title, markdown }) => {
      const blob = new Blob([toMarkdownFile(title, markdown)], { type: 'text/markdown' })

      downloadFile(blob, `${safeFileName(title)}.md`)
    },
  },
  {
    label: 'PDF (.pdf)',
    save: async ({ title }) => {
      const pageTitle = document.title

      document.title = safeFileName(title)

      try {
        window.print()
      } finally {
        document.title = pageTitle
      }
    },
  },
]

export function DocumentExport({ title, markdown }: ExportSource) {
  const [state, setState] = useState<ExportState>({ kind: 'idle' })
  const exporting = state.kind === 'exporting'

  async function exportAs(format: ExportFormat) {
    if (exporting) {
      return
    }

    setState({ kind: 'exporting' })

    try {
      await format.save({ title, markdown })
      setState({ kind: 'idle' })
    } catch {
      setState({ kind: 'failed' })
    }
  }

  return (
    <div className="flex items-center gap-2">
      {state.kind === 'failed' && (
        <p role="alert" className="text-xs text-[#B42318]">
          Couldn’t export. Try again.
        </p>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            aria-busy={exporting}
            className="h-8 gap-1.5 border-[#CBD6E2] bg-white px-2.5 text-xs font-medium text-[#1B3B5C] shadow-none hover:bg-[#EFF4F8] hover:text-[#142D47]"
          >
            {exporting ? (
              <Loader2Icon className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-3.5" />
            )}
            <span>{exporting ? 'Exporting…' : 'Export'}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44 border-[#D6E0EA] bg-white">
          {EXPORT_FORMATS.map((format) => (
            <DropdownMenuItem
              key={format.label}
              onSelect={() => void exportAs(format)}
              className="cursor-pointer text-[#1E3145] focus:bg-[#EFF4F8] focus:text-[#0F1E2E]"
            >
              {format.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

type Chain = ReturnType<Editor['chain']>

/** Focuses the editor synchronously, so typing continues straight after a toolbar click. */
function runCommand(editor: Editor, command: (chain: Chain) => Chain) {
  editor.view.focus()
  command(editor.chain()).run()
}

function DocumentToolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      subheading: editor.isActive('heading', { level: 2 }),
      body: !editor.isActive('heading'),
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      canBold: editor.can().toggleBold(),
      canItalic: editor.can().toggleItalic(),
      canBulletList: editor.can().toggleBulletList(),
      canOrderedList: editor.can().toggleOrderedList(),
    }),
  })

  return (
    <div
      role="toolbar"
      aria-label="Document formatting"
      className="flex items-center gap-1 pb-3 print:hidden"
    >
      <Toggle
        aria-label="Subheading"
        pressed={state.subheading}
        onClick={() => runCommand(editor, (chain) => chain.setHeading({ level: 2 }))}
        className="h-8 px-2 text-xs"
      >
        Subheading
      </Toggle>
      <Toggle
        aria-label="Body"
        pressed={state.body}
        onClick={() => runCommand(editor, (chain) => chain.setParagraph())}
        className="h-8 px-2 text-xs"
      >
        Body
      </Toggle>
      <Separator orientation="vertical" className="mx-1 h-5 bg-[#D6E0EA]" />
      <Toggle
        aria-label="Bold"
        pressed={state.bold}
        disabled={!state.canBold}
        onClick={() => runCommand(editor, (chain) => chain.toggleBold())}
        className="size-8 font-bold"
      >
        B
      </Toggle>
      <Toggle
        aria-label="Italic"
        pressed={state.italic}
        disabled={!state.canItalic}
        onClick={() => runCommand(editor, (chain) => chain.toggleItalic())}
        className="size-8 italic"
      >
        I
      </Toggle>
      <Separator orientation="vertical" className="mx-1 h-5 bg-[#D6E0EA]" />
      <Toggle
        aria-label="Bullet list"
        pressed={state.bulletList}
        disabled={!state.canBulletList}
        onClick={() => runCommand(editor, (chain) => chain.toggleBulletList())}
        className="size-8"
      >
        •
      </Toggle>
      <Toggle
        aria-label="Numbered list"
        pressed={state.orderedList}
        disabled={!state.canOrderedList}
        onClick={() => runCommand(editor, (chain) => chain.toggleOrderedList())}
        className="size-8"
      >
        1.
      </Toggle>
    </div>
  )
}
