const scalar = (v) => v === null || ['string', 'boolean', 'number'].includes(typeof v)
function pick(row, keys) {
  return Object.fromEntries(
    keys
      .split(' ')
      .filter((k) => Object.hasOwn(row, k) && scalar(row[k]))
      .map((k) => [k, row[k]]),
  )
}
const rows = (list, keys) => (list || []).map((x) => pick(x, keys))
const ids = (list) => (list || []).filter((x) => typeof x === 'string')
const rewards = (list) => rows(list, 'cost date i')
const branch = 'id shop name address latitude longitude mapsUrl removed suspended'
const service = 'id shop name price duration removed suspended'
const review = 'shop branch rating text createdAt'
function shop(s, managed) {
  return {
    ...pick(s, 'id name description policy photo image slug rating count suspended removed'),
    aliases: ids(s.aliases),
    ...(managed ? pick(s, 'owner code') : {}),
  }
}
function barber(p) {
  return {
    ...pick(p, 'id name image photo branch interval removed suspended'),
    services: ids(p.services),
    hours: (p.hours || []).map((h) =>
      Array.isArray(h) && h.length === 2 && h.every(Number.isInteger) ? h : null,
    ),
    breaks: rows(p.breaks, 'weekday start end'),
    blocks: rows(p.blocks, 'date start end'),
  }
}
function booking(b) {
  return {
    ...pick(
      b,
      'id user shop branch barber service title price duration date time status originalPrice discount discountType discountValue',
    ),
    ...(b.history ? { history: rows(b.history, 'date time changedAt') } : {}),
  }
}
module.exports = { pick, rows, ids, rewards, branch, service, review, shop, barber, booking }
