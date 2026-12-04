import { Badge } from '@plano/ui/components/badge'
import { Button } from '@plano/ui/components/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@plano/ui/components/input-group'
import { ScrollArea } from '@plano/ui/components/scroll-area'
import { Tabs, TabsList, TabsTrigger } from '@plano/ui/components/tabs'
import { Check, ChevronLeft, Clock, Search, X } from 'lucide-react'
import { useState } from 'react'
import type { FindDocumentsController } from '../hooks/use-find-documents'
import type {
  DocumentResult,
  FindDocumentsStage,
  JurisdictionLevel,
  LevelFilter,
  SourceCredibility,
} from '../types'

const MAX_PROMPT_LENGTH = 500

const levelFilters: { value: LevelFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'national', label: 'National' },
  { value: 'province', label: 'Province' },
  { value: 'city', label: 'City' },
]

const levelLabels: Record<JurisdictionLevel, string> = {
  national: 'National',
  province: 'Province',
  city: 'City',
}

const credibilityLabels: Record<SourceCredibility, string> = {
  official: 'Official',
  government: 'Government',
  open_web: 'Open Web',
}

const credibilityStyles: Record<SourceCredibility, string> = {
  official: 'border-[#B6CDE4] bg-[#E8F1FA] text-[#143A60]',
  government: 'border-[#CBD9E4] bg-[#EEF4F7] text-[#334E68]',
  open_web: 'border-[#D8E1EA] bg-[#F8FAFC] text-[#5E7287]',
}

const stages: { stage: FindDocumentsStage; label: string; detail: string; short: string }[] = [
  {
    stage: 'scope',
    label: 'Checking scope…',
    detail: 'Confirming Kota Surabaya planning scope',
    short: 'Check scope',
  },
  {
    stage: 'clarify',
    label: 'Identifying rules…',
    detail: 'Mapping required national & local rules',
    short: 'Identify rules',
  },
  {
    stage: 'plan',
    label: 'Planning levels…',
    detail: 'Selecting needed Jurisdiction Levels',
    short: 'Plan levels',
  },
  {
    stage: 'queries',
    label: 'Drafting queries…',
    detail: 'Preparing official regulation lookups',
    short: 'Draft queries',
  },
  {
    stage: 'search',
    label: 'Searching portals…',
    detail: 'Querying JDIH, BPK & peraturan.go.id',
    short: 'Search portals',
  },
  {
    stage: 'answer',
    label: 'Selecting documents…',
    detail: 'Ranking by Source Credibility',
    short: 'Select docs',
  },
]

function CadastreScanIcon() {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      role="img"
      aria-label="Scanning regulatory documents"
      className="size-[42px] shrink-0"
    >
      <rect
        x="12"
        y="6"
        width="26"
        height="34"
        rx="4"
        fill="#E2EBF3"
        stroke="#C6D5E3"
        strokeWidth="1.1"
      />
      <rect
        x="8"
        y="10"
        width="26"
        height="34"
        rx="4"
        fill="#FFFFFF"
        stroke="#1B3B5C"
        strokeWidth="1.25"
      />
      <rect x="13" y="15" width="11" height="2.4" rx="1.2" fill="#1B3B5C" />
      <rect x="13" y="21" width="16" height="1.8" rx="0.9" fill="#9BB0C5" />
      <rect x="13" y="25.5" width="14" height="1.8" rx="0.9" fill="#B8C8D8" />
      <rect x="13" y="30" width="16" height="1.8" rx="0.9" fill="#9BB0C5" />
      <rect x="13" y="34.5" width="10" height="1.8" rx="0.9" fill="#C6D5E3" />
      <g className="animate-scan-beam motion-reduce:animate-none">
        <rect x="6" y="16" width="30" height="5" rx="2.5" fill="#1B3B5C" fillOpacity="0.14" />
        <line
          x1="7"
          y1="18.5"
          x2="35"
          y2="18.5"
          stroke="#1B3B5C"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </g>
    </svg>
  )
}

function CadastreScan({ stage, onStop }: { stage: FindDocumentsStage; onStop: () => void }) {
  const activeIndex = Math.max(
    stages.findIndex((step) => step.stage === stage),
    0,
  )
  const active = stages[activeIndex]

  return (
    <div
      aria-busy="true"
      className="flex flex-col gap-2.5 rounded-xl border border-[#D6E0EA] bg-white p-[11px]"
    >
      <div className="flex items-center gap-2.5 border-b border-[#E6EDF4] pb-2.5">
        <CadastreScanIcon />
        <div className="min-w-0" aria-live="polite">
          <p className="truncate text-xs font-semibold text-[#0F1E2E]">{active.label}</p>
          <p className="mt-px text-xs leading-snug text-[#5E7287]">{active.detail}</p>
        </div>
      </div>

      <ol
        className="flex flex-col gap-1.5"
        aria-label={`Step ${activeIndex + 1} of ${stages.length}`}
      >
        {stages.map((step, index) => {
          let tone = 'text-[#8A9BAE]'
          let dot = <span className="size-[5px] rounded-full bg-[#CBD6E2]" />

          if (index < activeIndex) {
            tone = 'text-[#465A70]'
            dot = <Check className="size-2.5" />
          }

          if (index === activeIndex) {
            tone = 'font-semibold text-[#0F1E2E]'
            dot = (
              <span className="size-1.5 animate-dot-pulse rounded-full bg-[#1B3B5C] motion-reduce:animate-none" />
            )
          }

          return (
            <li key={step.stage} className={`flex items-center gap-2 text-xs ${tone}`}>
              <span
                className={`inline-flex size-4 shrink-0 items-center justify-center rounded-full ${
                  index < activeIndex ? 'bg-[#DCE7F2] text-[#1B3B5C]' : ''
                } ${index === activeIndex ? 'bg-[#1B3B5C]/13' : ''}`}
              >
                {dot}
              </span>
              <span>{step.short}</span>
            </li>
          )
        })}
      </ol>

      <div className="flex justify-end border-t border-[#E6EDF4] pt-2">
        <Button
          variant="ghost"
          size="xs"
          onClick={onStop}
          className="text-xs font-medium text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#0F1E2E]"
        >
          Stop
        </Button>
      </div>
    </div>
  )
}

function DocumentResultCard({ document }: { document: DocumentResult }) {
  return (
    <article className="flex flex-col gap-2 rounded-[10px] border border-[#D6E0EA] bg-white p-2.5 transition-colors hover:border-[#9BB4CD]">
      <div className="flex flex-wrap gap-1">
        <Badge
          variant="outline"
          className={`rounded-[5px] px-1.5 py-[3px] text-xs font-semibold ${credibilityStyles[document.sourceCredibility]}`}
        >
          {credibilityLabels[document.sourceCredibility]}
        </Badge>
        <Badge
          variant="outline"
          className="rounded-[5px] border-[#DBE4EE] bg-[#F1F5F9] px-1.5 py-[3px] text-xs font-semibold text-[#465A70]"
        >
          {levelLabels[document.level]}
        </Badge>
      </div>

      <h3 className="text-[13px] leading-snug font-semibold wrap-anywhere text-[#0F1E2E] 2xl:text-[15px]">
        {document.title}
      </h3>

      <p className="rounded-md border border-[#E6EDF4] bg-[#F8FAFC] px-2 py-1.5 text-xs leading-snug text-[#465A70] 2xl:text-[13px]">
        {document.relevance}
      </p>

      {(document.pdfUrl || document.url) && (
        <div className="flex flex-wrap gap-1.5">
          {document.pdfUrl && (
            <Button
              asChild
              size="xs"
              className="bg-[#1B3B5C] text-xs text-white hover:bg-[#142D47]"
            >
              <a href={document.pdfUrl} target="_blank" rel="noopener noreferrer">
                Download PDF
              </a>
            </Button>
          )}
          {document.url && (
            <Button
              asChild
              variant="outline"
              size="xs"
              className="border-[#CBD6E2] text-xs text-[#1E3145] hover:bg-[#EFF4F8]"
            >
              <a href={document.url} target="_blank" rel="noopener noreferrer">
                Open source
              </a>
            </Button>
          )}
        </div>
      )}
    </article>
  )
}

function Notice({
  title,
  tone = 'neutral',
  children,
}: {
  title: string
  tone?: 'neutral' | 'error'
  children: React.ReactNode
}) {
  return (
    <div
      className={`rounded-[10px] border p-2.5 text-xs leading-relaxed ${
        tone === 'error'
          ? 'border-[#FECDCA] bg-[#FEF3F2] text-[#B42318]'
          : 'border-[#D6E0EA] bg-white text-[#465A70]'
      }`}
    >
      <strong
        className={`mb-1 block font-semibold ${tone === 'error' ? 'text-[#B42318]' : 'text-[#0F1E2E]'}`}
      >
        {title}
      </strong>
      {children}
    </div>
  )
}

function RecentSearches({
  searches,
  onSearch,
  onRemove,
  onClearAll,
}: {
  searches: string[]
  onSearch: (prompt: string) => void
  onRemove: (prompt: string) => void
  onClearAll: () => void
}) {
  return (
    <section aria-label="Recent searches" className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold tracking-wider text-[#8A9BAE] uppercase 2xl:text-[13px]">
          Recent searches
        </span>
        <Button
          variant="ghost"
          size="xs"
          onClick={onClearAll}
          className="h-5 px-1 text-xs text-[#5E7287] hover:bg-[#E2EBF3] hover:text-[#0F1E2E] 2xl:text-[13px]"
        >
          Clear all
        </Button>
      </div>

      <ul className="flex flex-col gap-0.5">
        {searches.map((search) => (
          <li key={search} className="flex items-center gap-1 rounded-md hover:bg-[#E2EBF3]">
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onSearch(search)}
              title={search}
              className="h-7 min-w-0 flex-1 justify-start gap-1.5 px-1.5 text-left text-xs font-normal text-[#465A70] hover:bg-transparent hover:text-[#0F1E2E]"
            >
              <Clock className="size-3.5 shrink-0 text-[#8A9BAE]" />
              <span className="truncate">{search}</span>
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onRemove(search)}
              aria-label={`Remove saved search “${search}”`}
              className="mr-0.5 shrink-0 text-[#8A9BAE] hover:bg-[#CFDCEA] hover:text-[#0F1E2E]"
            >
              <X className="size-3" />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function FindDocumentsBody({
  findDocuments,
  onSearch,
}: {
  findDocuments: FindDocumentsController
  onSearch: (prompt: string) => void
}) {
  const { state, filter, recentSearches, stop, removeRecentSearch, clearRecentSearches } =
    findDocuments

  if (state.kind === 'empty') {
    return (
      <div className="flex flex-col gap-3 px-0.5 py-2">
        <p className="text-xs leading-relaxed text-[#5E7287]">
          Search for Kota Surabaya planning, zoning, or building permit regulations. Press{' '}
          <strong className="font-semibold text-[#1E3145]">Enter</strong> to run one search and
          review official sources first.
        </p>

        {recentSearches.length > 0 && (
          <RecentSearches
            searches={recentSearches}
            onSearch={onSearch}
            onRemove={removeRecentSearch}
            onClearAll={clearRecentSearches}
          />
        )}
      </div>
    )
  }

  if (state.kind === 'loading') {
    return <CadastreScan stage={state.stage} onStop={stop} />
  }

  if (state.kind === 'out_of_scope') {
    return <Notice title="Outside Kota Surabaya scope">{state.message}</Notice>
  }

  if (state.kind === 'error') {
    return (
      <Notice title="Search failed" tone="error">
        <p>{state.message}</p>
        <Button
          variant="outline"
          size="xs"
          onClick={() => onSearch(state.prompt)}
          className="mt-2 border-[#FECDCA] bg-white text-xs text-[#B42318] hover:bg-[#FEF3F2] hover:text-[#B42318]"
        >
          Try again
        </Button>
      </Notice>
    )
  }

  const { documents, levels, notFound } = state.result
  const shown = filter === 'all' ? documents : documents.filter((d) => d.level === filter)
  const reason = levels.find((level) => level.level === filter)?.reason

  return (
    <div className="flex flex-col gap-2">
      {shown.length === 0 && (
        <Notice
          title={filter === 'all' ? 'No documents found' : `No ${levelLabels[filter]} documents`}
        >
          {reason?.trim() || 'No matching documents were returned.'}
        </Notice>
      )}

      {shown.map((document, index) => (
        <DocumentResultCard key={index} document={document} />
      ))}

      {notFound.length > 0 && (
        <div className="rounded-lg border border-dashed border-[#CBD6E2] bg-[#F8FAFC] px-2.5 py-2 text-xs text-[#5E7287] 2xl:text-[13px]">
          <strong className="font-semibold text-[#1E3145]">Not found online</strong>
          <ul className="mt-1 list-disc pl-4">
            {notFound.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export function FindDocumentsPanel({
  findDocuments,
  onBack,
}: {
  findDocuments: FindDocumentsController
  onBack: () => void
}) {
  const { state, query, setQuery, filter, setFilter, search, clear } = findDocuments
  const [blankSubmitted, setBlankSubmitted] = useState(false)
  const prompt = query.trim()
  const tooLong = prompt.length > MAX_PROMPT_LENGTH
  let fieldError = ''

  if (tooLong) {
    fieldError = `Use ${MAX_PROMPT_LENGTH} characters or fewer (now ${prompt.length}).`
  } else if (blankSubmitted && !prompt) {
    fieldError = 'Enter keywords or a question to search.'
  }

  function runSearch(value: string) {
    setBlankSubmitted(false)
    search(value)
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()

    if (!prompt) {
      setBlankSubmitted(true)
      return
    }

    if (tooLong) {
      return
    }

    runSearch(prompt)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center px-3 pt-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="h-8 gap-1 px-1.5 text-sm font-semibold text-[#0F1E2E] hover:bg-[#E2EBF3] 2xl:text-[15px]"
        >
          <ChevronLeft className="size-4 text-[#5E7287]" />
          Find Documents
        </Button>
      </div>

      <form onSubmit={handleSubmit} className="shrink-0 px-3 py-2">
        <InputGroup
          data-invalid={fieldError ? true : undefined}
          className="h-8 border-[#D6E0EA] bg-white shadow-none has-[[data-slot=input-group-control]:focus-visible]:border-[#1B3B5C] has-[[data-slot=input-group-control]:focus-visible]:ring-[#1B3B5C]/15"
        >
          <InputGroupInput
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setBlankSubmitted(false)
            }}
            placeholder="Search regulations…"
            aria-label="Find documents query"
            aria-invalid={fieldError ? true : undefined}
            className="text-sm text-[#0F1E2E] placeholder:text-[#8A9BAE]"
          />
          <InputGroupAddon align="inline-end">
            {(query || state.kind !== 'empty') && (
              <InputGroupButton
                type="button"
                size="icon-xs"
                aria-label="Clear search"
                onClick={() => {
                  clear()
                  setBlankSubmitted(false)
                }}
                className="text-[#5E7287] hover:text-[#0F1E2E]"
              >
                <X className="size-3.5" />
              </InputGroupButton>
            )}
            <InputGroupButton
              type="submit"
              size="icon-xs"
              aria-label="Search"
              disabled={tooLong}
              className="text-[#1B3B5C] hover:text-[#142D47]"
            >
              <Search className="size-3.5" />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>

        {fieldError && <p className="mt-1.5 text-xs text-[#B42318]">{fieldError}</p>}
      </form>

      {state.kind === 'found' && (
        <Tabs
          value={filter}
          onValueChange={(value) => setFilter(value as LevelFilter)}
          className="shrink-0 px-3 pb-2"
        >
          <TabsList className="h-8 w-full bg-[#E2EBF3]">
            {levelFilters.map(({ value, label }) => (
              <TabsTrigger
                key={value}
                value={value}
                className="px-1 text-xs text-[#465A70] data-[state=active]:text-[#0F1E2E]"
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}

      <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!">
        <div className="w-full px-3 pb-3">
          <FindDocumentsBody findDocuments={findDocuments} onSearch={runSearch} />
        </div>
      </ScrollArea>
    </div>
  )
}
