const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
for (const key of [
  'STUDIO_STORAGE',
  'STUDIO_LOCAL_ONLY',
  'VERCEL',
  'DATABASE_URL',
  'BLOB_READ_WRITE_TOKEN',
])
  delete process.env[key]
const marker = 'fixture-private-' + randomUUID()
Object.assign(process.env, {
  NODE_ENV: 'test',
  STUDIO_DIRECTORY: require('node:fs').mkdtempSync(
    require('node:path').join(require('node:os').tmpdir(), 'studio-contract-'),
  ),
  GOOGLE_CLIENT_ID: 'public.invalid',
  GEOAPIFY_API_KEY: marker,
  GMAIL_APP_PASSWORD: marker,
  GMAIL_USER: 'sender@example.invalid',
  APP_ORIGIN: 'https://example.invalid',
})
const { transaction, read } = require('../database/store.cjs')
const app = require('../server.cjs')
async function run() {
  const server = app.listen(0, '127.0.0.1')
  await require('node:events').once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port + '/api/studio'
  async function request(actor, body = { op: 'load' }, status = 200) {
    const headers = { 'Content-Type': 'application/json' }
    if (actor) headers['X-Studio-Client'] = 'web'
    if (actor?.cookie) headers.cookie = actor.cookie
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) })
    assert.equal(res.status, status)
    assert.equal(res.headers.get('cache-control'), 'private, no-store')
    const value = await res.json()
    assert(!JSON.stringify(value).includes(marker))
    assert(!('token' in value))
    if (body.op === 'register') {
      actor.cookie = res.headers.get('set-cookie').split(';')[0]
      actor.id = value.user
      assert(actor.id)
    }
    return value
  }
  try {
    const actors = []
    for (const role of ['customer', 'customer', 'business_owner', 'business_owner']) {
      const actor = {}
      await request(actor, {
        op: 'register',
        r: {
          role,
          name: role,
          businessName: 'Studio',
          email: actors.length + '@example.invalid',
          phone: '00000000000',
          password: randomUUID() + 'Aa1!',
        },
      })
      actors.push(actor)
    }
    await read((d) => {
      d.users = []
    })
    assert.equal(await read((d) => d.users.length), 4)
    const sessionExpiry = (d) => d.sessions.find((s) => s.user === actors[0].id)
    const upload = (image) => ({
      op: 'profile',
      r: { name: 'customer', email: '0@example.invalid', phone: '00000000000' },
      image,
    })
    await request({}, upload('data:image/png;base64,Zm9v'), 403)
    for (const format of ['png', 'jpeg', 'webp']) {
      const bytes = await require('sharp')({
        create: { width: 32, height: 32, channels: 3, background: 'red' },
      })
        .toFormat(format)
        .toBuffer()
      await request(actors[0], upload('data:image/' + format + ';base64,' + bytes.toString('base64')))
      const key = await read((d) => d.users.find((p) => p.id === actors[0].id).image)
      const saved = await require('../database/store.cjs').media('get', key)
      assert.equal((await require('sharp')(saved).metadata()).format, 'webp')
    }
    assert.equal(
      (await request(actors[0], upload('data:image/png;base64,' + 'A'.repeat(4000004)), 409)).code,
      'image',
    )
    await request(actors[0], upload(null))
    await transaction((d) => {
      const account = d.users.find((p) => p.id === actors[0].id)
      assert.equal(account.image, null)
      delete account.image // Restore the original registration fixture for the response contract.
    })
    const old = Date.now() + 600000
    await transaction((d) => {
      sessionExpiry(d).until = old
    })
    assert.equal((await request(actors[0])).user, actors[0].id)
    assert(await read((d) => sessionExpiry(d).until > old))
    const [a, b, owner, other] = actors
    await transaction((d) => {
      const extra = { internal: marker }
      d.settings = {
        announcement: 'Hello',
        bookingsClosed: false,
        customersClosed: true,
        shopsClosed: true,
        ...extra,
      }
      for (const u of d.users)
        Object.assign(u, { ...extra, googleSub: marker, rewards: [{ cost: 100, ...extra }] })
      d.shops = [{ id: 's', name: 'Studio', owner: owner.id, email: marker, phone: marker, ...extra }]
      d.branches = [{ id: 'br', shop: 's', name: 'Cairo', ...extra }]
      d.barbers = [{ id: 'p', branch: 'br', blocks: [{ start: 10, end: 20, ...extra }], ...extra }]
      d.services = [{ id: 'v', shop: 's', name: 'Cut', ...extra }]
      d.bookings = [
        { id: 'appt', shop: 's', user: a.id, status: 0, history: [{ time: 30, ...extra }], ...extra },
      ]
      d.reviews = [false, true].map((hidden) => ({
        hidden,
        user: a.id,
        booking: 'prior',
        shop: 's',
        branch: 'br',
        rating: 5,
        text: 'Good',
        createdAt: 1,
        ...extra,
      }))
    })
    for (const actor of [null, {}, ...actors]) {
      const { data, user, features } = await request(actor)
      assert.equal(user, actor?.id)
      assert.deepEqual(features, { google: 'public.invalid', geoapify: true, maps: true, reset: true })
      assert.deepEqual(data.settings, { announcement: 'Hello', bookingsClosed: false })
      assert.equal(data.shops[0].name, 'Studio')
      assert.equal(data.shops[0].owner, actor === owner ? owner.id : undefined)
      assert.equal('code' in data.shops[0], actor === owner)
      assert.equal(data.reviews.length, actor === a ? 2 : 1)
      assert.deepEqual(
        Object.keys(data.reviews[0]).sort(),
        [
          'shop',
          'branch',
          'rating',
          'text',
          'createdAt',
          ...(actor === a ? ['booking', 'hidden'] : []),
        ].sort(),
      )
      assert.deepEqual(
        data.bookings.map((x) => x.id),
        actor === a || actor === owner ? ['appt'] : [],
      )
      assert.deepEqual(
        data.users.map((x) => x.id).sort(),
        (actor === owner ? [a.id, owner.id] : user ? [user] : []).sort(),
      )
      for (const p of data.users) {
        assert(!('verifier' in p || 'googleSub' in p))
        if (p.id !== user) assert.deepEqual(Object.keys(p).sort(), ['email', 'id', 'name', 'phone'])
      }
    }
    for (const actor of [null, {}, a, b, other])
      await request(actor, { op: 'status', id: 'appt', status: 1 }, 403)
    await request(b, { op: 'cancel', id: 'appt' }, 403)
    await request(other, { op: 'entity', table: 'shops', id: 's', r: { removed: true } }, 403)
    await request(owner, { op: 'status', id: 'appt', status: 1 })
    assert.equal((await request(a)).data.bookings[0].status, 1)
    console.log(
      'Response contracts and booking permissions passed for anonymous, guest, two customers and two owners',
    )
  } finally {
    server.close()
  }
}
run()
