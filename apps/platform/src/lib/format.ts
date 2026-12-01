const relativeTime = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

export function formatUpdatedAt(iso: string): string {
  const updated = new Date(iso)
  const minutes = Math.round((Date.now() - updated.getTime()) / 60_000)

  if (minutes < 1) {
    return 'Just now'
  }

  if (minutes < 60) {
    return relativeTime.format(-minutes, 'minute')
  }

  const hours = Math.round(minutes / 60)

  if (hours < 24) {
    return relativeTime.format(-hours, 'hour')
  }

  const days = Math.round(hours / 24)

  if (days < 7) {
    return relativeTime.format(-days, 'day')
  }

  const sameYear = updated.getFullYear() === new Date().getFullYear()

  if (sameYear) {
    return updated.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  }

  return updated.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}
