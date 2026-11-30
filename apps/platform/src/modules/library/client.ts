import {
  MAX_LIBRARY_DOCUMENTS,
  MAX_LIBRARY_TITLE_LENGTH,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILES,
} from '@plano/shared'
import { apiFetch } from '../../lib/api'
import type { LibraryDocument, UploadResult } from './types'

export { MAX_LIBRARY_DOCUMENTS, MAX_LIBRARY_TITLE_LENGTH, MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES }

export class LibraryRequestError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`/api/library${path}`, init)

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null

    throw new LibraryRequestError(response.status, body?.error ?? 'Library request failed')
  }

  return response.json()
}

export async function listLibrary() {
  return (await request<{ documents: LibraryDocument[] }>('')).documents
}

export async function uploadToLibrary(files: File[]) {
  const body = new FormData()

  for (const file of files) {
    body.append('files', file)
  }

  return (await request<{ results: UploadResult[] }>('/upload', { method: 'POST', body })).results
}

export async function renameLibraryDocument(id: string, title: string) {
  return (
    await request<{ document: LibraryDocument }>(`/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title }),
    })
  ).document
}

export async function retryLibraryDocument(id: string) {
  return (
    await request<{ document: LibraryDocument }>(`/${encodeURIComponent(id)}/retry`, {
      method: 'POST',
    })
  ).document
}

export async function deleteLibraryDocument(id: string) {
  await request<{ deleted: boolean; id: string }>(`/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}
