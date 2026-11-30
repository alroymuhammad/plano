import { createTool, type AnyTool } from '@anvia/core'
import { z } from 'zod'
import type { ChatToolOptions } from '../types'
import { createSearchLibraryTool } from './search-library'
import { webSearchTool } from './web-search'

export const testingTool = createTool({
  name: 'testing',
  description: 'Use when the user asks to test tools. Returns a fixed confirmation string.',
  inputSchema: z.object({}),
  handler: () => 'tools testing are working',
})

export const tools = [testingTool, webSearchTool]

export function createChatTools(options: ChatToolOptions = {}): AnyTool[] {
  const chatTools: AnyTool[] = []

  if (options.webSearch ?? true) {
    chatTools.push(webSearchTool)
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
