const fs = require('node:fs')
const path = require('node:path')
const root = process.env.STUDIO_DIRECTORY || path.join(__dirname, '../.studio')
const mode = require('./config.cjs').storageMode(process.env)
const postgres = mode === 'cloud' && process.env.DATABASE_URL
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
function postgresPool() {
  return (pool ??= new (require('pg').Pool)({ connectionString: require('./connection.cjs')(), max: 3 }))
}
// A single SELECT sees a committed snapshot. Never persist changes from a reader.
async function read(work) {
  if (!postgres) return transaction((d) => work(structuredClone(d)))
  const { rows } = await postgresPool().query('select payload from studio.repository where id=1')
  if (!rows.length) throw Error('Missing repository')
  return work(rows[0].payload)
}
// Keep the existing repository shape. Serialize read/check/write as one transaction.
async function transaction(work) {
  if (postgres) {
    const c = await postgresPool().connect()
    try {
      await c.query('BEGIN')
      const { rows } = await c.query('select payload from studio.repository where id=1 for update')
      if (!rows.length) throw Error('Missing repository')
      const data = rows[0].payload
      const before = JSON.stringify(data)
      const result = work(data)
      const after = JSON.stringify(data)
      if (before !== after) await c.query('update studio.repository set payload=$1 where id=1', [after])
      await c.query('COMMIT')
      return result
    } catch (e) {
      await c.query('ROLLBACK')
      throw e
    } finally {
      c.release()
    }
  }
  if (mode !== 'sqlite') throw Error('Storage disabled')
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
    const before = sqlite.prepare('SELECT payload FROM repository WHERE id=1').get().payload
    const data = JSON.parse(before)
    const result = work(data)
    const after = JSON.stringify(data)
    if (before !== after) sqlite.prepare('UPDATE repository SET payload=? WHERE id=1').run(after)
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
  if (mode === 'cloud') {
    const blob = require('@vercel/blob')
    const token = process.env.BLOB_READ_WRITE_TOKEN
    if (method === 'put')
      return blob.put(name, bytes, {
        token,
        access: 'private',
        contentType: 'image/webp',
        addRandomSuffix: false,
      })
    if (method === 'delete') return blob.del(name, { token })
    const item = await blob.get(name, { access: 'private', token })
    return Buffer.from(await new Response(item.stream).arrayBuffer())
  }
  if (mode !== 'sqlite') throw Error('Storage disabled')
  const file = path.join(root, name)
  if (method === 'put') {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
    return fs.promises.writeFile(file, bytes, { flag: 'wx', mode: 0o600 })
  }
  if (method === 'delete') return fs.promises.unlink(file)
  return fs.promises.readFile(file)
}
module.exports = { transaction, media, read }
