import { useCallback, useEffect, useRef, useState } from 'react'
import {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILES,
  deleteLibraryDocument,
  listLibrary,
  renameLibraryDocument,
  retryLibraryDocument,
  uploadToLibrary,
} from '../client'
import type { LibraryDocument, UploadNotice } from '../types'

const POLL_INTERVAL_MS = 2500

export type LibraryStatus = 'loading' | 'ready' | 'error'

function isPdf(file: File) {
  if (file.type === 'application/pdf') {
    return true
  }

  return (file.type === '' || file.type === 'application/octet-stream') && /\.pdf$/i.test(file.name)
}

function sortByCreatedDesc(documents: LibraryDocument[]) {
  return [...documents].sort((a, b) => {
    const byDate = b.createdAt.localeCompare(a.createdAt)

    return byDate !== 0 ? byDate : b.id.localeCompare(a.id)
  })
}

function mergeDocuments(current: LibraryDocument[] | null, incoming: LibraryDocument[]) {
  const byId = new Map<string, LibraryDocument>()

  for (const document of current ?? []) {
    byId.set(document.id, document)
  }

  for (const document of incoming) {
    byId.set(document.id, document)
  }

  return sortByCreatedDesc(Array.from(byId.values()))
}

export function useLibrary() {
  const [documents, setDocuments] = useState<LibraryDocument[] | null>(null)
  const [status, setStatus] = useState<LibraryStatus>('loading')
  const [pollError, setPollError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [notices, setNotices] = useState<UploadNotice[]>([])
  const epochRef = useRef(0)

  const refresh = useCallback(async () => {
    const epoch = ++epochRef.current

    try {
      const loaded = await listLibrary()

      if (epoch !== epochRef.current) {
        return
      }

      setDocuments(sortByCreatedDesc(loaded))
      setStatus('ready')
      setPollError(null)
    } catch {
      if (epoch !== epochRef.current) {
        return
      }

      setDocuments((current) => {
        if (current) {
          setPollError('Couldn’t refresh your Library. Status may be out of date.')
        } else {
          setStatus('error')
        }

        return current
      })
    }
  }, [])

  useEffect(() => {
    const epoch = ++epochRef.current

    listLibrary()
      .then((loaded) => {
        if (epoch !== epochRef.current) {
          return
        }

        setDocuments(sortByCreatedDesc(loaded))
        setStatus('ready')
        setPollError(null)
      })
      .catch(() => {
        if (epoch !== epochRef.current) {
          return
        }

        setStatus('error')
      })
  }, [])

  const ingesting = (documents ?? []).some((document) => document.ingestStatus === 'ingesting')

  useEffect(() => {
    if (!ingesting) {
      return
    }

    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    function schedule() {
      timer = setTimeout(async () => {
        await refresh()

        if (!cancelled) {
          schedule()
        }
      }, POLL_INTERVAL_MS)
    }

    schedule()

    return () => {
      cancelled = true

      if (timer) {
        clearTimeout(timer)
      }
    }
  }, [ingesting, refresh])

  const upload = useCallback(
    async (picked: File[]) => {
      if (picked.length === 0 || uploading) {
        return
      }

      if (picked.length > MAX_UPLOAD_FILES) {
        setNotices([
          {
            fileName: '',
            message: `Upload at most ${MAX_UPLOAD_FILES} PDFs at a time.`,
            tone: 'error',
          },
        ])
        return
      }

      const rejected: UploadNotice[] = []
      const accepted: File[] = []

      for (const file of picked) {
        if (!isPdf(file)) {
          rejected.push({
            fileName: file.name,
            message: 'Only PDF files can be uploaded',
            tone: 'error',
          })
        } else if (file.size > MAX_UPLOAD_BYTES) {
          rejected.push({
            fileName: file.name,
            message: 'PDFs must be 25 MB or smaller',
            tone: 'error',
          })
        } else {
          accepted.push(file)
        }
      }

      setNotices(rejected)

      if (accepted.length === 0) {
        return
      }

      setUploading(true)

      try {
        const results = await uploadToLibrary(accepted)
        epochRef.current += 1
        const outcomes: UploadNotice[] = results.flatMap((result): UploadNotice[] => {
          if (result.outcome === 'rejected') {
            return [{ fileName: result.fileName, message: result.error, tone: 'error' }]
          }

          if (result.outcome === 'duplicate') {
            return [
              {
                fileName: result.fileName,
                message: 'Already in your Library',
                tone: 'info',
              },
            ]
          }

          return []
        })
        const queued = results.flatMap((result) =>
          result.outcome === 'queued' ? [result.document] : [],
        )

        setNotices([...rejected, ...outcomes])
        setDocuments((current) => mergeDocuments(current, queued))
        setStatus('ready')
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Upload failed'
        setNotices([
          ...rejected,
          { fileName: '', message: `Couldn’t upload. ${message}`, tone: 'error' },
        ])
      } finally {
        setUploading(false)
      }
    },
    [uploading],
  )

  const rename = useCallback(async (id: string, title: string) => {
    const updated = await renameLibraryDocument(id, title)
    epochRef.current += 1
    setDocuments((current) =>
      (current ?? []).map((document) => (document.id === id ? updated : document)),
    )
  }, [])

  const retry = useCallback(async (id: string) => {
    const updated = await retryLibraryDocument(id)
    epochRef.current += 1
    setDocuments((current) =>
      (current ?? []).map((document) => (document.id === id ? updated : document)),
    )
  }, [])

  const remove = useCallback(async (id: string) => {
    await deleteLibraryDocument(id)
    epochRef.current += 1
    setDocuments((current) => (current ?? []).filter((document) => document.id !== id))
  }, [])

  const dismissNotices = useCallback(() => setNotices([]), [])
  const dismissPollError = useCallback(() => setPollError(null), [])

  return {
    documents,
    status,
    pollError,
    uploading,
    notices,
    upload,
    rename,
    retry,
    remove,
    refresh,
    dismissNotices,
    dismissPollError,
  }
}

export type LibraryController = ReturnType<typeof useLibrary>
