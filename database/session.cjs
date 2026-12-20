// Browser clients never receive the session secret in JSON.
const lifetime = 365 * 86400000
function browserSession(req, navigation = false) {
  const secure = !!process.env.VERCEL || req.secure || process.env.NODE_ENV === 'production'
  const name = secure ? '__Host-studio-session' : 'studio-session'
  const site = req.get('sec-fetch-site')
  const origin = req.get('origin')
  const allowed =
    (!site || site === 'same-origin') &&
    (!origin || origin === (secure ? 'https://' : 'http://') + req.get('host'))
  const browser = navigation || req.get('x-studio-client') === 'web'
  const cookie = req
    .get('cookie')
    ?.split(/;\s*/)
    .find((v) => v.startsWith(name + '='))
    ?.slice(name.length + 1)
  const value = browser ? (/^[a-f0-9]{64}$/.test(cookie) ? cookie : '') : req.get('authorization') || ''
  const options = { httpOnly: true, sameSite: 'lax', secure, path: '/' }
  return {
    browser,
    allowed,
    value,
    issue(res, token) {
      res.cookie(name, token, { ...options, maxAge: lifetime })
    },
    clear(res) {
      res.clearCookie(name, options)
    },
  }
}
module.exports = { browserSession, lifetime }
