const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const cloud = process.argv.includes('--cloud-test')
const suffix = cloud ? '-' + require('crypto').randomUUID() : ''
const emailFor = (role) => role + suffix + '@example.org'
if (cloud) {
  assert(process.env.DATABASE_URL && process.env.BLOB_READ_WRITE_TOKEN)
  // This test hosts Express on HTTP loopback with Preview's database and blob store.
  delete process.env.VERCEL
  process.env.NODE_ENV = 'test'
  process.env.STUDIO_STORAGE = 'cloud'
} else {
  for (const name of [
    'DATABASE_URL',
    'BLOB_READ_WRITE_TOKEN',
    'VERCEL',
    'STUDIO_STORAGE',
    'STUDIO_LOCAL_ONLY',
  ])
    delete process.env[name]
  process.env.STUDIO_DIRECTORY = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'studio-test-'))
}
const providerFixture = process.argv.includes('--google-fixture')
if (providerFixture) {
  assert(!cloud && process.env.STUDIO_DIRECTORY)
  process.env.GOOGLE_CLIENT_ID = 'isolated.invalid'
  require('google-auth-library').OAuth2Client.prototype.verifyIdToken = async ({ idToken }) => ({
    getPayload: () => ({
      sub: 'test-profile',
      name: 'customer',
      email: emailFor('customer'),
      email_verified: true,
      nonce: idToken,
    }),
  })
}
const app = require('../server.cjs')
const { migrateSlugs, renameSlug } = require('../js/rules.js')
const legacy = [
  { name: 'Elite', slug: 'elite', id: 's1' },
  { name: 'Elite', id: 's2' },
]
migrateSlugs(legacy)
const snapshot = structuredClone(legacy)
migrateSlugs(legacy)
assert.deepEqual(legacy, snapshot)
assert.notEqual(legacy[0].slug, legacy[1].slug)
assert.deepEqual(legacy[0].aliases, ['elite'])
assert(!renameSlug(legacy, legacy[0], 'Bad URL'))
async function run() {
  if (cloud) {
    const empty = await require('../database/store.cjs').transaction(
      (d) => !d.shops.length && !d.users.length,
    )
    assert(empty, 'Cloud test requires an unused staging database')
  }
  let fixtureLink
  const server = app.listen(0, '127.0.0.1')
  await require('node:events').once(server, 'listening')
  const root = 'http://127.0.0.1:' + server.address().port
  const browser = await chromium.launch({ channel: 'msedge' })
  const errors = []
  const page = async () => {
    const p = await browser.newPage({ viewport: { width: 390, height: 840 } })
    if (providerFixture)
      await p.route('https://accounts.google.com/gsi/client', (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          body: "window.google={accounts:{id:{initialize(config){this.testConfig=config},renderButton(box){const button=document.createElement('button');button.type='button';button.textContent='Isolated test';button.onclick=()=>this.testConfig.callback({credential:this.testConfig.nonce});box.append(button)}}}}",
        }),
      )
    p.setDefaultTimeout(cloud ? 120000 : 6500)
    p.on('pageerror', (e) => errors.push(e.message))
    if (cloud)
      p.on('request', (r) => {
        if (r.url().endsWith('/api/studio') && r.postDataJSON()?.op === 'profile')
          console.log('Profile submission started')
      })
    p.on('response', (r) => {
      if (r.status() >= 400) r.json().then((data) => console.log(data.code))
    })
    return p
  }
  async function api(payload, token = '') {
    if (typeof token === 'object') {
      const result = await token.request.post(root + '/api/studio', {
        headers: { 'X-Studio-Client': 'web' },
        data: payload,
      })
      return result.json()
    }
    const resp = await fetch(root + '/api/studio', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: token },
      body: JSON.stringify(payload),
    })
    return resp.json()
  }
  const password = require('crypto').randomUUID() + '!Ax1'
  async function sign(p, role, register = true, pending = '') {
    await p.goto(root + '/' + (register ? 'register' : 'login') + '/' + role)
    if (providerFixture && role === 'customer') {
      await p.reload()
      await p.click('#googleButton button')
      if (register) {
        await p.click('dialog [data-do=close]')
        assert.equal(await p.evaluate(() => currentRole()), 'guest')
        await p.click('#googleButton button')
        await p.fill('#googleProfile [name=name]', 'customer')
        await p.fill('#googleProfile [name=phone]', '01001111222')
        await p.click('#googleProfile .gold')
        await p.waitForSelector('[data-do=confirm]')
        assert.equal(p.url(), pending)
      } else await p.waitForSelector('.dashboard')
      return
    }
    if (pending) await p.reload()
    if (register) {
      await p.fill('[name=name]', role)
      await p.fill('[name=phone]', '01001111222')
      if (role === 'owner') await p.fill('[name=businessName]', 'Elite')
      await p.fill('[name=password]', 'abc')
      assert(await p.isDisabled('#auth .gold'))
      await p.fill('[name=confirmPassword]', password)
    }
    await p.fill('[name=email]', emailFor(role))
    await p.fill('[name=password]', password)
    await p.click('#auth .gold')
    if (pending) {
      await p.waitForSelector('[data-do=confirm]')
      assert.equal(p.url(), pending)
      return
    }
    await p.waitForSelector('.dashboard')
    await p.reload()
    await p.waitForSelector('.dashboard')
    assert.equal(await p.evaluate(() => currentRole()), role === 'owner' ? 'business_owner' : 'customer')
    assert.equal(await p.evaluate(() => document.cookie.includes('studio-session')), false)
  }
  async function upload(p, color) {
    const buffer = await require('sharp')({
      create: { width: 64, height: 70, channels: 3, background: color },
    })
      .png()
      .toBuffer()
    await p.setInputFiles('.photo-edit input', { name: 'upload.png', mimeType: 'image/png', buffer })
    await p.waitForSelector('.photo-edit img.ready[src^="data:image/webp"]')
  }
  async function profile(p, role) {
    const go = () => p.click('aside a[href$="/' + (role === 'owner' ? 'settings' : 'profile') + '"]')
    let last
    for (const color of ['red', 'blue', null, 'green']) {
      if (cloud) console.log('profile', role, color)
      if (color === 'red') await go()
      await p.waitForSelector('main:not([aria-busy]) #profile')
      if (color) await upload(p, color)
      else await p.click('[data-do=clearPhoto]')
      const wait = p.waitForResponse(
        (r) => r.url().endsWith('/api/studio') && r.request().postDataJSON()?.op === 'profile',
      )
      await p.click('#profile .gold')
      assert((await wait).ok())
      await p.waitForFunction((old) => session().image !== old, last)
      last = await p.evaluate(() => session().image)
      if (color) await p.waitForSelector('aside img.ready')
      else assert.equal(last, null)
    }
    await p.click('[data-do=logout]')
    await p.waitForSelector('header .login')
    await p.reload()
    await p.waitForSelector('header .login')
    await sign(p, role, false)
    await p.waitForSelector('aside img.ready')
    assert.equal((await api({ op: 'picture', id: last })).code, 'denied')
  }
  try {
    for (const role of ['business_owner', 'customer'])
      assert.equal(
        (await api({ op: 'register', r: { role, email: 'abc@example.org', password: 'weak' } })).code,
        'weak',
      )
    for (const path of ['/owner/reports', '/customer/rewards']) {
      const denied = await fetch(root + path, { redirect: 'manual' })
      assert.equal(denied.status, 302)
      assert.equal(denied.headers.get('location'), '/login?next=' + encodeURIComponent(path))
    }
    const o = await page()
    await sign(o, 'owner')
    await profile(o, 'owner')
    const wrong = await o.request.get(root + '/customer/profile', { maxRedirects: 0 })
    assert.equal(wrong.headers().location, '/owner')
    for (const table of ['shops', 'branches', 'services', 'barbers', 'shops']) {
      await o.click('aside a[href$="/' + table + '"]')
      await o.click('[data-do="edit ' + table + '"]')
      await o.fill('dialog [name=name]', table === 'shops' ? 'Elite' : table)
      if (table === 'services') await o.fill('[name=price]', '150')
      if (table === 'barbers') await o.check('dialog [type=checkbox]')
      if (['shops', 'barbers'].includes(table)) await upload(o, 'yellow')
      await o.click('dialog .gold')
      await o.waitForSelector('dialog', { state: 'hidden' })
    }
    const [shop, other] = await o.evaluate(() => db.shops)
    assert.notEqual(shop.image, other.image)
    assert.notEqual(shop.slug, other.slug)
    for (const table of ['shops', 'barbers']) {
      await o.click('aside a[href$="/' + table + '"]')
      for (const color of ['blue', null, 'red']) {
        await o
          .locator('[data-do^="edit ' + table + ' "]')
          .first()
          .click()
        if (color) await upload(o, color)
        else await o.click('dialog [data-do=clearPhoto]')
        await o.click('dialog .gold')
        await o.waitForSelector('dialog', { state: 'hidden' })
        assert.equal(await o.evaluate((t) => !!db[t][0].image, table), !!color)
      }
    }
    await o.click('aside a[href$="/shops"]')
    const old = root + '/shop/' + shop.slug
    await o.click('[data-do="edit shops ' + shop.id + '"]')
    await o.fill('[name=slugBase]', 'new-name')
    o.once('dialog', (d) => d.accept())
    await o.click('dialog .gold')
    await o.waitForSelector('dialog', { state: 'hidden' })
    const outsider = await api({
      op: 'register',
      r: {
        name: 'Other',
        email: emailFor('other'),
        phone: '01001111223',
        password,
        businessName: 'Other',
        role: 'business_owner',
      },
    })
    assert.equal(
      (await api({ op: 'entity', table: 'shops', id: shop.id, r: shop }, outsider.token)).code,
      'denied',
    )
    const visitor = await page()
    await visitor.goto(old)
    await visitor.waitForSelector('.banner img.ready')
    assert(visitor.url().endsWith('new-name-' + shop.code))
    await visitor.reload()
    await visitor.waitForSelector('.stack img.ready')
    assert.equal(await visitor.innerText('h1'), 'Elite')
    const c = await page()
    await c.goto(old)
    await c.waitForSelector('.banner')
    await c.click('.banner .gold')
    await c.waitForSelector('.banner', { state: 'detached' })
    const token = c
    const checkCustomer = async () => {
      assert.equal(
        (await api({ op: 'entity', table: 'shops', id: shop.id, r: shop }, token)).code,
        'denied',
      )
      assert.equal(
        (await api({ op: 'profile', r: {}, image: 'data:image/png;base64,Zm9v' }, token)).code,
        'image',
      )
    }
    const firstChoice = await c.locator('.stack a.panel').first().getAttribute('href')
    await c.locator('.stack a.panel').first().click()
    await c.waitForFunction((previous) => {
      const next = document.querySelector('.stack a.panel')
      return next && next.getAttribute('href') !== previous
    }, firstChoice)
    await c.locator('.stack a.panel').first().click()
    await c.fill('[name=slotDate]', await c.evaluate(() => day(4)))
    await c.waitForFunction(() => location.pathname.includes(day(4)))
    await c.locator('.slots a').first().click()
    const pending = c.url()
    await c.click('[data-do=confirm]')
    await c.waitForSelector('.role-card')
    await sign(c, 'customer', true, pending)
    await checkCustomer()
    assert.equal(
      (await c.request.get(root + '/owner/settings', { maxRedirects: 0 })).headers().location,
      '/customer',
    )
    await c.click('[data-do=confirm]')
    await c.waitForSelector('article .logo img.ready')
    await c.reload()
    await c.waitForSelector('article .logo img.ready')
    assert.equal(await c.locator('article').count(), 1)
    assert.match(await c.innerText('article'), /150 EGP/)
    const before = await c.evaluate(() => db.bookings[0])
    await c.click('article a.button')
    await c.locator('.slots a').first().click()
    await c.click('[data-do=confirm]')
    await c.waitForSelector('article .logo img.ready')
    const after = await c.evaluate(() => db.bookings)
    assert.equal(after.length, 1)
    assert.equal(after[0].id, before.id)
    assert.equal(after[0].history[0].time, before.time)
    assert.equal((await api({ op: 'book', r: after[0] }, token)).code, 'slot')
    await c.click('[data-do^="cancel "]')
    await c.click('[data-do^=cancelNow]')
    await c.waitForFunction(() => db.bookings[0].status === 2)
    await c.click('aside a[href$="/history"]')
    await c.waitForSelector('article .logo img.ready')
    assert.match(await c.innerText('article'), /Cancelled/)
    await profile(c, 'customer')
    const race = await Promise.all([1, 2].map(() => api({ op: 'book', r: after[0] }, token)))
    assert.equal(race.filter((x) => x.code === 'slot').length, 1)
    assert.equal(race.filter((x) => x.data).length, 1)
    await c.click('.lang')
    assert(await c.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await o.click('aside a[href$="/bookings"]')
    await o.waitForSelector('.visit')
    assert.match(await o.innerText('main'), /customer/)
    assert.equal(await o.locator('.visit').count(), 2)
    for (const item of await o.locator('.visit').all()) {
      await item.click()
      await o.waitForFunction(() => document.querySelectorAll('dialog img.ready').length === 3)
      assert.equal(await o.locator('dialog a[href="tel:01001111222"]').count(), 1)
      await o.click('dialog [data-do=close]')
    }
    const current = await api({ op: 'load' }, o)
    assert.equal(await o.locator('.visit-2').count(), 1)
    assert.equal(current.data.users.find((x) => x.email === emailFor('customer')).phone, '01001111222')
    for (const viewer of ['', outsider.token]) {
      const visible = await api({ op: 'load' }, viewer)
      assert(!visible.data.users.some((x) => x.email === emailFor('customer')))
    }
    const own = current.data.shops[0]
    await api({ op: 'entity', table: 'shops', id: own.id, r: { ...own, policy: 720 } }, o)
    const booked = current.data.bookings.find((b) => !b.status)
    assert.equal((await api({ op: 'cancel', id: booked.id }, token)).code, 'policy')
    assert.equal((await api({ op: 'book', id: booked.id, r: booked }, token)).code, 'policy')
    assert.equal((await api({ op: 'load' })).data.bookings.length, 0)
    if (cloud) {
      const second = await api({
        op: 'register',
        r: {
          email: emailFor('second'),
          name: 'Second',
          role: 'customer',
          phone: '00000000000',
          password,
        },
      })
      assert(second.user)
      const { transaction } = require('../database/store.cjs')
      const loyalty = require('../database/loyalty.cjs')
      fixtureLink = await transaction((d) => {
        const id = loyalty.manage(
          d,
          { action: 'createGift', points: 113, title: 'Isolated preview test' },
          'fixture',
        )
        return d.rewardLinks.find((x) => x.id === id)
      })
      const results = await Promise.all(
        [c, second.token, c, second.token].map((actor) =>
          api({ op: 'claimGift', r: { key: fixtureLink.key } }, actor),
        ),
      )
      assert.equal(results.filter((x) => x.data).length, 1)
      assert.equal(results.filter((x) => x.code === 'gift_redeemed').length, 3)
      await transaction((d) => {
        const entries = d.adjustments.filter((x) => x.link === fixtureLink.id)
        assert.equal(entries.length, 1)
        assert.equal(entries[0].amount, 113)
      })
      console.log('Preview PostgreSQL single-use race passed')
    }
    assert.deepEqual(errors, [])
    console.log(
      'Server accounts, media, access, slug migration, sharing, booking audit, cancellation and race passed',
    )
  } finally {
    await browser.close()
    server.close()
    if (cloud) {
      const { transaction, media } = require('../database/store.cjs')
      const images = await transaction((d) => {
        const emails = ['owner', 'customer', 'other', 'second'].map(emailFor)
        if (fixtureLink) {
          d.rewardLinks = d.rewardLinks.filter((x) => x.id !== fixtureLink.id)
          d.adjustments = (d.adjustments || []).filter((x) => x.link !== fixtureLink.id)
        }
        const created = d.users.filter((u) => emails.includes(u.email))
        const ids = created.map((u) => u.id)
        const shops = d.shops.filter((s) => ids.includes(s.owner))
        const branches = d.branches.filter((b) => shops.some((s) => s.id === b.shop))
        const barbers = d.barbers.filter((p) => branches.some((b) => b.id === p.branch))
        assert(d.bookings.every((b) => ids.includes(b.user) === shops.some((s) => s.id === b.shop)))
        d.users = d.users.filter((u) => !ids.includes(u.id))
        d.sessions = d.sessions.filter((s) => !ids.includes(s.user))
        d.bookings = d.bookings.filter((b) => !ids.includes(b.user))
        d.services = d.services.filter((v) => !shops.some((s) => s.id === v.shop))
        d.shops = d.shops.filter((s) => !shops.includes(s))
        d.branches = d.branches.filter((b) => !branches.includes(b))
        d.barbers = d.barbers.filter((p) => !barbers.includes(p))
        return [...created, ...shops, ...barbers].map((r) => r.image).filter(Boolean)
      })
      for (const image of images) await media('delete', image)
      console.log('Removed only this run’s isolated fixtures')
    }
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
