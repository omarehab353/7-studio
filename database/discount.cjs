const { cairoDay } = require('../js/rules.js')
const { pick } = require('./fields.cjs')
const all = (d) => [...(d.rewardLinks || []), ...(d.discountRewards || [])]
function generate(d) {
  let code
  do {
    code = '7ST-' + require('node:crypto').randomBytes(10).toString('hex').toUpperCase()
  } while (all(d).some((x) => x.discountCode === code))
  return code
}
function matches(l, v) {
  if (l.catalog === undefined) return true
  if (typeof v?.name !== 'string' || ![0, 1].includes(l.catalog)) return false
  const name = v.name.split('|')[0].trim().toLowerCase()
  return (
    l.catalog === 0
      ? ['beard trim', 'beard', 'تشذيب اللحية', 'تشذيب لحية', 'حلاقة الذقن']
      : ['haircut', 'hair cut', 'قص الشعر', 'قص شعر', 'حلاقة الشعر']
  ).includes(name)
}
function services(d, l) {
  return d.services.filter(
    (v) =>
      matches(l, v) &&
      !v.removed &&
      !v.suspended &&
      v.price > 0 &&
      Math.round(v.price * 100) / 100 === v.price &&
      d.shops.some(
        (s) =>
          s.id === v.shop &&
          !s.removed &&
          !s.suspended &&
          !d.users.some((u) => u.id === s.owner && u.suspended),
      ) &&
      d.barbers.some(
        (p) =>
          !p.removed &&
          !p.suspended &&
          p.services?.includes(v.id) &&
          d.branches.some((b) => b.id === p.branch && b.shop === v.shop && !b.removed && !b.suspended),
      ),
  )
}
function state(l) {
  if (l.booking) return 'used'
  if (l.expires && l.expires < cairoDay()) return 'expired'
  return l.disabled ? 'disabled' : 'available'
}
function wallet(d, user) {
  return all(d)
    .filter((l) => l.user === user && l.claimedAt && l.discountCode)
    .map((l) => ({
      ...pick(l, 'discountCode kind value expires title claimedAt catalog'),
      ...(l.catalog !== undefined ? { serviceIds: services(d, l).map((v) => v.id) } : {}),
      state: state(l),
    }))
    .sort((a, b) => b.claimedAt - a.claimedAt)
}
function calculate(d, u, code, service, check, booking, revision) {
  if (typeof code === 'string') code = code.trim().toUpperCase()
  const l = all(d).find((x) => x.discountCode === code && x.user === u.id && x.claimedAt)
  check(
    u.role === 'customer' &&
      typeof code === 'string' &&
      code &&
      l &&
      state(l) === 'available' &&
      ['fixed', 'percent'].includes(l.kind),
    'discount',
  )
  check(!d.bookings.some((b) => b.discountCode === code && b.status !== 2), 'discount')
  check(all(d).filter((x) => x.discountCode === code).length === 1, 'discount')
  const evidence =
    l.catalog === undefined
      ? (d.adjustments || []).filter(
          (e) => e.link === l.id && e.user === u.id && e.amount === -l.points && e.at === l.claimedAt,
        )
      : (u.rewards || []).filter(
          (r) =>
            r.rewardId === l.id &&
            r.i === l.catalog &&
            r.at === l.claimedAt &&
            r.cost === [100, 250][l.catalog],
        )
  check(
    evidence.length === 1 &&
      Number.isFinite(l.value) &&
      l.value > 0 &&
      (l.kind !== 'percent' || l.value <= 100),
    'discount',
  )
  const v = d.services.find((x) => x.id === service)
  check(
    v &&
      matches(l, v) &&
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
  const l = all(d).find((x) => x.booking === b.id && x.discountCode === b.discountCode)
  if (l) {
    l.uses.at(-1).cancelledAt = Date.now()
    delete l.booking
  }
}
module.exports = { calculate, wallet, restore, generate, matches, services }
