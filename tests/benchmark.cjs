const app = require('express')(),
  crypto = require('crypto')
const n = Number(process.argv[2] || 1000),
  d = {
    shops: [],
    branches: [],
    barbers: [],
    services: [],
    users: [],
    sessions: [],
    bookings: [],
    reviews: [],
  }
for (let i = 0; i < 25; i++) {
  d.users.push({ id: 'o' + i, role: 'business_owner', name: 'Owner' })
  d.shops.push({ id: 's' + i, code: 'code' + i, name: 'S', owner: 'o' + i })
  d.branches.push({ id: 'b' + i, shop: 's' + i })
  d.barbers.push({ id: 'p' + i, branch: 'b' + i, services: [] })
}
for (let i = 0; i < n; i++) {
  d.users.push({ id: 'u' + i, role: 'customer', name: 'Person' })
  for (let j = 0; j < (process.argv.includes('--long') ? 250 : 4); j++)
    d.bookings.push({
      id: 'a' + i + '-' + j,
      date: '2025-02-05',
      user: 'u' + i,
      shop: 's' + (i % 25),
      barber: 'p' + (i % 25),
      time: 690,
      status: 1,
      price: 150,
      duration: 30,
    })
}
for (const u of ['o0', 'u0'])
  d.sessions.push({
    hash: crypto.createHash('sha256').update(u).digest('hex'),
    user: u,
    until: Date.now() + 60000,
  })
let reads = 0
if (process.env.DATABASE_URL || process.env.STUDIO_STORAGE) throw Error('Local only')
const store = require('../database/store.cjs')
store.read = (work) => {
  reads++
  return work(d)
}
app.post('/', require('express').json(), require('../database/service.cjs'))
const server = app.listen(0, '127.0.0.1', async () => {
  try {
    for (const u of process.argv.includes('--long') ? ['u0'] : ['u0', 'o0']) {
      const a = []
      let bytes
      for (let i = 0; i < 32; i++) {
        const start = performance.now()
        const r = await fetch('http://127.0.0.1:' + server.address().port, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: u },
          body: JSON.stringify({ op: 'load', windowHistory: process.argv.includes('--window') }),
        })
        const data = await r.text()
        if (!r.ok || JSON.parse(data).user !== u) throw Error()
        bytes = Buffer.byteLength(data)
        if (i >= 2) a.push(performance.now() - start)
      }
      a.sort((a, b) => a - b)
      console.log(n, u, a[15].toFixed(2), a[28].toFixed(2), bytes, reads)
      reads = 0
    }
  } finally {
    server.close()
  }
})
