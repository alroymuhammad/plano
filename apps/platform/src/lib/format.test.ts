import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { formatUpdatedAt } from './format'

const NOW = new Date('2026-06-15T12:00:00.000Z').getTime()

function offsetIso(ms: number): string {
  return new Date(NOW + ms).toISOString()
}

describe('formatUpdatedAt', () => {
  afterEach(() => {
    mock.timers.reset()
  })

  it('formats timestamps within a minute as Just now', () => {
    mock.timers.enable({ apis: ['Date'], now: NOW })

    assert.equal(formatUpdatedAt(offsetIso(-20_000)), 'Just now')
    assert.equal(formatUpdatedAt(offsetIso(20_000)), 'Just now')
  })

  it('formats past minutes, hours, and days using relative time', () => {
    mock.timers.enable({ apis: ['Date'], now: NOW })

    const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

    assert.equal(formatUpdatedAt(offsetIso(-5 * 60_000)), rtf.format(-5, 'minute'))
    assert.equal(formatUpdatedAt(offsetIso(-3 * 3_600_000)), rtf.format(-3, 'hour'))
    assert.equal(formatUpdatedAt(offsetIso(-2 * 86_400_000)), rtf.format(-2, 'day'))
  })

  it('formats future minutes, hours, and days using relative time instead of Just now', () => {
    mock.timers.enable({ apis: ['Date'], now: NOW })

    const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

    assert.equal(formatUpdatedAt(offsetIso(5 * 60_000)), rtf.format(5, 'minute'))
    assert.equal(formatUpdatedAt(offsetIso(3 * 3_600_000)), rtf.format(3, 'hour'))
    assert.equal(formatUpdatedAt(offsetIso(2 * 86_400_000)), rtf.format(2, 'day'))
  })

  it('formats dates a week or more away with month/day in the same year and year in another year', () => {
    mock.timers.enable({ apis: ['Date'], now: NOW })

    const sameYear = new Date('2026-04-01T12:00:00.000Z')
    const futureSameYear = new Date('2026-08-01T12:00:00.000Z')
    const priorYear = new Date('2025-11-20T12:00:00.000Z')
    const nextYear = new Date('2027-01-10T12:00:00.000Z')

    assert.equal(
      formatUpdatedAt(sameYear.toISOString()),
      sameYear.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    )
    assert.equal(
      formatUpdatedAt(futureSameYear.toISOString()),
      futureSameYear.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    )
    assert.equal(
      formatUpdatedAt(priorYear.toISOString()),
      priorYear.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }),
    )
    assert.equal(
      formatUpdatedAt(nextYear.toISOString()),
      nextYear.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }),
    )
  })
})
