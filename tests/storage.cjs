const assert = require('node:assert/strict')
const { storageMode } = require('../database/config.cjs')
assert.equal(storageMode({}), 'sqlite')
assert.equal(storageMode({}, true), 'demo')
assert.equal(storageMode({ VERCEL: '1' }), 'demo')
assert.throws(() => storageMode({ STUDIO_STORAGE: 'cloud' }), /DATABASE_URL/)
assert.throws(() => storageMode({ STUDIO_STORAGE: 'invalid' }), /STUDIO_STORAGE/)
process.env.VERCEL = '1'
delete process.env.STUDIO_STORAGE
delete process.env.STUDIO_LOCAL_ONLY
delete process.env.DATABASE_URL
delete process.env.BLOB_READ_WRITE_TOKEN
const server = require('../server.cjs').listen(0, '127.0.0.1', async () => {
  try {
    const root = 'http://127.0.0.1:' + server.address().port
    const page = await fetch(root + '/shop/elite')
    assert.equal(page.status, 200)
    assert.doesNotMatch(await page.text(), /studio-api/)
    const result = await fetch(root + '/api/studio', { method: 'POST' })
    assert.equal(result.status, 503)
    assert.equal((await result.json()).code, 'storage_unconfigured')
    console.log('Local defaults and unconfigured deployment checks passed')
  } finally {
    server.close()
  }
})
