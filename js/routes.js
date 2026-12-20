// The page components keep their existing view keys. Only these paths are public URLs.
const dashboardRoutes = {
  owner: {
    overview: '',
    shops: 'shops',
    branches: 'branches',
    barbers: 'barbers',
    services: 'services',
    calendar: 'bookings',
    hours: 'schedule',
    customers: 'customers',
    reports: 'reports',
    settings: 'settings',
    share: 'share',
  },
  customer: {
    overview: '',
    upcoming: 'bookings',
    history: 'history',
    loyalty: 'rewards',
    profile: 'profile',
    favorites: 'favorites',
  },
}
function dashboardView(path) {
  const [, role, tab = '', ...extra] = path.split('/')
  if (extra.length || !Object.hasOwn(dashboardRoutes, role)) return null
  const key = Object.keys(dashboardRoutes[role]).find((k) => dashboardRoutes[role][k] === tab)
  return key ? role + '/' + key : null
}
function cleanPath(view) {
  const [section, key = 'overview'] = view.split('/')
  if (Object.hasOwn(dashboardRoutes, section) && Object.hasOwn(dashboardRoutes[section], key)) {
    const tab = dashboardRoutes[section][key]
    return '/' + section + (tab ? '/' + tab : '')
  }
  if (['home', 'guest', ''].includes(section)) return '/'
  return (
    '/' + view.replace(/^forgot(?=\/|$)/, 'forgot-password').replace(/^reset(?=\/|$)/, 'reset-password')
  )
}
function viewName(path) {
  return (
    dashboardView(path) ||
    path
      .slice(1)
      .replace(/^forgot-password(?=\/|$)/, 'forgot')
      .replace(/^reset-password(?=\/|$)/, 'reset') ||
    'home'
  )
}
if (typeof module !== 'undefined') module.exports = { dashboardView, dashboardRoutes, cleanPath }
