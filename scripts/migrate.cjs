// Run under vercel env run for one explicit target at a time. Never print credentials.
const { readFileSync } = require('node:fs')
const { Client } = require('pg')
async function migrate() {
  if (!process.env.DATABASE_URL) throw Error()
  const db = new Client({
    connectionString: require('../database/connection.cjs')(),
    connectionTimeoutMillis: 10000,
    query_timeout: 20000,
  })
  try {
    await db.connect()
    await db.query(readFileSync(require.resolve('../database/repository.sql'), 'utf8'))
    const { rows } = await db.query('SELECT id FROM studio.repository WHERE id = 1')
    if (rows.length !== 1) throw Error()
    console.log('7 STUDIO repository migration verified.')
  } finally {
    await db.end().catch(() => {})
  }
}
migrate().catch((err) => {
  console.error(
    'Migration failed. Check the database connection and role.',
    /^[A-Z0-9]{5}$/.test(err.code || '') ? err.code : '',
  )
  process.exitCode = 1
})
