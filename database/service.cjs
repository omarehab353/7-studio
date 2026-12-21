const notify = require('./notify.cjs')
const discount = require('./discount.cjs')
const loyalty = require('./loyalty.cjs')
const fields = require('./fields.cjs')
const { randomUUID: uid, randomBytes, createHash, pbkdf2, timingSafeEqual } = require('node:crypto')
const { promisify } = require('node:util')
const { transaction, media, read } = require('./store.cjs')
const {
  cairoInstant,
  cairoDay,
  checks,
  availableTimes,
  renameSlug,
  migrateSlugs,
} = require('../js/rules.js')
const { browserSession, lifetime } = require('./session.cjs')
const identity = require('./identity.cjs')
const digest = (value) => createHash('sha256').update(value).digest('hex')
function check(ok, code = 'invalid') {
  if (!ok) throw Object.assign(Error(code), { reason: code })
}
const valid = (s, n = 120) => typeof s === 'string' && s.trim() && s.length <= n
const number = (n, a, b) => Number.isInteger(n) && n >= a && n <= b
const interval = (h) =>
  Array.isArray(h) && h.length === 2 && number(h[0], 0, 1439) && number(h[1], h[0] + 1, 1440)
const by = (rows, id) => rows.find((x) => x.id === id)
const bookingFields = (b, u) => ({
  ...fields.booking(b),
  ...(b.user === u?.id ? fields.pick(b, 'discountCode') : {}),
})
function historyWindow(rows, cursor) {
  const now = Date.now(),
    upcoming = [],
    past = []
  for (const b of rows) {
    if (!b.status && cairoInstant(b.date, b.time + b.duration) > now) upcoming.push(b)
    else past.push(b)
  }
  past.sort((a, b) => b.date.localeCompare(a.date) || b.time - a.time || b.id.localeCompare(a.id))
  const start = cursor === undefined ? 0 : past.findIndex((b) => b.id === cursor) + 1
  check(cursor === undefined || start > 0, 'changed')
  const page = past.slice(start, start + 25)
  return { upcoming, page, next: past.length > start + 25 ? page.at(-1).id : null }
}
function view(d, u, windowHistory = false) {
  const settings = fields.pick(d.settings || {}, 'announcement bookingsClosed')
  const own = (s) => u?.role === 'business_owner' && s?.owner === u.id
  const owned = new Set(d.shops.filter(own).map((s) => s.id))
  const bookings = d.bookings.filter(
    (b) => u && ((u.role === 'customer' && b.user === u.id) || owned.has(b.shop)),
  )
  const windowed = windowHistory && u?.role === 'customer' ? historyWindow(bookings) : null
  const customers = new Set(bookings.map((b) => b.user))
  const users = d.users
    .filter((p) => p === u || customers.has(p.id))
    .map((p) => {
      if (p !== u) return fields.pick(p, 'id name image email phone')
      const history = p.role === 'customer' ? loyalty.history(d, p) : []
      return {
        ...fields.pick(p, 'id name role email phone businessName image'),
        favorites: fields.ids(p.favorites),
        rewards: fields.rewards(p.rewards),
        ...(p.role === 'customer'
          ? {
              ...([d.rewardLinks, d.discountRewards].some((rows) =>
                rows?.some((l) => l.user === p.id && l.discountCode),
              )
                ? { codes: discount.wallet(d, p.id) }
                : {}),
              transactions: history,
              balance: history.reduce((sum, x) => sum + x.amount, 0),
            }
          : {}),
        googleLinked: Boolean(p.googleSub),
      }
    })
  const visible = (table, key) =>
    d[table].filter((x) => !x.removed || bookings.some((b) => b[key] === x.id))
  const shops = visible('shops', 'shop').map((s) => ({
    ...fields.shop(s, own(s)),
    suspended: Boolean(s.suspended || by(d.users, s.owner)?.suspended),
  }))
  const ratings = new Map()
  for (const x of d.reviews || [])
    if (!x.hidden) {
      const r = ratings.get(x.shop) || { sum: 0, count: 0 }
      r.sum += x.rating
      r.count++
      ratings.set(x.shop, r)
    }
  for (const shop of shops) {
    const r = ratings.get(shop.id)
    if (r) {
      shop.count = r.count
      shop.rating = r.sum / r.count
    }
  }
  const scoped = new Set(bookings),
    busy = new Map(),
    cutoff = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
  for (const b of d.bookings) {
    if (b.status === 2 || scoped.has(b) || !(b.date >= cutoff)) continue
    if (!busy.has(b.barber)) busy.set(b.barber, [])
    busy.get(b.barber).push({ date: b.date, start: b.time, end: b.time + b.duration })
  }
  const ownBranches = new Set(d.branches.filter((b) => owned.has(b.shop)).map((b) => b.id))
  const barbers = visible('barbers', 'barber').map((p) => {
    const safe = fields.barber(p)
    if (ownBranches.has(p.branch)) return safe
    const blocks = [...safe.blocks, ...(busy.get(p.id) || [])]
    return { ...safe, blocks }
  })
  return {
    settings,
    reviews: (d.reviews || [])
      .filter((x) => !x.hidden || (u && x.user === u.id))
      .map((x) => ({
        ...fields.pick(x, fields.review),
        ...(u && x.user === u.id ? fields.pick(x, 'booking hidden') : {}),
      })),
    shops,
    users,
    barbers,
    ...(windowHistory ? { historyNext: windowed?.next || null } : {}),
    bookings: (windowed ? [...windowed.upcoming, ...windowed.page] : bookings).map((b) =>
      bookingFields(b, u),
    ),
    branches: fields.rows(visible('branches', 'branch'), fields.branch),
    services: fields.rows(visible('services', 'service'), fields.service),
  }
}
function entityScope(d, u, { table, id, r }) {
  check(
    u.role === 'business_owner' && ['shops', 'branches', 'services', 'barbers'].includes(table),
    'denied',
  )
  const list = d[table],
    old = by(list, id)
  check(!id || (old && !old.removed))
  const item = old || { id: uid() }
  const branch = by(d.branches, old?.branch || r.branch)
  const shop =
    table === 'shops' ? old : by(d.shops, table === 'barbers' ? branch?.shop : old?.shop || r.shop)
  if (old || table !== 'shops') check(shop && shop.owner === u.id && !shop.removed, 'denied')
  if (!old && table === 'shops') check(!d.settings?.shopsClosed, 'closed')
  check(!shop?.suspended && !branch?.suspended && !old?.suspended, 'closed')
  return { list, old, item, branch, shop }
}
function entity(d, u, { table, id, r }) {
  const { list, old, item, branch, shop } = entityScope(d, u, { table, id, r })
  if (r.removed) {
    const ref = { shops: 'shop', branches: 'branch', services: 'service', barbers: 'barber' }[table]
    check(old && !d.bookings.some((b) => !b.status && b[ref] === id))
    if (table === 'shops')
      check(![...d.branches, ...d.services].some((b) => b.shop === id && !b.removed))
    if (table === 'branches') check(!d.barbers.some((p) => p.branch === id && !p.removed))
    if (table === 'services') for (const p of d.barbers) p.services = p.services.filter((x) => x !== id)
    item.removed = true
    return item
  }
  check(valid(r.name))
  item.name = r.name
  if (table === 'shops') {
    check(number(r.policy, 0, 720) && typeof r.description === 'string' && r.description.length <= 500)
    Object.assign(item, {
      owner: u.id,
      policy: r.policy,
      description: r.description,
      photo: item.photo ?? 0,
      count: item.count ?? 0,
    })
    if (old && r.slug !== old.slug) {
      check(
        typeof r.slug === 'string' &&
          r.slug.endsWith('-' + old.code) &&
          renameSlug(list, item, r.slug.slice(0, -old.code.length - 1)),
        'slug',
      )
    }
  } else if (table === 'barbers') {
    check(
      branch &&
        !branch.removed &&
        Array.isArray(r.services) &&
        r.services.every((id) =>
          d.services.some((v) => v.id === id && !v.removed && v.shop === shop.id),
        ),
    )
    check(
      Array.isArray(r.hours) &&
        r.hours.length === 7 &&
        r.hours.every(
          (h) =>
            h === null ||
            (Array.isArray(h) &&
              h.length === 2 &&
              number(h[0], 0, 1439) &&
              number(h[1], 0, 1440) &&
              h[0] !== h[1]),
        ),
    )
    check(
      Array.isArray(r.blocks) &&
        r.blocks.every(
          (b) =>
            typeof b.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(b.date) && interval([b.start, b.end]),
        ),
    )
    check(r.interval == null || [30, 45, 60, 90].includes(r.interval))
    check(
      Array.isArray(r.breaks ?? []) &&
        (r.breaks ?? []).every(
          (b) =>
            (b.weekday === null || number(b.weekday, 0, 6)) &&
            number(b.start, 0, 1439) &&
            number(b.end, 0, 1439) &&
            b.start !== b.end,
        ),
    )
    Object.assign(item, {
      interval: r.interval ?? null,
      breaks: (r.breaks ?? []).map(({ weekday, start, end }) => ({ weekday, start, end })),
      branch: branch.id,
      services: r.services,
      hours: r.hours,
      blocks: r.blocks.map(({ date, start, end }) => ({ date, start, end })),
    })
  } else if (table === 'services') {
    check(number(r.duration, 5, 720) && (r.price === null || (Number.isFinite(r.price) && r.price >= 0)))
    Object.assign(item, { shop: shop.id, duration: r.duration, price: r.price })
  } else {
    const { address = '', mapsUrl, latitude, longitude } = r
    check(
      typeof address === 'string' &&
        address.length <= 180 &&
        typeof mapsUrl === 'string' &&
        mapsUrl.length <= 4096,
    )
    check(
      (latitude === null && longitude === null) ||
        (Number.isFinite(latitude) &&
          Math.abs(latitude) <= 90 &&
          Number.isFinite(longitude) &&
          Math.abs(longitude) <= 180),
    )
    Object.assign(item, { shop: shop.id, address, mapsUrl, latitude, longitude })
  }
  if (!old) list.push(item)
  migrateSlugs(d.shops)
  return item
}
function booking(d, u, { id, op, r, status }) {
  const b = by(d.bookings, id)
  if (id) check(b && b.status === 0, 'changed')
  if (op === 'status') {
    check(
      b && u.role === 'business_owner' && by(d.shops, b.shop).owner === u.id && number(status, 1, 3),
      'denied',
    )
    if (status === 2) discount.restore(d, b)
    b.status = status
    if (status === 1) b.completedAt = Date.now()
    return
  }
  const ownerMove =
    op === 'move' && b && u.role === 'business_owner' && by(d.shops, b.shop)?.owner === u.id
  check(ownerMove || (u.role === 'customer' && (!b || b.user === u.id)), 'denied')
  if (b) {
    check(cairoInstant(b.date, b.time) - Date.now() > by(d.shops, b.shop).policy * 3600000, 'policy')
    if (op === 'cancel') {
      discount.restore(d, b)
      b.status = 2
      return
    }
    check(r.previous === b.date + '/' + b.time, 'changed')
  }
  check(op === 'book' || ownerMove)
  check(!d.settings?.bookingsClosed, 'closed')
  const p = by(d.barbers, (b || r).barber),
    v = by(d.services, (b || r).service)
  const branch = by(d.branches, p?.branch),
    shop = by(d.shops, v?.shop)
  check(p && v && branch && shop && !branch.removed && !shop.removed && branch.shop === shop.id, 'slot')
  check(!p.suspended && !v.suspended, 'closed')
  if (!b)
    check(
      (r.branch === undefined || r.branch === branch.id) && (r.shop === undefined || r.shop === shop.id),
      'slot',
    )
  check(!shop.suspended && !branch.suspended && !by(d.users, shop.owner)?.suspended, 'closed')
  check(b || (v.price === r.price && v.duration === r.duration), 'changed')
  check(
    typeof r.date === 'string' &&
      availableTimes(p, b ? { ...v, duration: b.duration } : v, r.date, id, d.bookings).includes(r.time),
    'slot',
  )
  if (b) {
    check(b.time !== r.time || b.date !== r.date)
    ;(b.history ??= []).push({ date: b.date, time: b.time, changedAt: Date.now() })
    Object.assign(b, { date: r.date, time: r.time })
  } else {
    const bookingId = uid()
    d.bookings.push({
      id: bookingId,
      user: u.id,
      barber: p.id,
      branch: branch.id,
      shop: shop.id,
      service: v.id,
      title: v.name,
      price: v.price,
      ...(r.discountCode !== undefined
        ? discount.calculate(d, u, r.discountCode, v.id, check, bookingId, r.discountRevision)
        : {}),
      duration: v.duration,
      date: r.date,
      time: r.time,
      status: 0,
    })
  }
}
function profile(d, u, r) {
  check(
    valid(r.name) &&
      valid(r.email, 254) &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email) &&
      valid(r.phone, 20) &&
      /^\+?\d{7,15}$/.test(r.phone.replaceAll(' ', '')),
  )
  const email = r.email.toLowerCase()
  check(!d.users.some((p) => p !== u && p.email === email), 'email')
  Object.assign(u, { name: r.name, email, phone: r.phone })
}
function authorize(d, hash) {
  d.sessions = d.sessions.filter((s) => s.until > Date.now())
  const session = d.sessions.find((s) => s.hash === hash)
  const u = session && by(d.users, session.user)
  check(u && !u.suspended && ['customer', 'business_owner'].includes(u.role), 'denied')
  return u
}
async function picture(image) {
  check(typeof image === 'string' && image.length <= 4000030, 'image')
  const match = /^data:image\/(png|jpeg|webp);base64,/.exec(image)
  check(match, 'image')
  try {
    const bytes = Buffer.from(image.slice(match[0].length), 'base64')
    check(bytes.length <= 3000000, 'image')
    const input = require('sharp')(bytes, {
      limitInputPixels: 25000000,
    })
    check((await input.metadata()).format === match[1], 'image')
    return await input.rotate().resize(512, 512, { fit: 'cover' }).webp().toBuffer()
  } catch {
    check(false, 'image')
  }
}
module.exports = async (req, res) => {
  res.set('Cache-Control', 'private, no-store')
  let staged, removed
  try {
    check(req.is('application/json'))
    const { op, r = {}, image, id } = req.body || {}
    check(typeof op === 'string' && r && typeof r === 'object' && !Array.isArray(r))
    const client = browserSession(req)
    check(client.allowed, 'denied')
    const hash = digest(client.value)
    let renew = false,
      confirmation
    if (['register', 'login', 'google', 'linkGoogle', 'googleNonce'].includes(op)) {
      const source =
        process.env.VERCEL === '1'
          ? req.headers['x-vercel-forwarded-for'] || req.socket.remoteAddress
          : req.socket.remoteAddress
      const allowed = await transaction((d) => {
        // Rendering a Google button must never exhaust the login/signup budget.
        if (op === 'googleNonce') return identity.limit(d, 'nonce:' + source, 60, 60000)
        if (!identity.limit(d, 'auth:' + source, 60, 60000)) return false
        return (
          !['login', 'register'].includes(op) ||
          typeof r.email !== 'string' ||
          identity.limit(d, op + ':' + r.email.trim().toLowerCase(), 10, 600000)
        )
      })
      if (!allowed) return res.status(429).json({ code: 'throttle' })
    }
    if (op === 'googleNonce') return res.json(await identity.challenge())
    if (op === 'forgot') {
      check(identity.features().reset, 'mail')
      require('@vercel/functions').waitUntil(
        identity.forgot(r).catch(() => console.error('Recovery request failed')),
      )
      return res.json({ ok: true })
    }
    if (op === 'reset') {
      await identity.reset(r)
      return res.json({ ok: true })
    }
    const federated = op === 'google' || op === 'linkGoogle'
    const google = federated ? await identity.verifyGoogle(r.credential) : null
    const auth = op === 'register' || op === 'login' || federated
    let salt, derived, token
    if (federated) {
      check(['customer', 'business_owner'].includes(r.role))
      token = randomBytes(32).toString('hex')
    } else if (auth) {
      check(
        ['customer', 'business_owner'].includes(r.role) &&
          valid(r.email, 254) &&
          typeof r.password === 'string' &&
          r.password.length <= 1024,
      )
      if (op === 'register') check(checks(r.password).every(Boolean), 'weak')
      salt =
        op === 'login'
          ? await read((d) => d.users.find((p) => p.email === r.email.toLowerCase())?.id || uid())
          : uid()
      derived = await promisify(pbkdf2)(r.password, salt, 600000, 32, 'sha256')
      token = randomBytes(32).toString('hex')
    }
    if (image) {
      check(['entity', 'profile'].includes(op))
      await transaction((d) => {
        const actor = authorize(d, hash)
        if (op === 'entity') {
          check(['shops', 'barbers'].includes(req.body.table), 'denied')
          entityScope(d, actor, req.body)
        }
      })
      const bytes = await picture(image)
      staged = uid()
      await media('put', staged, bytes)
    }
    // Repeat under lock only when a load needs to persist a slug or renew a cookie.
    const run = ['historyPage', 'picture', 'quote', 'giftInfo', 'load'].includes(op)
      ? async (work) => {
          const retry = Symbol()
          const snapshot = await read((d) => {
            if (op === 'load' && d.shops.some((s) => !s.code)) return retry
            const result = work(d)
            if (!renew) return result
            renew = false
            return retry
          })
          return snapshot === retry ? transaction(work) : snapshot
        }
      : transaction
    const result = await run((d) => {
      migrateSlugs(d.shops)
      let u, target
      if (auth) {
        if (op === 'register' || (op === 'google' && r.register === true)) {
          check(
            r.role === 'customer' ? !d.settings?.customersClosed : !d.settings?.shopsClosed,
            'closed',
          )
        }
        if (federated) {
          identity.consumeGoogle(d, google)
          const linked = d.users.find((x) => x.googleSub === google.sub)
          if (op === 'linkGoogle') {
            u = authorize(d, hash)
            check(!linked && !u.googleSub && u.email === google.email, 'link')
            u.googleSub = google.sub
            d.sessions = d.sessions.filter((s) => s.hash !== hash)
          } else if (r.register === true) {
            check(!linked && !d.users.some((x) => x.email === google.email), 'link')
            u = { id: uid(), role: r.role, googleSub: google.sub, favorites: [], rewards: [] }
            profile(d, u, { name: google.name || r.name, email: google.email, phone: r.phone })
            if (u.role === 'business_owner') {
              check(valid(r.businessName))
              u.businessName = r.businessName
            }
            u.createdAt = Date.now()
            d.users.push(u)
          } else {
            check(linked, 'link')
            u = linked
          }
          check(u.role === r.role, 'role')
        } else if (op === 'register') {
          u = { id: salt, role: r.role, verifier: derived.toString('hex'), favorites: [], rewards: [] }
          profile(d, u, r)
          if (u.role === 'business_owner') {
            check(valid(r.businessName))
            u.businessName = r.businessName
          }
          u.createdAt = Date.now()
          d.users.push(u)
        } else {
          u = by(d.users, salt)
          check(
            u?.verifier &&
              u.email === r.email.toLowerCase() &&
              timingSafeEqual(derived, Buffer.from(u.verifier, 'hex')),
            'login',
          )
          check(u.role === r.role, 'role')
        }
        check(!u.suspended, 'closed')
        d.sessions = d.sessions.filter((s) => s.until > Date.now() && s.hash !== hash)
        d.sessions.push({
          hash: digest(token),
          user: u.id,
          until: Date.now() + (client.browser ? lifetime : 86400000),
        })
      } else if (op === 'logout') d.sessions = d.sessions.filter((s) => s.hash !== hash)
      else if (client.value) {
        if (client.browser && op === 'load') {
          d.sessions = d.sessions.filter((s) => s.until > Date.now())
          const session = d.sessions.find((s) => s.hash === hash)
          const person = session && by(d.users, session.user)
          if (person && !person.suspended && ['customer', 'business_owner'].includes(person.role)) {
            u = person
            if (session.until < Date.now() + lifetime - 86400000) {
              session.until = Date.now() + lifetime
              renew = true
            }
          }
        } else u = authorize(d, hash)
      }
      if (op === 'historyPage') {
        check(u?.role === 'customer', 'denied')
        check(valid(r.cursor))
        const { page, next } = historyWindow(
          d.bookings.filter((b) => b.user === u.id),
          r.cursor,
        )
        return { bookings: page.map((b) => bookingFields(b, u)), next }
      }
      if (op === 'giftInfo') return loyalty.preview(d, r.key, u)
      if (op === 'picture') {
        const scope = view(d, u)
        check(
          id && [...scope.users, ...scope.shops, ...scope.barbers].some((p) => p.image === id),
          'denied',
        )
        return null
      }
      if (!auth && !['load', 'logout'].includes(op)) {
        check(u, 'denied')
        if (op === 'quote') return discount.calculate(d, u, r.discountCode, r.service, check)
        if (op === 'claimGift') loyalty.claim(d, r.key, u, check)
        else if (op === 'profile') {
          const previous = u.email
          check(valid(r.email, 254))
          check(!u.googleSub || r.email.toLowerCase() === u.email, 'link')
          profile(d, u, r)
          if (previous !== u.email) d.resets = d.resets?.filter((x) => x.id !== u.id)
          target = u
        } else if (op === 'entity') target = entity(d, u, req.body)
        else if (op === 'review') {
          const b = by(d.bookings, id)
          check(
            u.role === 'customer' &&
              b?.user === u.id &&
              b.status === 1 &&
              number(r.rating, 1, 5) &&
              valid(r.text, 1500),
          )
          d.reviews ??= []
          check(!d.reviews.some((x) => x.booking === id), 'changed')
          d.reviews.push({
            id: uid(),
            booking: id,
            shop: b.shop,
            branch: b.branch,
            user: u.id,
            rating: r.rating,
            text: r.text,
            createdAt: Date.now(),
          })
        } else if (op === 'favorite') {
          check(u.role === 'customer' && by(d.shops, id))
          u.favorites = u.favorites.includes(id)
            ? u.favorites.filter((x) => x !== id)
            : [...u.favorites, id]
        } else if (op === 'reward') {
          const cost = [100, 250][id]
          check(u.role === 'customer' && number(id, 0, 1) && loyalty.balance(d, u) >= cost)
          check(r.revision === u.rewards.length, 'changed')
          check(discount.services(d, { catalog: id }).length > 0, 'discount')
          check(
            !d.discountRewards?.some((l) => l.user === u.id && l.catalog === id && !l.booking),
            'changed',
          )
          const at = Date.now(),
            rewardId = uid()
          ;(d.discountRewards ??= []).push({
            id: rewardId,
            user: u.id,
            catalog: id,
            title: ['Free beard trim', 'Free haircut'][id],
            kind: 'percent',
            value: 100,
            expires: '',
            claimedAt: at,
            discountCode: discount.generate(d),
          })
          u.rewards.push({ at, cost, i: id, date: cairoDay(), rewardId })
        } else {
          booking(d, u, req.body)
          if (op === 'book' && !id) confirmation = notify.confirmation(d, u, d.bookings.at(-1), r)
        }
        if (image !== undefined) {
          check(
            target &&
              (op === 'profile' || ['shops', 'barbers'].includes(req.body.table)) &&
              (staged || image === null),
          )
          removed = target.image
          target.image = staged || null
        }
      }
      return {
        data: view(d, u, req.body.windowHistory === true),
        user: u?.id,
        token,
        features: identity.features(),
      }
    })
    staged = null
    if (confirmation)
      require('@vercel/functions').waitUntil(
        notify.deliver(confirmation).catch(() => console.error('Booking email delivery failed')),
      )
    if (removed) await media('delete', removed).catch(() => {})
    if (op === 'picture') return res.type('webp').send(await media('get', id))
    if (client.browser) {
      if (op === 'logout') client.clear(res)
      else if (result.token || renew) client.issue(res, result.token || client.value)
      delete result.token
    }
    res.json(result)
  } catch (e) {
    if (staged) await media('delete', staged).catch(() => {})
    res.status(e.reason === 'denied' ? 403 : e.reason ? 409 : 503).json({ code: e.reason || 'server' })
  }
}
