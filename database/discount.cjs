const { cairoDay } = require('../js/rules.js')
const { pick } = require('./fields.cjs')
function state(l) {
  if (l.booking) return 'used'
  if (l.expires && l.expires < cairoDay()) return 'expired'
  return l.disabled ? 'disabled' : 'available'
}
function wallet(d, user) {
  return (d.rewardLinks || [])
    .filter((l) => l.user === user && l.claimedAt && l.discountCode)
    .map((l) => ({ ...pick(l, 'discountCode kind value expires title claimedAt'), state: state(l) }))
    .reverse()
}
function calculate(d, u, code, service, check, booking, revision) {
  const l = d.rewardLinks?.find((x) => x.discountCode === code && x.user === u.id && x.claimedAt)
  check(
    u.role === 'customer' &&
      typeof code === 'string' &&
      code &&
      l &&
      state(l) === 'available' &&
      ['fixed', 'percent'].includes(l.kind),
    'discount',
  )
  const v = d.services.find((x) => x.id === service)
  check(
    v &&
      !v.removed &&
      !v.suspended &&
      v.price > 0 &&
      Number.isSafeInteger(Math.round(v.price * 100)) &&
      Math.round(v.price * 100) / 100 === v.price,
    'discount',
  )
  const cents = Math.round(v.price * 100),
    units = Math.round(l.value * 100)
  const off = l.kind === 'fixed' ? units : Math.floor((cents * units + 5000) / 10000)
  check(
    off > 0 &&
      off <= cents &&
      Number.isSafeInteger(off) &&
      (l.kind === 'fixed' || Number.isSafeInteger(cents * units + 5000)),
    'discount',
  )
  // Each permitted cancellation releases the code for a fresh quote only.
  const discountRevision = l.uses?.length || 0
  if (booking) {
    check(revision === discountRevision, 'discount')
    l.booking = booking
    ;(l.uses ??= []).push({ booking, at: Date.now() })
  }
  return {
    discountRevision,
    originalPrice: v.price,
    discount: off / 100,
    discountType: l.kind,
    discountValue: l.value,
    discountCode: code,
    price: (cents - off) / 100,
  }
}
function restore(d, b) {
  if (!b.discountCode) return
  const l = d.rewardLinks.find((x) => x.booking === b.id && x.discountCode === b.discountCode)
  if (l) {
    l.uses.at(-1).cancelledAt = Date.now()
    delete l.booking
  }
}
module.exports = { calculate, wallet, restore }
