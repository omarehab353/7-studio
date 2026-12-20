// Only retain the computed distances for this search, never the visitor's coordinates.
const nearLabel = 'Find Nearby Barbershops|اعثر على أقرب حلاق ليك'
const nearbyButton = () => btn('nearby', icon('map-pin', 19) + t(nearLabel), 'nearby')
const validPoint = (p) =>
  Number.isFinite(p.latitude) &&
  Math.abs(p.latitude) <= 90 &&
  Number.isFinite(p.longitude) &&
  Math.abs(p.longitude) <= 180
function distanceKm(a, b) {
  const rad = Math.PI / 180
  const h =
    Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)))
}
function distanceText(km) {
  const n = km.toLocaleString(ar ? 'ar-EG' : 'en-GB', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
  return ar ? 'على بُعد ' + n + ' كم' : n + ' km away'
}
const manualLabel = 'Search by city or area|ابحث بالمدينة أو المنطقة'
actions.nearby = () => {
  modal(
    t(nearLabel),
    `<p>${t('Use your location once to sort branches by straight-line distance. Your coordinates stay on this device and are never saved.|هنستخدم موقعك مرة واحدة لترتيب الفروع حسب المسافة المباشرة. إحداثياتك مش هتخرج من جهازك ومش هتتحفظ.')}</p>
 <div class="stack">${btn('locate', t('Use my location|استخدم موقعي'), 'gold')}${btn('manual', t(manualLabel))}</div>`,
  )
}
actions.manual = () => {
  actions.close()
  query = { ...Object.fromEntries(new FormData($('#search'))), area: '' }
  $('#search [name=area]').value = ''
  if (route[0] === 'explore') render(false)
  $('#search [name=area]').focus()
}
actions.locate = () => {
  const button = $('[data-do="locate"]')
  const live = () => $('dialog').open && button.isConnected
  button.disabled = true
  button.textContent = t('Finding your location…|جارٍ تحديد موقعك…')
  function failure(reason) {
    if (!live()) return
    const message =
      reason?.code === 1
        ? 'Location access was denied. Enter a city or area to continue.|تم رفض إذن الموقع. اكتب المدينة أو المنطقة للمتابعة.'
        : 'We couldn’t get your location. Try again or enter a city or area.|تعذر تحديد موقعك. حاول مرة أخرى أو اكتب المدينة أو المنطقة.'
    modal(
      t('Location unavailable|الموقع غير متاح'),
      `<p role="alert">${t(message)}</p><div class="stack">${btn('manual', t(manualLabel), 'gold')}${btn('nearby', t('Try again|حاول مرة أخرى'))}</div>`,
    )
  }
  try {
    if (!navigator.geolocation) return failure()
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!live()) return
        if (!validPoint(coords)) return failure()
        const distances = new Map()
        for (const b of active('branches')) if (validPoint(b)) distances.set(b.id, distanceKm(coords, b))
        const { q, date } = Object.fromEntries(new FormData($('#search')))
        query = { q, date, area: '', radius: 20, distances }
        actions.close()
        go('explore')
      },
      failure,
      { timeout: 12000, maximumAge: 0 },
    )
  } catch {
    failure()
  }
}
changes.radius = (e) => {
  query.radius = Number(e.value)
  render(false)
  $('[name=radius]').focus({ preventScroll: true })
}
function radiusControl() {
  return select(
    'Distance|المسافة',
    'radius',
    [1, 5, 10, 20].map((n) => [n, n + t(' km| كم')]),
    query.radius,
  )
}
function matchesArea(branch, area) {
  const normalize = (value) =>
    (value || '').toLowerCase().trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه')
  const q = normalize(area)
  if (!q) return true
  const city = egyptCities.find((pair) => pair.split('|').some((name) => normalize(name) === q))
  const terms = q === 'alex' ? ['alex', 'الاسكندريه'] : city ? city.split('|').map(normalize) : [q]
  return [branch.name, branch.address].some((value) =>
    terms.some((term) => normalize(value).includes(term)),
  )
}
