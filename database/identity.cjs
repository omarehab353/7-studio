const { randomBytes, createHash, pbkdf2 } = require('node:crypto')
const { promisify } = require('node:util')
const { transaction } = require('./store.cjs')
const { checks } = require('../js/rules.js')
const digest = (s) => createHash('sha256').update(s).digest('hex')
const secret = () => randomBytes(32).toString('hex')
const clientId = () => process.env.GOOGLE_CLIENT_ID?.trim()
const mailReady = () =>
  Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD && process.env.APP_ORIGIN)
const features = () => ({
  google: clientId(),
  reset: mailReady(),
  maps: Boolean(process.env.GEOAPIFY_API_KEY || process.env.GOOGLE_MAPS_API_KEY),
  geoapify: Boolean(process.env.GEOAPIFY_API_KEY),
})
function ensure(ok, reason) {
  if (!ok) throw Object.assign(Error(reason), { reason })
}
function limit(d, scope, max, ms) {
  const now = Date.now()
  d.limits = (d.limits || []).filter((x) => x.until > now)
  const key = digest(scope)
  if (d.limits.filter((x) => x.key === key).length >= max) return false
  d.limits.push({ key, until: now + ms })
  return true
}
async function challenge() {
  ensure(clientId(), 'google')
  const nonce = secret()
  await transaction((d) => {
    d.nonces = (d.nonces || []).filter((x) => x.until > Date.now()).slice(-999)
    d.nonces.push({ hash: digest(nonce), until: Date.now() + 600000 })
  })
  return { nonce }
}
let google
async function verifyGoogle(credential) {
  ensure(clientId() && typeof credential === 'string' && credential.length < 8192, 'google')
  try {
    google ??= new (require('google-auth-library').OAuth2Client)(clientId())
    const ticket = await google.verifyIdToken({ idToken: credential, audience: clientId() })
    const p = ticket.getPayload()
    ensure(p?.sub && p.email_verified === true && p.email && p.nonce, 'google')
    return { sub: p.sub, email: p.email.toLowerCase(), name: p.name, nonce: digest(p.nonce) }
  } catch {
    ensure(false, 'google')
  }
}
function consumeGoogle(d, identity) {
  const index = d.nonces?.findIndex((n) => n.hash === identity.nonce && n.until > Date.now())
  ensure(index >= 0, 'google')
  d.nonces.splice(index, 1)
}
async function forgot(r) {
  ensure(mailReady(), 'mail')
  ensure(
    typeof r.email === 'string' &&
      r.email.length <= 254 &&
      ['customer', 'business_owner'].includes(r.role),
    'invalid',
  )
  const email = r.email.trim().toLowerCase()
  const token = secret()
  const origin = new URL(process.env.APP_ORIGIN)
  ensure(origin.protocol === 'https:', 'mail')
  const send = await transaction((d) => {
    if (!limit(d, 'forgot', 60, 3600000) || !limit(d, 'forgot:' + email, 1, 60000)) return false
    const u = d.users.find((x) => x.email === email && x.role === r.role)
    if (!u) return false
    d.resets = (d.resets || []).filter((x) => x.until > Date.now() && x.id !== u.id)
    d.resets.push({ id: u.id, email, hash: digest(token), until: Date.now() + 900000 })
    return true
  })
  if (!send) return
  const role = r.role === 'customer' ? 'customer' : 'owner'
  const url = origin.origin + '/reset-password/' + role + '#token=' + token
  const user = process.env.GMAIL_USER
  const mail = require('nodemailer').createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    connectionTimeout: 8000,
    socketTimeout: 12000,
    auth: { user, pass: process.env.GMAIL_APP_PASSWORD.replace(/\s/g, '') },
  })
  try {
    await mail.sendMail({
      from: { name: '7 STUDIO', address: user },
      to: { address: email },
      subject: r.ar ? 'إعادة تعيين كلمة مرور 7 STUDIO' : 'Reset your 7 STUDIO password',
      text: r.ar
        ? 'لتغيير كلمة المرور افتح الرابط خلال ١٥ دقيقة. إذا لم تطلب ذلك، تجاهل الرسالة.\n\n' + url
        : 'Open this link within 15 minutes to reset your 7 STUDIO password. If you did not request this, ignore this message.\n\n' +
          url,
    })
  } catch {
    await transaction((d) => {
      d.resets = d.resets.filter((x) => x.hash !== digest(token))
    })
    console.error('7 STUDIO recovery email delivery failed')
  }
}
async function reset(r) {
  ensure(typeof r.token === 'string' && /^[a-f0-9]{64}$/.test(r.token), 'expired')
  ensure(
    typeof r.password === 'string' && r.password.length <= 1024 && checks(r.password).every(Boolean),
    'weak',
  )
  const hash = digest(r.token)
  const lookup = (d) => d.resets?.find((x) => x.hash === hash && x.until > Date.now())
  const id = await transaction((d) => lookup(d)?.id)
  ensure(id, 'expired')
  const verifier = (await promisify(pbkdf2)(r.password, id, 600000, 32, 'sha256')).toString('hex')
  await transaction((d) => {
    const entry = lookup(d)
    const u = d.users.find((x) => x.id === id && x.email === entry?.email && x.role === r.role)
    ensure(u, 'expired')
    u.verifier = verifier
    d.resets = d.resets.filter((x) => x.id !== id)
    d.sessions = d.sessions.filter((x) => x.user !== id)
  })
}
module.exports = { features, forgot, reset, challenge, verifyGoogle, consumeGoogle, limit, digest }
