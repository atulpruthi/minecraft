import fs from 'node:fs/promises'
import path from 'node:path'

import dotenv from 'dotenv'
import mysql from 'mysql2/promise'

dotenv.config()

const host = process.env.MYSQL_HOST ?? 'localhost'
const port = Number(process.env.MYSQL_PORT ?? 3306)
const user = process.env.MYSQL_USER ?? 'root'
const password = process.env.MYSQL_PASSWORD ?? ''
const database = process.env.MYSQL_DATABASE ?? 'minecraft'

const schemaPath = path.resolve(process.cwd(), 'server', 'schema.sql')

const main = async () => {
  const schemaSql = await fs.readFile(schemaPath, 'utf8')

  // Connect without selecting a DB first, so we can create it.
  const adminConn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    multipleStatements: true,
  })

  try {
    await adminConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;`
    )
  } finally {
    await adminConn.end()
  }

  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    multipleStatements: true,
  })

  try {
    await conn.query(schemaSql)
    const [tables] = await conn.query(
      "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ? ORDER BY table_name",
      [database]
    )

    console.log(`[init-db] OK. Ensured schema in database '${database}'.`)
    console.log('[init-db] Tables:')
    for (const t of tables) console.log(`- ${t.name}`)
  } finally {
    await conn.end()
  }
}

main().catch((e) => {
  console.error('[init-db] FAILED')
  console.error(e?.code ? `code: ${e.code}` : '')
  console.error(e?.message ?? e)
  process.exitCode = 1
})
