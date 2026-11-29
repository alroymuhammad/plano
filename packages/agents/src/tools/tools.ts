import { createTool, type AnyTool } from '@anvia/core'
import { z } from 'zod'
import type { ChatToolOptions } from '../types'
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

  return chatTools
}
