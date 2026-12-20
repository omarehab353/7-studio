function publicUrl(shop, branch) {
  const path = 'shop/' + encodeURIComponent(shop.slug) + (branch ? '/' + branch.id : '')
  return $('meta[name="studio-server"]')
    ? location.origin + '/' + path + (!hosted && $('meta[name="studio-api"]') ? '?local' : '')
    : location.href.split('#')[0] + '#' + path
}
function sharePage() {
  return (
    (hosted
      ? ''
      : `<p>${t('Local preview. Custom shops need a hosted site and shared database to work on other devices.|معاينة محلية. تحتاج الصالونات الجديدة لاستضافة وقاعدة بيانات مشتركة لتعمل على أجهزة أخرى.')}</p>`) +
    (owned()
      .map((shop) => {
        const url = publicUrl(shop)
        const code = qrcode(0, 'M')
        code.addData(url)
        code.make()
        const external = (href, name) =>
          location.protocol === 'file:'
            ? btn('hosting', name)
            : `<a class="button" target="_blank" rel="noopener noreferrer" href="${esc(href)}">${name}</a>`
        return `<article class="panel share"><div class="qr" role="img" aria-label="QR · ${label(shop)}">${code.createSvgTag({ scalable: true })}</div>
 <div class="stack"><h3>${label(shop)}</h3><a class="public-url" href="${esc(url)}">${esc(url)}</a>
 <div class="actions">${btn('copy ' + shop.id, t('Copy for Instagram|نسخ لإنستغرام'))}${btn('copy ' + shop.id, t('Copy Link|نسخ الرابط'), 'gold')}
 ${external('https://wa.me/?text=' + encodeURIComponent(url), 'WhatsApp')}
 ${external('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url), 'Facebook')}</div>
 <small>${t('For Instagram, copy this link and add it under Edit profile → Links.|للمشاركة على إنستغرام، انسخ الرابط وأضفه في تعديل الملف الشخصي ← الروابط.')}</small>
 ${shopBranches(shop.id)
   .map(
     (b) =>
       `<div class="row"><a href="${esc(publicUrl(shop, b))}">${label(b)}</a>${btn('copy ' + shop.id + ' ' + b.id, t('Copy branch link|نسخ رابط الفرع'), 'plain')}</div>`,
   )
   .join('')}</div></article>`
      })
      .join('') || link('owner/shops', t('Create your first shop|أنشئ صالونك الأول'), 'gold'))
  )
}
actions.hosting = () =>
  notice('Open the hosted site to share online.|افتح الموقع المستضاف للمشاركة عبر الإنترنت.')
actions.copy = async (id, bid) => {
  const shop = owned().find((s) => s.id === id)
  if (!shop) return
  const url = publicUrl(
    shop,
    shopBranches(id).find((b) => b.id === bid),
  )
  try {
    await navigator.clipboard.writeText(url)
    notice('Link copied|تم نسخ الرابط')
  } catch {
    modal(
      t('Copy Link|نسخ الرابط'),
      field('Booking link|رابط الحجز', 'copyUrl', url, 'text', 'readonly'),
    )
    $('dialog input').select()
  }
}
const mapMessages = {
  quota:
    'Lookup limit reached. Paste a pin or enter coordinates.|وصلت إلى الحد المسموح. أضف دبوسًا أو أدخل الإحداثيات.',
  owner: 'Sign in as the business owner to look up addresses.|سجّل الدخول كصاحب عمل للبحث عن العنوان.',
  invalid: 'Paste a valid Google Maps location link.|أدخل رابط موقع صالح من خرائط جوجل.',
  expand:
    'Start the Maps server or paste an expanded pin link with coordinates.|شغّل خادم الخرائط أو الصق رابط دبوس كاملًا بالإحداثيات.',
  key: 'Address lookup unavailable. Paste a Google Maps pin instead.|البحث بالعنوان غير متاح. استخدم رابط دبوس من خرائط جوجل.',
  pin: 'This link contains only a Google place ID. Paste a coordinate pin or search by address.|الرابط يحتوي على معرّف مكان فقط. استخدم رابط إحداثيات أو ابحث بالعنوان.',
  ambiguous: 'No exact match. Share a specific pin instead.|لم يتم تحديد الموقع بدقة. شارك دبوسًا محددًا.',
}
async function resolveBranch(value) {
  let local
  try {
    local = parseMapLink(value)
  } catch {
    throw Error('invalid')
  }
  if (location.protocol === 'file:') {
    if (validPoint(local)) return local
    throw Error('expand')
  }
  try {
    const response = await fetch('/api/maps/resolve', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: accessToken } : {}),
      },
      body: JSON.stringify({ url: value }),
      signal: AbortSignal.timeout(15000),
    })
    const result = await response.json()
    if (!response.ok) throw Error(result.code || 'expand')
    if (!validPoint(result)) throw Error('invalid')
    return result
  } catch (err) {
    if (validPoint(local)) return local
    throw Error(mapMessages[err.message] ? err.message : 'expand')
  }
}
function mapFields(r) {
  return (
    field(
      'Google Maps Location Link|رابط الموقع على خرائط جوجل',
      'mapsUrl',
      r.mapsUrl,
      'url',
      `dir="ltr" placeholder="${t('Paste your Google Maps link here|الصق رابط خرائط جوجل هنا')}" maxlength="4096"`,
    ) +
    (providers.maps ? btn('addressPin', t('Find address on map|تحديد العنوان على الخريطة')) : '') +
    btn('previewMap', t('Preview location|معاينة الموقع')) +
    (providers.geoapify
      ? '<small><a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">Powered by Geoapify</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></small>'
      : '') +
    '<div id="mapPreview" aria-live="polite"></div>'
  )
}
function previewPoint(point) {
  const pair = point.latitude + ',' + point.longitude
  $('#mapPreview').innerHTML =
    `<small>${esc(point.address || pair)}</small><iframe loading="lazy" title="${t('Branch location|موقع الفرع')}" width="100%" height="185" src="https://www.google.com/maps?q=${pair}&amp;z=16&amp;output=embed"></iframe>`
}
actions.checkLocation = () => {
  modal(
    t('Preview a branch location|معاينة موقع فرع'),
    `<form class="stack" id="locationCheck">
      <small>${t('Preview only. No branch will be saved.|معاينة فقط. لن يتم حفظ أي فرع.')}</small>
      ${field('Address, area and city|العنوان والمنطقة والمدينة', 'address', '', 'text', 'maxlength="180"')}
      ${mapFields({ mapsUrl: '' })}
      <input type="hidden" name="latitude"><input type="hidden" name="longitude">
    </form>`,
  )
}
forms.locationCheck = () => actions.addressPin()
actions.addressPin = async () => {
  const form = $('#locationCheck') || $('#entity'),
    address = form.elements.address.value.trim()
  if (!address) return error('Enter a branch address first.|أدخل عنوان الفرع أولاً.')
  const target = $('#mapPreview')
  target.textContent = t('Finding address…|جار البحث عن العنوان…')
  try {
    const result = await resolveBranch(
      'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address),
    )
    if (!form.isConnected || form.elements.address.value.trim() !== address) return
    form.elements.mapsUrl.value = ''
    form.elements.latitude.value = result.latitude
    form.elements.longitude.value = result.longitude
    previewPoint(result)
  } catch (e) {
    target.textContent = t(mapMessages[e.message] || mapMessages.expand)
  }
}
actions.previewMap = async () => {
  const form = $('#locationCheck') || $('#entity'),
    input = form.elements.mapsUrl
  $('#mapPreview').textContent = t('Checking location…|جارٍ تحديد الموقع…')
  const value = input.value.trim()
  try {
    const result = await resolveBranch(value)
    if (!form.isConnected || input.value.trim() !== value) return
    form.preview = { url: value, result }
    form.elements.latitude.value = result.latitude
    form.elements.longitude.value = result.longitude
    previewPoint(result)
    if (result.address) form.elements.address.value = result.address
  } catch (err) {
    if (form.isConnected)
      $('#mapPreview').textContent = t(mapMessages[err.message] || mapMessages.invalid)
  }
}
