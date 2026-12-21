const { chromium } = require('playwright')
const assert = require('node:assert/strict')
;(async () => {
  const { server, url } = await require('./demo.cjs')()
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    for (const ar of [false, true]) {
      const p = await browser.newPage({ viewport: { width: ar ? 375 : 1280, height: 870 } })
      p.setDefaultTimeout(4000)
      const errors = []
      p.on('pageerror', (e) => errors.push(e.message))
      const click = async (s) => {
        await p.locator(s).first().click()
        await p.waitForTimeout(80)
      }
      const visit = async (path) => {
        await p.evaluate((path) => go(path), path)
        await p.waitForTimeout(90)
      }
      const count = (s) => p.locator(s).count()
      await p.goto(url)
      if (ar) await click('.lang')
      assert.equal(await p.evaluate(() => currentRole()), 'guest')
      assert.equal(await count('a[href^="/owner/"],a[href^="/customer/"]'), 0)
      for (const path of ['owner/settings', 'customer/history']) {
        await visit(path)
        assert.equal(await p.evaluate(() => location.pathname), '/login')
      }
      await visit('home')
      for (const role of ['customer', 'business_owner']) {
        const business = role === 'business_owner',
          prefix = business ? 'owner' : 'customer',
          other = business ? 'customer' : 'owner'
        await click('header .gold')
        assert.equal(await count('.role-card'), 2)
        assert.equal(await count('main input'), 0)
        const cards = await p.locator('.role-card').evaluateAll((nodes) => nodes.map((n) => n.offsetTop))
        assert.equal(cards[0] === cards[1], !ar)
        if (!business) await p.screenshot({ path: 'samples/register-' + (ar ? 'ar' : 'en') + '.png' })
        const choose = '[data-do="choose ' + role + '"]'
        await click(choose)
        await click('[data-do=choose]')
        await click(choose)
        assert.equal(await count('[name=businessName]'), Number(business))
        assert.equal(await count('#auth input:required'), business ? 5 : 4)
        await p.fill('[name=name]', 'Test User')
        await p.fill('[name=phone]', '01001234567')
        await p.fill('[name=email]', role + '@example.net')
        assert.equal(await count('[name=confirmPassword]'), 0)
        assert.equal(await count('#signup-rules .met'), 0)
        const password = business ? 'longpassword12' : 'abcdefg1'
        for (const [value, expected] of [
          ['abc1234', '011'],
          ['abcdefgh', '110'],
          ['12345678', '101'],
          ['أبجدية١٢', '111'],
          [password, '111'],
        ]) {
          await p.fill('[name=password]', value)
          assert.equal(
            await p
              .locator('#signup-rules li')
              .evaluateAll((nodes) => nodes.map((n) => Number(n.classList.contains('met'))).join('')),
            expected,
          )
          assert.equal(await p.isDisabled('#auth .gold'), expected !== '111')
        }
        for (const width of [375, 1280]) {
          await p.setViewportSize({ width, height: 870 })
          const input = await p.locator('#signup-secret').boundingBox(),
            rules = await p.locator('#signup-rules').boundingBox()
          assert(rules.y >= input.y + input.height)
          const start = box => ar ? box.x + box.width : box.x
          assert(Math.abs(start(input) - start(rules)) < 1)
          const rows = await p.locator('#signup-rules li').evaluateAll(nodes => nodes.map(n => n.offsetTop))
          assert(rows[0] < rows[1] && rows[1] < rows[2])
          assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        }
        await p.setViewportSize({ width: ar ? 375 : 1280, height: 870 })
        for (const type of ['text', 'password']) {
          await click('[data-do=reveal]')
          assert.equal(await p.getAttribute('#signup-secret', 'type'), type)
          assert.equal(await p.inputValue('#signup-secret'), password)
        }
        if (business) await p.fill('[name=businessName]', 'Test Studio')
        await click('#auth .gold')
        await p.waitForSelector('.dashboard')
        assert.equal(await p.evaluate(() => currentRole()), role)
        assert.equal(await count('a[href^="/' + other + '/"]'), 0)
        const denied = await p.evaluate(
          (business) => (business ? customerTabs : ownerTabs).map((tab) => tab[0]),
          business,
        )
        for (const page of denied) {
          await visit(other + '/' + page)
          assert.equal(await p.evaluate(() => location.pathname), '/' + prefix)
        }
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
        await click('[data-do=logout]')
        assert.equal(await p.evaluate(() => currentRole()), 'guest')
        await click('header .login')
        assert.equal(await count('.role-card'), 2)
        assert.equal(await count('main input'), 0)
        const tops = await p.locator('.role-card').evaluateAll((nodes) => nodes.map((n) => n.offsetTop))
        assert.equal(tops[0] === tops[1], !ar)
        if (!business) await p.screenshot({ path: 'samples/login-' + (ar ? 'ar' : 'en') + '.png' })
        await click('[data-do="choose ' + (business ? 'customer' : 'business_owner') + '"]')
        await p.fill('[name=email]', role + '@example.net')
        await p.fill('[name=password]', password)
        await click('#auth .gold')
        await p.waitForSelector('#auth [role=alert]')
        assert.equal(
          await p.innerText('#auth [role=alert]'),
          ar
            ? 'حسابك لا يتطابق مع نوع الحساب المحدد. يرجى اختيار خيار تسجيل الدخول الصحيح.'
            : 'Your account does not match the selected account type. Please choose the correct login option.',
        )
        assert.equal(await p.evaluate(() => currentRole()), 'guest')
        await click('[data-do=choose]')
        await click(choose)
        assert.equal(await count('#auth input'), 2)
        await click('a[href="/forgot-password/' + prefix + '"]')
        await click('main a[href="/login/' + prefix + '"]')
        await click('#auth a[href="/register/' + prefix + '"]')
        assert.equal(await count('[name=businessName]'), Number(business))
        await click('#auth a[href="/login/' + prefix + '"]')
        await p.fill('[name=email]', role + '@example.net')
        await p.fill('[name=password]', password)
        await click('#auth .gold')
        await p.waitForSelector('.dashboard')
        assert.equal(await p.evaluate(() => currentRole()), role)
        await p.reload()
        assert.equal(await p.evaluate(() => currentRole()), role)
        await click('[data-do=logout]')
        await p.reload()
        assert.equal(await p.evaluate(() => currentRole()), 'guest')
      }
      const demo = async (prefix) => {
        await visit('login/' + prefix)
        await click('[data-do^=demo]')
      }
      await demo('owner')
      await visit('owner/services')
      await click('[data-do="edit services s0v0"]')
      assert.equal(await p.inputValue('[name=price]'), '')
      await p.fill('[name=price]', '176.25')
      await click('dialog .gold')
      await click('[data-do=logout]')
      await demo('customer')
      await visit('services/s0')
      const amount = ar ? '١٧٦٫٢٥ ج.م' : '176.25 EGP'
      assert((await p.innerText('main')).includes(amount))
      await visit('book/s0/s0b0/s0v0/s0b0p0/' + (await p.evaluate(() => day(5))))
      await click('.slots a')
      assert((await p.innerText('main')).includes(amount))
      await click('[data-do=confirm]')
      await click('[data-do=logout]')
      await demo('owner')
      await visit('owner/services')
      await click('[data-do="edit services s0v0"]')
      await p.fill('[name=price]', '200')
      await click('dialog .gold')
      await visit('owner/calendar')
      await p.fill('[name=dateFilter]', await p.evaluate(() => day(5)))
      await click('[data-do^=status]')
      await click('dialog .stack button')
      await visit('owner/reports')
      assert((await p.innerText('main')).includes(amount))
      assert.deepEqual(errors, [])
      console.log(ar ? 'Arabic passed' : 'English passed')
      await p.close()
    }
  } finally {
    server.close()
    await browser.close()
  }
})()
