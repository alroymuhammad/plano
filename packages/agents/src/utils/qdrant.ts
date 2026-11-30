import type { TextDocument } from '@anvia/core/documents'
import { type QdrantClientLike, QdrantVectorClient } from '@anvia/qdrant'
import type { PassageMetadata } from '../types'
import { EMBEDDING_DIMENSIONS } from './embedding'

let client: QdrantVectorClient | undefined

export function getQdrantClient() {
  client ??= new QdrantVectorClient({
    url: process.env.QDRANT_URL || 'http://localhost:6333',
    apiKey: process.env.QDRANT_API_KEY || undefined,
  })

  return client
}

const PASSAGES_COLLECTION = 'passages'

const PAYLOAD_INDEXES = [
  ['analystId', 'keyword'],
  ['documentId', 'keyword'],
  ['status', 'keyword'],
  ['confirmed', 'bool'],
  ['topics', 'keyword'],
  ['tags', 'keyword'],
] as const

type QdrantNativeClient = QdrantClientLike & {
  createPayloadIndex(
    collection: string,
    options: { field_name: string; field_schema: string; wait: boolean },
  ): Promise<unknown>
  setPayload(
    collection: string,
    options: {
      payload: Record<string, unknown>
      filter: { must: { key: string; match: { value: string } }[] }
      wait: boolean
    },
  ): Promise<unknown>
}

const passageStores = new Map<string, ReturnType<typeof createPassageStore>>()

export function ensurePassageStore(collectionName = PASSAGES_COLLECTION) {
  let ready = passageStores.get(collectionName)

  if (!ready) {
    ready = createPassageStore(collectionName)
    passageStores.set(collectionName, ready)
    ready.catch(() => passageStores.delete(collectionName))
  }

  return ready
}

export async function deleteLibraryPassages(
  passageIds: string[],
  options?: { collectionName?: string },
) {
  if (passageIds.length === 0) {
    return
  }

  const store = await ensurePassageStore(options?.collectionName)
  await store.delete({ documentIds: passageIds })
}

export async function updateLibraryDocumentTitle(
  documentId: string,
  title: string,
  options?: { collectionName?: string },
) {
  const collectionName = options?.collectionName ?? PASSAGES_COLLECTION
  await ensurePassageStore(collectionName)
  const native = (await getQdrantClient().nativeClient()) as QdrantNativeClient
  await native.setPayload(collectionName, {
    payload: { title },
    filter: { must: [{ key: 'documentId', match: { value: documentId } }] },
    wait: true,
  })
}

async function createPassageStore(collectionName: string) {
  const store = getQdrantClient().vectorStore<TextDocument<PassageMetadata>, PassageMetadata>({
    collectionName,
    dimensions: EMBEDDING_DIMENSIONS,
    metric: 'cosine',
  })

  await store.ensure()

  const native = (await getQdrantClient().nativeClient()) as QdrantNativeClient

  for (const [field_name, field_schema] of PAYLOAD_INDEXES) {
    await native.createPayloadIndex(collectionName, { field_name, field_schema, wait: true })
  }

  return store
}
