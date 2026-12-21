process.env.STUDIO_LOCAL_ONLY = 1
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const app = require('../server.cjs')
const parse = require('../js/maps.js')
;(async () => {
  delete process.env.GOOGLE_MAPS_API_KEY
  const browser = await chromium.launch({ channel: 'msedge' })
  const server = app.listen(0, '127.0.0.1')
  try {
    await require('node:events').once(server, 'listening')
    const root = 'http://127.0.0.1:' + server.address().port
    const resolve = async (url) =>
      (
        await fetch(root + '/api/maps/resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
        })
      ).json()
    assert.deepEqual(await resolve('https://maps.google.com/?q=30.123,31.456'), {
      latitude: 30.123,
      longitude: 31.456,
    })
    assert.throws(() => parse('https://www.google.com/maps?q=91,181'))
    assert.throws(() => parse('https://example.org/maps?q=30,31'))
    assert(parse('https://maps.app.goo.gl/ABC12').short)
    const realFetch = global.fetch
    global.fetch = async (url, ...args) => {
      if (url === 'https://maps.app.goo.gl/ABC12')
        return Response.redirect('https://www.google.com/maps?q=30.12,31.45')
      return realFetch(url, ...args)
    }
    assert.deepEqual(await resolve('https://maps.app.goo.gl/ABC12'), {
      latitude: 30.12,
      longitude: 31.45,
    })
    assert.equal((await resolve('https://www.google.com/maps/place/Cairo')).code, 'key')
    global.fetch = realFetch
    const p = await browser.newPage()
    p.setDefaultTimeout(3500)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    await p.addInitScript(() =>
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async (url) => (window.copied = url) },
      }),
    )
    const click = async (selector) => {
      await p.locator(selector).first().click()
      await p.waitForTimeout(90)
    }
    const visit = async (path) => {
      await p.goto(root + '/' + path)
      await p.waitForTimeout(100)
    }
    await visit('login/owner')
    await click('[data-do^=demo]')
    await visit('owner/shops')
    for (let i = 0; i < 2; i++) {
      await click('main .gold')
      await p.fill('dialog [name=name]', 'Elite Barbershop')
      await click('dialog .gold')
    }
    await visit('owner/share')
    assert.equal(await p.locator('.qr svg').count(), 4)
    const urls = await p.locator('.public-url').allTextContents()
    assert.notEqual(urls[2], urls[3])
    for (const url of urls.slice(-2)) assert.match(url, /elite-barbershop-[a-z0-9]{9}$/)
    await click('[data-do="copy s0"]')
    assert.equal(await p.evaluate(() => window.copied), urls[0])
    for (const [host, param] of [
      ['wa.me', 'text'],
      ['www.facebook.com', 'u'],
    ]) {
      const href = await p
        .locator('a[href^="https://' + host + '"]')
        .first()
        .getAttribute('href')
      assert.equal(new URL(href).searchParams.get(param), urls[0])
    }
    await p.setViewportSize({ width: 375, height: 860 })
    await click('.lang')
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await click('.lang')
    await p.goto(urls[3])
    assert.equal(await p.innerText('h1'), 'Elite Barbershop')
    assert.equal(await p.evaluate(() => currentRole()), 'business_owner')
    await click('[data-do=logout]')
    await p.goto(urls[0])
    assert.equal(await p.evaluate(() => currentRole()), 'guest')
    assert.equal(await p.locator('main a[href="/book/s0/s0b1"]').count(), 1)
    await click('main a[href="/book/s0/s0b1"]')
    await click('.stack a.panel')
    await click('.stack a.panel')
    await p.fill('[name=slotDate]', await p.evaluate(() => day(6)))
    await p.waitForTimeout(150)
    await click('.slots a')
    const target = p.url()
    await click('[data-do=confirm]')
    await click('[data-do="choose customer"]')
    await click('#auth a[href="/register/customer"]')
    await p.reload()
    for (const [key, val] of Object.entries({
      name: 'Example',
      phone: '01001234567',
      email: 'sample@example.net',
      password: 'Validabc123!',
      confirmPassword: 'Validabc123!',
    }))
      await p.fill('[name=' + key + ']', val)
    await click('#auth .gold')
    await p.waitForSelector('[data-do=confirm]')
    assert.equal(p.url(), target)
    await click('[data-do=confirm]')
    assert.equal(await p.evaluate(() => pendingBooking), '')
    assert((await p.innerText('main')).includes('Stanley'))
    await p.goto(target)
    await p.waitForSelector('[name=slotDate]')
    assert.match(await p.innerText('main'), /no longer available/)
    await visit('book/s0/s0b1/s0v0/s0b1p0/2020-01-01/600')
    assert.match(await p.innerText('main'), /no longer available/)
    await click('[data-do=logout]')
    await visit('login/owner')
    await click('[data-do^=demo]')
    await visit('owner/bookings')
    await p.fill('[name=dateFilter]', new URL(target).pathname.split('/')[6])
    assert((await p.innerText('main')).includes('Example'))
    assert.deepEqual(errors, [])
    console.log(
      'Maps, shop links, QR, share targets, registration refresh, confirmation and unavailable slots passed',
    )
  } finally {
    server.close()
    await browser.close()
  }
})()
