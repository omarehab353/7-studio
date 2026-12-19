const { chromium } = require('playwright')
;(async () => {
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 940 }, deviceScaleFactor: 0.75 })
    p.setDefaultTimeout(2500)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(require('url').pathToFileURL(require('path').resolve('index.html')).href)
    const shot = async (name) => {
      await p.evaluate(() => document.fonts.ready)
      await p.screenshot({ path: 'samples/' + name + '.png' })
    }
    await shot('front')
    const click = async (s) => {
      await p.locator(s).first().click()
      await p.waitForTimeout(65)
    }
    const visit = async (hash) => {
      await p.evaluate((hash) => (location.hash = hash), hash)
      await p.waitForTimeout(55)
    }
    const assert = require('node:assert')
    assert(
      await p.evaluate(() => {
        const staff = db.barbers[0],
          service = db.services[1],
          date = day(1)
        const halfHours = slots(staff, service, date)
        const longSlots = slots(staff, db.services[2], date)
        const locked = {
          date: day(),
          time: now().getUTCHours() * 60 + now().getUTCMinutes() + 30,
          status: 0,
          shop: 's0',
        }
        return (
          !halfHours.includes(600) &&
          !halfHours.includes(630) &&
          halfHours.includes(660) &&
          !longSlots.includes(600) &&
          longSlots.includes(690) &&
          !canChange(locked)
        )
      }),
    )
    const logout = () => click('[data-do=logout]')
    const demo = async (role) => {
      if (await p.locator('[data-do=logout]').count()) await logout()
      await visit('login/' + role)
      await click('[data-do^=demo]')
      await p.waitForSelector('.dashboard')
    }
    await click('.search button')
    await click('.card a')
    await click('.banner a')
    await click('.stack a.panel')
    await click('.stack a.panel')
    await click('.stack a.panel')
    const tomorrow = await p.evaluate(() => day(1))
    await p.fill('input[name=slotDate]', tomorrow)
    await p.waitForTimeout(120)
    const slot = await p.locator('.slots a').first().innerText(),
      url = p.url().split('#')[1]
    console.log(slot, url)
    await click('.slots a')
    const before = await p.evaluate(() => db.bookings.length)
    await click('[data-do=confirm]')
    await click('[data-do="choose customer"]')
    await p.waitForSelector('#auth')
    assert.equal(await p.evaluate(() => db.bookings.length), before)
    await click('[data-do^=demo]')
    await p.waitForSelector('[data-do=confirm]')
    await click('[data-do=confirm]')
    await visit(url)
    assert(!(await p.locator('.slots').innerText()).includes(slot))
    await visit('customer/upcoming')
    await p
      .locator('article')
      .filter({ hasText: slot + ' ' + String.fromCharCode(8211) })
      .first()
      .locator('[data-do^=cancel]')
      .click()
    await click('[data-do^=cancelNow]')
    await visit(url)
    assert((await p.locator('.slots').innerText()).includes(slot))
    console.log('booking and cancellation passed')
    await demo('owner')
    await visit('owner/barbers')
    await click('[data-do="edit barbers"]')
    await p.fill('dialog input[name=name]', 'Test')
    await click('dialog input[type=checkbox]')
    await click('dialog .gold')
    await visit('owner/hours')
    await click('[data-do^=hours]')
    await p.fill('input[name=block]', tomorrow)
    await click('dialog .gold')
    await demo('customer')
    await visit(url)
    assert((await p.locator('.slots').innerText()).includes('No appointments available'))
    console.log('blocking passed')
    await visit('customer/upcoming')
    await click('article a.button')
    for (let i = 0; i < 3; i++) await click('.stack a.panel')
    const later = await p.evaluate(() => day(4))
    await p.fill('input[name=slotDate]', later)
    await p.waitForTimeout(100)
    await click('.slots a')
    await click('[data-do=confirm]')
    assert(
      await p.evaluate(() => db.bookings.some((b) => b.date === day(4) && b.user === customer().id)),
    )
    const points = await p.evaluate(() => balance(customer()))
    await demo('owner')
    await visit('owner/calendar')
    await p.fill('input[name=dateFilter]', later)
    await click('[data-do^=status]')
    await click('dialog .stack button')
    await demo('customer')
    assert.equal(await p.evaluate(() => balance(customer())), points + 50)
    await visit('customer/loyalty')
    await click('[data-do^=redeem]')
    assert.equal(await p.evaluate(() => balance(customer())), points - 50)
    console.log('modification, completion and loyalty passed')
    await logout()
    for (const role of ['customer', 'owner']) {
      await visit('register')
      await click('[data-do="choose ' + (role === 'owner' ? 'business_owner' : 'customer') + '"]')
      await p.fill('[name=name]', 'Example')
      await p.fill('[name=phone]', '0501112233')
      await p.fill('[name=confirmPassword]', 'Example123')
      if (role === 'owner') await p.fill('[name=businessName]', 'Example Salon')
      const sign = async () => {
        await p.fill('[name=email]', role + '@example.org')
        await p.fill('[name=password]', 'Example123')
        await click('#auth .gold')
        await p.waitForURL('**#' + role + '/overview')
      }
      await sign()
      await click('[data-do=logout]')
      await visit('login/' + role)
      await sign()
      if (role === 'owner') {
        for (const key of ['shops', 'branches', 'services', 'barbers']) {
          await visit('owner/' + key)
          await click('main button.gold')
          await p.fill('dialog input[name=name]', key + ' example')
          if (key === 'services') await p.fill('[name=price]', '183.75')
          if (key === 'barbers') await click('dialog input[type=checkbox]')
          await click('dialog button.gold')
          assert((await p.locator('main').innerText()).includes(key + ' example'))
        }
      }
      await click('[data-do=logout]')
    }
    console.log('registration, login and owner setup passed')
    await p.waitForSelector('#notice:not(:empty)', { state: 'hidden', timeout: 5000 })
    for (const width of [375, 768, 1024]) {
      await p.setViewportSize({ width, height: 840 })
      for (const lang of ['en', 'ar']) {
        await visit('home')
        if ((await p.locator('html').getAttribute('lang')) !== lang) await click('.lang')
        if (width === 375 || width === 1024) await shot(lang + width)
        for (const hash of await p.evaluate(() => [
          'home',
          'explore',
          'shop/s0',
          'services/s0',
          'register',
          'login/owner',
          ...ownerTabs.map((x) => 'owner/' + x[0]),
          ...customerTabs.map((x) => 'customer/' + x[0]),
        ])) {
          if (hash === 'owner/overview') await demo('owner')
          if (hash === 'customer/overview') await demo('customer')
          await visit(hash)
          assert.match(await p.title(), /7 STUDIO/)
          assert.equal(await p.locator('.brand').count(), 2)
          if (['services/s0', 'customer/history', 'owner/services'].includes(hash))
            assert(
              (await p.innerText('main')).includes(
                lang === 'ar' ? 'السعر غير متاح' : 'Price unavailable',
              ),
              hash,
            )
          if (['owner/reports', 'owner/customers'].includes(hash))
            assert((await p.innerText('main')).includes(lang === 'ar' ? 'ج.م' : 'EGP'), hash)
          if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth))
            errors.push(['overflow', lang, width, hash])
        }
        await logout()
      }
    }
    assert.deepEqual(errors, [])
    console.log('done')
  } finally {
    await browser.close()
  }
})()
