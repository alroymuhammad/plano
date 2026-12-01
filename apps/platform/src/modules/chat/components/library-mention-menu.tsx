import { Library } from 'lucide-react'
import type { MentionableDocument } from '../types'

export type MentionTrigger = { start: number; end: number; query: string }

const STATUS_LABELS = {
  ingesting: 'Ingesting…',
  failed: 'Failed',
  delete_failed: 'Delete failed',
} as const

const MAX_MENTION_QUERY_LENGTH = 60

export function findMentionTrigger(text: string, caret: number): MentionTrigger | null {
  const match = /(^|\s)@([^@\n]*)$/.exec(text.slice(0, caret))

  if (!match || match[2].length > MAX_MENTION_QUERY_LENGTH) {
    return null
  }

  return { start: caret - match[2].length - 1, end: caret, query: match[2] }
}

export function filterMentionOptions(
  documents: MentionableDocument[],
  mentionedIds: string[],
  query: string,
) {
  const needle = query.trim().toLowerCase()

  return documents.filter(
    (document) =>
      !mentionedIds.includes(document.id) && document.title.toLowerCase().includes(needle),
  )
}

export function optionId(documentId: string) {
  return `library-mention-${documentId}`
}

export function LibraryMentionMenu({
  listboxId,
  options,
  totalDocuments,
  activeId,
  onActivate,
  onSelect,
}: {
  listboxId: string
  options: MentionableDocument[]
  totalDocuments: number
  activeId: string | null
  onActivate: (id: string) => void
  onSelect: (document: MentionableDocument) => void
}) {
  const emptyMessage =
    totalDocuments === 0 ? 'No Library Documents yet' : 'No matching Library Documents'

  return (
    <div
      className="absolute inset-x-0 bottom-full z-20 mb-1.5 overflow-hidden rounded-lg border border-[#D6E0EA] bg-white shadow-lg"
      onMouseDown={(event) => event.preventDefault()}
    >
      <p className="flex items-center gap-1.5 border-b border-[#E6EDF4] px-2.5 py-1.5 text-[11px] font-medium text-[#5E7287]">
        <Library className="size-3" />
        Library Documents
      </p>
      {options.length === 0 ? (
        <p className="px-2.5 py-3 text-xs text-[#5E7287]">{emptyMessage}</p>
      ) : (
        <ul id={listboxId} role="listbox" className="max-h-52 overflow-y-auto p-1">
          {options.map((document) => {
            const ready = document.ingestStatus === 'ready'
            const active = document.id === activeId

            return (
              <li
                key={document.id}
                id={optionId(document.id)}
                role="option"
                aria-selected={active}
                aria-disabled={!ready}
                onMouseEnter={() => ready && onActivate(document.id)}
                onClick={() => ready && onSelect(document)}
                className={`flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs ${
                  ready ? 'cursor-pointer text-[#1E3145]' : 'cursor-not-allowed text-[#8A9BAE]'
                } ${active ? 'bg-[#EFF4F8]' : ''}`}
              >
                <span className="truncate">{document.title}</span>
                {document.ingestStatus !== 'ready' && (
                  <span className="shrink-0 text-[11px]">
                    {STATUS_LABELS[document.ingestStatus]}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
