import { Button } from '@plano/ui/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@plano/ui/components/dropdown-menu'
import { Packer } from 'docx'
import { Download, Loader2Icon } from 'lucide-react'
import { useState } from 'react'
import { safeFileName, toDocx, toMarkdownFile } from '../document-export'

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
    save: async () => {
      window.print()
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
