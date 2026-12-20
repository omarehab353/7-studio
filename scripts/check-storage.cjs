// Read-only build check. Never log connection strings, provider errors or records.
async function checkStorage() {
  if (require('../database/config.cjs').storageMode(process.env, true) !== 'cloud') return
  const db = new (require('pg').Client)({
    connectionString: require('../database/connection.cjs')(),
    connectionTimeoutMillis: 10000,
    query_timeout: 10000,
  })
  try {
    await db.connect()
    const { rows } = await db.query(`
      SELECT has_table_privilege('studio.repository','UPDATE') AND
        NOT EXISTS (
          SELECT 1 FROM unnest(ARRAY['users','shops','services','branches','barbers','bookings','sessions']) AS fields(key)
          WHERE jsonb_typeof(payload -> fields.key) IS DISTINCT FROM 'array'
        ) AS ready
      FROM studio.repository WHERE id=1`)
    if (!rows[0]?.ready) throw Error()
  } catch {
    throw Error('Check DATABASE_URL, repository.sql and the database role.')
  } finally {
    await db.end().catch(() => {})
  }
  try {
    await require('@vercel/blob').list({
      prefix: 'pictures/',
      limit: 1,
      token: process.env.BLOB_READ_WRITE_TOKEN,
    })
  } catch {
    throw Error('Check the private Blob store connection and BLOB_READ_WRITE_TOKEN.')
  }
}
checkStorage().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
