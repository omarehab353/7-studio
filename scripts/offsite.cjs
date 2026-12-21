const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict')
const portable = require('./portable.cjs')
const cmd = process.argv[2],
  kind = process.argv[3] || 'snapshot'
const home = path.join(process.env.LOCALAPPDATA, '7-STUDIO'),
  dir = path.join(home, 'Portable')
const started = Date.now()
async function run() {
  assert(['publish', 'fetch', 'inventory'].includes(cmd))
  assert(['snapshot', 'archive', 'synthetic'].includes(kind))
  assert(!process.env.DATABASE_URL && process.env.EXPECTED_STORE)
  const store = portable.blobStore(process.env.BLOB_READ_WRITE_TOKEN, process.env.EXPECTED_STORE)
  const pass = process.env.RECOVERY_SECRET
  delete process.env.RECOVERY_SECRET
  delete process.env.BLOB_READ_WRITE_TOKEN
  const list = async () =>
    (await store.list('studio7/' + kind + '/')).filter((x) => x.endsWith('.s7.verified')).sort()
  if (cmd === 'publish') {
    let payload, sourceAt
    if (kind === 'synthetic') {
      const data = require('./recovery.cjs').fixture(),
        images = {}
      let index = 0
      for (const obj of [...data.users, ...data.shops, ...data.barbers]) {
        const b = await require('sharp')({
          create: {
            width: 24,
            height: 24,
            channels: 3,
            background: ['blue', 'red', 'green', 'orange'][index++],
          },
        })
          .webp()
          .toBuffer()
        images[obj.image] = b.toString('base64')
      }
      payload = JSON.parse(JSON.stringify({ data, images, version: 1 }))
      sourceAt = new Date().toISOString()
    } else {
      const root = path.join(home, 'Backups')
      const file = fs
        .readdirSync(root)
        .filter((x) => /^studio-\d{13}\.dpapi\.verified$/.test(x))
        .sort()
        .at(-1)
      assert(file)
      const full = path.join(root, file)
      sourceAt = fs.statSync(full).mtime.toISOString()
      payload = require('./backup.cjs').unpack(full)
      assert.deepEqual(payload.data.users instanceof Array, true)
      if (kind === 'snapshot') assert(Date.now() - Date.parse(sourceAt) < 7200000, 'local backup stale')
    }
    const release = require('node:child_process')
      .execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' })
      .trim()
    const marker = await portable.publish(store, payload, pass, {
      kind,
      release,
      sourceAt,
      ttl: kind === 'synthetic' ? 1 : Number(process.env.BACKUP_DAYS || 7),
    })
    await portable.retrieve(store, marker, pass)
    console.log('Uploaded, downloaded and authenticated', kind, sourceAt)
    return
  }
  const paths = await list()
  if (cmd === 'inventory') {
    let count = 0
    for (const marker of paths)
      try {
        await portable.retrieve(store, marker, pass)
        count++
      } catch {}
    console.log(kind, 'verified', count, 'of', paths.length)
    assert(count === paths.length)
    return
  }
  const marker = paths.at(-1)
  assert(marker)
  const m = await store.read(marker)
  const meta = JSON.parse(m.toString('utf8'))
  assert.equal(meta.object + '.verified', marker)
  const bytes = await store.read(meta.object)
  assert.equal(bytes.length, meta.size)
  assert.equal(portable.sha(bytes), meta.sha256)
  const target = process.env.DRILL_DIR
  assert(target)
  fs.writeFileSync(path.join(target, 'archive.s7'), bytes, { flag: 'wx' })
  fs.writeFileSync(path.join(target, 'manifest.json'), m, { flag: 'wx' })
  console.log('Retrieved ciphertext', kind, bytes.length, meta.sha256, Date.now() - started, 'ms')
}
run().catch((e) => {
  console.error(
    'Offsite operation failed',
    cmd,
    kind,
    e.name,
    e.code,
    String(e.stack)
      .split('\n')
      .filter((l) => l.includes('offsite.cjs:') || l.includes('portable.cjs:'))
      .slice(-3),
  )
  process.exitCode = 1
})
