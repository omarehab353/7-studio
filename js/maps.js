// Shared by the static app and the optional Express resolver.
function parseMapLink(value) {
  const url = new URL(value)
  const host = url.hostname
  if (url.username || url.password || url.port || !['https:', 'http:'].includes(url.protocol))
    throw Error('invalid')
  url.protocol = 'https:'
  if (
    (host === 'maps.app.goo.gl' && /^\/[\w-]+\/?$/.test(url.pathname)) ||
    (host === 'goo.gl' && /^\/maps\/[\w-]+\/?$/.test(url.pathname))
  )
    return { short: url.href }
  if (
    !/^(?:(?:www|maps)\.)?google\.(?:com|com\.eg|co\.uk|ae|sa|de|fr|it|es|ca|co\.in)$/.test(host) ||
    (!host.startsWith('maps.') && !/^\/maps(?:\/|$)/.test(url.pathname))
  )
    throw Error('invalid')
  const path = decodeURIComponent(url.pathname).replaceAll('+', ' ')
  const param = (k) => url.searchParams.get(k)?.trim()
  const pin =
    path.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/)?.slice(1) ||
    path
      .match(/!2d(-?[\d.]+)!3d(-?[\d.]+)/)
      ?.slice(1)
      .reverse()
  const query =
    param('destination') ||
    param('query') ||
    param('q') ||
    path.match(/\/(?:place|search)\/([^/]+)/)?.[1]
  const placeId = param('destination_place_id') || param('query_place_id')
  if (placeId) return { placeId }
  const coords =
    pin ||
    (query
      ? query.match(/^(?:loc:)?\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s*\([^)]*\))?$/)
      : path.match(/\/@(-?[\d.]+),(-?[\d.]+)(?:,|\/|$)/) ||
        param('ll')?.match(/^(-?[\d.]+),\s*(-?[\d.]+)$/)
    )?.slice(1)
  if (coords) {
    const [latitude, longitude] = coords.map(Number)
    if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) throw Error('invalid')
    return { latitude, longitude }
  }
  if (query && query.length < 300) return { query }
  throw Error('invalid')
}
if (typeof module !== 'undefined') module.exports = parseMapLink
