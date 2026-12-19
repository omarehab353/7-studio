// Optional local server. No identity, bookings or visitor coordinates are sent here.
const express = require('express')
const parseMapLink = require('./js/maps.js')
const app = express()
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
    if (!key) return point ? res.json(target) : fail('key')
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
for (const dir of ['assets', 'js']) app.use('/' + dir, express.static(__dirname + '/' + dir))
app.get('/style.css', (_, res) => res.sendFile(__dirname + '/style.css'))
app.get(['/shop/:slug', '/shop/:slug/:branch'], (req, res) => res.redirect('/#' + req.path.slice(1)))
const html = require('node:fs')
  .readFileSync(__dirname + '/index.html', 'utf8')
  .replace('<head>', '<head><meta name="studio-server" content="express">')
app.get(['/', '/index.html'], (_, res) => res.send(html))
module.exports = app
if (require.main === module)
  app.listen(process.env.PORT || 3000, '127.0.0.1', () =>
    console.log('7 STUDIO on http://127.0.0.1:' + (process.env.PORT || 3000)),
  )
