const assert = require('node:assert/strict')
module.exports = async ({ root, browser, transaction, post, password, customer, owner }) => {
  const date = '2099-02-04'
  await transaction((d) => {
    d.branches.push({ id: 'east', shop: 's', name: 'East' })
    d.services.push({ id: 'long', name: 'Deluxe', shop: 's', duration: 60, price: 220 })
    d.barbers.push({
      ...d.barbers[0],
      id: 'p3',
      branch: 'east',
      name: 'Sam',
      services: ['long'],
      blocks: [],
    })
  })
  const book = (barber, service, time, duration, price) =>
    post('book', { barber, service, date, time, duration, price }, customer.token)
  const first = await book('p', 'v', 660, 30, 150)
  assert(first.data)
  const second = await book('p2', 'v', 660, 30, 150)
  assert(second.data)
  assert((await book('p3', 'long', 660, 60, 220)).data)
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.name))
  p.setDefaultTimeout(6000)
  await p.goto(root + '/login/owner')
  await p.fill('[name=email]', 'other@example.org')
  await p.fill('[name=password]', password)
  await p.click('#auth .gold')
  await p.click('aside a[href="/owner/bookings"]')
  await p.fill('[name=dateFilter]', date)
  await p.waitForFunction(() => document.querySelectorAll('.visit').length === 3)
  assert.deepEqual(
    await p.locator('.visit').evaluateAll((items) => items.map((x) => x.offsetHeight)),
    [60, 60, 120],
  )
  await p.selectOption('[name=branch]', 'east')
  assert.equal(await p.locator('.visit').count(), 1)
  await p.selectOption('[name=branch]', '')
  await p.selectOption('[name=serviceFilter]', 'long')
  assert.equal(await p.locator('.visit').count(), 1)
  await p.selectOption('[name=serviceFilter]', '')
  await p.selectOption('[name=staff]', 'p')
  await p.click('.visit')
  await p.click('[data-do^=moveVisit]')
  await p.click('#moveVisit .gold')
  await p.waitForSelector('dialog', { state: 'hidden' })
  assert.equal(
    (await post('load', {}, owner.token)).data.bookings.find(
      (b) => b.id === first.data.bookings.at(-1).id,
    ).history[0].time,
    660,
  )
  await p.click('.visit')
  await p.click('[data-do$=" 2"]')
  await p.waitForSelector('.visit-2')
  await p.selectOption('[name=staff]', 'p2')
  await p.click('.visit')
  await p.click('[data-do$=" 3"]')
  await p.waitForSelector('.visit-3')
  await p.selectOption('[name=statusFilter]', '1')
  assert.equal(await p.locator('.visit').count(), 0)
  await p.selectOption('[name=statusFilter]', '')
  await p.selectOption('[name=staff]', '')
  await p.click('[data-do="scheduleMode week"]')
  assert.equal(await p.locator('.lane').count(), 21)
  await p.click('[data-do="jumpDate 7"]')
  assert.equal(await p.locator('.visit').count(), 0)
  await p.click('[data-do="jumpDate -7"]')
  assert.equal(await p.locator('.visit').count(), 3)
  for (const width of [1280, 375]) {
    await p.setViewportSize({ width, height: 820 })
    for (let i = 0; i < 2; i++) {
      for (const mode of ['day', 'week', 'shifts']) {
        await p.click('[data-do="scheduleMode ' + mode + '"]')
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        if (mode === 'shifts') assert.equal(await p.locator('.roster td').count(), 21)
      }
      await p.click('.lang')
    }
  }
  await p.close()
  assert.deepEqual(errors, [])
  console.log(
    'Backend calendar, duration, branch/service/barber/status filters, move, cancel, no-show, week, shifts, RTL and LTR passed',
  )
}
