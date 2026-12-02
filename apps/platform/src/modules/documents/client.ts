import { ApiRequestError, apiJson } from '../../lib/api'
import type { AnalysisDocument, AnalysisDocumentSummary } from './types'

export async function listDocuments() {
  return (await apiJson<{ documents: AnalysisDocumentSummary[] }>('/api/documents')).documents
}

export async function getDocument(id: string) {
  try {
    const { document } = await apiJson<{ document: AnalysisDocument }>(
      `/api/documents/${encodeURIComponent(id)}`,
    )

    return document
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) {
      return null
    }

    throw error
  }
}

export async function createDocument(input: { title: string; content: string }) {
  const body = JSON.stringify(input)

  return (
    await apiJson<{ document: AnalysisDocument }>('/api/documents', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    })
  ).document
}

export async function updateDocument(id: string, input: { title?: string; content?: string }) {
  const body = JSON.stringify(input)

  return (
    await apiJson<{ document: AnalysisDocument }>(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body,
    })
  ).document
}

export async function deleteDocument(id: string) {
  await apiJson<{ deleted: true; id: string }>(`/api/documents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}
