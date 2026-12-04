const relativeTime = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

export function formatUpdatedAt(iso: string): string {
  const updated = new Date(iso)
  const diffMinutes = Math.round((Date.now() - updated.getTime()) / 60_000)
  const absMinutes = Math.abs(diffMinutes)

  if (absMinutes < 1) {
    return 'Just now'
  }

  const sign = diffMinutes > 0 ? -1 : 1

  if (absMinutes < 60) {
    return relativeTime.format(sign * absMinutes, 'minute')
  }

  const absHours = Math.round(absMinutes / 60)

  if (absHours < 24) {
    return relativeTime.format(sign * absHours, 'hour')
  }

  const absDays = Math.round(absHours / 24)

  if (absDays < 7) {
    return relativeTime.format(sign * absDays, 'day')
  }

  const sameYear = updated.getFullYear() === new Date().getFullYear()

  if (sameYear) {
    return updated.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  }

  return updated.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}
