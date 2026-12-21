// No write path. References are pseudonyms, not customer identifiers or codes.
const crypto = require('node:crypto')
const loyalty = require('../database/loyalty.cjs')
const ref = (id) => crypto.createHash('sha256').update(String(id)).digest('hex').slice(0, 12)
function audit(d) {
  const accounts = [...d.users, ...(d.deletedRefs || [])],
    links = d.rewardLinks || [],
    personal = d.discountRewards || [],
    entries = d.adjustments || [],
    issues = []
  const add = (id, expected, actual, impact = 'unknown', confidence = 'confirmed') =>
    issues.push({ ref: ref(id), expected, actual, impact, confidence })
  const unique = (rows, k, label) => {
    const seen = new Set()
    for (const x of rows)
      if (x[k]) {
        if (seen.has(x[k])) add(x.id, 'unique ' + label, 'duplicate')
        seen.add(x[k])
      }
  }
  const all = [...links, ...personal]
  unique(all, 'discountCode', 'code')
  unique(all, 'id', 'reward')
  unique(links, 'key', 'link')
  unique(entries, 'id', 'adjustment')
  unique(entries, 'link', 'link redemption')
  const money = (n) => Math.round(n * 100)
  for (const u of accounts) {
    const visits = d.bookings.filter((b) => b.user === u.id && b.status === 1)
    const rewards = u.rewards || []
    unique(rewards, 'rewardId', 'catalog deduction')
    const net =
      visits.length * 50 +
      entries.filter((e) => e.user === u.id).reduce((v, x) => v + x.amount, 0) -
      rewards.reduce((v, x) => v + x.cost, 0)
    if (net !== loyalty.balance(d, u) || net < 0)
      add(u.id, 'reconciled nonnegative balance', net, net + ' points')
    for (const b of visits)
      if (!b.completedAt)
        add(b.id, 'completion timestamp', 'legacy date only', '50 points recorded', 'time unknown')
    for (const [i, r] of rewards.entries()) {
      const l = personal.find((l) => l.id === r.rewardId && l.user === u.id)
      if (
        !l ||
        !l.discountCode ||
        l.catalog !== r.i ||
        [100, 250][r.i] !== r.cost ||
        !r.at ||
        l.claimedAt !== r.at
      )
        add(
          r.rewardId || u.id + '/' + i,
          'matched paid catalog code',
          l ? 'mismatch' : 'no linked code',
          -r.cost + ' points',
          r.rewardId ? 'confirmed' : 'legacy fulfillment unknown',
        )
    }
  }
  for (const e of entries) {
    if (
      !accounts.some((u) => u.id === e.user) ||
      !e.at ||
      !e.reason ||
      !Number.isSafeInteger(e.amount) ||
      !e.amount
    )
      add(e.id, 'valid ledger entry', 'incomplete', e.amount + ' points')
    if (e.link && !links.some((l) => l.id === e.link && l.user === e.user && l.claimedAt))
      add(e.id, 'claimed link', 'missing', e.amount + ' points')
    if (
      !e.link &&
      (!e.actor ||
        !d.audit?.some(
          (a) =>
            a.action === 'adjust' &&
            a.result === 'ok' &&
            (a.entry === e.id || (!a.entry && a.target === e.user && Math.abs(a.at - e.at) < 1000)),
        ))
    )
      add(e.id, 'admin audit', 'unlinked', e.amount + ' points', 'review')
  }
  for (const l of links) {
    const rows = entries.filter((e) => e.link === l.id),
      amount = l.kind ? -l.points : l.points
    if (
      l.claimedAt
        ? rows.length !== 1 ||
          rows[0].amount !== amount ||
          rows[0].user !== l.user ||
          rows[0].at !== l.claimedAt ||
          rows[0].reason !== l.title ||
          l.awarded !== amount ||
          !!l.kind !== !!l.discountCode
        : rows.length || l.discountCode
    )
      add(l.id, 'one matching ledger entry per claim', 'inconsistent link', amount + ' points expected')
  }
  for (const l of personal) {
    if (
      !accounts
        .find((u) => u.id === l.user)
        ?.rewards?.some(
          (r) => r.rewardId === l.id && r.i === l.catalog && r.cost === [100, 250][l.catalog],
        )
    )
      add(l.id, 'catalog debit', 'missing', 'up to ' + [100, 250][l.catalog] + ' points')
    if (
      !l.booking &&
      !d.services.some((s) => !s.removed && require('../database/discount.cjs').matches(l, s))
    )
      add(l.id, 'eligible service', 'no catalog mapping', [100, 250][l.catalog] + ' points committed')
  }
  for (const l of all.filter((x) => x.discountCode)) {
    const bs = d.bookings.filter((b) => b.discountCode === l.discountCode && b.status !== 2)
    if (bs.length > 1 || bs[0]?.id !== l.booking)
      add(l.id, 'one consistent usage pointer', bs.length + ' noncancelled uses')
    if (
      !l.claimedAt ||
      !l.user ||
      !['fixed', 'percent'].includes(l.kind) ||
      !(l.value > 0) ||
      (l.kind === 'percent' && l.value > 100)
    )
      add(l.id, 'valid entitlement', 'invalid')
    for (const use of l.uses || [])
      if (
        !use.at ||
        !d.bookings.some(
          (b) =>
            b.id === use.booking &&
            b.discountCode === l.discountCode &&
            b.user === l.user &&
            (b.status === 2) === !!use.cancelledAt,
        )
      )
        add(l.id, 'usage and cancellation history', 'mismatch')
  }
  for (const b of d.bookings.filter((b) => b.discountCode || b.discount)) {
    const l = all.find((l) => l.discountCode && l.discountCode === b.discountCode && l.user === b.user)
    const cents = money(b.originalPrice),
      off = l?.kind === 'fixed' ? money(l.value) : Math.round((cents * money(l?.value)) / 10000)
    if (
      !l ||
      !l.uses?.some((x) => x.booking === b.id) ||
      l.kind !== b.discountType ||
      l.value !== b.discountValue ||
      !require('../database/discount.cjs').matches(l, { name: b.title || '' }) ||
      off <= 0 ||
      off > cents ||
      money(b.discount) !== off ||
      money(b.price) !== cents - off
    )
      add(b.id, 'matched price and usage snapshot', 'mismatch', b.discount + ' EGP recorded')
  }
  return {
    users: d.users.length,
    bookings: d.bookings.length,
    links: links.length,
    personal: personal.length,
    adjustments: entries.length,
    issues,
  }
}
module.exports = audit
if (require.main === module)
  (async () => {
    const c = new (require('pg').Client)({ connectionString: require('../database/connection.cjs')() })
    try {
      await c.connect()
      await c.query('BEGIN READ ONLY')
      const d = (await c.query('SELECT payload FROM studio.repository WHERE id=1')).rows[0].payload
      await c.query('ROLLBACK')
      const refs = [...d.users, ...d.shops, ...d.barbers]
        .map((x) => x.image)
        .filter(Boolean)
        .map((id) => 'pictures/' + id + '.webp')
      const keys = new Set()
      let cursor
      do {
        const r = await require('@vercel/blob').list({ cursor })
        for (const b of r.blobs) keys.add(b.pathname)
        cursor = r.hasMore ? r.cursor : undefined
      } while (cursor)
      console.log(
        JSON.stringify({
          audit: audit(d),
          refs: refs.length,
          duplicateRefs: refs.length - new Set(refs).size,
          objects: keys.size,
          missing: refs.filter((x) => !keys.has(x)).length,
          orphans: [...keys].filter((x) => !refs.includes(x)).length,
        }),
      )
    } finally {
      await c.end()
    }
  })().catch(() => {
    console.error('Read-only audit unavailable')
    process.exitCode = 1
  })
