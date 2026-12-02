import type { LibraryChatSource } from '@plano/shared'
import { Popover, PopoverContent, PopoverTrigger } from '@plano/ui/components/popover'
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { citationLabel, formatPageSpan } from '../citations'

const OPEN_DELAY_MS = 200
const CLOSE_DELAY_MS = 150

type OpenPopover = { key: string; pinned: boolean; instant: boolean }

type CitationPopoverGroupValue = {
  open: OpenPopover | null
  hoverEnter: (key: string) => void
  hoverLeave: (key: string) => void
  press: (key: string, keyboard: boolean) => void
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

// One group per AI Chat message: at most one popover is open, and hovering a
// second chip while one is open switches to it at once, without the delay.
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

  function dismiss() {
    cancel()
    setOpen(null)
  }

  return (
    <CitationPopoverContext.Provider value={{ open, hoverEnter, hoverLeave, press, dismiss }}>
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
        className="w-80 max-w-[calc(100vw-2rem)] [--tw-ease:cubic-bezier(0.23,1,0.32,1)] animation-duration-150 p-3 text-xs data-[instant]:!animate-none motion-reduce:animate-none"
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
