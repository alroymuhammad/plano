import { isSafeExternalUrl, type LibraryChatSource, type WebChatSource } from '@plano/shared'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@plano/ui/components/popover'
import { Globe } from 'lucide-react'
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { citationLabel, formatPageSpan, hostnameOf } from '../citations'

const OPEN_DELAY_MS = 200
const CLOSE_DELAY_MS = 150

type OpenPopover = { key: string; pinned: boolean; instant: boolean }

type CitationPopoverGroupValue = {
  open: OpenPopover | null
  hoverEnter: (key: string) => void
  hoverLeave: (key: string) => void
  press: (key: string, keyboard: boolean) => void
  focusOpen: (key: string) => void
  dismiss: () => void
}

const CitationPopoverContext = createContext<CitationPopoverGroupValue | null>(null)

function useCitationPopoverGroup() {
  const group = useContext(CitationPopoverContext)

  if (!group) {
    throw new Error('CitationChip must render inside CitationPopoverGroup')
  }

  return group
}

/**
 * One group per AI Chat message: at most one popover is open, and hovering a second chip while
 * one is open switches to it at once, without the delay.
 */
export function CitationPopoverGroup({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<OpenPopover | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  function cancel() {
    clearTimeout(timer.current)
  }

  function later(ms: number, next: OpenPopover | null) {
    cancel()
    timer.current = setTimeout(() => setOpen(next), ms)
  }

  function hoverEnter(key: string) {
    cancel()

    if (open?.key === key || open?.pinned) {
      return
    }

    if (open) {
      setOpen({ key, pinned: false, instant: true })
      return
    }

    later(OPEN_DELAY_MS, { key, pinned: false, instant: false })
  }

  function hoverLeave(key: string) {
    cancel()

    if (open?.key === key && !open.pinned) {
      later(CLOSE_DELAY_MS, null)
    }
  }

  function press(key: string, keyboard: boolean) {
    cancel()

    if (open?.key === key && open.pinned) {
      setOpen(null)
      return
    }

    setOpen({ key, pinned: true, instant: keyboard })
  }

  function focusOpen(key: string) {
    cancel()

    if (open?.key === key || open?.pinned) {
      return
    }

    setOpen({ key, pinned: false, instant: true })
  }

  function dismiss() {
    cancel()
    setOpen(null)
  }

  return (
    <CitationPopoverContext.Provider
      value={{ open, hoverEnter, hoverLeave, press, focusOpen, dismiss }}
    >
      {children}
    </CitationPopoverContext.Provider>
  )
}

export function CitationChip({ sources }: { sources: LibraryChatSource[] }) {
  const id = useId()

  if (sources.length === 1) {
    return <CitationItem id={`${id}-0`} source={sources[0]} label={citationLabel(sources[0])} />
  }

  return (
    <span role="group" aria-label="Citations" className="inline-flex items-baseline gap-1">
      {sources.map((source, index) => (
        <CitationItem key={index} id={`${id}-${index}`} source={source} label={`❝ ${index + 1}`} />
      ))}
    </span>
  )
}

function CitationItem({
  id,
  source,
  label,
}: {
  id: string
  source: LibraryChatSource
  label: string
}) {
  const group = useCitationPopoverGroup()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const escapedRef = useRef(false)
  const open = group.open?.key === id
  const pinned = open && group.open?.pinned === true
  const instant = open && group.open?.instant === true

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          group.dismiss()
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          onClick={(event) => {
            event.preventDefault()
            group.press(id, event.detail === 0)
          }}
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse') {
              group.hoverEnter(id)
            }
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') {
              group.hoverLeave(id)
            }
          }}
          className="inline-flex h-5 items-center rounded-full bg-[#E8F0F8] px-1.5 align-baseline text-[11px] leading-none font-medium whitespace-nowrap text-[#1B3B5C] transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] outline-none hover:bg-[#DCE7F2] focus-visible:ring-2 focus-visible:ring-[#1B3B5C]/25 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={6}
        data-instant={instant ? '' : undefined}
        onOpenAutoFocus={(event) => {
          if (!pinned) {
            event.preventDefault()
          }
        }}
        onEscapeKeyDown={() => {
          escapedRef.current = true
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()

          if (escapedRef.current) {
            triggerRef.current?.focus()
          }

          escapedRef.current = false
        }}
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') {
            group.hoverEnter(id)
          }
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') {
            group.hoverLeave(id)
          }
        }}
        className="w-80 max-w-[calc(100vw-2rem)] [--tw-ease:cubic-bezier(0.23,1,0.32,1)] animation-duration-150 p-3 text-xs data-[instant]:!animate-none motion-reduce:!animate-none"
      >
        <p className="font-medium leading-snug break-words text-[#0F1E2E]">
          {source.documentTitle}
        </p>
        <div className="mt-1 flex items-start justify-between gap-2 text-[11px] text-[#5E7287]">
          <span className="min-w-0 break-words">{source.heading}</span>
          <span className="shrink-0 tabular-nums">
            {formatPageSpan(source.pageStart, source.pageEnd)}
          </span>
        </div>
        <blockquote
          className={`mt-2 border-l-2 border-[#CBD6E2] pl-2 leading-relaxed break-words whitespace-pre-wrap text-[#465A70]${source.sentence === undefined ? ' line-clamp-4' : ''}`}
        >
          {source.quote}
        </blockquote>
      </PopoverContent>
    </Popover>
  )
}

/**
 * A web chip is a link to the page, styled apart from Library chips: dashed outline, neutral ink
 * and a globe. Its popover shows the title and hostname.
 */
export function WebCitationChip({ source }: { source: WebChatSource }) {
  const id = useId()
  const group = useCitationPopoverGroup()
  const open = group.open?.key === id
  const instant = open && group.open?.instant === true
  const safe = isSafeExternalUrl(source.url)
  const hostname = safe ? hostnameOf(source.url) : null
  const handlers = {
    onPointerEnter: (event: { pointerType: string }) => {
      if (event.pointerType === 'mouse') {
        group.hoverEnter(id)
      }
    },
    onPointerLeave: (event: { pointerType: string }) => {
      if (event.pointerType === 'mouse') {
        group.hoverLeave(id)
      }
    },
  }
  const chipClass =
    'inline-flex h-5 max-w-full items-center gap-1 rounded-full border border-dashed border-[#B8C7D6] bg-white px-1.5 align-baseline text-[11px] leading-none font-medium whitespace-nowrap text-[#465A70]! no-underline! outline-none transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[#8FA5BB] hover:bg-[#F3F7FA] hover:text-[#0F1E2E] focus-visible:ring-2 focus-visible:ring-[#1B3B5C]/25 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100'
  const label = (
    <>
      <Globe className="size-3 shrink-0 text-[#5E7287]" aria-hidden="true" />
      <span className="min-w-0 truncate">{hostname ?? source.title}</span>
    </>
  )

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          group.dismiss()
        }
      }}
    >
      <PopoverAnchor asChild>
        {safe ? (
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className={chipClass}
            onFocus={() => group.focusOpen(id)}
            onBlur={() => group.hoverLeave(id)}
            {...handlers}
          >
            {label}
          </a>
        ) : (
          <span className={chipClass} {...handlers}>
            {label}
          </span>
        )}
      </PopoverAnchor>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={6}
        data-instant={instant ? '' : undefined}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') {
            group.hoverEnter(id)
          }
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') {
            group.hoverLeave(id)
          }
        }}
        className="w-80 max-w-[calc(100vw-2rem)] [--tw-ease:cubic-bezier(0.23,1,0.32,1)] animation-duration-150 p-3 text-xs data-[instant]:!animate-none motion-reduce:!animate-none"
      >
        <p className="font-medium leading-snug break-words text-[#0F1E2E]">{source.title}</p>
        {hostname && <p className="mt-1 truncate text-[11px] text-[#5E7287]">{hostname}</p>}
      </PopoverContent>
    </Popover>
  )
}
