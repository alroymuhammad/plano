import { Button } from '@plano/ui/components/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@plano/ui/components/collapsible'
import { BookOpen, ChevronDown, ExternalLink, Globe, Library } from 'lucide-react'
import { useState } from 'react'
import type { ChatSource, LibraryChatSource, WebChatSource } from '../types'

function hostnameOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function formatPageSpan(pageStart: number, pageEnd: number) {
  if (pageStart === pageEnd) {
    return `p. ${pageStart}`
  }

  return `pp. ${pageStart}–${pageEnd}`
}

function LibraryCitationItem({ source }: { source: LibraryChatSource }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <li className="min-w-0 rounded-md border border-[#E6EDF4] bg-[#F8FAFC] p-2">
      <div className="flex items-start justify-between gap-1.5">
        <span className="flex min-w-0 items-start gap-1.5 text-xs font-medium leading-snug text-[#1B3B5C]">
          {source.ref === undefined ? (
            <BookOpen className="mt-0.5 size-3 shrink-0 text-[#5E7287]" />
          ) : (
            <span className="shrink-0 tabular-nums text-[#5E7287]">[{source.ref}]</span>
          )}
          <span className="min-w-0 break-words">{source.documentTitle}</span>
        </span>
        <span className="shrink-0 rounded bg-[#E8F0F8] px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-[#1B3B5C]">
          {formatPageSpan(source.pageStart, source.pageEnd)}
        </span>
      </div>
      {source.heading && (
        <p className="mt-0.5 truncate text-[11px] text-[#6B7E93]" title={source.heading}>
          {source.heading}
        </p>
      )}
      <blockquote
        className={
          expanded
            ? 'mt-1.5 border-l-2 border-[#CBD6E2] pl-2 text-[11px] leading-relaxed whitespace-pre-wrap break-words text-[#465A70]'
            : 'mt-1.5 line-clamp-2 border-l-2 border-[#CBD6E2] pl-2 text-[11px] leading-relaxed break-words text-[#465A70]'
        }
      >
        {source.quote}
      </blockquote>
      <Button
        type="button"
        variant="link"
        size="xs"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="mt-1 h-auto p-0 text-[11px] font-medium text-[#1B3B5C]"
      >
        {expanded ? 'Hide quote' : 'Show quote'}
      </Button>
    </li>
  )
}

function WebSourceItem({ source }: { source: WebChatSource }) {
  return (
    <li className="min-w-0">
      <a
        href={source.url}
        target="_blank"
        rel="noopener noreferrer"
        className="group/link flex flex-col gap-0.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-[#1B3B5C]/25"
      >
        <span className="flex items-start justify-between gap-1.5 text-xs font-medium leading-snug text-[#1B3B5C] group-hover/link:underline">
          <span className="min-w-0 break-words">{source.title}</span>
          <ExternalLink className="mt-0.5 size-3 shrink-0 text-[#5E7287]" />
        </span>
        <span className="truncate text-[11px] text-[#6B7E93]">{hostnameOf(source.url)}</span>
      </a>
      {source.snippet && (
        <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[#54677B]">
          {source.snippet}
        </p>
      )}
    </li>
  )
}

export function ChatSourcesCard({ sources }: { sources: ChatSource[] }) {
  const librarySources = sources.filter(
    (source): source is LibraryChatSource => source.kind === 'library',
  )
  const webSources = sources.filter((source): source is WebChatSource => source.kind !== 'library')
  const hasBoth = librarySources.length > 0 && webSources.length > 0

  return (
    <Collapsible className="mt-2.5 rounded-lg border border-[#D6E0EA] bg-white">
      <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#1E3145] outline-none transition-colors hover:bg-[#F3F7FA] focus-visible:ring-2 focus-visible:ring-[#1B3B5C]/25">
        <span className="flex items-center gap-1.5">
          {librarySources.length > 0 ? (
            <Library className="size-3.5 text-[#5E7287]" />
          ) : (
            <Globe className="size-3.5 text-[#5E7287]" />
          )}
          Sources ({sources.length})
        </span>
        <ChevronDown className="size-3.5 text-[#5E7287] transition-transform duration-150 group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t border-[#E6EDF4] px-2.5 py-2">
        <div className="flex flex-col gap-2.5">
          {librarySources.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {hasBoth && (
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7E93]">
                  Library
                </span>
              )}
              <ul className="flex flex-col gap-2">
                {librarySources.map((source, index) => (
                  <LibraryCitationItem
                    key={`${source.documentId}:${source.pageStart}:${source.pageEnd}:${index}`}
                    source={source}
                  />
                ))}
              </ul>
            </div>
          )}
          {webSources.length > 0 && (
            <div
              className={
                hasBoth
                  ? 'flex flex-col gap-1.5 border-t border-[#E6EDF4] pt-2'
                  : 'flex flex-col gap-1.5'
              }
            >
              {hasBoth && (
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7E93]">
                  Web
                </span>
              )}
              <ul className="flex flex-col gap-2">
                {webSources.map((source) => (
                  <WebSourceItem key={source.url} source={source} />
                ))}
              </ul>
            </div>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
