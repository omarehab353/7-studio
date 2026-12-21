// Provider contracts only. No email leaves this process.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
for (const k of [
  'STUDIO_STORAGE',
  'STUDIO_LOCAL_ONLY',
  'VERCEL',
  'DATABASE_URL',
  'BLOB_READ_WRITE_TOKEN',
])
  delete process.env[k]
Object.assign(process.env, {
  STUDIO_DIRECTORY: require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'identity-')),
  GOOGLE_CLIENT_ID: 'test.invalid',
  GMAIL_USER: 'sender@example.invalid',
  GMAIL_APP_PASSWORD: randomUUID(),
  APP_ORIGIN: 'https://example.invalid',
})
let delivery
const sent = new Promise((resolve) => (delivery = resolve))
require('nodemailer').createTransport = () => ({ sendMail: async (message) => delivery(message) })
const { transaction } = require('../database/store.cjs')
const app = require('../server.cjs')
async function run() {
  const server = app.listen(0, '127.0.0.1')
  await require('events').once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port + '/api/studio'
  const post = async (op, r = {}, token = '') =>
    (
      await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: token },
        body: JSON.stringify({ op, r }),
      })
    ).json()
  try {
    const user = {
      name: 'Customer',
      phone: '00000000000',
      email: 'customer@example.org',
      role: 'customer',
      password: randomUUID() + 'X2!',
    }
    for (const role of ['customer', 'business_owner']) {
      const details = { ...user, role, businessName: 'Test', email: role + '-rules@example.invalid' }
      for (const password of [
        'abcdefg1',
        'Abcdefg1!',
        'abcdefghi1!',
        'ABCDEFGHI1!',
        'Abcdefghi!',
        'Abcdefghi1',
      ]) {
        assert.equal((await post('register', { ...details, password })).code, 'weak')
      }
      for (const [i, password] of ['Abcdefgh1!', randomUUID() + 'X2!'].entries()) {
        const entry = { ...details, email: i + details.email, password }
        const created = await post('register', entry)
        assert(created.user)
        assert.equal((await post('login', entry)).user, created.user)
      }
      // Existing accounts created under the shorter policy must still be able to log in.
      const id = randomUUID()
      const password = 'abcdefg1'
      const verifier = require('node:crypto')
        .pbkdf2Sync(password, id, 600000, 32, 'sha256')
        .toString('hex')
      await transaction((d) => {
        d.users.push({ id, role, email: details.email, verifier, favorites: [], rewards: [] })
      })
      assert.equal((await post('login', { ...details, password })).user, id)
    }
    console.log('Both roles passed original registration policy and existing-account login')
    const account = await post('register', user)
    assert(account.token)
    assert.equal((await post('register', user)).code, 'email')
    assert.equal((await post('register', { ...user, email: 'invalid' })).code, 'invalid')
    assert.equal((await post('login', { ...user, email: 'unknown@example.invalid' })).code, 'login')
    assert.equal((await post('login', { ...user, role: 'business_owner' })).code, 'role')
    assert.equal(
      (await post('register', { ...user, phone: '', email: 'other@example.invalid' })).code,
      'invalid',
    )
    const request = { email: user.email, role: user.role }
    assert.deepEqual(await post('forgot', { ...request, email: 'unknown@example.org' }), { ok: true })
    assert.deepEqual(await post('forgot', request), { ok: true })
    const message = await sent
    assert.equal(message.to.address, user.email)
    const token = message.text.split('token=')[1]
    assert.equal(await transaction((d) => JSON.stringify(d).includes(token)), false)
    const password = randomUUID() + 'xA1!'
    assert.equal((await post('reset', { ...request, token, password: 'weak' })).code, 'weak')
    assert.equal(
      (await post('reset', { ...request, token, password, role: 'business_owner' })).code,
      'expired',
    )
    const race = await Promise.all([1, 2].map(() => post('reset', { ...request, token, password })))
    assert.equal(race.filter((x) => x.ok).length, 1)
    assert.equal((await post('reset', { ...request, token, password })).code, 'expired')
    assert.equal((await post('load', {}, account.token)).code, 'denied')
    assert.equal((await post('login', user)).code, 'login')
    const login = await post('login', { ...user, password })
    assert(login.token)
    assert.equal((await post('google', { ...request, credential: 'invalid' })).code, 'google')
    const { OAuth2Client } = require('google-auth-library')
    let nonce
    OAuth2Client.prototype.verifyIdToken = async () => ({
      getPayload: () => ({ nonce, sub: 'identity', email_verified: true, email: user.email }),
    })
    const google = async (op, r, session) => {
      nonce = (await post('googleNonce')).nonce
      return post(op, { credential: 'fixture', ...r }, session)
    }
    assert.equal((await google('google', request)).code, 'link')
    const linked = await google('linkGoogle', request, login.token)
    assert(linked.token)
    assert.equal((await post('google', { credential: 'fixture', ...request })).code, 'google')
    assert.equal((await google('google', { role: 'business_owner' })).code, 'role')
    assert.equal((await google('google', request)).user, account.user)
    async function restartGoogle(role, path) {
      const { chromium } = require('playwright')
      const dir = require('fs').mkdtempSync(
        require('path').join(process.env.STUDIO_DIRECTORY, 'browser-'),
      )
      const launch = () => chromium.launchPersistentContext(dir, { channel: 'msedge', headless: true })
      let ctx = await launch()
      try {
        nonce = (await post('googleNonce')).nonce
        const result = await ctx.request.post(url, {
          headers: { 'X-Studio-Client': 'web' },
          data: { op: 'google', r: { credential: 'fixture', role } },
        })
        assert(result.ok())
        await ctx.close()
        ctx = await launch()
        const page = await ctx.newPage()
        await page.goto(new URL(path, url).href)
        await page.waitForSelector('.dashboard', { timeout: 10000 })
        assert.equal(new URL(page.url()).pathname, path)
        await page.click('[data-do=logout]')
        await page.waitForSelector('header .login')
      } finally {
        await ctx.close()
      }
    }
    await restartGoogle('customer', '/customer/profile')
    assert(!JSON.stringify(linked).includes('googleSub'))
    assert(!JSON.stringify(linked).includes('verifier'))
    OAuth2Client.prototype.verifyIdToken = async () => ({
      getPayload: () => ({
        nonce,
        sub: 'owner-google',
        email_verified: true,
        email: 'owner@example.org',
        name: 'Studio',
      }),
    })
    const owner = await google('google', {
      register: true,
      role: 'business_owner',
      phone: user.phone,
      businessName: 'Studio',
    })
    assert(owner.token)
    assert.equal((await google('google', { role: 'business_owner' })).user, owner.user)
    await restartGoogle('business_owner', '/owner/settings')
    assert.equal(
      (await post('login', { email: 'owner@example.org', role: 'business_owner', password })).code,
      'login',
    )
    delete process.env.GEOAPIFY_API_KEY
    process.env.GOOGLE_MAPS_API_KEY = 'isolated-test'
    const realFetch = global.fetch
    const resolve = async (token) =>
      (
        await realFetch(url.replace('/studio', '/maps/resolve'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', authorization: token },
          body: JSON.stringify({ url: 'https://maps.google.com/?q=Cairo' }),
        })
      ).json()
    global.fetch = async (address) => {
      assert.equal(new URL(address).searchParams.get('address'), 'Cairo')
      return Response.json({
        status: 'OK',
        results: [
          {
            formatted_address: 'Cairo',
            geometry: { location_type: 'ROOFTOP', location: { lat: 30, lng: 31 } },
          },
        ],
      })
    }
    try {
      assert.equal((await resolve(linked.token)).code, 'owner')
      assert.deepEqual(await resolve(owner.token), { latitude: 30, longitude: 31, address: 'Cairo' })
      process.env.GEOAPIFY_API_KEY = 'isolated-geocoder\r\n'
      global.fetch = async (address) => {
        const request = new URL(address)
        assert.equal(request.hostname, 'api.geoapify.com')
        assert.equal(request.searchParams.get('apiKey'), 'isolated-geocoder')
        assert.equal(request.searchParams.get('text'), 'Cairo')
        return Response.json({
          results: [
            { formatted: 'Cairo', result_type: 'building', lat: 30, lon: 31, rank: { confidence: 1 } },
          ],
        })
      }
      assert.deepEqual(await resolve(owner.token), { latitude: 30, longitude: 31, address: 'Cairo' })
      global.fetch = async () =>
        Response.json({ results: [{ result_type: 'city', lat: 30, lon: 31, rank: { confidence: 1 } }] })
      assert.equal((await resolve(owner.token)).code, 'ambiguous')
      for (let i = 0; i < 7; i++) await resolve(owner.token)
      assert.equal((await resolve(owner.token)).code, 'quota')
    } finally {
      global.fetch = realFetch
    }
    await transaction((d) => {
      d.resets = [
        {
          id: account.user,
          hash: require('../database/identity.cjs').digest(token),
          email: user.email,
          until: Date.now() - 1,
        },
      ]
    })
    assert.equal((await post('reset', { ...request, token, password })).code, 'expired')
    const notify = require('../database/notify.cjs')
    const state = {},
      booking = { date: '2099-01-01', time: 615, price: 112.5 }
    assert.equal(notify.confirmation(state, user, booking, {}), undefined)
    let receipt
    delivery = (m) => {
      receipt = m
    }
    await notify.deliver(notify.confirmation(state, user, booking, { notify: true }))
    assert.equal(receipt.to.address, user.email)
    assert.match(receipt.text, /112\.5 EGP/)
    assert.match(receipt.text, /10:15/)
    for (const op of ['login', 'register']) {
      const r = { ...user, email: 'quota@example.invalid' }
      await transaction((d) => {
        d.limits = []
        for (let i = 0; i < 10; i++)
          require('../database/identity.cjs').limit(d, op + ':' + r.email, 10, 600000)
      })
      assert.equal((await post(op, r)).code, 'throttle')
    }
    await transaction((d) => {
      d.limits = []
      for (let i = 0; i < 60; i++)
        require('../database/identity.cjs').limit(d, 'nonce:127.0.0.1', 60, 60000)
    })
    assert.equal((await post('googleNonce')).code, 'throttle')
    assert.equal((await post('login', { ...user, password: randomUUID() })).code, 'login')
    console.log('Opt-in notification and login/signup throttling passed')
    console.log(
      'Recovery, atomic consumption, session revocation, Google verification and roles passed with isolated provider fixtures',
    )
  } finally {
    server.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
