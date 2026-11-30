import { Button } from '@plano/ui/components/button'
import { SESSION_EXPIRED_MESSAGE } from '../../../lib/api'
import { isUnauthorized } from '../client'

export function ChatAlert({
  error,
  message,
  onRetry,
  className = '',
}: {
  error: unknown
  message: string
  onRetry: () => void
  className?: string
}) {
  const unauthorized = isUnauthorized(error)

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
          Retry
        </Button>
      )}
    </div>
  )
}
