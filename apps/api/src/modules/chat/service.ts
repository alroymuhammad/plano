import { randomUUID } from 'node:crypto'
import { agentToClientStream, type ClientStreamEvent } from '@anvia/client'
import { DEFAULT_COMPACTION, type CompactionOptions } from '@plano/agents'
import { schema, type createMemoryStore, type Db } from '@plano/db'
import { and, eq, sql } from 'drizzle-orm'
import { MAX_TITLE_LENGTH, type ChatThreadRef, type ChatTurnInput } from './schema'

const { chatMessage, chatThread } = schema

export type MemoryStore = ReturnType<typeof createMemoryStore>

export type AgentEvents = Parameters<typeof agentToClientStream>[0]['events']

export type RunChatAgent = (options: {
  prompt: string
  memory: MemoryStore
  session: { sessionId: string; userId: string }
  abortSignal: AbortSignal
  compaction: CompactionOptions
}) => AgentEvents

export const STREAM_ERROR_MESSAGE = 'Couldn’t get a response. Try again.'

export function titleFromMessage(message: string) {
  const title = message.replace(/\s+/g, ' ').trim()

  if (title.length <= MAX_TITLE_LENGTH) {
    return title
  }

  return `${title.slice(0, MAX_TITLE_LENGTH - 1).trimEnd()}…`
}

export async function resolveThread(
  db: Db,
  analystId: string,
  input: ChatTurnInput,
): Promise<ChatThreadRef | null> {
  if (!input.threadId) {
    return { id: randomUUID(), title: titleFromMessage(input.message), isNew: true }
  }

  const [thread] = await db
    .select({ id: chatThread.id, title: chatThread.title })
    .from(chatThread)
    .where(and(eq(chatThread.analystId, analystId), eq(chatThread.id, input.threadId)))

  if (!thread) {
    return null
  }

  return { ...thread, isNew: false }
}

async function persistCompletedTurn(
  db: Db,
  analystId: string,
  thread: ChatThreadRef,
  turn: { message: string; reply: string; startedAt: Date },
) {
  await db.transaction(async (tx) => {
    if (thread.isNew) {
      await tx.insert(chatThread).values({
        id: thread.id,
        analystId,
        title: thread.title,
        createdAt: turn.startedAt,
      })
    } else {
      await tx
        .update(chatThread)
        .set({ updatedAt: sql`now()` })
        .where(eq(chatThread.id, thread.id))
    }

    await tx.insert(chatMessage).values([
      {
        id: randomUUID(),
        threadId: thread.id,
        role: 'user',
        content: turn.message,
        createdAt: turn.startedAt,
      },
      {
        id: randomUUID(),
        threadId: thread.id,
        role: 'assistant',
        content: turn.reply,
        createdAt: new Date(),
      },
    ])
  })
}

export async function* streamChatTurn({
  db,
  memoryStore,
  runChatAgent,
  analystId,
  thread,
  message,
  abortSignal,
}: {
  db: Db
  memoryStore: MemoryStore
  runChatAgent: RunChatAgent
  analystId: string
  thread: ChatThreadRef
  message: string
  abortSignal: AbortSignal
}): AsyncGenerator<ClientStreamEvent> {
  const startedAt = new Date()
  const events = agentToClientStream({
    events: runChatAgent({
      prompt: message,
      memory: memoryStore,
      session: { sessionId: thread.id, userId: analystId },
      abortSignal,
      compaction: DEFAULT_COMPACTION,
    }),
    mapError: (error) => {
      if (!abortSignal.aborted) {
        console.error('chat turn failed', error)
      }

      return { message: STREAM_ERROR_MESSAGE, retryable: true }
    },
  })

  for await (const event of events) {
    if (abortSignal.aborted) {
      return
    }

    if (event.type !== 'run_end' || event.status !== 'completed') {
      yield event
      continue
    }

    try {
      await persistCompletedTurn(db, analystId, thread, {
        message,
        reply: event.text ?? '',
        startedAt,
      })
    } catch (error) {
      console.error('chat turn could not be saved', error)
      yield {
        runId: event.runId,
        type: 'error',
        error: { message: STREAM_ERROR_MESSAGE, retryable: true },
      }
      yield { runId: event.runId, type: 'run_end', status: 'error' }
      return
    }

    yield {
      runId: event.runId,
      type: 'data',
      name: 'thread',
      data: { id: thread.id, title: thread.title },
      transient: true,
    }
    yield event
  }
}
