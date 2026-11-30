import { apiFetch } from '../../lib/api'
import type { AnalysisDocument } from './types'

export class DocumentsRequestError extends Error {
  status: number

  constructor(status: number) {
    super(`Documents request failed with status ${status}`)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`/api/documents${path}`, {
    ...init,
    headers: { 'content-type': 'application/json' },
  })

  if (!response.ok) {
    throw new DocumentsRequestError(response.status)
  }

  return response.json()
}

export async function listDocuments() {
  return (await request<{ documents: AnalysisDocument[] }>('')).documents
}

export async function getDocument(id: string) {
  try {
    return (await request<{ document: AnalysisDocument }>(`/${encodeURIComponent(id)}`)).document
  } catch (error) {
    if (error instanceof DocumentsRequestError && error.status === 404) {
      return null
    }

    throw error
  }
}

export async function createDocument(input: { title: string; content: string }) {
  const body = JSON.stringify(input)

  return (await request<{ document: AnalysisDocument }>('', { method: 'POST', body })).document
}

export async function updateDocument(id: string, input: { title?: string; content?: string }) {
  const body = JSON.stringify(input)
  const path = `/${encodeURIComponent(id)}`

  return (await request<{ document: AnalysisDocument }>(path, { method: 'PATCH', body })).document
}

export async function deleteDocument(id: string) {
  await request<{ deleted: true; id: string }>(`/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
