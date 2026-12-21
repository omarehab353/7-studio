const express = require('express')
const parseMapLink = require('./js/maps.js')
const app = express()
app.disable('x-powered-by')
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self), payment=()',
    'X-Frame-Options': 'DENY',
  })
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'private, no-store')
  if (req.path.startsWith('/assets/')) res.set('Cache-Control', 'public, max-age=3600, must-revalidate')
  next()
})
const mode = require('./database/config.cjs').storageMode(process.env)
if (mode === 'demo') {
  app.post('/api/studio', (_, res) => res.status(503).json({ code: 'storage_unconfigured' }))
} else {
  app.post('/api/studio', express.json({ limit: '4mb' }), require('./database/service.cjs'))
}
app.all(['/control', '/api/control'], express.json({ limit: '8kb' }), require('./database/control.cjs'))
app.use(express.json({ limit: '8kb' }))
app.post('/api/maps/resolve', async (req, res) => {
  const fail = (code) => res.status(422).json({ code })
  if (!req.is('application/json') || typeof req.body?.url !== 'string') return fail('invalid')
  try {
    let target = parseMapLink(req.body.url)
    for (let count = 0; target.short && count < 4; count++) {
      const response = await fetch(target.short, {
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
      })
      const next = response.headers.get('location')
      await response.body?.cancel()
      if (!next) return fail('expand')
      target = parseMapLink(new URL(next, target.short).href)
    }
    if (target.short) return fail('expand')
    const key = process.env.GOOGLE_MAPS_API_KEY
    const point = target.latitude != null
    const free = process.env.GEOAPIFY_API_KEY?.trim()
    if (free && target.placeId) return fail('pin')
    if (!key && !free) return point ? res.json(target) : fail('key')
    if (mode === 'demo') return point ? res.json(target) : fail('key')
    const { digest, limit } = require('./database/identity.cjs')
    const client = require('./database/session.cjs').browserSession(req)
    if (!client.allowed) return fail('owner')
    const hash = digest(client.value)
    const allowed = await require('./database/store.cjs').transaction((d) => {
      const session = d.sessions.find((s) => s.hash === hash && s.until > Date.now())
      if (
        !session ||
        !d.users.some((u) => u.id === session.user && !u.suspended && u.role === 'business_owner')
      )
        return 'owner'
      if (!limit(d, 'map:' + session.user, 10, 60000) || !limit(d, 'maps', 100, 86400000)) return 'quota'
      return 'ok'
    })
    if (allowed !== 'ok') return point ? res.json(target) : fail(allowed)
    if (free) {
      const params = new URLSearchParams({
        apiKey: free,
        format: 'json',
        limit: '2',
        ...(point ? { lat: target.latitude, lon: target.longitude } : { text: target.query }),
      })
      const response = await fetch(
        'https://api.geoapify.com/v1/geocode/' + (point ? 'reverse' : 'search') + '?' + params,
        { signal: AbortSignal.timeout(7000) },
      )
      if (!response.ok) return point ? res.json(target) : fail(response.status === 429 ? 'quota' : 'key')
      const { results } = await response.json()
      const [first, second] = results || []
      if (point) return res.json({ ...target, address: first?.formatted })
      if (
        !first ||
        !Number.isFinite(first.lat) ||
        !Number.isFinite(first.lon) ||
        Math.abs(first.lat) > 90 ||
        Math.abs(first.lon) > 180 ||
        ['country', 'state', 'county', 'city', 'postcode'].includes(first.result_type) ||
        (first.rank?.confidence ?? 0) < 0.6 ||
        (second && second.rank?.confidence >= first.rank.confidence - 0.05)
      )
        return fail('ambiguous')
      return res.json({ latitude: first.lat, longitude: first.lon, address: first.formatted })
    }
    const params = new URLSearchParams({
      key,
      ...(point
        ? { latlng: target.latitude + ',' + target.longitude }
        : target.placeId
          ? { place_id: target.placeId }
          : { address: target.query }),
    })
    const result = await fetch('https://maps.googleapis.com/maps/api/geocode/json?' + params, {
      signal: AbortSignal.timeout(7000),
    })
    const { results, status } = await result.json()
    const match = results?.[0]
    if (point) return res.json({ ...target, address: match?.formatted_address })
    if (status === 'OVER_QUERY_LIMIT' || status === 'OVER_DAILY_LIMIT') return fail('quota')
    if (status === 'REQUEST_DENIED') return fail('key')
    if (
      !match ||
      match.partial_match ||
      results.length !== 1 ||
      match.geometry.location_type === 'APPROXIMATE'
    )
      return fail('ambiguous')
    res.json({
      latitude: match.geometry.location.lat,
      longitude: match.geometry.location.lng,
      address: match.formatted_address,
    })
  } catch {
    fail('expand')
  }
})
app.get('/privacy.html', (_, res) => res.sendFile(__dirname + '/privacy.html'))
for (const dir of ['assets', 'js']) app.use('/' + dir, express.static(__dirname + '/' + dir))
app.get('/style.css', (_, res) => res.sendFile(__dirname + '/style.css'))
const html = require('node:fs')
  .readFileSync(__dirname + '/index.html', 'utf8')
  .replace(
    '<head>',
    '<head><base href="/"><meta name="studio-server" content="express">' +
      (mode === 'demo' ? '' : '<meta name="studio-api" content="' + mode + '">'),
  )
const { dashboardView } = require('./js/routes.js')
app.get(/^\/(?:owner|customer)(?:\/.*)?$|^\/api\/dashboard$/, async (req, res) => {
  res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' })
  const path = (req.path === '/api/dashboard' ? '/' + req.query.target : req.path).replace(/\/$/, '')
  if (!dashboardView(path)) return res.sendStatus(404)
  if (mode === 'demo' && !process.env.VERCEL) return res.send(html)
  const { value } = require('./database/session.cjs').browserSession(req, true)
  try {
    const hash = require('./database/identity.cjs').digest(value)
    const role =
      value &&
      (await require('./database/store.cjs').read((d) => {
        const session = d.sessions.find((s) => s.hash === hash && s.until > Date.now())
        return session && d.users.find((u) => u.id === session.user && !u.suspended)?.role
      }))
    if (!role) return res.redirect(302, '/login?next=' + encodeURIComponent(path))
    const own = role === 'business_owner' ? '/owner' : role === 'customer' ? '/customer' : null
    if (!own) return res.sendStatus(403)
    if (path.split('/')[1] !== own.slice(1)) return res.redirect(302, own)
    return res.send(html.replace('index,follow', 'noindex,nofollow'))
  } catch {
    return res.sendStatus(503)
  }
})
app.get(
  /^\/(?:index\.html|explore|reward|(?:shop|services|book|login|register|forgot-password|reset-password)(?:\/.*)?)?$/,
  (_, res) => res.send(html),
)
module.exports = app
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err)
  const status = err.status === 413 ? 413 : err.status === 400 ? 400 : 500
  res.status(status).json({ code: status === 500 ? 'server' : 'invalid' })
})
if (require.main === module)
  app.listen(process.env.PORT || 3000, '127.0.0.1', () =>
    console.log('7 STUDIO (' + mode + ') on http://127.0.0.1:' + (process.env.PORT || 3000)),
  )
