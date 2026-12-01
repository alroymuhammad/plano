import {
  MAX_LIBRARY_DOCUMENTS,
  MAX_LIBRARY_TITLE_LENGTH,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILES,
} from '@plano/shared'
import { apiJson } from '../../lib/api'
import type { LibraryDocument, UploadResult } from './types'

export { MAX_LIBRARY_DOCUMENTS, MAX_LIBRARY_TITLE_LENGTH, MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES }

export async function listLibrary() {
  return (await apiJson<{ documents: LibraryDocument[] }>('/api/library')).documents
}

export async function uploadToLibrary(files: File[]) {
  const body = new FormData()

  for (const file of files) {
    body.append('files', file)
  }

  return (
    await apiJson<{ results: UploadResult[] }>('/api/library/upload', { method: 'POST', body })
  ).results
}

export async function renameLibraryDocument(id: string, title: string) {
  return (
    await apiJson<{ document: LibraryDocument }>(`/api/library/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title }),
    })
  ).document
}

export async function retryLibraryDocument(id: string) {
  return (
    await apiJson<{ document: LibraryDocument }>(`/api/library/${encodeURIComponent(id)}/retry`, {
      method: 'POST',
    })
  ).document
}

export async function deleteLibraryDocument(id: string) {
  await apiJson<{ deleted: boolean; id: string }>(`/api/library/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}
