import { createDb } from '@plano/db'
import { createAnalystAccount, loadCliEnv, parseCreateUserArgs } from './users'

async function main() {
  const args = parseCreateUserArgs(process.argv.slice(2))
  loadCliEnv()
  const db = createDb(process.env.DATABASE_URL!)

  try {
    const user = await createAnalystAccount({
      db,
      email: args.email,
      password: args.password,
      name: args.name,
    })

    console.log(`Created Analyst account ${user.email} (${user.id})`)
  } finally {
    await db.$client.end()
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(`Error: ${message}`)
  process.exitCode = 1
})
