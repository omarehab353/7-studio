const fs = require('node:fs')
const path = require('node:path')
const root = process.env.STUDIO_DIRECTORY || path.join(__dirname, '../.studio')
const postgres = process.env.DATABASE_URL
const empty = () => ({
  users: [],
  shops: [],
  branches: [],
  services: [],
  barbers: [],
  bookings: [],
  sessions: [],
})
let pool, sqlite
// Keep the existing repository shape. Serialize read/check/write as one transaction.
async function transaction(work) {
  if (postgres) {
    pool ??= new (require('pg').Pool)({ connectionString: postgres, max: 3 })
    const c = await pool.connect()
    try {
      await c.query('BEGIN')
      const { rows } = await c.query('select payload from studio.repository where id=1 for update')
      if (!rows.length) throw Error('Missing repository')
      const data = rows[0].payload
      const result = work(data)
      await c.query('update studio.repository set payload=$1 where id=1', [JSON.stringify(data)])
      await c.query('COMMIT')
      return result
    } catch (e) {
      await c.query('ROLLBACK')
      throw e
    } finally {
      c.release()
    }
  }
  if (process.env.VERCEL) throw Error('Missing DATABASE_URL')
  if (!sqlite) {
    fs.mkdirSync(root, { recursive: true, mode: 0o700 })
    sqlite = new (require('node:sqlite').DatabaseSync)(path.join(root, 'studio.sqlite'))
    sqlite.exec(
      'PRAGMA busy_timeout=5000;CREATE TABLE IF NOT EXISTS repository(id INTEGER PRIMARY KEY,payload TEXT NOT NULL)',
    )
    sqlite.prepare('INSERT OR IGNORE INTO repository VALUES(1,?)').run(JSON.stringify(empty()))
  }
  sqlite.exec('BEGIN IMMEDIATE')
  try {
    const data = JSON.parse(sqlite.prepare('SELECT payload FROM repository WHERE id=1').get().payload)
    const result = work(data)
    sqlite.prepare('UPDATE repository SET payload=? WHERE id=1').run(JSON.stringify(data))
    sqlite.exec('COMMIT')
    return result
  } catch (e) {
    sqlite.exec('ROLLBACK')
    throw e
  }
}
async function media(method, key, bytes) {
  if (!/^[a-f0-9-]{36}$/.test(key)) throw Error('Invalid image')
  const name = 'pictures/' + key + '.webp'
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = require('@vercel/blob')
    if (method === 'put')
      return blob.put(name, bytes, {
        access: 'private',
        contentType: 'image/webp',
        addRandomSuffix: false,
      })
    if (method === 'delete') return blob.del(name)
    const item = await blob.get(name, { access: 'private' })
    return Buffer.from(await new Response(item.stream).arrayBuffer())
  }
  if (process.env.VERCEL) throw Error('Missing private blob store')
  const file = path.join(root, name)
  if (method === 'put') {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
    return fs.promises.writeFile(file, bytes, { flag: 'wx', mode: 0o600 })
  }
  if (method === 'delete') return fs.promises.unlink(file)
  return fs.promises.readFile(file)
}
module.exports = { transaction, media }
