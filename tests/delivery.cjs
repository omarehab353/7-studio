// Run after the static build. The browser uses the bundled demo directory only.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const express = require('express')
async function run() {
  const { server, url } = await require('./demo.cjs')()
  const staticServer = express().use(express.static('dist')).listen(0, '127.0.0.1')
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    const res = await fetch(url + '/assets/0.jpg')
    assert.match(res.headers.get('cache-control'), /max-age=3600/)
    assert.match(res.headers.get('permissions-policy'), /geolocation=\(self\)/)
    assert.equal(
      (
        await fetch(url + '/assets/0.jpg', {
          cache: 'force-cache',
          headers: { 'If-None-Match': res.headers.get('etag') },
        })
      ).status,
      304,
    )
    const privateRes = await fetch(url + '/api/studio', { method: 'POST' })
    assert.match(privateRes.headers.get('cache-control'), /no-store/)
    const page = await browser.newPage({ viewport: { width: 375, height: 820 } })
    page.setDefaultTimeout(7000)
    await page.goto('http://127.0.0.1:' + staticServer.address().port + '/?local')
    await page.waitForFunction(() =>
      Array.from(document.images).some((i) => i.srcset && i.naturalWidth > 0),
    )
    assert.match(
      await page
        .locator('img[srcset]')
        .first()
        .evaluate((i) => i instanceof HTMLImageElement && i.currentSrc),
      /-480.webp$/,
    )
    await page.evaluate(() => {
      const box = document.createElement('div')
      box.id = 'delivery'
      box.style.marginTop = '5000px'
      box.innerHTML =
        avatar({ image: 'test' }) + avatar({ image: 'test' }) + label({ name: '<b>literal</b>' })
      document.body.append(box)
      box.dataset.calls = '0'
      Object.assign(window, {
        localPicture: async () => {
          box.dataset.calls = String(Number(box.dataset.calls) + 1)
          return '/assets/0.jpg'
        },
      })
    })
    await page.waitForTimeout(350)
    assert.equal(Number(await page.getAttribute('#delivery', 'data-calls')), 0)
    assert.equal(await page.locator('#delivery b').count(), 0)
    assert.match(await page.innerText('#delivery'), /<b>literal<\/b>/)
    await page.locator('#delivery').scrollIntoViewIfNeeded()
    await page.waitForFunction(() => document.querySelectorAll('#delivery img.ready').length === 2)
    assert.equal(Number(await page.getAttribute('#delivery', 'data-calls')), 1)
    assert.equal(
      await page.evaluate(() => {
        setPictureUser('new')
        return pictures.size
      }),
      0,
    )
    console.log(
      '304 revalidation, no-store, permissions, 480 WebP, literal label, lazy load, deduplication and cache clearing passed',
    )
  } finally {
    await browser.close()
    staticServer.close()
    server.close()
  }
}
run().catch((e) => {
  console.error(e.name, e.message.slice(0, 150))
  process.exitCode = 1
})
