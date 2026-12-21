// Local recovery defaults to no external service. Portable drills can use a dedicated private media store.
const started = Date.now()
const portable = require('./portable.cjs')
const remote = process.argv[2] === 'restore'
const secret = remote ? process.env.RECOVERY_SECRET : null
const privateMedia = remote
  ? portable.blobStore(process.env.BLOB_READ_WRITE_TOKEN, process.env.EXPECTED_STORE)
  : null
delete process.env.RECOVERY_SECRET
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto'),
  assert = require('node:assert/strict')
for (const name of [
  'DATABASE_URL',
  'STUDIO_STORAGE',
  'STUDIO_LOCAL_ONLY',
  'VERCEL',
  'STUDIO_ADMIN',
  'GMAIL_USER',
  'GMAIL_APP_PASSWORD',
  'APP_ORIGIN',
  'GOOGLE_CLIENT_ID',
  'GEOAPIFY_API_KEY',
  'GOOGLE_MAPS_API_KEY',
  'BLOB_READ_WRITE_TOKEN',
  'NODE_ENV',
])
  delete process.env[name]
const { PGlite } = require('../.cache/recovery-tools/node_modules/@electric-sql/pglite')
const { archive, unpack } = require('./backup.cjs'),
  verify = require('./check-integrity.cjs')
const store = require('../database/store.cjs')
const loyalty = require('../database/loyalty.cjs')
const password = crypto.randomUUID() + '!A1a'
let stage = 'initialization'
const uid = crypto.randomUUID
function fixture() {
  const users = ['customer', 'business_owner'].map((role) => {
    const id = uid()
    return {
      role,
      id,
      email: id + '@example.invalid',
      phone: '00000000000',
      name: 'Recovery test',
      image: uid(),
      rewards: [],
      favorites: [],
      verifier: crypto.pbkdf2Sync(password, id, 600000, 32, 'sha256').toString('hex'),
    }
  })
  const shop = uid(),
    branch = uid(),
    barber = uid(),
    service = uid()
  const d = {
    users,
    sessions: [],
    shops: [{ id: shop, owner: users[1].id, name: 'Recovery Studio', image: uid(), policy: 1 }],
    branches: [{ id: branch, shop, name: 'Recovery branch' }],
    services: [{ id: service, shop, name: 'Haircut', price: 150, duration: 30 }],
    barbers: [
      {
        id: barber,
        branch,
        name: 'Test barber',
        image: uid(),
        hours: Array(7).fill([600, 1100]),
        services: [service],
        blocks: [],
        breaks: [],
      },
    ],
    bookings: [],
  }
  d.services.push({ id: uid(), shop, name: 'Beard Trim', price: 100, duration: 30 })
  d.barbers[0].services.push(d.services[1].id)
  assert(loyalty.manage(d, { action: 'adjust', id: users[0].id, points: 100, note: 'drill' }, 'fixture'))
  d.audit = [
    {
      action: 'adjust',
      result: 'ok',
      entry: d.adjustments[0].id,
      target: users[0].id,
      at: d.adjustments[0].at,
    },
  ]
  for (const used of [true, false]) {
    assert(
      loyalty.manage(
        d,
        { action: 'createGift', kind: 'percent', value: 25, points: 10, title: 'Recovery discount' },
        'fixture',
      ),
    )
    const link = d.rewardLinks.at(-1)
    loyalty.claim(d, link.key, users[0], assert)
    if (used) {
      const id = uid()
      const price = require('../database/discount.cjs').calculate(
        d,
        users[0],
        link.discountCode,
        service,
        assert,
        id,
        0,
      )
      d.bookings.push({
        id,
        shop,
        user: users[0].id,
        branch,
        service,
        barber,
        time: 660,
        duration: 30,
        title: 'Haircut',
        status: 1,
        completedAt: Date.parse('2025-01-04T10:00:00Z'),
        date: '2025-01-04',
        ...price,
      })
    }
  }
  return d
}
function counts(d) {
  return {
    customers: d.users.filter((u) => u.role === 'customer').length,
    owners: d.users.filter((u) => u.role === 'business_owner').length,
    ...Object.fromEntries(
      'shops branches services barbers bookings rewardLinks adjustments audit adminNotes subscriptions reviews'
        .split(' ')
        .map((k) => [k, d[k]?.length || 0]),
    ),
    settings: Object.keys(d.settings || {}).length,
    history: d.users.reduce((n, u) => n + loyalty.history(d, u).length, 0),
    points: d.users.reduce((n, u) => n + loyalty.balance(d, u), 0),
    codes: [...(d.rewardLinks || []), ...(d.discountRewards || [])].filter((x) => x.discountCode).length,
    discounted: d.bookings.filter((x) => x.discountCode).length,
  }
}
async function drill(synthetic) {
  let extra, source
  const times = {}
  let elapsed = started
  function mark(name) {
    times[name] = Date.now() - elapsed
    elapsed = Date.now()
  }
  if (remote) {
    const dir = process.env.DRILL_DIR
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'))
    const bytes = fs.readFileSync(path.join(dir, 'archive.s7'))
    assert.equal(portable.sha(bytes), manifest.sha256)
    assert.equal(bytes.length, manifest.size)
    const decoded = await portable.open(bytes, secret)
    assert.deepEqual(decoded.meta, manifest.meta)
    assert.equal(decoded.meta.object.split('/')[1], process.argv[3])
    source = decoded.snapshot
    extra = synthetic ? structuredClone(source.data) : fixture()
    console.log(
      'Source UTC, age ms, payload sha256',
      decoded.meta.sourceAt,
      Date.now() - Date.parse(decoded.meta.sourceAt),
      portable.sha(JSON.stringify(source.data)),
    )
    mark('open')
  } else {
    stage = 'archive'
    const dir = synthetic
      ? fs.mkdtempSync(path.join(require('os').tmpdir(), 'studio-drill-'))
      : path.join(process.env.LOCALAPPDATA, '7-STUDIO', 'Backups')
    extra = fixture()
    if (synthetic) {
      let index = 0
      await archive(dir, JSON.parse(JSON.stringify(extra)), () =>
        require('sharp')({
          create: {
            width: 24,
            height: 24,
            channels: 3,
            background: ['blue', 'red', 'green', 'orange'][index++],
          },
        })
          .webp()
          .toBuffer(),
      )
    }
    const file = fs
      .readdirSync(dir)
      .filter((f) => /^studio-\d{13}\.dpapi\.verified$/.test(f))
      .sort()
      .at(-1)
    const full = path.join(dir, file)
    if (synthetic) {
      const altered = fs.readFileSync(full)
      altered[Math.floor(altered.length / 2)] ^= 1
      const invalid = path.join(dir, 'invalid.dpapi')
      fs.writeFileSync(invalid, altered, { flag: 'wx' })
      assert.throws(() => unpack(invalid))
      console.log('Corrupt encrypted archive rejected PASS')
    }
    source = unpack(full)
    console.log(
      synthetic ? 'Synthetic' : 'Existing',
      file,
      fs.statSync(full).mtime.toISOString(),
      crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex'),
    )
    mark('open')
  }
  const { data, images } = source
  console.log('Audit counts', JSON.stringify(require('./audit.cjs')(data)))
  stage = 'restore'
  const db = new PGlite()
  await db.exec(fs.readFileSync(path.join(__dirname, '../database/repository.sql'), 'utf8'))
  await db.exec('create table pictures(id text primary key, bytes bytea not null)')
  await db.query('update studio.repository set payload=$1 where id=1', [data])
  const select = async (c) =>
    (await c.query('select payload from studio.repository where id=1')).rows[0].payload
  const restored = await select(db)
  assert.deepEqual(restored, data)
  console.log('Source', JSON.stringify(counts(data)), 'Restored', JSON.stringify(counts(restored)))
  for (const b of restored.bookings)
    assert(
      [0, 1, 2, 3].includes(b.status) &&
        (b.price === null || (Number.isFinite(b.price) && b.price >= 0)),
    )
  mark('database')
  stage = 'integrity'
  const checks = (await verify(db)).rows[0]
  console.log('Integrity', JSON.stringify(checks))
  assert(Object.values(checks).every(Boolean))
  mark('integrity')
  stage = 'media'
  const refs = new Set(
    [...data.users, ...data.shops, ...data.barbers].map((x) => x.image).filter(Boolean),
  )
  assert.deepEqual(refs, new Set(Object.keys(images)))
  let total = 0
  for (const id of refs) {
    const bytes = Buffer.from(images[id], 'base64')
    assert.equal((await require('sharp')(bytes).metadata()).format, 'webp')
    await require('sharp')(bytes).raw().toBuffer()
    await db.query('insert into pictures values ($1,$2)', [id, bytes])
    total += bytes.length
  }
  console.log('Restored WebP count and bytes', refs.size, total)
  store.media = async (method, id) => {
    assert.equal(method, 'get')
    return Buffer.from((await db.query('select bytes from pictures where id=$1', [id])).rows[0].bytes)
  }
  for (const id of refs) {
    const restoredImage = await store.media('get', id)
    assert(Buffer.isBuffer(restoredImage))
    assert.equal(restoredImage.toString('base64'), images[id])
  }
  store.read = async (work) => work(await select(db))
  store.transaction = (work) =>
    db.transaction(async (c) => {
      const d = await select(c),
        result = work(d)
      await c.query('update studio.repository set payload=$1 where id=1', [d])
      return result
    })
  if (remote && refs.size)
    store.media = await portable.restoreMedia(privateMedia, 'drills/' + uid() + '/', source)
  mark('media')
  stage = 'quarantine'
  await store.transaction((d) => {
    portable.quarantine(d)
    if (remote && synthetic) {
      assert.equal(d.users.length, 2)
      for (const u of d.users) {
        assert.equal(u.email, u.id + '@example.invalid')
        u.verifier = crypto.pbkdf2Sync(password, u.id, 600000, 32, 'sha256').toString('hex')
      }
    }
    if (!synthetic) for (const k of Object.keys(extra)) (d[k] ??= []).push(...extra[k])
  })
  await store.read((d) => {
    for (const k of ['sessions', 'adminSessions', 'resets', 'nonces', 'limits'])
      assert.equal(d[k].length, 0)
    assert(!d.adminGuard)
  })
  await exercise(extra, images, synthetic)
  mark('application')
  console.log('Recovery ms', JSON.stringify(times), Date.now() - started)
  await db.close()
}
async function exercise(extra, images, synthetic) {
  stage = 'app'
  const app = require('../server.cjs')
  const gate = crypto.randomBytes(32).toString('hex')
  const server = require('node:http')
    .createServer((req, res) => {
      if (req.headers['x-drill'] !== gate) {
        res.writeHead(403)
        res.end()
        return
      }
      app(req, res)
    })
    .listen(0, '127.0.0.1')
  await require('events').once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const root = 'http://127.0.0.1:' + address.port
  const browser = await require('playwright').chromium.launch({ channel: 'msedge' })
  try {
    for (const u of extra.users) {
      const role = u.role === 'customer' ? 'customer' : 'owner'
      stage = role + ' login'
      const p = await browser.newPage({ serviceWorkers: 'block', extraHTTPHeaders: { 'x-drill': gate } })
      await p.route('**/*', (route) =>
        route
          .request()
          .url()
          .startsWith(root + '/')
          ? route.continue()
          : route.abort(),
      )
      p.setDefaultTimeout(10000)
      await p.goto(root + '/login/' + role)
      await p.fill('[name=email]', u.email)
      await p.fill('[name=password]', password)
      await p.click('#auth .gold')
      await p.waitForSelector('.dashboard')
      await p.reload()
      await p.waitForSelector('.dashboard')
      stage = role + ' data'
      const post = async (payload) =>
        p.request.post(root + '/api/studio', { headers: { 'X-Studio-Client': 'web' }, data: payload })
      const loaded = await (await post({ op: 'load' })).json()
      assert.equal(loaded.user, u.id)
      assert(loaded.data.shops.some((s) => s.id === extra.shops[0].id))
      assert(loaded.data.branches.some((b) => b.shop === extra.shops[0].id))
      assert.equal(loaded.data.bookings[0].price, 112.5)
      assert.equal(loaded.data.bookings[0].status, 1)
      assert(loaded.data.barbers.some((x) => x.id === extra.barbers[0].id))
      assert(loaded.data.services.some((x) => x.id === extra.services[0].id))
      if (synthetic) {
        stage = role + ' images'
        for (const id of [u.image, extra.shops[0].image, extra.barbers[0].image]) {
          const r = await post({ op: 'picture', id })
          assert.equal(r.status(), 200)
          assert.equal((await r.body()).toString('base64'), images[id])
        }
      }
      if (role === 'customer') {
        stage = 'rewards'
        const self = loaded.data.users.find((x) => x.id === u.id)
        assert.equal(self.balance, 130)
        assert.equal(self.transactions.length, 4)
        const used = self.codes.find((c) => c.state === 'used')
        assert.equal(
          (
            await post({
              op: 'quote',
              r: { service: extra.services[0].id, discountCode: used.discountCode },
            })
          ).status(),
          409,
        )
        assert.equal(
          (await post({ op: 'claimGift', r: { key: extra.rewardLinks[0].key } })).status(),
          409,
        )
        assert.equal(
          self.codes.find((c) => c.state === 'used').discountCode,
          loaded.data.bookings[0].discountCode,
        )
        const code = self.codes.find((c) => c.state === 'available').discountCode
        const quote = await (
          await post({ op: 'quote', r: { service: extra.services[0].id, discountCode: code } })
        ).json()
        assert.equal(quote.price, 112.5)
        if (synthetic) {
          stage = 'catalog redemption'
          // Older encrypted test fixtures predate the service eligibility guard.
          if (extra.services.length === 1)
            await store.transaction((d) => {
              const beard = {
                id: uid(),
                shop: d.shops[0].id,
                name: 'Beard Trim',
                price: 100,
                duration: 30,
              }
              d.services.push(beard)
              d.barbers[0].services.push(beard.id)
            })
          await p.goto(root + '/customer/rewards')
          await p.click('[data-do="redeem 0"]')
          await p.waitForFunction(() => document.querySelectorAll('main code').length === 3)
          await p.reload()
          await p.waitForFunction(() => document.querySelectorAll('main code').length === 3)
          const updated = (await (await post({ op: 'load' })).json()).data.users.find(
            (x) => x.id === u.id,
          )
          assert.equal(updated.balance, 30)
          const beard = updated.codes.find((x) => x.catalog === 0)
          assert(beard.discountCode)
          const wrongService = await post({
            op: 'quote',
            r: { service: extra.services[0].id, discountCode: beard.discountCode },
          })
          assert.equal(wrongService.status(), 409)
          console.log('Loyalty button, persistence and wrong-service rejection PASS')
        }
        stage = 'availability'
        await p.goto(
          root +
            '/book/' +
            [extra.shops[0], extra.branches[0], extra.services[0], extra.barbers[0]]
              .map((x) => x.id)
              .join('/') +
            '/2099-02-01/660',
        )
        await p.waitForSelector('#discountEntry')
        await p.fill('#discountEntry', code)
        await p.click('[data-do=applyDiscount]')
        await p.waitForSelector('#quote strong')
        assert((await p.innerText('#quote')).includes('112.50'))
        await p.click('[data-do=confirm]')
        await p.waitForURL('**/customer/bookings')
        const updated = await (await post({ op: 'load' })).json()
        assert(
          updated.data.bookings.some(
            (b) => b.status === 0 && b.discountCode === code && b.price === 112.5,
          ),
        )
      }
      await p.close()
      console.log(role, 'application checks PASS')
    }
  } finally {
    await browser.close()
    server.close()
  }
}
module.exports = { fixture }
if (require.main === module)
  (async () => {
    if (remote) return drill(process.argv[3] === 'synthetic')
    if (process.argv.includes('--synthetic')) return drill(true)
    await drill(false)
    // Load a fresh app and database so captured store references cannot cross drills.
    const child = require('node:child_process').spawnSync(
      process.execPath,
      [__filename, '--synthetic'],
      {
        stdio: 'inherit',
        windowsHide: true,
      },
    )
    assert.equal(child.status, 0)
  })().catch((e) => {
    console.error(
      'Drill failed',
      stage,
      e.name,
      e.code,
      String(e.stack)
        .split('\n')
        .filter((l) => l.includes('recovery.cjs:'))
        .slice(-3),
    )
    process.exitCode = 1
  })
