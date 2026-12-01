export const SESSION_EXPIRED_MESSAGE = 'Your session expired. Sign in again.'

let unauthorizedHandler: (() => void) | null = null

export class ApiRequestError extends Error {
  status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.status = status
  }
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler
}

export function notifyUnauthorized() {
  unauthorizedHandler?.()
}

export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init)

  if (response.status === 401) {
    notifyUnauthorized()
  }

  return response
}

export async function apiJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(input, init)

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null
    const message =
      typeof body?.error === 'string' ? body.error : `Request failed with status ${response.status}`

    throw new ApiRequestError(message, response.status)
  }

  return response.json()
}

export function isUnauthorizedError(error: unknown) {
  if (error instanceof ApiRequestError) {
    return error.status === 401
  }

  return (
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    error.response instanceof Response &&
    error.response.status === 401
  )
}
