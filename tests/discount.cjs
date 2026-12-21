const assert = require('node:assert/strict')
const loyalty = require('../database/loyalty.cjs')
module.exports = async ({ root, page, browser, customer, owner, transaction, password, post }) => {
  assert(!process.env.DATABASE_URL && process.env.STUDIO_DIRECTORY)
  const before = await transaction((d) => structuredClone(d))
  await page.click('[data-tab="8"]')
  await page.click('#results > button')
  await page.selectOption('dialog [name=kind]', 'percent')
  for (const [key, value] of Object.entries({
    title: 'Test offer',
    value: '25',
    points: '10',
    password,
  }))
    await page.fill('dialog [name=' + key + ']', value)
  await page.click('dialog .active')
  const key = (await page.locator('[aria-label=URL]').first().inputValue()).split('#key=')[1]
  const p = await browser.newPage({ viewport: { width: 375, height: 820 } })
  p.setDefaultTimeout(12000)
  await p.context().addCookies([{ name: 'studio-session', value: customer.token, url: root }])
  await p.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (s) => (window.copied = s) },
    }),
  )
  const url = root + '/book/s/b/v/p/2099-02-01/660'
  await p.goto(url)
  await p.waitForSelector('[data-do=confirm]')
  assert.equal(await p.locator('[name=discountChoice]').count(), 0)
  assert.equal((await post('claimGift', { key }, customer.token)).code, 'points')
  await transaction((d) => {
    assert(
      loyalty.manage(d, { action: 'adjust', points: 100, id: customer.user, note: 'fixture' }, 'test'),
    )
    for (const value of [0, -1, 101])
      assert(
        !loyalty.manage(
          d,
          { action: 'createGift', kind: 'percent', points: 10, title: 'test', value },
          'test',
        ),
      )
  })
  await p.goto(root + '/reward#key=' + key)
  await p.waitForSelector('[data-do=claimGift]')
  assert(!(await transaction((d) => d.rewardLinks[0].discountCode)))
  await p.click('[data-do=claimGift]')
  await p.waitForSelector('[data-do^=copyDiscount]')
  await p.reload()
  await p.click('[data-do^=copyDiscount]')
  const code = await p.evaluate(() => window.copied)
  assert.match(code, /^7ST-[A-F0-9]{20}$/)
  const fresh = await post('login', { role: 'customer', email: 'customer@example.org', password })
  await post('logout', {}, fresh.token)
  const relogged = await post('login', { role: 'customer', email: 'customer@example.org', password })
  assert.equal(relogged.data.users[0].codes[0].discountCode, code)
  await p.context().addCookies([{ name: 'studio-session', value: relogged.token, url: root }])
  await p.reload()
  assert((await p.locator('main code').first().innerText()).includes(code))
  assert.equal((await post('claimGift', { key }, customer.token)).code, 'gift_redeemed')
  const other = await post('register', {
    role: 'customer',
    name: 'Test',
    email: 'other-test@example.invalid',
    phone: '00000000000',
    password,
  })
  const quote = (discountCode, token = customer.token) =>
    post('quote', { service: 'v', discountCode }, token)
  assert.equal((await quote(code, other.token)).code, 'discount')
  assert.equal((await quote('wrong')).code, 'discount')
  for (const flag of [{ disabled: true }, { disabled: false, expires: '2000-01-01' }]) {
    await transaction((d) => Object.assign(d.rewardLinks[0], flag))
    assert.equal((await quote(code)).code, 'discount')
  }
  await transaction((d) => {
    d.rewardLinks[0].expires = ''
  })
  await p.goto(url)
  await p.selectOption('[name=discountChoice]', '0')
  await p.click('[data-do=applyDiscount]')
  await p.waitForSelector('#quote strong')
  await p.click('[data-do=removeDiscount]')
  assert.equal(await p.innerText('#quote'), '')
  await p.fill('#discountEntry', code)
  await p.click('[data-do=applyDiscount]')
  await p.waitForSelector('#quote strong')
  for (const s of [code, '150.00', '37.50', '25%', '112.50'])
    assert((await p.innerText('#quote')).includes(s))
  await p.evaluate(async () => {
    db.settings.testRefresh = true
    await refreshBooking()
  })
  assert.equal(await p.inputValue('#discountEntry'), code)
  await p.click('[data-do=confirm]')
  await p.waitForURL('**/customer/bookings')
  await p.close()
  const info = async () => (await post('load', {}, customer.token)).data
  const one = await info()
  assert.equal(one.users[0].balance, 90)
  assert.equal(one.users[0].codes.length, 1)
  assert.equal(one.bookings[0].price, 112.5)
  assert.equal(one.users[0].codes[0].state, 'used')
  const saved = await transaction((d) => d.bookings[0])
  assert.deepEqual(
    [
      saved.originalPrice,
      saved.discount,
      saved.discountType,
      saved.discountValue,
      saved.discountCode,
      saved.price,
    ],
    [150, 37.5, 'percent', 25, code, 112.5],
  )
  assert.equal((await quote(code)).code, 'discount')
  assert(!JSON.stringify(await post('load', {}, owner.token)).includes(code))
  const moved = await post(
    'book',
    { previous: saved.date + '/' + saved.time, date: saved.date, time: 960 },
    customer.token,
    { id: saved.id },
  )
  assert.equal(moved.data?.bookings[0].price, 112.5)
  assert.equal(moved.data.bookings[0].time, 960)
  await post('cancel', {}, customer.token, { id: one.bookings[0].id })
  const debit = await transaction((d) => d.adjustments.pop())
  assert.equal((await quote(code)).code, 'discount')
  await transaction((d) => d.adjustments.push(debit))
  assert.equal(
    (await post('book', { branch: 'different', service: 'v', barber: 'p' }, customer.token)).code,
    'slot',
  )
  const book = (time, discountRevision = 1) =>
    post(
      'book',
      {
        service: 'v',
        barber: 'p',
        date: '2099-02-01',
        time,
        price: 150,
        duration: 30,
        discountCode: code,
        discountRevision,
        discount: 150,
      },
      customer.token,
    )
  assert.equal((await book(660, 0)).code, 'discount')
  assert.equal((await book(1)).code, 'slot')
  assert.equal((await quote(code)).price, 112.5)
  const race = await Promise.all([book(840), book(900)])
  assert.equal(race.filter((x) => x.data).length, 1)
  assert.equal(race.filter((x) => x.code === 'discount').length, 1)
  for (const value of [160, 10]) {
    const k = await transaction((d) => {
      assert(
        loyalty.manage(
          d,
          { action: 'createGift', title: 'cash', points: 1, value, kind: 'fixed' },
          'test',
        ),
      )
      return d.rewardLinks.at(-1).key
    })
    const tries = await Promise.all([1, 2].map(() => post('claimGift', { key: k }, customer.token)))
    assert.equal(tries.filter((x) => x.data).length, 1)
    const result = await quote((await info()).users[0].codes[0].discountCode)
    if (value === 160) assert.equal(result.code, 'discount')
    else assert.equal(result.price, 140)
  }
  await transaction((d) =>
    loyalty.manage(
      d,
      { action: 'adjust', points: 500, id: customer.user, note: 'catalog test' },
      'test',
    ),
  )
  const redeem = () => post('reward', { revision: 0 }, customer.token, { id: 1 })
  await transaction((d) => {
    d.services.find((v) => v.id === 'v').suspended = true
  })
  assert.equal((await redeem()).code, 'discount')
  await transaction((d) => {
    delete d.services.find((v) => v.id === 'v').suspended
  })
  const results = await Promise.all([redeem(), redeem()])
  assert.equal(results.filter((x) => x.data).length, 1)
  const catalog = (await info()).users[0]
  assert.equal(catalog.balance, 338)
  await transaction((d) => {
    for (let i = 0; i < 52; i++)
      d.bookings.push({
        ...saved,
        id: 'past-' + i,
        date: '2024-01-01',
        status: 2,
        internalNote: 'private',
      })
  })
  const initial = (await post('load', {}, customer.token, { windowHistory: true })).data
  assert.equal(initial.bookings.filter((b) => b.status === 2).length, 25)
  const seen = new Set(initial.bookings.map((b) => b.id))
  let cursor = initial.historyNext
  assert(cursor)
  for (const [actor, reason] of [
    [other.token, 'changed'],
    [owner.token, 'denied'],
    ['', 'denied'],
  ])
    assert.equal((await post('historyPage', { cursor }, actor)).code, reason)
  while (cursor) {
    const page = await post('historyPage', { cursor }, customer.token)
    assert(page.bookings.length <= 25)
    for (const b of page.bookings) {
      assert(!seen.has(b.id))
      assert(!('internalNote' in b))
      seen.add(b.id)
    }
    cursor = page.next
  }
  assert.equal(seen.size, 54)
  const historyTab = await browser.newPage({ viewport: { width: 375, height: 820 } })
  historyTab.setDefaultTimeout(10000)
  await historyTab.context().addCookies([{ name: 'studio-session', value: customer.token, url: root }])
  await historyTab.goto(root + '/customer/history')
  for (const count of [51, 54]) {
    await historyTab.click('[data-do=moreHistory]')
    await historyTab.waitForFunction((n) => db.bookings.length === n, count)
  }
  assert.equal(await historyTab.locator('[data-do=moreHistory]').count(), 0)
  await historyTab.close()
  assert.equal((await quote(catalog.codes[0].discountCode)).price, 0)
  await transaction((d) => {
    for (const k of Object.keys(d)) delete d[k]
    Object.assign(d, before)
  })
  await page.reload()
  await page.waitForSelector('.grid')
  console.log(
    'Discount admin creation, customer wallet, clipboard stub, eligibility, quote, confirmation, cancellation and concurrent usage passed',
  )
}
