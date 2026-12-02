export { findDocuments } from './workflows/find-documents'
export { ingestDocument, ingestLibraryDocument } from './workflows/ingest-document'
export { deleteLibraryPassages, updateLibraryDocumentTitle } from './utils/qdrant'
export { DEFAULT_COMPACTION, runAgent } from './core'
export { buildMentionedLibraryDocumentsBlock } from './instruction'
export { connectTavilyMcp, TAVILY_MCP_MAX_CALLS, TAVILY_MCP_URL } from './mcp/tavily'
export { createChatTools } from './tools/tools'
export { createSearchLibraryTool, SEARCH_LIBRARY_TOOL_NAME } from './tools/search-library'
export { webSearchTool } from './tools/web-search'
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
  TavilyMcpConnection,
  TavilyMcpConnector,
  TavilyMcpOptions,
} from './types'
