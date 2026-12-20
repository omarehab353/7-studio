// Local demo repository. Times are minutes after midnight, Cairo time.
const uid = () => crypto.randomUUID()
const now = () => new Date(cairoDay())
function day(offset = 0) {
  const date = now()
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}
const timestamp = cairoInstant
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
      phone: '01000000132',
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
      phone: '01000000123',
      favorites: [],
      rewards: [],
    },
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
      branches.push({ id: branch, shop, name: branchSites[j ? 8 : i][0] })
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
const egyptCities = [
  'Cairo|القاهرة',
  'Alexandria|الإسكندرية',
  'Ismailia|الإسماعيلية',
  'Giza|الجيزة',
  'Port Said|بورسعيد',
  'Suez|السويس',
  'Mansoura|المنصورة',
  'Tanta|طنطا',
  'Zagazig|الزقازيق',
  'New Cairo|القاهرة الجديدة',
  '6th of October City|السادس من أكتوبر',
  'Sheikh Zayed|الشيخ زايد',
  'Obour|العبور',
  'Shorouk|الشروق',
  '10th of Ramadan|العاشر من رمضان',
  'Damietta|دمياط',
  'Damanhur|دمنهور',
  'Kafr El Sheikh|كفر الشيخ',
  'Banha|بنها',
  'Shibin El Kom|شبين الكوم',
  'El Mahalla El Kubra|المحلة الكبرى',
  'Fayoum|الفيوم',
  'Beni Suef|بني سويف',
  'Minya|المنيا',
  'Assiut|أسيوط',
  'Sohag|سوهاج',
  'Qena|قنا',
  'Luxor|الأقصر',
  'Aswan|أسوان',
  'Hurghada|الغردقة',
  'Sharm El Sheikh|شرم الشيخ',
  'Marsa Matruh|مرسى مطروح',
  'El Arish|العريش',
  'Dahab|دهب',
  'Kharga|الخارجة',
  'El Tor|الطور',
]
const branchSites = [
  ['Smouha, Alexandria|سموحة، الإسكندرية', 31.216, 29.946],
  ['El Thalathini Street, Ismailia|شارع الثلاثيني، الإسماعيلية', 30.596, 32.272],
  ['Dokki, Giza|الدقي، الجيزة', 30.038, 31.212],
  ['El Gomhoria Street, Mansoura|شارع الجمهورية، المنصورة', 31.043, 31.376],
  ['El Geish Street, Tanta|شارع الجيش، طنطا', 30.789, 31.001],
  ['El Tarh Street, Port Said|شارع طرح البحر، بورسعيد', 31.27, 32.3],
  ['Corniche, Suez|الكورنيش، السويس', 29.967, 32.55],
  ['El Mamsha, Hurghada|الممشى، الغردقة', 27.18, 33.823],
  ['Stanley, Alexandria|ستانلي، الإسكندرية', 31.234, 29.95],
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
  const legacy = JSON.parse(current || localStorage.getItem('trimly-v1'))
  const template = seed()
  const data = legacy || template
  // Match only original sample fields, preserving edits and booking identifiers.
  const fingerprint = (s) =>
    [...(s || '')].reduce((a, x) => (Math.imul(a, 31) + x.charCodeAt(0)) >>> 0, 0)
  const originalNames = [
    3950873026, 839988305, 2429750846, 2222561944, 114717914, 3503498129, 2917881496, 585668594,
    2944134863,
  ]
  const originalAddresses = [
    2228862427, 2502251785, 3270469207, 712041453, 3180234762, 2869954300, 2995128617, 840646908,
    109245304,
  ]
  branchSites.forEach(([name, latitude, longitude], i) => {
    const address = name
    const id = i === 8 ? 's0b1' : 's' + i + 'b0'
    const branch = data.branches.find((b) => b.id === id)
    if (!branch) return
    if (fingerprint(branch.name) === originalNames[i]) branch.name = name
    if (
      !legacy ||
      (!current && !branch.address && branch.name === name) ||
      fingerprint(branch.address) === originalAddresses[i]
    )
      Object.assign(branch, { address, latitude, longitude })
  })
  for (const person of data.users) {
    if ([76097624, 76097594].includes(fingerprint(person.phone))) {
      const sample = template.users.find((u) => u.id === person.id)
      if (sample) person.phone = sample.phone
    }
  }
  if (current) return data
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
  user.balance ??
  db.bookings.filter((b) => b.user === user.id && b.status === 1).length * 50 -
    user.rewards.reduce((n, r) => n + r.cost, 0)
if (!hosted) save()
