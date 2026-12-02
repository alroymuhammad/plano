export { findDocuments } from './workflows/find-documents'
export { ingestDocument, ingestLibraryDocument } from './workflows/ingest-document'
export { deleteLibraryPassages, updateLibraryDocumentTitle } from './utils/qdrant'
export { DEFAULT_COMPACTION, runAgent } from './core'
export { buildMentionedLibraryDocumentsBlock } from './instruction'
export { createChatTools } from './tools/tools'
export { createSearchLibraryTool, SEARCH_LIBRARY_TOOL_NAME } from './tools/search-library'
export { WEB_SEARCH_TOOL_NAME } from './tools/web-search'
export type {
  ChatToolOptions,
  CompactionOptions,
  DocumentsResult,
  FindDocumentsOptions,
  FindDocumentsStage,
  IngestDocumentInput,
  IngestDocumentOptions,
  IngestDocumentResult,
  IngestLibraryDocumentOptions,
  IngestLibraryDocumentResult,
  LibraryScope,
  MentionedLibraryDocument,
  PassageEnricher,
  RunAgentOptions,
  SearchLibraryError,
  SearchLibraryOptions,
  SearchLibraryPassage,
  SearchLibraryToolResult,
} from './types'
