const loyalty = require('./loyalty.cjs')
const deletion = require('./deletion.cjs')
const fields = require('./fields.cjs')
const { pbkdf2, randomBytes, timingSafeEqual, createHmac } = require('node:crypto')
const { promisify } = require('node:util')
const { transaction, read } = require('./store.cjs')
const { digest } = require('./identity.cjs')
const layouts = require('./control-pages.cjs')
const random = () => randomBytes(32).toString('hex')
function equal(a, b) {
  return (
    typeof a === 'string' &&
    typeof b === 'string' &&
    timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)))
  )
}
function audit(d, action, target, result, context = '') {
  d.audit ??= []
  d.audit.push({ at: Date.now(), action, target, result, context })
}
function adminView(d) {
  function group(rows) {
    const map = new Map()
    for (const row of rows || []) {
      if (!map.has(row.user)) map.set(row.user, [])
      map.get(row.user).push(row)
    }
    return map
  }
  const bookings = group(d.bookings),
    adjustments = group(d.adjustments)
  function summary(u) {
    const transactions = loyalty.history(
      { bookings: bookings.get(u.id) || [], adjustments: adjustments.get(u.id) || [] },
      u,
      true,
    )
    return { transactions, balance: transactions.reduce((n, x) => n + x.amount, 0) }
  }
  const now = Date.now()
  return {
    rewardLinks: (d.rewardLinks || []).map((x) => ({
      ...fields.pick(
        x,
        'id key title points kind value disabled awarded expires user claimedAt createdAt',
      ),
      state: loyalty.status(x),
    })),
    users: d.users.map((u) => ({
      ...fields.pick(u, 'id name email phone role createdAt suspended'),
      rewards: fields.rewards(u.rewards),
      ...(u.role === 'customer' ? summary(u) : {}),
    })),
    shops: d.shops.map((s) => fields.shop(s, true)),
    branches: fields.rows(d.branches, fields.branch),
    services: fields.rows(d.services, fields.service),
    barbers: d.barbers.map(fields.barber),
    bookings: d.bookings.map(fields.booking),
    notes: fields.rows(d.adminNotes, 'at id table note action'),
    reviews: fields.rows(d.reviews, fields.review + ' id booking user hidden flagged'),
    subscriptions: fields.rows(d.subscriptions, 'shop plan start end status at'),
    settings: fields.pick(d.settings || {}, 'announcement bookingsClosed customersClosed shopsClosed'),
    audit: fields.rows(d.audit, 'at action target result context'),
    health: {
      database: true,
      cloud: process.env.STUDIO_STORAGE === 'cloud',
      blob: !!process.env.BLOB_READ_WRITE_TOKEN,
      at: now,
    },
  }
}
function update(d, v, actor) {
  if (['adjust', 'createGift', 'enableGift', 'disableGift'].includes(v.action)) {
    if (
      v.action === 'adjust' &&
      (!/^[0-9a-f-]{36}$/.test(v.requestId || '') ||
        d.adjustments?.some((e) => e.requestId === v.requestId))
    )
      return false
    const target = loyalty.manage(d, v, actor)
    if (!target) return false
    audit(d, v.action, target, 'ok', actor)
    if (v.action === 'adjust') {
      const entry = d.adjustments.at(-1)
      entry.requestId = v.requestId
      d.audit.at(-1).entry = entry.id
    }
    return true
  }
  if (v.action === 'transfer') {
    const shop = d.shops.find((x) => x.id === v.id && x.owner === v.from)
    const dest = d.users.find((x) => x.id === v.to && x.role === 'business_owner' && !x.suspended)
    if (!shop || !dest || dest.id === shop.owner || v.confirm !== true || v.email !== dest.email)
      return false
    shop.owner = dest.id
    audit(d, 'transfer', shop.id, 'ok', actor)
    return true
  }
  const { action, id, table } = v
  const note = typeof v.note === 'string' ? v.note.trim().slice(0, 1000) : ''
  const validTable = ['shops', 'branches', 'users', 'reviews'].includes(table)
  const item = validTable && d[table]?.find((x) => x.id === id)
  if (action === 'settings') {
    if (v.confirm !== true || typeof v.announcement !== 'string' || v.announcement.length > 500)
      return false
    d.settings = {
      shopsClosed: !!v.shopsClosed,
      customersClosed: !!v.customersClosed,
      bookingsClosed: !!v.bookingsClosed,
      announcement: v.announcement.trim(),
    }
    audit(d, action, 'platform', 'ok', JSON.stringify(d.settings))
    return true
  }
  if (!item) return false
  if (action === 'note') {
    if (!note) return false
  } else if (action === 'subscription' && table === 'shops') {
    if (
      !['active', 'suspended'].includes(v.status) ||
      typeof v.plan !== 'string' ||
      !v.plan.trim() ||
      v.plan.length > 80
    )
      return false
    if (
      ![v.start, v.end].every(
        (s) =>
          typeof s === 'string' &&
          /^\d{4}-\d\d-\d\d$/.test(s) &&
          Number.isFinite(Date.parse(s)) &&
          new Date(s).toISOString().slice(0, 10) === s,
      ) ||
      v.end < v.start
    )
      return false
    d.subscriptions ??= []
    d.subscriptions.push({
      shop: id,
      plan: v.plan.trim(),
      start: v.start,
      end: v.end,
      status: v.status,
      at: Date.now(),
    })
  } else if (table === 'reviews' && ['hide', 'restore', 'flag', 'unflag'].includes(action)) {
    if (['flag', 'unflag'].includes(action)) item.flagged = action === 'flag'
    else item.hidden = action === 'hide'
  } else if (table !== 'reviews' && ['suspend', 'reactivate'].includes(action)) {
    if (action === 'suspend' && !note) return false
    item.suspended = action === 'suspend'
    if (table === 'users' && item.suspended) d.sessions = d.sessions.filter((s) => s.user !== id)
  } else return false
  if (note) {
    d.adminNotes ??= []
    d.adminNotes.push({ at: Date.now(), id, table, note, action })
  }
  audit(
    d,
    action,
    table + '/' + id,
    'ok',
    action === 'subscription' ? v.plan + ' ' + v.status + ' ' + v.end : note,
  )
  return true
}
// Optional base32 authenticator secret. Accept a single 30-second time step on either side.
function otpStep(value) {
  const secret = process.env.STUDIO_ADMIN_TOTP
  if (!secret) return null
  const bits = [...secret.toUpperCase().replace(/[\s=]/g, '')].map((c) =>
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c),
  )
  if (bits.length < 32 || bits.includes(-1) || !/^\d{6}$/.test(value || '')) return -1
  const key = Buffer.from(
    bits
      .map((n) => n.toString(2).padStart(5, '0'))
      .join('')
      .match(/.{8}/g)
      .map((s) => parseInt(s, 2)),
  )
  for (const shift of [-1, 0, 1]) {
    const step = Math.floor(Date.now() / 30000) + shift
    const counter = Buffer.alloc(8)
    counter.writeBigUInt64BE(BigInt(step))
    const data = createHmac('sha1', key).update(counter).digest()
    if (equal(String((data.readUInt32BE(data[19] & 15) & 0x7fffffff) % 1000000).padStart(6, '0'), value))
      return step
  }
  return -1
}
module.exports = async function control(req, res) {
  const nonce = random()
  res.set({
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
  })
  const config = process.env.STUDIO_ADMIN?.trim() || ''
  if (!/^[\w.-]{4,48}:[a-f0-9]{48}:[a-f0-9]{64}$/.test(config))
    return res.status(503).send('Private access is not configured.')
  const [name, salt, hash] = config.split(':')
  const secure = !!process.env.VERCEL || process.env.NODE_ENV === 'production' || req.secure
  const cookie = secure ? '__Host-studio-control' : 'studio-control'
  const opts = { httpOnly: true, sameSite: 'strict', secure, path: '/' }
  const raw =
    req.headers.cookie
      ?.split(/;\s*/)
      .find((s) => s.startsWith(cookie + '='))
      ?.slice(cookie.length + 1) || ''
  const sessionHash = digest(raw + digest(config))
  const csrf = digest('admin-csrf/' + raw)
  const active = (d) => d.adminSessions?.find((s) => s.hash === sessionHash && s.until > Date.now())
  try {
    if (req.method === 'GET') {
      const logged = !!raw && (await read((d) => !!active(d)))
      const initial = logged ? raw : random()
      if (!logged) res.cookie(cookie, initial, { ...opts, maxAge: 600000 })
      return res
        .type('html')
        .send(layouts(logged, nonce, digest('admin-csrf/' + initial), !!process.env.STUDIO_ADMIN_TOTP))
    }
    const origin = process.env.APP_ORIGIN || (secure ? '' : 'http://' + req.headers.host)
    if (
      req.method !== 'POST' ||
      !req.is('application/json') ||
      !origin ||
      req.get('origin') !== origin ||
      !raw ||
      !equal(req.get('x-studio-csrf'), csrf)
    )
      return res.sendStatus(403)
    const v = req.body || {}
    if (v.action === 'load' && (await read((d) => !!active(d) && !!d.pendingMedia?.length)))
      await deletion.cleanup().catch(() => {})
    if (v.action === 'load' || v.action === 'logout') {
      const result = await (v.action === 'load' ? read : transaction)((d) => {
        if (!active(d)) return null
        if (v.action === 'logout') {
          d.adminSessions = d.adminSessions.filter((s) => s.hash !== sessionHash)
          audit(d, 'logout', 'admin', 'ok')
          return { ok: true }
        }
        return adminView(d)
      })
      if (!result) return res.sendStatus(401)
      if (v.action === 'logout') res.clearCookie(cookie, opts)
      return res.json(result)
    }
    if (['reviewDelete', 'warnDelete', 'typeDelete', 'finalDelete', 'cancelDelete'].includes(v.action)) {
      const result = await transaction((d) =>
        active(d) ? deletion.advance(d, active(d), v, name) : { status: 401, code: 'session' },
      )
      if (result.status !== 200) return res.status(result.status).json({ code: result.code })
      if (v.action === 'finalDelete') await deletion.cleanup().catch(() => {})
      return res.json({ ok: true, flow: result.flow })
    }
    const login = v.action === 'login'
    const check = await transaction((d) => {
      if (!login && !active(d)) return 401
      const guard = (d.adminGuard ??= { count: 0, until: 0 })
      if (guard.until > Date.now()) {
        audit(d, login ? 'login' : 'reauth', 'admin', 'locked')
        return 429
      }
      if (guard.until) Object.assign(guard, { count: 0, until: 0 })
      return 200
    })
    if (check !== 200) return res.sendStatus(check)
    const password = typeof v.password === 'string' && v.password.length <= 256 ? v.password : ''
    const verifier = await promisify(pbkdf2)(password, salt, 600000, 32, 'sha256')
    const valid =
      timingSafeEqual(verifier, Buffer.from(hash, 'hex')) && (!login || equal(v.username, name))
    const next = random()
    const status = await transaction((d) => {
      if (!login && !active(d)) return 401
      const guard = d.adminGuard
      const step = otpStep(v.otp)
      if (guard.until > Date.now()) {
        audit(d, login ? 'login' : 'reauth', 'admin', 'locked')
        return 429
      }
      if (!valid || (step !== null && step <= (guard.lastStep || 0))) {
        if (++guard.count >= 5) guard.until = Date.now() + 900000
        audit(d, login ? 'login' : 'reauth', 'admin', 'failed')
        return guard.until ? 429 : 401
      }
      if (step !== null) guard.lastStep = step
      guard.count = 0
      if (login) {
        d.adminSessions = [{ hash: digest(next + digest(config)), until: Date.now() + 1800000 }]
        audit(d, 'login', 'admin', 'ok')
        return 200
      }
      if (v.action === 'authDelete') return deletion.advance(d, active(d), v, name, true)
      if (!update(d, v, name)) {
        audit(d, 'change', 'admin', 'invalid')
        return 400
      }
      return 200
    })
    if (typeof status === 'object')
      return res.status(status.status).json(status.code ? { code: status.code } : { ok: true })
    if (status !== 200) return res.sendStatus(status)
    if (login) res.cookie(cookie, next, { ...opts, maxAge: 1800000 })
    return res.json({ ok: true })
  } catch {
    return res.status(503).send('Service unavailable')
  }
}
