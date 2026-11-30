import type { ReactNode } from 'react'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from './empty'

export function ErrorState({
  title,
  description,
  actions,
  technicalDetails,
  variant = 'workspace',
}: {
  title: string
  description: string
  actions?: ReactNode
  technicalDetails?: string | null
  variant?: 'workspace' | 'fullscreen'
}) {
  const containerClass =
    variant === 'fullscreen'
      ? 'flex min-h-dvh w-screen items-center justify-center bg-[#EFF4F8] p-6 text-[#0F1E2E]'
      : 'flex min-h-[calc(100dvh-3rem)] items-center justify-center p-6'

  return (
    <div className={containerClass}>
      <Empty className="max-w-md border-[#D6E0EA] bg-white">
        <EmptyHeader>
          <EmptyTitle className="text-[#0F1E2E]">{title}</EmptyTitle>
          <EmptyDescription className="text-[#5E7287]">{description}</EmptyDescription>
        </EmptyHeader>

        <EmptyContent className="gap-3">
          {actions && <div className="flex flex-wrap items-center justify-center gap-2">{actions}</div>}

          {technicalDetails && (
            <details className="w-full rounded-md border border-[#E6EDF4] bg-[#F8FAFC] text-left">
              <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-[#5E7287] hover:text-[#0F1E2E]">
                Technical details
              </summary>
              <pre className="max-h-48 overflow-auto border-t border-[#E6EDF4] p-3 font-mono text-[11px] leading-relaxed text-[#1E3145]">
                {technicalDetails}
              </pre>
            </details>
          )}
        </EmptyContent>
      </Empty>
    </div>
  )
}
