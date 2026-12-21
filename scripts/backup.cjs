// Local Windows backup only. Raw database and media remain in memory.
const fs = require('node:fs')
const path = require('node:path')
const { gzipSync, gunzipSync } = require('node:zlib')
const { spawnSync } = require('node:child_process')
const { DatabaseSync } = require('node:sqlite')
const assert = require('node:assert/strict')
const { read, media } = require('../database/store.cjs')
function dpapi(input, method) {
  const code = `$ErrorActionPreference='Stop'
 Add-Type -AssemblyName System.Security
 $m=New-Object System.IO.MemoryStream
 [Console]::OpenStandardInput().CopyTo($m)
 $bytes=[Security.Cryptography.ProtectedData]::${method}($m.ToArray(),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
 [Console]::OpenStandardOutput().Write($bytes,0,$bytes.Length)`
  const child = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', code], {
    input,
    maxBuffer: 150 * 1024 * 1024,
    windowsHide: true,
    env: {
      SystemRoot: process.env.SystemRoot,
      USERPROFILE: process.env.USERPROFILE,
      APPDATA: process.env.APPDATA,
      TEMP: process.env.TEMP,
    },
  })
  assert(child.status === 0 && child.stdout.length > 0)
  return child.stdout
}
async function main() {
  const fixture = process.argv.includes('--fixture')
  assert(
    process.platform === 'win32' &&
      (fixture ? !process.env.DATABASE_URL : process.env.STUDIO_STORAGE === 'cloud'),
  )
  const dir = fixture
    ? fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'studio-recovery-'))
    : path.join(process.env.LOCALAPPDATA, '7-STUDIO', 'Backups')
  fs.mkdirSync(dir, { recursive: true })
  const data = fixture
    ? { users: [{ image: 'test' }], barbers: [], shops: [], bookings: [] }
    : await read((d) => d)
  await archive(
    dir,
    data,
    fixture
      ? async () =>
          require('sharp')({ create: { width: 16, height: 16, channels: 3, background: 'blue' } })
            .webp()
            .toBuffer()
      : (id) => media('get', id),
  )
}
function unpack(file) {
  const result = JSON.parse(gunzipSync(dpapi(fs.readFileSync(file), 'Unprotect')))
  assert.equal(result.version, 1)
  return result
}
async function archive(dir, data, fetchImage) {
  assert(Array.isArray(data.users) && Array.isArray(data.bookings))
  const ids = new Set(
    [...data.users, ...data.shops, ...data.barbers].map((x) => x.image).filter(Boolean),
  )
  const images = {}
  let size = 0
  for (const id of ids) {
    assert(/^[a-f0-9-]{36}$/.test(id) || id === 'test')
    const bytes = await fetchImage(id)
    size += bytes.length
    assert(size < 80 * 1024 * 1024)
    assert.equal((await require('sharp')(bytes).metadata()).format, 'webp')
    images[id] = bytes.toString('base64')
  }
  const file = path.join(dir, 'studio-' + Date.now() + '.dpapi')
  const packed = gzipSync(JSON.stringify({ data, images, version: 1 }))
  fs.writeFileSync(file, dpapi(packed, 'Protect'), { flag: 'wx' })
  const restored = unpack(file)
  const db = new DatabaseSync(':memory:')
  db.exec(
    'CREATE TABLE repository(id INTEGER PRIMARY KEY,payload TEXT);CREATE TABLE pictures(id TEXT PRIMARY KEY,bytes BLOB)',
  )
  db.prepare('INSERT INTO repository VALUES(1,?)').run(JSON.stringify(restored.data))
  assert.deepEqual(JSON.parse(db.prepare('SELECT payload FROM repository').get().payload), data)
  for (const id of ids) {
    db.prepare('INSERT INTO pictures VALUES(?,?)').run(id, Buffer.from(restored.images[id], 'base64'))
    assert.equal(
      Buffer.from(db.prepare('SELECT bytes FROM pictures WHERE id=?').get(id).bytes).toString('base64'),
      images[id],
    )
  }
  db.close()
  fs.renameSync(file, file + '.verified')
  const copies = fs
    .readdirSync(dir)
    .filter((x) => /^studio-\d{13}\.dpapi\.verified$/.test(x))
    .sort()
  for (const old of copies.slice(0, -7)) fs.unlinkSync(path.join(dir, old))
  console.log('Encrypted backup and in-memory database restore verified. Referenced images:', ids.size)
}
module.exports = { archive, unpack }
if (require.main === module)
  main().catch(() => {
    console.error('Backup or restore failed. Prior verified copies retained.')
    process.exitCode = 1
  })
