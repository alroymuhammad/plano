import type { createDb } from './client'

export type Db = ReturnType<typeof createDb>

export type ChatSource = { title: string; url: string; snippet?: string }
