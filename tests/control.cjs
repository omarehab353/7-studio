const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const { chromium } = require('playwright')
const { cairoDay, cairoInstant } = require('../js/rules.js')
const strict = require('node:assert/strict')
strict.equal(cairoDay(Date.parse('2026-01-01T21:30:00Z')), '2026-01-01')
strict.equal(cairoDay(Date.parse('2026-07-01T21:30:00Z')), '2026-07-02')
strict.equal(cairoInstant('2026-01-01', 600), Date.parse('2026-01-01T08:00:00Z'))
strict.equal(cairoInstant('2026-07-01', 600), Date.parse('2026-07-01T07:00:00Z'))
strict.ok(Number.isNaN(cairoInstant('2026-04-24', 30)))
const { availableTimes } = require('../js/rules.js')
for (const name of [
  'DATABASE_URL',
  'STUDIO_STORAGE',
  'BLOB_READ_WRITE_TOKEN',
  'APP_ORIGIN',
  'VERCEL',
  'STUDIO_ADMIN_TOTP',
  'STUDIO_LOCAL_ONLY',
  'NODE_ENV',
])
  delete process.env[name]
process.env.STUDIO_DIRECTORY = require('node:fs').mkdtempSync(
  require('node:path').join(require('node:os').tmpdir(), 'studio-private-'),
)
const password = crypto.randomUUID() + 'Aa2!',
  salt = crypto.randomBytes(24).toString('hex')
const username = 'private-test'
process.env.STUDIO_ADMIN = [
  username,
  salt,
  crypto.pbkdf2Sync(password, salt, 600000, 32, 'sha256').toString('hex'),
].join(':')
const { transaction } = require('../database/store.cjs')
const app = require('../server.cjs')
const date = '2099-02-01'
const service = { id: 'v', name: 'Haircut', shop: 's', duration: 30, price: 150 }
const barber = {
  id: 'p',
  name: 'Ali',
  branch: 'b',
  hours: Array.from({ length: 7 }, () => [660, 1200]),
  blocks: [],
  services: ['v'],
}
const slots = (d = date, b = []) => availableTimes(barber, service, d, null, b)
assert.equal(slots().length, 18)
barber.interval = 60
assert.equal(slots().length, 9)
barber.breaks = [{ start: 720, end: 780, weekday: null }]
barber.blocks = [{ date, start: 780, end: 840 }]
assert.deepEqual(slots().slice(0, 2), [660, 840])
barber.hours = Array.from({ length: 7 }, () => [1380, 120])
barber.interval = 30
assert.deepEqual(slots(), [0, 30, 60, 90, 1380, 1410])
assert.deepEqual(
  slots(date, [{ date: '2099-01-31', barber: 'p', time: 1410, duration: 90, status: 0, id: 'prior' }]),
  [60, 90, 1380, 1410],
)
barber.hours = Array.from({ length: 7 }, () => [660, 1200])
barber.blocks.push({ date: '2099-02-02', start: 0, end: 1440 })
assert.equal(slots('2099-02-02').length, 0)
async function run() {
  const server = app.listen(0, '127.0.0.1')
  await require('events').once(server, 'listening')
  const root = 'http://127.0.0.1:' + server.address().port
  const browser = await chromium.launch({ channel: 'msedge' })
  const errors = []
  const page = await browser.newPage({ viewport: { width: 375, height: 850 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(5000)
  const post = async (op, r, token = '', extra = {}) =>
    (
      await fetch(root + '/api/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: token },
        body: JSON.stringify({ op, r, ...extra }),
      })
    ).json()
  const register = (role) =>
    post('register', {
      email: role + '@example.org',
      name: role,
      phone: '00000000000',
      password,
      role,
      businessName: 'Studio',
    })
  try {
    assert.equal((await register('super_admin')).code, 'invalid')
    const owner = await register('business_owner'),
      customer = await register('customer')
    await transaction((d) => {
      d.shops.push({ id: 's', owner: owner.user, name: 'Elite', policy: 2, photo: 0 })
      d.branches.push({ id: 'b', shop: 's', name: 'Main' })
      d.services.push(service)
      d.barbers.push(barber, { ...barber, id: 'p2', name: 'Omar', blocks: [] })
    })
    const book = () =>
      post(
        'book',
        { service: 'v', barber: 'p', date, time: 660, price: 150, duration: 30 },
        customer.token,
      )
    for (const token of ['', owner.token, customer.token]) {
      const r = await fetch(root + '/control', { headers: { authorization: token } })
      assert(!(await r.text()).includes('subscriptions'))
      const blocked = await fetch(root + '/control', {
        method: 'POST',
        headers: { authorization: token, 'Content-Type': 'application/json', Origin: root },
        body: JSON.stringify({ action: 'load', role: 'super_admin' }),
      })
      assert.equal(blocked.status, 403)
    }
    await page.goto(root + '/control')
    await page.fill('[name=username]', username)
    await page.fill('[name=password]', password)
    await page.click('form button')
    await page.waitForSelector('.grid')
    await page.reload()
    await page.waitForSelector('.grid')
    assert((await page.context().cookies()).some((x) => x.httpOnly && x.sameSite === 'Strict'))
    const change = async (selector, fields = {}) => {
      await page.locator(selector).first().click()
      for (const [key, value] of Object.entries(fields))
        await page.fill('dialog [name=' + key + ']', value)
      await page.fill('dialog [name=password]', password)
      await page.click('dialog .active')
      await page.waitForSelector('dialog', { state: 'hidden' })
      await page.waitForFunction(() => !document.querySelector('#message').textContent)
    }
    await require('./discount.cjs')({
      root,
      page,
      browser,
      customer,
      owner,
      transaction,
      password,
      post,
    })
    await page.click('[data-tab="3"]')
    await change('#results button', { note: 'Private reason' })
    assert.equal((await book()).code, 'closed')
    assert(!JSON.stringify(await post('load')).includes('Private reason'))
    await change('#results button')
    const item = await book()
    assert.equal(item.data.bookings.length, 1)
    const visit = item.data.bookings[0]
    await post('status', {}, owner.token, { id: visit.id, status: 1 })
    await post('review', { rating: 5, text: 'Great visit' }, customer.token, { id: visit.id })
    await page.click('#refresh')
    await page.waitForFunction(() => !document.querySelector('#message').textContent)
    await page.click('[data-tab="4"]')
    await change('#results button', { note: 'Moderated' })
    assert.equal((await post('load')).data.reviews.length, 0)
    await change('#results button')
    assert.equal((await post('load')).data.reviews[0].text, 'Great visit')
    await page.click('[data-tab="5"]')
    await change('#results button', { plan: 'Basic', end: '2099-03-01' })
    await page.click('[data-tab="6"]')
    await page.click('#results button')
    await page.check('[name=bookingsClosed]')
    await page.fill('[name=announcement]', 'Maintenance')
    await page.fill('dialog [name=password]', password)
    await page.click('dialog .active')
    await page.waitForSelector('dialog', { state: 'hidden' })
    assert.equal((await book()).code, 'closed')
    await page.click('[data-tab="7"]')
    assert.match(await page.innerText('#results'), /suspend/)
    await require('./management.cjs')({
      browser,
      root,
      page,
      post,
      customer,
      owner,
      password,
      transaction,
      change,
    })
    await page.click('#lang')
    await page.waitForSelector('.grid')
    assert.equal(await page.getAttribute('html', 'dir'), 'rtl')
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.click('#out')
    await page.waitForSelector('.login')
    await transaction((d) => {
      assert.equal(d.subscriptions.length, 1)
      d.settings = {}
    })
    await require('./calendar.cjs')({
      root,
      browser,
      transaction,
      post,
      password,
      customer: await register('customer'),
      owner: await post('login', { email: 'other@example.org', role: 'business_owner', password }),
    })
    const next = await browser.newPage({ viewport: { width: 375, height: 820 } })
    next.on('pageerror', (e) => errors.push(e.message))
    next.setDefaultTimeout(5000)
    await next.goto(root + '/book/s/b/v/p/2099-02-02')
    await next.waitForSelector('.date-strip')
    assert(await next.isDisabled('[data-date="2099-02-02"]'))
    assert.match(await next.innerText('main'), /No appointments available/)
    assert(!/Local archive|Return to server/i.test(await next.innerText('footer')))
    for (const width of [375, 1280]) {
      await next.setViewportSize({ width, height: 820 })
      assert(await next.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await next.click('.lang')
    }
    await next.click('[data-do=anotherDay]')
    await next.click('a[href*="on=2099"]')
    await next.locator('.stack a.panel').last().click()
    await next.waitForSelector('.slots a')
    await next.click('[data-date="2099-02-03"]')
    await next.waitForSelector('[data-date="2099-02-03"][aria-current]')
    for (let i = 0; i < 5; i++) {
      await page.fill('[name=username]', username)
      await page.fill('[name=password]', 'incorrect')
      const response = page.waitForResponse((r) => r.request().method() === 'POST')
      await page.click('form button')
      assert.equal((await response).status(), i === 4 ? 429 : 401)
    }
    assert.deepEqual(errors, [])
    console.log(
      'Private access, suspension, audit, reviews, plans, controls, rate limiting, overnight slots and bilingual date selector passed',
    )
  } finally {
    await browser.close()
    server.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
