import type { AnyTool } from '@anvia/core'
import type { ChatToolOptions } from '../types'
import { createSearchLibraryTool } from './search-library'
import { createWebSearchTool } from './web-search'

export function createChatTools(options: ChatToolOptions = {}): AnyTool[] {
  const chatTools: AnyTool[] = []

  if (options.webSearch ?? true) {
    chatTools.push(createWebSearchTool())
  }

  if (options.librarySearch) {
    if (!options.analystId) {
      throw new Error('analystId is required when librarySearch is enabled')
    }

    chatTools.push(
      createSearchLibraryTool(options.analystId, {
        ...options.searchLibraryOptions,
        scope: options.libraryScope,
      }),
    )
  }

  return chatTools
}
