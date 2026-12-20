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
function availableTimes(barber, service, date, ignore, bookings) {
  const start = Date.parse(date + 'T00:00:00+04:00')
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
  const offset = (d) => (Date.parse(d + 'T00:00:00+04:00') - start) / 60000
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
      if (m >= 0 && start + m * 60000 > Date.now() && !busy.some(([a, b]) => m < b && m + duration > a))
        result.add(m)
    }
  }
  return [...result].sort((a, b) => a - b)
}
if (typeof module !== 'undefined') module.exports = { checks, migrateSlugs, renameSlug, availableTimes }
