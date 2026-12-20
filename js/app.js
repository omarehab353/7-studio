const brand = () =>
  link(
    'home',
    `<svg aria-hidden="true" viewBox="0 0 48 48" width="40" height="40" fill="none" stroke="currentColor" stroke-width="3"><circle cx="11" cy="36" r="6"/><circle cx="35" cy="36" r="6"/><path d="M15 32 41 4Q40 13 29 22M31 32 5 4Q6 13 17 22M6 39Q4 44 1 43"/><circle cx="23" cy="23" r="1"/></svg>7 STUDIO`,
    'brand',
  )
function header(page) {
  const links = [
    ['home', 'Home|الرئيسية'],
    ['explore', 'Explore|اكتشف'],
  ]
  const authSuffix = ['login', 'register', 'forgot'].includes(page) && route[1] ? '/' + route[1] : ''
  const inDashboard = page === 'customer' || page === 'owner'
  if (customer() && !inDashboard) links.push(['customer/upcoming', 'My bookings|حجوزاتي'])
  const dashboardName =
    icon('user') + t(owner() ? 'Business Dashboard|لوحة الأعمال' : 'Customer Dashboard|لوحة العميل')
  const account = session()
    ? (inDashboard
        ? `<span class="account">${dashboardName}</span>`
        : link(landing(), dashboardName, 'account')) +
      btn(
        'logout',
        icon('log-out', 18) + `<span>${t('Log out|تسجيل الخروج')}</span>`,
        'logout',
        `aria-label="${t('Log out|تسجيل الخروج')}"`,
      )
    : link(
        page === 'login' ? 'login' : 'login' + authSuffix,
        icon('user', 18) + t('Log in|تسجيل الدخول'),
        'login',
      ) + (page === 'register' ? '' : link('register' + authSuffix, t('Sign up|إنشاء حساب'), 'gold'))
  return `<div class="wrap top">${brand()}
    <nav>${links.map(([url, l]) => link(url, t(l), page === url.split('/')[0] ? 'active' : '')).join('')}</nav>
    <div class="tools">${btn('language', icon('globe', 18) + t('EN|عربي') + icon('chevron-down', 14), 'lang', 'aria-label="English / العربية"')}
    ${account}${tool('menu', 'menu', 'Menu|القائمة', 'mobile')}</div></div>`
}
actions.menu = () => {
  const nav = $('header nav')
  nav.classList.toggle('open')
  $('.mobile').setAttribute('aria-expanded', nav.classList.contains('open'))
}
actions.language = () => {
  ar = !ar
  localStorage.lang = ar ? 'ar' : 'en'
  render(false)
}
function guard(parts, params) {
  const [page, key] = parts
  const section = page === 'owner' ? ownerTabs : page === 'customer' ? customerTabs : null
  if (section) {
    if (page === 'owner' ? !owner() : !customer()) return landing()
    if (!section.some((tab) => tab[0] === key) || parts.length !== 2) return landing()
  } else if (['login', 'register', 'forgot', 'reset'].includes(page)) {
    if (session()) return landing()
    if (
      (['forgot', 'reset'].includes(page) && !key) ||
      parts.length > 2 ||
      (key && !['customer', 'owner'].includes(key))
    )
      return page === 'register' ? 'register' : 'login'
  } else if (page === 'book') {
    if (owner() || (params.has('edit') && !customer())) return landing()
  } else if (!['home', 'shop', 'services', 'explore'].includes(page)) return landing()
  return null
}
let availabilityTimer,
  checkingSlots = false
async function refreshBooking() {
  if (!hosted || route[0] !== 'book') return
  const href = location.href
  if (!saving && !checkingSlots && !document.hidden) {
    checkingSlots = true
    const old = db.barbers
    try {
      const response = await requestStudio({ op: 'load' })
      const { data } = await response.json()
      if (
        data &&
        !saving &&
        location.href === href &&
        old === db.barbers &&
        JSON.stringify(data) !== JSON.stringify(db)
      ) {
        Object.assign(db, data)
        render(false)
      }
    } catch {
    } finally {
      checkingSlots = false
    }
  }
  clearTimeout(availabilityTimer)
  if (route[0] === 'book') availabilityTimer = setTimeout(refreshBooking, 8000)
}
window.addEventListener('focus', refreshBooking)
function render(scroll = true) {
  actions.close()
  const [path, params] = (
    location.hash.slice(1) ||
    location.pathname.match(/^\/(shop\/.*)/)?.[1] ||
    ''
  ).split('?')
  route = (path || 'home').split('/')
  const redirect = guard(route, new URLSearchParams(params))
  if (redirect) {
    history.replaceState(null, '', '#' + redirect)
    return render()
  }
  const [page, key] = route

  delete actions.confirm
  clearTimeout(availabilityTimer)
  if (hosted && page === 'book') availabilityTimer = setTimeout(refreshBooking, 8000)
  document.documentElement.lang = ar ? 'ar' : 'en'
  document.documentElement.dir = ar ? 'rtl' : 'ltr'
  $('header').innerHTML = header(page)
  const views = {
    home,
    explore,
    shop: () => shopPage(key, false, route[2]),
    services: () => shopPage(key, true, route[2]),
    book: () => booking(route, new URLSearchParams(params)),
    register: () => auth(true, key),
    login: () => auth(false, key),
    forgot: () => forgotPassword(key),
    reset: () => resetPage(key, new URLSearchParams(params)),
    customer: () => customerPage(key),
    owner: () => ownerPage(key),
  }
  const mode = $('meta[name="studio-api"]')?.content
  const environment = !hosted
    ? 'Local demo · Changes stay in this browser. Use test data only.|تجربة محلية · التغييرات محفوظة في هذا المتصفح فقط. استخدم بيانات تجريبية فقط.'
    : mode === 'sqlite'
      ? 'Local development · SQLite and photos on this computer only.|تطوير محلي · قاعدة البيانات والصور على هذا الجهاز فقط.'
      : ''
  $('main').innerHTML =
    (environment ? '<div class="wrap storage-note">' + t(environment) + '</div>' : '') +
    (db.settings?.announcement
      ? '<div class="wrap storage-note">' + esc(db.settings.announcement) + '</div>'
      : '') +
    (views[page] || home)()
  $('footer').innerHTML =
    `<div class="wrap row" style="flex-wrap:wrap">${brand()}<a href="/privacy.html${ar ? '#ar' : ''}">${t('Privacy|الخصوصية')}</a><small>© ${new Date().getFullYear()} 7 STUDIO</small></div>`
  $('.date-strip [aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' })
  if ($('#googleButton')) initGoogle()
  const tab = $('aside nav .active')
  if (tab && tab.parentElement.scrollWidth > tab.parentElement.clientWidth)
    tab.scrollIntoView({ block: 'nearest', inline: 'center' })
  document.title = ($('h1')?.innerText.replace('\n', ' ') || page) + ' · 7 STUDIO'
  if (scroll) {
    window.scrollTo(0, 0)
    $('main').focus({ preventScroll: true })
  }
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do]')
  if (b) {
    const [key, ...args] = b.dataset.do.split(' ')
    if (key === 'favorite') args.push(b)
    if (!guard(route, new URLSearchParams(location.hash.split('?')[1]))) actions[key]?.(...args)
  }
  const a = e.target.closest('a')
  if (
    a?.getAttribute('href')?.startsWith('#') &&
    location.protocol !== 'file:' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.shiftKey
  ) {
    e.preventDefault()
    if (
      hosted &&
      ((/^#book\//.test(a.hash) && !a.hasAttribute('data-date') && !a.closest('.slots')) ||
        /^#(?:owner|customer)\/(?:calendar|overview|reports|customers|upcoming|history|loyalty)$/.test(
          a.hash,
        ))
    ) {
      if (saving) return
      const start = location.href
      $('main').setAttribute('aria-busy', 'true')
      const loaded = await syncStudio({ op: 'load' })
      $('main').removeAttribute('aria-busy')
      if (!loaded || start !== location.href) return
    }
    history.pushState(null, '', '/' + location.search + a.hash)
    render()
    return
  }
  if (
    a?.origin === location.origin &&
    a.pathname.startsWith('/shop/') &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.shiftKey &&
    !a.hash
  ) {
    e.preventDefault()
    history.pushState(null, '', a.href)
    render()
    return
  }
  if (e.target.closest('a')) $('header nav').classList.remove('open')
})
document.addEventListener('change', (e) => changes[e.target.name]?.(e.target))
document.addEventListener('submit', async (e) => {
  e.preventDefault()
  const form = e.target,
    fd = new FormData(form),
    v = Object.fromEntries(fd)
  for (const k in v)
    if (k !== 'password' && k !== 'confirmPassword') {
      v[k] = v[k].trim()
      if (form.elements[k]?.required && !v[k])
        return error('Please fill in all required fields.|يرجى تعبئة الحقول المطلوبة.')
    }
  e.submitter?.setAttribute('disabled', '')
  try {
    await forms[form.id](v, fd)
  } catch {
    error(messages.server)
  } finally {
    e.submitter?.removeAttribute('disabled')
  }
})
window.addEventListener('popstate', () => render())
if (hosted) {
  $('main').innerHTML = empty('Loading…|جار التحميل…')
  syncStudio({ op: 'load' }).then((ok) => {
    if (ok) render()
    else $('main').innerHTML = empty(messages.server)
  })
} else render()
