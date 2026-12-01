import { Button } from '@plano/ui/components/button'
import { SESSION_EXPIRED_MESSAGE, isUnauthorizedError } from '../../../lib/api'

export function ChatAlert({
  error,
  message,
  onRetry,
  actionLabel = 'Retry',
  className = '',
}: {
  error: unknown
  message: string
  onRetry: () => void
  actionLabel?: string
  className?: string
}) {
  const unauthorized = isUnauthorizedError(error)

  return (
    <div
      role="alert"
      className={`flex items-center justify-between gap-2 rounded-md border border-[#F1C9C4] bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318] ${className}`}
    >
      <span>{unauthorized ? SESSION_EXPIRED_MESSAGE : message}</span>
      {!unauthorized && (
        <Button
          variant="outline"
          size="xs"
          onClick={onRetry}
          className="shrink-0 border-[#F1C9C4] bg-white text-[#B42318] hover:bg-[#FEE4E2] hover:text-[#912018]"
        >
          {actionLabel}
        </Button>
      )}
    </div>
  )
}
