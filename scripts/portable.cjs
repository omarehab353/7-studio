// Portable format is separate from v1 Windows archives. No credentials in the manifest.
const crypto = require('node:crypto'),
  assert = require('node:assert/strict'),
  z = require('node:zlib')
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex')
const volatile = ['sessions', 'adminSessions', 'resets', 'nonces', 'limits', 'pendingMedia']
function quarantine(data) {
  for (const k of volatile) data[k] = []
  delete data.adminGuard
  return data
}
async function validate({ data, images, version }) {
  assert.equal(version, 1)
  assert(
    ['users', 'bookings', 'services', 'barbers', 'shops', 'branches'].every((k) =>
      Array.isArray(data[k]),
    ),
  )
  const ids = [...data.users, ...data.shops, ...data.barbers].map((x) => x.image).filter(Boolean)
  assert.equal(ids.length, new Set(ids).size, 'duplicate image association')
  assert.deepEqual(Object.keys(images).sort(), ids.sort(), 'missing or unreferenced image')
  const inventory = {}
  for (const id of ids) {
    assert(/^[a-f0-9-]{36}$/.test(id))
    const bytes = Buffer.from(images[id], 'base64')
    assert(bytes.length > 0 && bytes.toString('base64') === images[id])
    const pic = require('sharp')(bytes, { limitInputPixels: 25000000, failOn: 'warning' })
    assert.equal((await pic.metadata()).format, 'webp')
    const raw = await pic.raw().toBuffer()
    inventory[id] = { bytes: bytes.length, sha256: sha(bytes), pixels: sha(raw) }
  }
  return inventory
}
function derive(pass, salt) {
  assert(typeof pass === 'string' && pass.length >= 24)
  return crypto.scryptSync(pass, salt, 32, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 })
}
async function seal(payload, pass, meta) {
  const snapshot = structuredClone(payload)
  quarantine(snapshot.data)
  const media = await validate(snapshot)
  const salt = crypto.randomBytes(16),
    iv = crypto.randomBytes(12),
    key = derive(pass, salt)
  const header = Buffer.concat([Buffer.from('STUDIO7A'), salt, iv])
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(header)
  const body = z.gzipSync(JSON.stringify({ snapshot, media, meta }))
  const bytes = Buffer.concat([header, cipher.update(body), cipher.final(), cipher.getAuthTag()])
  key.fill(0)
  return bytes
}
async function open(bytes, pass) {
  assert(bytes.subarray(0, 8).equals(Buffer.from('STUDIO7A')))
  const key = derive(pass, bytes.subarray(8, 24))
  const cipher = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(24, 36))
  key.fill(0)
  cipher.setAAD(bytes.subarray(0, 36))
  cipher.setAuthTag(bytes.subarray(-16))
  const packed = Buffer.concat([cipher.update(bytes.subarray(36, -16)), cipher.final()])
  const result = JSON.parse(
    z.gunzipSync(packed, { maxOutputLength: 256 * 1024 * 1024 }).toString('utf8'),
  )
  assert.deepEqual(await validate(result.snapshot), result.media)
  for (const k of volatile) assert.equal(result.snapshot.data[k].length, 0)
  assert(!result.snapshot.data.adminGuard)
  return result
}
async function retrieve(store, path, pass) {
  const m = JSON.parse(await store.read(path))
  assert.equal(path, m.object + '.verified')
  const bytes = await store.read(m.object)
  assert.equal(bytes.length, m.size)
  assert.equal(sha(bytes), m.sha256)
  const result = await open(bytes, pass)
  assert.deepEqual(result.meta, m.meta)
  assert.equal(result.meta.object, m.object)
  return result
}
async function publish(store, payload, pass, { sourceAt, release, kind, ttl = 7 }) {
  assert(
    ['synthetic', 'archive', 'snapshot'].includes(kind) &&
      Number.isInteger(ttl) &&
      ttl >= 1 &&
      ttl <= 30,
  )
  assert(/^[a-f0-9]{40}$/.test(release))
  const object = 'studio7/' + kind + '/' + Date.now() + '-' + crypto.randomUUID() + '.s7'
  const meta = { object, sourceAt, createdAt: new Date().toISOString(), release, schema: 1, ttl }
  const bytes = await seal(payload, pass, meta)
  await store.create(object, bytes, ttl)
  const copy = await store.read(object)
  assert(bytes.equals(copy))
  assert.deepEqual((await open(copy, pass)).meta, meta)
  const marker = Buffer.from(JSON.stringify({ object, meta, size: bytes.length, sha256: sha(bytes) }))
  await store.create(object + '.verified', marker, ttl)
  assert(marker.equals(await store.read(object + '.verified')))
  return object + '.verified'
}
function blobStore(token, id) {
  assert(id && token && token.split('_')[3] === id.replace(/^store_/, ''))
  const sdk = require('@vercel/blob')
  return {
    async create(path, bytes, ttlDays) {
      const result = await sdk.put(path, bytes, {
        token,
        access: 'private',
        allowOverwrite: false,
        addRandomSuffix: false,
        ttlDays,
        contentType: path.endsWith('.webp') ? 'image/webp' : 'application/octet-stream',
      })
      assert.equal(result.pathname, path)
    },
    async read(path) {
      const r = await sdk.get(path, { access: 'private', token, useCache: false })
      assert.equal(r?.statusCode, 200)
      return Buffer.from(await new Response(r.stream).arrayBuffer())
    },
    async list(prefix) {
      const result = []
      let cursor
      do {
        const page = await sdk.list({ prefix, cursor, token })
        result.push(...page.blobs.map((x) => x.pathname))
        cursor = page.hasMore ? page.cursor : undefined
      } while (cursor)
      return result
    },
  }
}
async function restoreMedia(store, prefix, snapshot) {
  assert(/^drills\/[a-f0-9-]{36}\/$/.test(prefix))
  const inventory = await validate(snapshot)
  const existing = new Set(await store.list(prefix))
  const paths = Object.keys(inventory).map((id) => prefix + id + '.webp')
  assert(
    [...existing].every((p) => paths.includes(p)),
    'unexpected target object',
  )
  for (const [id, info] of Object.entries(inventory)) {
    const name = prefix + id + '.webp'
    if (!existing.has(name)) await store.create(name, Buffer.from(snapshot.images[id], 'base64'), 1)
    const copy = await store.read(name)
    assert.equal(copy.length, info.bytes)
    assert.equal(sha(copy), info.sha256)
  }
  return async (method, id) => {
    assert(method === 'get' && Object.hasOwn(inventory, id))
    const bytes = await store.read(prefix + id + '.webp')
    assert.equal(sha(bytes), inventory[id].sha256)
    return bytes
  }
}
module.exports = { validate, quarantine, seal, open, sha, publish, retrieve, blobStore, restoreMedia }
