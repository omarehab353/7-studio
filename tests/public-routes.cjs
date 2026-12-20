const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { dashboardRoutes } = require('../js/routes.js')
async function verify() {
  const live = process.argv.includes('--production')
  const { server, url } = live
    ? { url: 'https://7-studio-virid.vercel.app' }
    : await require('./demo.cjs')()
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    const p = await browser.newPage()
    const errors = []
    const httpFailures = []
    let consoleErrors = 0
    p.on('console', (x) => {
      if (x.type() === 'error') consoleErrors++
    })
    p.on('response', (r) => {
      if (r.status() >= 400 && r.url().startsWith(url + '/')) httpFailures.push(r.status())
    })
    p.on('pageerror', (e) => errors.push(e.name))
    p.setDefaultTimeout(15000)
    for (const path of [
      '/',
      '/explore',
      '/forgot-password',
      '/forgot-password/customer',
      '/login',
      '/register',
    ]) {
      const started = Date.now()
      const response = await p.goto(url + path)
      assert.equal(response.status(), 200)
      await p.waitForSelector('header .login')
      if (live) {
        const metrics = await p.evaluate(() => ({
          lang: document.documentElement.lang,
          main: !!document.querySelector('main'),
          missingAlt: document.querySelectorAll('img:not([alt])').length,
          unlabeled: document.querySelectorAll(
            'input:not([type=hidden]):not([aria-label]):not([id]):not(label input)',
          ).length,
        }))
        console.log(path, Date.now() - started, 'ms', metrics)
        assert(metrics.main && metrics.lang)
      }
      assert.equal(new URL(p.url()).pathname, path)
      await p.reload()
      await p.waitForSelector('header .login')
      assert.equal(await p.locator('a[href^="#"]').count(), 0)
    }
    await p.goto(url + '/#explore')
    await p.waitForURL(url + '/explore')
    await p.waitForSelector('.card a')
    const href = await p.locator('.card a').first().getAttribute('href')
    const shop = new URL(href, url)
    assert(shop.pathname.startsWith('/shop/'))
    await p.locator('.card a').first().click()
    await p.waitForSelector('.banner')
    const title = await p.innerText('h1')
    await p.goBack()
    await p.waitForURL(url + '/explore')
    await p.goForward()
    await p.waitForSelector('.banner')
    await p.reload()
    await p.waitForSelector('.banner')
    assert.equal(await p.innerText('h1'), title)
    await p.goto(url + '/#' + shop.pathname.slice(1))
    await p.waitForSelector('.banner')
    assert.equal(new URL(p.url()).pathname, shop.pathname)
    assert.equal(await p.locator('a[href^="tel:"]').count(), 0)
    console.log('Public URLs, reload, old bookmarks, shop alias and history passed')
    if (live) {
      await p.goto(url + '/reward')
      await p.waitForFunction(() =>
        document.querySelector('#gift')?.textContent.includes('Invalid reward link'),
      )
      console.log('Reward route and invalid-link view passed')
      for (const role of Object.keys(dashboardRoutes)) {
        for (const name of Object.values(dashboardRoutes[role])) {
          const path = '/' + role + (name ? '/' + name : '')
          const res = await p.request.get(url + path, { maxRedirects: 0 })
          assert.equal(res.status(), 302, path)
          assert.equal(new URL(res.headers().location, url).searchParams.get('next'), path)
        }
      }
      console.log('All guest dashboard redirects passed')
      for (const width of [375, 1280]) {
        await p.setViewportSize({ width, height: 900 })
        for (const path of [
          '/login/customer',
          '/register/customer',
          '/login/owner',
          '/register/owner',
        ]) {
          await p.goto(url + path)
          await p.waitForSelector('#googleButton iframe')
          const [primary, google] = await Promise.all(
            ['#auth > .gold', '#googleButton'].map((s) => p.locator(s).boundingBox()),
          )
          assert(
            Math.abs(primary.width - google.width) < 1 &&
              primary.height === google.height &&
              Math.abs(primary.x - google.x) < 1,
          )
          assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
          console.log(path, width, primary.width, primary.height)
        }
      }
    }
    if (live)
      console.log(
        'Browser console errors',
        consoleErrors,
        'same-origin HTTP errors',
        httpFailures.length,
      )
    assert.deepEqual(httpFailures, [])
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
    server?.close()
  }
}
verify().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
