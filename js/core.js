const $ = (s) => document.querySelector(s)
let ar = localStorage.lang === 'ar',
  route = [],
  actions = {},
  forms = {},
  changes = {}
const t = (s) => String(s).split('|')[+ar] ?? String(s).split('|')[0]
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const label = (o) => esc(t(o.name))
const icon = (name, size = 20) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" class="i-${name}">${icons[name]}</svg>`
function link(url, text, cls = '') {
  let href = '#' + url
  if (url.startsWith('shop/') && $('meta[name="studio-server"]')) {
    const [, id, branch] = url.split('/')
    const shop = find('shops', id)
    if (shop) href = publicUrl(shop, branch ? find('branches', branch) : null)
  }
  return `<a class="${cls}" href="${href}">${text}</a>`
}
const btn = (action, text, cls = '', extra = '') =>
  `<button type="button" data-do="${action}" class="${cls}" ${extra}>${text}</button>`
const tool = (a, i, l, c = '') => btn(a, icon(i), 'round ' + c, `aria-label="${t(l)}"`)
const field = (title, name, value = '', type = 'text', attrs = 'required') =>
  `<label>${t(title)}<input type="${type}" name="${name}" value="${esc(value)}" ${attrs}></label>`
const options = (list, id) =>
  list.map(([v, l]) => `<option value="${esc(v)}" ${v == id ? 'selected' : ''}>${l}</option>`).join('')
const pairs = (list) => list.map((o) => [o.id, label(o)])
const select = (title, name, list, id, attrs = '') =>
  `<label>${t(title)}<select name="${name}" ${attrs}>${options(list, id)}</select></label>`
const submit = (s = 'Save changes|حفظ التغييرات') => `<button class="gold">${t(s)}</button>`
const empty = (s = 'Nothing here yet|لا توجد بيانات بعد') => `<p class="panel muted">${t(s)}</p>`
const hasPrice = (n) => Number.isFinite(n) && n >= 0
const money = (n) =>
  !hasPrice(n)
    ? t('Price unavailable|السعر غير متاح')
    : new Intl.NumberFormat(ar ? 'ar-EG' : 'en-EG', { maximumFractionDigits: 2 }).format(n) +
      ' ' +
      t('EGP|ج.م')
const pretty = (d) =>
  new Date(d).toLocaleDateString(ar ? 'ar-EG' : 'en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
// Production identity comes exclusively from the server.
let activeUserId = hosted ? null : sessionStorage.getItem('studio-demo-user')
let pendingBooking = sessionStorage.getItem('pendingBooking') || ''
function setPending(path) {
  pendingBooking = path
  if (path) sessionStorage.setItem('pendingBooking', path)
  else sessionStorage.removeItem('pendingBooking')
}
actions.abandon = () => {
  setPending('')
  go('home')
}
const session = () => find('users', activeUserId)
const currentRole = () => session()?.role ?? 'guest'
const customer = () => (currentRole() === 'customer' ? session() : null)
const owner = () => (currentRole() === 'business_owner' ? session() : null)
const landing = () => (owner() ? 'owner/overview' : customer() ? 'customer/overview' : 'home')
function go(url) {
  if (location.hash === '#' + url) render()
  else location.hash = url
}
let timer
function notice(s) {
  const el = $('#notice')
  el.textContent = t(s)
  clearTimeout(timer)
  timer = setTimeout(() => (el.textContent = ''), 3500)
}
function modal(title, body) {
  $('dialog').innerHTML =
    `<div class="row"><h2>${title}</h2>${tool('close', 'x', 'Close|إغلاق')}</div>${body}`
  $('dialog').showModal()
}
actions.close = () => $('dialog').close()
function error(s) {
  const form = $('dialog[open] form') || $('main form')
  if (!form) return notice(s)
  let el = form.querySelector('[role=alert]')
  if (!el) {
    el = document.createElement('div')
    el.role = 'alert'
    form.append(el)
  }
  el.textContent = t(s)
  el.scrollIntoView({ block: 'nearest' })
}
async function commit(msg = 'Changes saved|تم الحفظ', payload) {
  if (hosted) {
    if (!(await syncStudio(payload))) return
  } else save()
  actions.close()
  render(false)
  notice(msg)
}
