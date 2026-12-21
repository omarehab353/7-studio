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
    if (!session()) {
      const path = cleanPath(parts.join('/'))
      return 'login?next=' + encodeURIComponent(path)
    }
    if (page === 'owner' ? !owner() : !customer()) return landing()
    if (!section.some((tab) => tab[0] === key) || parts.length !== 2) return landing()
  } else if (['login', 'register', 'forgot', 'reset'].includes(page)) {
    if (session()) return landing()
    if ((page === 'reset' && !key) || parts.length > 2 || (key && !['customer', 'owner'].includes(key)))
      return page === 'register' ? 'register' : 'login'
  } else if (page === 'book') {
    if (owner() || (params.has('edit') && !customer())) return landing()
  } else if (!['home', 'shop', 'services', 'explore', 'reward'].includes(page)) return landing()
  return null
}
let availabilityTimer,
  checkingSlots = false
const watchCalendar = () => route[0] === 'owner' && ['calendar', 'overview'].includes(route[1])
async function refreshBooking() {
  if (!hosted || (route[0] !== 'book' && !watchCalendar())) return
  const href = location.href
  if (!saving && !checkingSlots && !document.hidden && !$('dialog').open) {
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
        // A background redraw must not silently remove a typed or applied code.
        // Confirmation checks slot availability and the quote again on the server.
        !$('#discountEntry')?.value.trim() &&
        !$('dialog').open &&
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
  if (route[0] === 'book' || watchCalendar())
    availabilityTimer = setTimeout(refreshBooking, watchCalendar() ? 30000 : 8000)
}
window.addEventListener('focus', refreshBooking)
function render(scroll = true) {
  actions.close()
  migrateBookmark()
  const [path, params] = currentView()
  if (path === 'login' && dashboardView(params.get('next') || '')) {
    sessionStorage.setItem('studio-next', params.get('next'))
  } else if (!/^(login|register|forgot)(\/|$)/.test(path)) sessionStorage.removeItem('studio-next')
  route = (path || 'home').split('/')
  const redirect = guard(route, new URLSearchParams(params))
  if (redirect) {
    history.replaceState(null, '', routeUrl(redirect))
    return render()
  }
  const [page, key] = route

  delete actions.confirm
  clearTimeout(availabilityTimer)
  if (hosted && (page === 'book' || watchCalendar()))
    availabilityTimer = setTimeout(refreshBooking, watchCalendar() ? 30000 : 8000)
  document.documentElement.lang = ar ? 'ar' : 'en'
  document.documentElement.dir = ar ? 'rtl' : 'ltr'
  $('header').innerHTML = header(page)
  const views = {
    home,
    reward: rewardPage,
    explore,
    shop: () => shopPage(key, false, route[2]),
    services: () => shopPage(key, true, route[2]),
    book: () => booking(route, new URLSearchParams(params)),
    register: () => auth(true, key),
    login: () => auth(false, key),
    forgot: () => (key ? forgotPassword(key) : recoveryRoles()),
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
  googleSize?.disconnect()
  if (page === 'reward') showGift()
  if ($('#googleButton')) initGoogle()
  const tab = $('aside nav .active')
  if (tab && tab.parentElement.scrollWidth > tab.parentElement.clientWidth)
    tab.scrollIntoView({ block: 'nearest', inline: 'center' })
  document.title = ($('h1')?.innerText.replace('\n', ' ') || page) + ' · 7 STUDIO'
  const indexable = ['home', 'explore', 'shop'].includes(page) && !localArchive
  $('meta[name="robots"]').content = indexable ? 'index,follow' : 'noindex,nofollow'
  $('link[rel="canonical"]').href = location.pathname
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
    if (!guard(route, currentView()[1])) actions[key]?.(...args)
  }
  const a = e.target.closest('a[data-route]')
  if (!a || a.origin !== location.origin || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  if (
    hosted &&
    (dashboardView(a.pathname) ||
      (a.pathname.startsWith('/book/') && !a.hasAttribute('data-date') && !a.closest('.slots')))
  ) {
    if (saving) return
    const start = location.href
    $('main').inert = true
    $('main').setAttribute('aria-busy', 'true')
    const loaded = await syncStudio({ op: 'load' })
    $('main').inert = false
    $('main').removeAttribute('aria-busy')
    if (!loaded || start !== location.href) return
  }
  history.pushState(null, '', a.href)
  render()
})
document.addEventListener('input', (e) => {
  if (e.target.id === 'discountEntry') actions.editDiscount()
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
