const { randomBytes, randomUUID } = require('node:crypto')
const { cairoDay } = require('../js/rules.js')
const { pick } = require('./fields.cjs')
const status = (link) =>
  !link
    ? 'invalid'
    : link.claimedAt
      ? 'redeemed'
      : link.expires && link.expires < cairoDay()
        ? 'expired'
        : link.disabled
          ? 'disabled'
          : 'active'
const lookup = (d, key) =>
  typeof key === 'string' && /^[a-f0-9]{64}$/.test(key)
    ? d.rewardLinks?.find((x) => x.key === key)
    : undefined
function preview(d, key, u) {
  const link = lookup(d, key),
    state = status(link)
  return {
    state,
    ...(state === 'active' && u?.role === 'customer'
      ? pick(link, 'title points expires kind value')
      : {}),
  }
}
function record(d, user, amount, reason, actor, link) {
  const entry = { id: randomUUID(), user, amount, reason, actor, link, at: Date.now() }
  ;(d.adjustments ??= []).push(entry)
  return entry
}
function claim(d, key, u, check) {
  check(u.role === 'customer', 'denied')
  const link = lookup(d, key),
    state = status(link)
  check(state === 'active', 'gift_' + state)
  if (link.kind) {
    check(balance(d, u) >= link.points, 'points')
    let code
    do {
      code = randomBytes(16).toString('hex').toUpperCase()
    } while (d.rewardLinks.some((l) => l.discountCode === code))
    link.discountCode = code
  }
  const entry = record(d, u.id, link.kind ? -link.points : link.points, link.title, null, link.id)
  Object.assign(link, { user: u.id, claimedAt: entry.at, awarded: entry.amount })
}
function history(d, u, admin = false) {
  const result = (d.adjustments || [])
    .filter((x) => x.user === u.id)
    .map((x) => ({
      ...pick(x, 'at amount'),
      type: x.link ? 'link' : 'manual',
      ...(admin || x.link ? pick(x, 'reason') : {}),
      ...(admin ? pick(x, 'actor') : {}),
    }))
  for (const b of d.bookings)
    if (b.user === u.id && b.status === 1)
      result.push({ type: 'visit', at: b.completedAt, date: b.date, amount: 50 })
  for (const r of u.rewards || [])
    result.push({ type: 'reward', at: r.at, date: r.date, amount: -r.cost })
  return result.sort((a, b) => (b.at || Date.parse(b.date)) - (a.at || Date.parse(a.date)))
}
const balance = (d, u) => history(d, u).reduce((n, x) => n + x.amount, 0)
function manage(d, v, admin) {
  const points = Number(v.points)
  const valid = Number.isSafeInteger(points) && points !== 0 && Math.abs(points) <= 1000000
  if (v.action === 'createGift') {
    const expires = v.expires || ''
    if (!valid || points < 0 || typeof v.title !== 'string' || !v.title.trim() || v.title.length > 120)
      return false
    if (
      expires &&
      (typeof expires !== 'string' ||
        !/^\d{4}-\d\d-\d\d$/.test(expires) ||
        !Number.isFinite(Date.parse(expires)) ||
        new Date(expires).toISOString().slice(0, 10) !== expires ||
        expires < cairoDay())
    )
      return false
    const link = {
      id: randomUUID(),
      key: randomBytes(32).toString('hex'),
      title: v.title.trim(),
      points,
      expires,
      createdAt: Date.now(),
    }
    if (v.kind) {
      const value = Number(v.value)
      if (
        !['percent', 'fixed'].includes(v.kind) ||
        !['string', 'number'].includes(typeof v.value) ||
        !(value > 0) ||
        !Number.isSafeInteger(Math.round(value * 100)) ||
        Math.round(value * 100) / 100 !== value ||
        (v.kind === 'percent' && value > 100)
      )
        return false
      Object.assign(link, { kind: v.kind, value, disabled: v.disabled === 'on' || v.disabled === true })
    }
    ;(d.rewardLinks ??= []).push(link)
    return link.id
  }
  if (v.action === 'adjust') {
    const u = d.users.find((x) => x.role === 'customer' && x.id === v.id)
    if (
      !u ||
      !valid ||
      typeof v.note !== 'string' ||
      !v.note.trim() ||
      v.note.length > 500 ||
      balance(d, u) + points < 0
    )
      return false
    record(d, u.id, points, v.note.trim(), admin)
    return u.id
  }
  const link = d.rewardLinks?.find((x) => x.id === v.id)
  if (!link || (!['disabled', 'active'].includes(status(link)) && !(link.kind && link.claimedAt)))
    return false
  link.disabled = v.action === 'disableGift'
  return link.id
}
module.exports = { status, preview, claim, history, balance, manage }
