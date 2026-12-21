function registrationChecks(value) {
  return [[...value].length >= 8, /\p{L}/u.test(value), /\p{Nd}/u.test(value)]
}
// Password recovery keeps its existing policy.
function checks(value) {
  return [
    [...value].length >= 10,
    /[A-Z]/.test(value),
    /[a-z]/.test(value),
    /[0-9]/.test(value),
    /[\p{P}\p{S}]/u.test(value),
  ]
}
function slugBase(name) {
  return (
    name
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .slice(0, 60)
      .replace(/^-|-$/g, '') || 'studio'
  )
}
function slugTaken(shops, slug) {
  return shops.some((s) => s.id === slug || s.slug === slug || s.aliases?.includes(slug))
}
function renameSlug(shops, s, base) {
  if (!base || base.length > 60 || base !== slugBase(base)) return false
  const next = base + '-' + s.code
  if (next === s.slug) return true
  if (slugTaken(shops, next)) return false
  s.aliases.push(s.slug)
  s.slug = next
  return true
}
function migrateSlugs(shops) {
  for (const s of shops) {
    if (s.code) continue
    s.aliases ||= []
    if (s.slug) s.aliases.push(s.slug)
    const base = slugBase(s.name)
    do {
      s.code = Array.from(crypto.getRandomValues(new Uint8Array(9)), (n) => (n % 36).toString(36)).join(
        '',
      )
    } while (slugTaken(shops, base + '-' + s.code))
    s.slug = base + '-' + s.code
  }
}
const cairoClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})
function cairoWall(ms) {
  return Date.parse(cairoClock.format(ms).replace(' ', 'T') + 'Z')
}
function cairoDay(ms = Date.now()) {
  return new Date(cairoWall(ms)).toISOString().slice(0, 10)
}
// Compare wall-clock dates for recurring schedules. Reject skipped spring hours.
function cairoInstant(date, minutes) {
  const wall = Date.parse(date + 'T00:00:00Z') + minutes * 60000
  if (!Number.isFinite(wall)) return NaN
  const guess = wall - (cairoWall(wall) - wall)
  if (cairoWall(guess) === wall) return guess
  const earlier = wall - 86400000
  const alt = wall - (cairoWall(earlier) - earlier)
  return cairoWall(alt) === wall ? alt : NaN
}
function availableTimes(barber, service, date, ignore, bookings) {
  const start = Date.parse(date + 'T00:00:00Z')
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(start) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    return []
  if (
    barber.removed ||
    service.removed ||
    !barber.services.includes(service.id) ||
    !(service.duration >= 1)
  )
    return []
  const duration = service.duration,
    step = barber.interval || duration
  if (!Number.isInteger(step) || step < 1) return []
  const busy = []
  const offset = (d) => (Date.parse(d + 'T00:00:00Z') - start) / 60000
  for (const block of barber.blocks) {
    const base = offset(block.date)
    busy.push([base + block.start, base + block.end])
  }
  for (const b of bookings)
    if (b.barber === barber.id && b.id !== ignore && b.status !== 2) {
      const from = offset(b.date) + b.time
      busy.push([from, from + b.duration])
    }
  const weekday = new Date(date).getUTCDay()
  for (const shift of [-1, 0, 1]) {
    for (const pause of barber.breaks || []) {
      if (pause.weekday != null && pause.weekday !== (weekday + shift + 7) % 7) continue
      busy.push([
        shift * 1440 + pause.start,
        shift * 1440 + pause.end + (pause.end < pause.start ? 1440 : 0),
      ])
    }
  }
  const result = new Set()
  for (const shift of [-1, 0]) {
    const h = barber.hours[(weekday + shift + 7) % 7]
    if (!h) continue
    const from = shift * 1440 + h[0],
      to = shift * 1440 + h[1] + (h[1] < h[0] ? 1440 : 0)
    for (let m = from; m + duration <= to && m < 1440; m += step) {
      if (
        m >= 0 &&
        cairoInstant(date, m) > Date.now() &&
        !busy.some(([a, b]) => m < b && m + duration > a)
      )
        result.add(m)
    }
  }
  return [...result].sort((a, b) => a - b)
}
if (typeof module !== 'undefined')
  module.exports = {
    registrationChecks,
    cairoDay,
    cairoInstant,
    checks,
    migrateSlugs,
    renameSlug,
    availableTimes,
  }
