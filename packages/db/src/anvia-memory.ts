import { DrizzleMemoryStore } from '@anvia/memory-drizzle'
import { and, eq, inArray } from 'drizzle-orm'
import { agentMemorySessions, agentMemoryWrites } from './schema'
import type { Db } from './types'

export function createMemoryStore(db: Db) {
  return new DrizzleMemoryStore({ db })
}

export async function deleteSessionMemory(
  txOrDb: Pick<Db, 'delete'>,
  analystId: string,
  sessionId: string,
) {
  const sessions = await txOrDb
    .delete(agentMemorySessions)
    .where(
      and(eq(agentMemorySessions.sessionId, sessionId), eq(agentMemorySessions.userId, analystId)),
    )
    .returning({ scopeKey: agentMemorySessions.scopeKey })

  if (sessions.length > 0) {
    const scopeKeys = sessions.map((session) => session.scopeKey)

    await txOrDb.delete(agentMemoryWrites).where(inArray(agentMemoryWrites.scopeKey, scopeKeys))
  }
}
