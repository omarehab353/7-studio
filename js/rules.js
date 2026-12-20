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
  const range = barber.hours[new Date(date).getUTCDay()]
  if (
    !range ||
    barber.removed ||
    service.removed ||
    !barber.services.includes(service.id) ||
    !(service.duration >= 1)
  )
    return []
  const busy = barber.blocks.filter((b) => b.date === date).map((b) => [b.start, b.end])
  for (const b of bookings)
    if (b.barber === barber.id && b.date === date && b.id !== ignore && b.status !== 2)
      busy.push([b.time, b.time + b.duration])
  const result = []
  for (let t = range[0]; t + service.duration <= range[1]; t += service.duration) {
    if (start + t * 60000 > Date.now() && !busy.some(([a, b]) => t < b && t + service.duration > a))
      result.push(t)
  }
  return result
}
if (typeof module !== 'undefined') module.exports = { checks, migrateSlugs, renameSlug, availableTimes }
