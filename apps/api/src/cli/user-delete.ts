import { createDb } from '@plano/db'
import { deleteAnalystAccount, loadCliEnv, parseDeleteUserArgs } from './users'

async function main() {
  const args = parseDeleteUserArgs(process.argv.slice(2))
  loadCliEnv()
  const db = createDb(process.env.DATABASE_URL!)

  try {
    const user = await deleteAnalystAccount({
      db,
      email: args.email,
    })

    console.log(`Deleted Analyst account ${user.email} (${user.id})`)
  } finally {
    await db.$client.end()
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(`Error: ${message}`)
  process.exitCode = 1
})
