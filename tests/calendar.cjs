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
    await p.locator('.visit').evaluateAll((items) => items.map((x) => x.offsetWidth)),
    [120, 120, 240],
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
  assert.equal(await p.locator('.lane').count(), 7)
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
        if (mode === 'shifts') {
          assert.equal(await p.locator('.roster td').count(), 21)
          continue
        }
        const valid = await p.evaluate(
          ({ mode, date }) => {
            const planner = document.querySelector('.timeline')
            const rtl = document.documentElement.dir === 'rtl'
            const edge = (el) => el.getBoundingClientRect()[rtl ? 'right' : 'left']
            const dates = [...planner.querySelectorAll('time')]
            const row = planner.querySelector('time[datetime="' + date + '"]')
            const visits = [...row.nextElementSibling.querySelectorAll('.visit')]
            const hours = [...planner.querySelectorAll('.hour-heading bdi')]
            if (dates.length !== (mode === 'week' ? 7 : 1) || visits.length !== 3 || hours.length < 2)
              return false
            const origin = edge(row)
            const direction = rtl ? -1 : 1
            const aligned = hours.every(
              (h, j) => Math.abs(edge(h) - edge(hours[0]) - direction * j * 240) < 1,
            )
            const separate =
              new Set(visits.map((x) => getComputedStyle(x).borderInlineStartColor)).size === 3
            const offset = visits.find((x) => x.classList.contains('visit-2'))
            const positioned = Math.abs(edge(offset) - edge(hours[0]) - direction * 120) < 1
            const stacked = visits[0].offsetTop !== visits[1].offsetTop
            planner.scrollLeft = direction * 320
            return (
              aligned &&
              separate &&
              positioned &&
              stacked &&
              Math.abs(planner.scrollLeft) > 0 &&
              edge(row) === origin &&
              dates.every((x, j) => !j || x.offsetTop > dates[j - 1].offsetTop)
            )
          },
          { mode, date },
        )
        assert(valid, mode + ' ' + width + ' language ' + i)
        await p.locator('.timeline').evaluate((el) => {
          el.scrollLeft = 0
        })
        await p.click('.visit-0')
        assert.match(await p.innerText('dialog'), /Deluxe/)
        await p.waitForSelector('dialog [data-do^=moveVisit]')
        await p.click('dialog [data-do=close]')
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
