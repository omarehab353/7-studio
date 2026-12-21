const { randomUUID } = require('node:crypto')
const { transaction, media } = require('./store.cjs')
function advance(d, session, v, actor, reauthenticated = false) {
  const fail = (code) => ({ status: 409, code })
  const f = session.deletion
  if (v.action === 'cancelDelete') {
    if (f && f.flow === v.flow) delete session.deletion
    return { status: 200 }
  }
  const u = d.users.find((x) => x.id === v.id)
  if (!u) return fail('missing')
  if (d.shops.some((s) => s.owner === u.id)) return fail('shops')
  if (d.bookings.some((b) => b.user === u.id && b.status === 0)) return fail('bookings')
  if (v.action === 'reviewDelete') {
    const flow = randomUUID()
    session.deletion = { flow, id: u.id, email: u.email, step: 'warn', until: Date.now() + 300000 }
    return { status: 200, flow }
  }
  if (!f || !f.flow || v.flow !== f.flow || f.id !== u.id || f.email !== u.email) return fail('restart')
  if (f.until <= Date.now()) {
    delete session.deletion
    return fail('expired')
  }
  if (v.action === 'warnDelete' && f.step === 'warn' && v.confirm === true) f.step = 'auth'
  else if (v.action === 'authDelete' && f.step === 'auth' && reauthenticated) f.step = 'type'
  else if (v.action === 'typeDelete' && f.step === 'type') {
    if (v.phrase !== 'DELETE ACCOUNT') return fail('phrase')
    // Match the lowercase normalization used when account emails are saved.
    if (typeof v.email !== 'string' || v.email.trim().toLowerCase() !== u.email.toLowerCase())
      return fail('email')
    f.step = 'final'
  } else if (v.action === 'finalDelete' && f.step === 'final' && v.confirm === true) {
    delete session.deletion
    const ref = randomUUID()
    ;(d.deletedRefs ??= []).push({ id: ref, at: Date.now(), rewards: u.rewards || [] })
    d.users = d.users.filter((x) => x !== u)
    d.sessions = d.sessions.filter((x) => x.user !== u.id)
    d.resets = (d.resets || []).filter((x) => x.id !== u.id)
    const reviewIds = new Set((d.reviews || []).filter((x) => x.user === u.id).map((x) => x.id))
    d.reviews = (d.reviews || []).filter((x) => x.user !== u.id)
    d.adminNotes = (d.adminNotes || []).filter(
      (x) => !((x.table === 'users' && x.id === u.id) || (x.table === 'reviews' && reviewIds.has(x.id))),
    )
    for (const x of d.audit || [])
      if (
        x.target === 'users/' + u.id ||
        x.target === u.id ||
        (x.target?.startsWith('reviews/') && reviewIds.has(x.target.slice(8)))
      ) {
        x.target = ref
        x.context = ''
      }
    for (const x of [
      ...d.bookings,
      ...(d.rewardLinks || []),
      ...(d.discountRewards || []),
      ...(d.adjustments || []),
    ])
      if (x.user === u.id) x.user = ref
    if (u.image && ![...d.users, ...d.shops, ...d.barbers].some((x) => x.image === u.image))
      (d.pendingMedia ??= []).push(u.image)
    ;(d.audit ??= []).push({
      at: Date.now(),
      target: ref,
      action: 'deleteAccount',
      result: 'ok',
      context: actor,
    })
  } else return fail('restart')
  return { status: 200 }
}
async function cleanup() {
  const ids = await transaction((d) => d.pendingMedia || [])
  for (const id of ids) {
    try {
      await media('delete', id)
    } catch (e) {
      if (e.code !== 'ENOENT') continue
    }
    await transaction((d) => {
      d.pendingMedia = d.pendingMedia.filter((x) => x !== id)
    })
  }
}
module.exports = { advance, cleanup }
