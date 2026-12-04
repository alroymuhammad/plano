import { Hono } from 'hono'

export const DEFAULT_PORT = 3000

const MIN_PORT = 1
const MAX_PORT = 65535
const INTEGER_PATTERN = /^\d+$/

export function parsePort(value?: string): number {
  if (value === undefined) {
    return DEFAULT_PORT
  }

  const trimmed = value.trim()

  if (trimmed === '') {
    return DEFAULT_PORT
  }

  if (!INTEGER_PATTERN.test(trimmed)) {
    throw new Error(
      `Invalid PORT "${value}": expected an integer between ${MIN_PORT} and ${MAX_PORT}`,
    )
  }

  const port = Number(trimmed)

  if (!Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) {
    throw new Error(
      `Invalid PORT "${value}": expected an integer between ${MIN_PORT} and ${MAX_PORT}`,
    )
  }

  return port
}

export function createHealthRouter() {
  return new Hono().get('/', (c) => c.text('ok')).get('/health', (c) => c.json({ status: 'ok' }))
}
