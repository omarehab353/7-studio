// In-memory storage only. No environment credentials or local archives required.
const assert = require('node:assert/strict')
const { randomBytes, randomUUID } = require('node:crypto')
const { publish, retrieve, restoreMedia, validate, open } = require('../scripts/portable.cjs')
async function run() {
  const objects = new Map()
  const store = {
    create: async (k, v) => {
      assert(!objects.has(k))
      objects.set(k, Buffer.from(v))
    },
    read: async (k) => Buffer.from(objects.get(k)),
    list: async (p) => [...objects.keys()].filter((k) => k.startsWith(p)),
  }
  const key = randomBytes(32).toString('hex'),
    image = randomUUID(),
    prefix = 'drills/' + randomUUID() + '/'
  const bytes = await require('sharp')({
    create: { width: 10, height: 11, channels: 3, background: 'red' },
  })
    .webp()
    .toBuffer()
  const payload = {
    version: 1,
    data: {
      users: [{ image }],
      sessions: [{ test: true }],
      resets: [{}],
      bookings: [],
      services: [],
      barbers: [],
      shops: [],
      branches: [],
    },
    images: { [image]: bytes.toString('base64') },
  }
  const meta = { kind: 'synthetic', ttl: 1, sourceAt: new Date().toISOString(), release: '0'.repeat(40) }
  await assert.rejects(publish({ ...store, read: async () => Buffer.alloc(0) }, payload, key, meta))
  assert(![...objects.keys()].some((x) => x.endsWith('.verified')))
  const path = await publish(store, payload, key, meta)
  const { snapshot } = await retrieve(store, path, key)
  assert.equal(payload.data.sessions.length, 1)
  assert.equal(snapshot.data.sessions.length + snapshot.data.resets.length, 0)
  const cipher = await store.read(path.replace('.verified', ''))
  await assert.rejects(open(cipher, randomBytes(32).toString('hex')))
  cipher[50] ^= 1
  await assert.rejects(open(cipher, key))
  for (const images of [
    {},
    { [image]: 'YWJj' },
    { ...payload.images, [randomUUID()]: payload.images[image] },
  ])
    await assert.rejects(validate({ ...payload, images }))
  await assert.rejects(
    validate({ ...payload, data: { ...payload.data, users: [{ image }, { image }] } }),
  )
  for (let i = 0; i < 2; i++)
    assert.deepEqual(await (await restoreMedia(store, prefix, snapshot))('get', image), bytes)
  const file = prefix + image + '.webp'
  objects.set(file, Buffer.alloc(1))
  await assert.rejects(restoreMedia(store, prefix, snapshot))
  assert.equal(objects.get(file).length, 1)
  console.log(
    'Portable encryption, failed readback, media inventory, quarantine, corruption and retry passed',
  )
  const { PGlite } = require('../.cache/recovery-tools/node_modules/@electric-sql/pglite')
  const db = new PGlite()
  try {
    await db.exec(require('node:fs').readFileSync('database/repository.sql', 'utf8'))
    const value = { ...snapshot.data, name: "O'Neil & <company>" }
    const set = (tx) => tx.query('update studio.repository set payload=$1 where id=1', [value])
    const get = async () =>
      (await db.query('select payload from studio.repository where id=1')).rows[0].payload
    const initial = await get()
    await assert.rejects(
      db.transaction(async (tx) => {
        await set(tx)
        throw Error('rollback')
      }),
      /rollback/,
    )
    assert.deepEqual(await get(), initial)
    await db.transaction(set)
    assert.deepEqual(await get(), value)
    console.log('Isolated rollback, retry and literal storage passed')
  } finally {
    await db.close()
  }
}
run().catch((e) => {
  console.error('Portable test failed', e.name, e.code)
  process.exitCode = 1
})
