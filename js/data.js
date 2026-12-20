// Local demo repository. Times are minutes after midnight, Dubai time.
const uid = () => crypto.randomUUID()
const now = () => new Date(Date.now() + 4 * 3600000)
function day(offset = 0) {
  const date = now()
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}
const timestamp = (date, time) => Date.parse(date + 'T00:00:00+04:00') + time * 60000
const clock = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
const minutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
const schedule = () => Array.from({ length: 7 }, () => [600, 1260])
const categories = [
  'Haircut|قص الشعر',
  'Beard Trim|تشذيب اللحية',
  'Haircut & Beard|قص الشعر واللحية',
  'Hot Towel Shave|حلاقة بالمنشفة الساخنة',
  'Skin Fade|تدريج الشعر',
]
const statuses = ['Confirmed|مؤكد', 'Completed|مكتمل', 'Cancelled|ملغى', 'No-show|لم يحضر']
function seed() {
  const shops = [],
    branches = [],
    services = [],
    barbers = [],
    bookings = []
  const users = [
    {
      id: 'guest',
      role: 'customer',
      name: 'Omar Ali',
      phone: '+971 50 555 0132',
      email: 'omar@example.com',
      favorites: [],
      rewards: [],
    },
    { id: 'demo', role: 'business_owner', name: 'Adam Said', email: 'adam@example.com' },
    {
      id: 'other',
      role: 'customer',
      name: 'Rami Karim',
      email: 'rami@example.com',
      phone: '+971 50 555 0123',
      favorites: [],
      rewards: [],
    },
  ]
  const areas = [
    'Dubai Marina|دبي مارينا',
    'Downtown Dubai|وسط مدينة دبي',
    'Jumeirah|جميرا',
    'Business Bay|الخليج التجاري',
    'Al Barsha|البرشاء',
    'Dubai Hills|دبي هيلز',
    'City Walk|سيتي ووك',
    'JBR|جميرا بيتش ريزيدنس',
  ]
  const names = [
    'Adam Cole',
    'Zain Malik',
    'Rami Noor',
    'Alex James',
    'Samir Adel',
    'Daniel Cruz',
    'Yusuf Saleh',
    'Sami Ali',
  ]
  ;[
    'The Gentlemen’s Club',
    'Blade & Co.',
    'Crown Barbers',
    'Fade District',
    'Urban Ritual',
    'The Groom Room',
    'Studio Seven',
    'North Cut',
  ].forEach((name, i) => {
    const shop = 's' + i
    shops.push({
      id: shop,
      name,
      owner: i < 2 ? 'demo' : 'sample',
      photo: [0, 10, 16, 12, 13, 2, 9, 7][i],
      rating: [4.9, 4.8, 5, 4.9, 4.7, 4.8, 4.9, 4.6][i],
      count: [328, 215, 184, 296, 107, 201, 156, 81][i],
      policy: 2,
    })
    const list = categories.map((name, k) => ({
      id: shop + 'v' + k,
      shop,
      name,
      duration: [60, 30, 90, 45, 60][k],
      price: null,
    }))
    services.push(...list)
    for (let j = 0; j < (i === 0 ? 2 : 1); j++) {
      const branch = shop + 'b' + j
      branches.push({ id: branch, shop, name: j ? 'Palm Jumeirah|نخلة جميرا' : areas[i] })
      for (let k = 0; k < 3; k++) {
        const hours = schedule()
        if (k) hours[k] = null
        barbers.push({
          id: branch + 'p' + k,
          branch,
          name: names[(3 * i + 3 * j + k) % 8],
          hours,
          blocks: [],
          services: list.slice(k === 2 ? 1 : 0).map((s) => s.id),
        })
      }
    }
  })
  ;[
    [1, 600, 0],
    [2, 720, 0],
    [-3, 900, 1],
    [-6, 780, 1],
    [-8, 690, 2],
    [-10, 600, 3],
    [0, 900, 0],
    [-2, 960, 1],
    [-1, 1080, 1],
    [1, 720, 0],
  ].forEach(([d, time, status], i) => {
    const barber = barbers[[0, 3, 0, 6, 1, 2, 0, 4, 6, 1][i]]
    const service = services.find((s) => s.id === barber.services[i % 3])
    bookings.push(appointment(i < 6 ? 'guest' : 'other', barber, service, day(d), time, status))
  })
  return { shops, services, barbers, branches, bookings, users }
}
function appointment(user, barber, service, date, time, status = 0) {
  return {
    id: uid(),
    user,
    barber: barber.id,
    branch: barber.branch,
    shop: service.shop,
    service: service.id,
    title: service.name,
    price: service.price,
    duration: service.duration,
    date,
    time,
    status,
  }
}
// Approximate demo addresses. Only branch locations belong in the repository.
const branchSites = [
  ['Marina Walk, Dubai|ممشى المارينا، دبي', 25.081, 55.141],
  ['Sheikh Mohammed Boulevard, Dubai|بوليفارد الشيخ محمد، دبي', 25.195, 55.273],
  ['Jumeirah Road, Dubai|شارع جميرا، دبي', 25.208, 55.248],
  ['Bay Square, Dubai|باي سكوير، دبي', 25.187, 55.281],
  ['Al Barsha 1, Dubai|البرشاء ١، دبي', 25.112, 55.201],
  ['Dubai Hills Mall, Dubai|دبي هيلز مول، دبي', 25.102, 55.239],
  ['Al Wasl Road, Dubai|شارع الوصل، دبي', 25.207, 55.263],
  ['The Walk, Dubai|الممشى، دبي', 25.078, 55.133],
  ['Palm West Beach, Dubai|شاطئ النخلة الغربي، دبي', 25.11, 55.139],
]
const cairoSites = [
  ['Downtown Cairo|وسط البلد', 'Talaat Harb St, Cairo|شارع طلعت حرب، القاهرة', 30.047, 31.238],
  ['Zamalek|الزمالك', '26 July St, Cairo|شارع ٢٦ يوليو، القاهرة', 30.061, 31.218],
  ['Garden City|جاردن سيتي', 'Corniche El Nil, Cairo|كورنيش النيل، القاهرة', 30.039, 31.23],
  ['Nasr City|مدينة نصر', 'Abbas El Akkad St, Cairo|شارع عباس العقاد، القاهرة', 30.061, 31.339],
  ['Maadi|المعادي', 'Road 9, Cairo|شارع ٩، القاهرة', 29.96, 31.259],
  ['Heliopolis|مصر الجديدة', 'Baghdad St, Cairo|شارع بغداد، القاهرة', 30.091, 31.324],
  ['New Cairo|القاهرة الجديدة', 'South 90th St, Cairo|شارع التسعين الجنوبي، القاهرة', 30.017, 31.465],
  ['Abbassia|العباسية', 'El Geish St, Cairo|شارع الجيش، القاهرة', 30.068, 31.282],
]
const storageKey = '7-studio-v2'
function loadRepository() {
  const current = localStorage.getItem(storageKey)
  if (current) return JSON.parse(current)
  const legacy = JSON.parse(localStorage.getItem('trimly-v1'))
  const template = seed()
  const data = legacy || template
  branchSites.forEach(([address, latitude, longitude], i) => {
    const id = i === 8 ? 's0b1' : 's' + i + 'b0'
    const branch = data.branches.find((b) => b.id === id)
    if (branch && branch.name === template.branches.find((b) => b.id === id).name)
      Object.assign(branch, { address, latitude, longitude })
  })
  cairoSites.forEach(([name, address, latitude, longitude], i) => {
    const shop = 's' + i,
      id = shop + 'cairo'
    if (!data.shops.some((s) => s.id === shop && !s.removed)) return
    data.branches.push({ id, shop, name, address, latitude, longitude })
    const services = data.services.filter((s) => s.shop === shop && !s.removed).map((s) => s.id)
    data.barbers.push({
      id: id + 'p0',
      branch: id,
      name: [
        'Ali Hassan',
        'Omar Zaki',
        'Karim Adel',
        'Youssef Ali',
        'Amr Said',
        'Ahmed Nabil',
        'Tarek Hany',
        'Mina Samir',
      ][i],
      services,
      hours: schedule(),
      blocks: [],
    })
  })
  return data
}
const hosted =
  !!document.querySelector('meta[name="studio-api"]') &&
  !new URLSearchParams(location.search).has('local')
// Stable random suffixes for the original bundled directory across fresh browser profiles.
const directoryCodes = [
  '6116b063c',
  '1e419acfe',
  '5a2627d64',
  '7411bd6a9',
  'a11c8a33c',
  '189f62f4f',
  '292fe9bba',
  'a87bcb379',
]
function migrateLocalDirectory(shops) {
  const original = seed().shops
  for (const shop of shops) {
    if (shop.code) continue
    const i = original.findIndex((s) => s.id === shop.id)
    if (i < 0) continue
    const base = slugBase(original[i].name)
    const slug = slugBase(shop.name) + '-' + directoryCodes[i]
    if (slugTaken(shops, slug)) continue
    shop.aliases = [...new Set([base, shop.slug].filter(Boolean))]
    shop.code = directoryCodes[i]
    shop.slug = slug
  }
  migrateSlugs(shops)
}
const db = hosted
  ? { shops: [], users: [], barbers: [], branches: [], bookings: [], services: [] }
  : loadRepository()
// Older versions persisted the active account alongside shared demo records.
delete db.session
for (const user of db.users) if (user.role === 'owner') user.role = 'business_owner'
const save = () => {
  if (hosted) throw Error('Use server mutation')
  migrateLocalDirectory(db.shops)
  localStorage.setItem(storageKey, JSON.stringify(db))
}
window.addEventListener('storage', (event) => {
  if (!hosted && event.key === storageKey && event.newValue)
    Object.assign(db, JSON.parse(event.newValue))
})
const find = (table, id) => db[table].find((r) => r.id === id)
const active = (table) => db[table].filter((r) => !r.removed)
const slots = (p, v, d, id) => availableTimes(p, v, d, id, db.bookings)
const canChange = (b) =>
  b.status === 0 && timestamp(b.date, b.time) - Date.now() > find('shops', b.shop).policy * 3600000
const balance = (user) =>
  db.bookings.filter((b) => b.user === user.id && b.status === 1).length * 50 -
  user.rewards.reduce((n, r) => n + r.cost, 0)
if (!hosted) save()
