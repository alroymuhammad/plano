import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core'
import type { ChatSource } from '@plano/shared'

export const user = pgTable('user', {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
})

export const session = pgTable(
  'session',
  {
    id: text().primaryKey(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    token: text().notNull().unique(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
    ipAddress: text(),
    userAgent: text(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (t) => [index('session_userId_idx').on(t.userId)],
)

export const account = pgTable(
  'account',
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    password: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index('account_userId_idx').on(t.userId)],
)

export const verification = pgTable(
  'verification',
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('verification_identifier_idx').on(t.identifier)],
)

export const documentStatus = pgEnum('document_status', ['active', 'superseded', 'revoked'])

export const documentIngestStatus = pgEnum('document_ingest_status', [
  'ingesting',
  'ready',
  'failed',
  'delete_failed',
])

export const document = pgTable(
  'document',
  {
    id: text().primaryKey(),
    analystId: text().notNull(),
    title: text().notNull(),
    type: text().notNull(),
    number: text(),
    year: integer(),
    area: text().notNull(),
    status: documentStatus().notNull().default('active'),
    confirmed: boolean().notNull().default(false),
    fileHash: text().notNull(),
    storageUri: text().notNull(),
    pageCount: integer().notNull(),
    ingestStatus: documentIngestStatus().notNull().default('ready'),
    ingestError: text(),
    indexedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('document_analystId_fileHash_unique').on(t.analystId, t.fileHash),
    check(
      'document_ingest_state_check',
      sql`(${t.ingestStatus} = 'ingesting' and ${t.ingestError} is null and ${t.indexedAt} is null)
        or (${t.ingestStatus} = 'ready' and ${t.ingestError} is null and ${t.indexedAt} is not null)
        or (${t.ingestStatus}::text in ('failed', 'delete_failed') and ${t.ingestError} is not null and ${t.indexedAt} is null)`,
    ),
  ],
)

export const documentPage = pgTable(
  'document_page',
  {
    documentId: text()
      .notNull()
      .references(() => document.id, { onDelete: 'cascade' }),
    page: integer().notNull(),
    text: text().notNull(),
    ocr: boolean().notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.documentId, t.page] })],
)

export const passage = pgTable(
  'passage',
  {
    id: text().primaryKey(),
    documentId: text()
      .notNull()
      .references(() => document.id, { onDelete: 'cascade' }),
    index: integer().notNull(),
    heading: text().notNull(),
    text: text().notNull(),
    pageStart: integer().notNull(),
    pageEnd: integer().notNull(),
  },
  (t) => [index('passage_documentId_idx').on(t.documentId)],
)

export const analysisDocument = pgTable(
  'analysis_document',
  {
    id: text().primaryKey(),
    analystId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    content: text().notNull().default(''),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('analysis_document_analystId_updatedAt_idx').on(t.analystId, t.updatedAt)],
)

export const chatThread = pgTable(
  'chat_thread',
  {
    id: text().primaryKey(),
    analystId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('chat_thread_analystId_updatedAt_idx').on(t.analystId, t.updatedAt)],
)

export const chatMessageRole = pgEnum('chat_message_role', ['user', 'assistant'])

export const chatMessage = pgTable(
  'chat_message',
  {
    id: text().primaryKey(),
    threadId: text()
      .notNull()
      .references(() => chatThread.id, { onDelete: 'cascade' }),
    role: chatMessageRole().notNull(),
    content: text().notNull(),
    sources: jsonb().$type<ChatSource[]>(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('chat_message_threadId_createdAt_idx').on(t.threadId, t.createdAt)],
)

export {
  agentMemoryErrors,
  agentMemoryMessages,
  agentMemorySessions,
  agentMemoryWrites,
} from '@anvia/memory-drizzle'
