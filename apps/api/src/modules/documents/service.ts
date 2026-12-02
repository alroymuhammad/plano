import { randomUUID } from 'node:crypto'
import { schema, type Db } from '@plano/db'
import { and, desc, eq, sql } from 'drizzle-orm'
import type {
  AnalysisDocument,
  AnalysisDocumentSummary,
  CreateDocumentInput,
  UpdateDocumentInput,
} from './schema'

const { analysisDocument } = schema

const summaryColumns = {
  id: analysisDocument.id,
  title: analysisDocument.title,
  createdAt: analysisDocument.createdAt,
  updatedAt: analysisDocument.updatedAt,
}

const columns = { ...summaryColumns, content: analysisDocument.content }

function ownedBy(analystId: string, id: string) {
  return and(eq(analysisDocument.analystId, analystId), eq(analysisDocument.id, id))
}

export function listDocuments(db: Db, analystId: string): Promise<AnalysisDocumentSummary[]> {
  return db
    .select(summaryColumns)
    .from(analysisDocument)
    .where(eq(analysisDocument.analystId, analystId))
    .orderBy(desc(analysisDocument.updatedAt), desc(analysisDocument.createdAt))
}

export async function createDocument(
  db: Db,
  analystId: string,
  input: CreateDocumentInput,
): Promise<AnalysisDocument> {
  const [document] = await db
    .insert(analysisDocument)
    .values({ id: randomUUID(), analystId, ...input })
    .returning(columns)

  return document
}

export async function getDocument(
  db: Db,
  analystId: string,
  id: string,
): Promise<AnalysisDocument | null> {
  const [document] = await db.select(columns).from(analysisDocument).where(ownedBy(analystId, id))

  return document ?? null
}

export async function updateDocument(
  db: Db,
  analystId: string,
  id: string,
  input: UpdateDocumentInput,
): Promise<AnalysisDocument | null> {
  const [document] = await db
    .update(analysisDocument)
    .set({ ...input, updatedAt: sql`now()` })
    .where(ownedBy(analystId, id))
    .returning(columns)

  return document ?? null
}

export async function deleteDocument(db: Db, analystId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(analysisDocument)
    .where(ownedBy(analystId, id))
    .returning({ id: analysisDocument.id })

  return deleted.length > 0
}
