import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { PipelineObservabilityOptions } from '@anvia/core/pipeline'
import type { LibraryStore } from '@plano/db'
import type { MentionedLibraryDocument } from '../../types'
import { createIngestDocumentPipeline } from '../../workflows/ingest-document/pipeline'

export const EVAL_ANALYST_ID = 'eval-library-chat-analyst'
export const EVAL_COLLECTION_NAME = 'passages_eval_library_chat'

const DATA_DIR = fileURLToPath(new URL('../../../data', import.meta.url))
const FIXTURE_DIR = join(DATA_DIR, 'eval-fixtures')
const STORAGE_DIR = join(DATA_DIR, 'eval-library')
const OCR_DATA_DIR = join(DATA_DIR, 'tessdata')

export type FixtureKey = 'perwali-89-2024' | 'perda-8-2018'

export type FixtureSpec = {
  key: FixtureKey
  filename: string
  title: string
  type: string
  number: string
  year: number
  area: string
  status: 'active'
}

export const FIXTURE_DOCUMENTS: readonly FixtureSpec[] = [
  {
    key: 'perwali-89-2024',
    filename: 'perwali-surabaya-89-2024.pdf',
    title: 'Perwali Kota Surabaya Nomor 89 Tahun 2024 tentang Pedoman Teknis Pelayanan PBG',
    type: 'Perwali',
    number: '89',
    year: 2024,
    area: 'Kota Surabaya',
    status: 'active',
  },
  {
    key: 'perda-8-2018',
    filename: 'perda-surabaya-8-2018.pdf',
    title: 'Perda Kota Surabaya Nomor 8 Tahun 2018 tentang RDTR dan Peraturan Zonasi',
    type: 'Perda',
    number: '8',
    year: 2018,
    area: 'Kota Surabaya',
    status: 'active',
  },
]

export type SeededFixtureDocument = {
  key: FixtureKey
  fileHash: string
  skipped: boolean
  document: MentionedLibraryDocument
}

export type SeededFixtureLibrary = {
  analystId: string
  collectionName: string
  documents: Record<FixtureKey, SeededFixtureDocument>
  fileHashes: Record<FixtureKey, string>
}

export async function seedFixtureLibrary({
  library,
  observability,
  signal,
}: {
  library: LibraryStore
  observability?: PipelineObservabilityOptions
  signal?: AbortSignal
}): Promise<SeededFixtureLibrary> {
  const pipeline = createIngestDocumentPipeline({
    library,
    analystId: EVAL_ANALYST_ID,
    storageDir: STORAGE_DIR,
    ocrDataDir: OCR_DATA_DIR,
    collectionName: EVAL_COLLECTION_NAME,
    observability,
  })

  const documents = {} as Record<FixtureKey, SeededFixtureDocument>
  const fileHashes = {} as Record<FixtureKey, string>

  for (const spec of FIXTURE_DOCUMENTS) {
    const path = join(FIXTURE_DIR, spec.filename)

    if (!existsSync(path)) {
      throw new Error(
        `Missing eval fixture PDF for ${spec.key}: expected ${path}. Copy the fixture PDF there before running eval:chat.`,
      )
    }

    const fileHash = createHash('sha256')
      .update(await readFile(path))
      .digest('hex')
    const { output } = await pipeline.run({
      input: {
        path,
        title: spec.title,
        type: spec.type,
        number: spec.number,
        year: spec.year,
        area: spec.area,
        status: spec.status,
      },
      abortSignal: signal,
    })

    documents[spec.key] = {
      key: spec.key,
      fileHash,
      skipped: output.skipped,
      document: {
        id: output.documentId,
        title: spec.title,
        type: spec.type,
        number: spec.number,
        year: spec.year,
        area: spec.area,
      },
    }
    fileHashes[spec.key] = fileHash
  }

  return {
    analystId: EVAL_ANALYST_ID,
    collectionName: EVAL_COLLECTION_NAME,
    documents,
    fileHashes,
  }
}
