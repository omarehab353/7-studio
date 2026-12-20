const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const url = require('node:url').pathToFileURL(require('node:path').resolve('index.html')).href
;(async () => {
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    const context = await browser.newContext({
      permissions: ['geolocation'],
      geolocation: { latitude: 30.04442, longitude: 31.23571 },
    })
    const p = await context.newPage()
    p.setDefaultTimeout(4000)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    const click = (s) => p.locator(s).first().click()
    const start = async () => {
      await click('.nearby')
      await click('[data-do=locate]')
    }
    await p.addInitScript(() => {
      const get = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation)
      window.requests = 0
      navigator.geolocation.getCurrentPosition = (...args) => {
        window.requests++
        get(...args)
      }
    })
    await p.goto(url)
    assert.match(await p.title(), /7 STUDIO/)
    assert.equal(await p.locator('.brand').first().innerText(), '7 STUDIO')
    assert.equal(await p.evaluate(() => requests), 0)
    await click('.nearby')
    assert.match(await p.innerText('dialog'), /never saved/)
    assert.equal(await p.evaluate(() => requests), 0)
    await click('[data-do=locate]')
    await p.waitForSelector('.distance')
    assert.equal(await p.evaluate(() => requests), 1)
    assert(!(await p.evaluate(() => JSON.stringify(localStorage))).includes('30.04442'))
    const distances = (await p.locator('.distance').allTextContents()).map(parseFloat)
    console.log('Distances', distances)
    assert.deepEqual(
      distances,
      distances.slice().sort((a, b) => a - b),
    )
    assert.equal(distances.length, 8)
    for (const [radius, n] of [
      [1, 2],
      [5, 4],
      [10, 7],
      [20, 8],
    ]) {
      await p.selectOption('[name=radius]', String(radius))
      assert.equal(await p.locator('.distance').count(), n)
    }
    await click('.card a')
    await click('.banner a')
    await p.waitForURL('**#book/s0/s0cairo')
    await p.waitForSelector('main .stack, main .stack a.panel')
    assert.match(await p.innerText('main'), /Price unavailable/)
    await click('.lang')
    assert.match(await p.innerText('main'), /السعر غير متاح/)
    await click('.lang')
    const enterBranches = async () => {
      await p.goto(url + '#login/owner')
      await click('[data-do^=demo]')
      await click('aside a[href="#owner/branches"]')
    }
    await enterBranches()
    await click('main .gold')
    await p.fill('dialog [name=name]', 'Test Branch')
    await p.fill('[name=address]', 'West Cairo')
    await p.fill('[name=mapsUrl]', 'https://example.org/maps?q=30,31')
    await click('dialog .gold')
    await p.waitForSelector('dialog [role=alert]')
    await p.fill(
      '[name=mapsUrl]',
      'https://www.google.com/maps/place/Test/@30,31,16z/data=!3d30.0444!4d31.2357',
    )
    await click('dialog .gold')
    await p.reload()
    await p.waitForSelector('aside a[href="#owner/branches"]')
    await p.locator('.panel').filter({ hasText: 'Test Branch' }).locator('[data-do^=edit]').click()
    assert.equal(await p.inputValue('[name=address]'), 'West Cairo')
    assert.equal(await p.inputValue('[name=latitude]'), '30.0444')
    await p.fill('[name=mapsUrl]', 'https://maps.google.com/?q=30.0445,31.2357')
    await click('dialog .gold')
    await click('[data-do=logout]')
    await p.goto(url + '#explore')
    await start()
    await p.waitForSelector('.distance')
    assert.match(await p.locator('.card').first().innerText(), /Test Branch/)
    await context.setGeolocation({ latitude: 0, longitude: 0 })
    await start()
    await p.waitForSelector('text=No matching branches nearby')
    console.log('Branch creation, editing, sorting, booking, filters and empty state passed')
    const cdp = await context.newCDPSession(p)
    const { targetInfo } = await cdp.send('Target.getTargetInfo')
    await cdp.send('Browser.setPermission', {
      permission: { name: 'geolocation' },
      setting: 'denied',
      browserContextId: targetInfo.browserContextId,
    })
    await start()
    await p.waitForSelector('dialog [role=alert]')
    assert.match(await p.innerText('dialog'), /denied/)
    await click('[data-do=manual]')
    assert(
      await p.evaluate(() =>
        ['Cairo', 'Alexandria', 'Ismailia'].every((city) =>
          [...document.querySelectorAll('#areas option')].some((o) => o.value === city),
        ),
      ),
    )
    for (const city of ['Ismailia', 'الاسماعيلية', 'Alex', 'الإسكندرية']) {
      await p.fill('[name=area]', city)
      await click('.search button')
      assert((await p.locator('.card').count()) > 0)
    }
    await p.fill('[name=area]', 'Zamalek')
    await click('.search button')
    assert.equal(await p.locator('.card').count(), 1)
    assert.match(await p.innerText('.card'), /Zamalek/)
    await p.evaluate(() => Object.defineProperty(navigator, 'geolocation', { value: undefined }))
    await start()
    await p.waitForSelector('dialog [role=alert]')
    await click('[data-do=manual]')
    await p.fill('[name=area]', 'القاهرة')
    await click('.search button')
    // The English-only West Cairo branch must also match the Arabic query.
    assert.equal(await p.locator('.card').count(), 9)
    assert.match(await p.innerText('main'), /Test Branch/)
    assert.deepEqual(errors, [])
    console.log('Permission denial, unavailable location and manual search passed')
    const ids = await p.evaluate(() => {
      const old = seed()
      old.services[0].price = 90
      old.services[1].price = 183
      old.bookings[0].price = 90
      localStorage.removeItem(storageKey)
      localStorage.setItem('trimly-v1', JSON.stringify(old))
      return old.bookings.map((b) => b.id)
    })
    await p.reload()
    assert.deepEqual(await p.evaluate(() => db.bookings.map((b) => b.id)), ids)
    assert.deepEqual(
      await p.evaluate(() => [db.services[0].price, db.services[1].price, db.bookings[0].price]),
      [90, 183, 90],
    )
    console.log('Existing appointments and owner prices preserved')
  } finally {
    await browser.close()
  }
})()
