const { limit, features } = require('./identity.cjs')
function confirmation(d, u, b, r) {
  if (
    !features().reset ||
    r.notify !== true ||
    !limit(d, 'booking-mail', 100, 86400000) ||
    !limit(d, 'booking-mail:' + u.email, 5, 86400000)
  )
    return
  return { email: u.email, ar: r.ar === true, date: b.date, time: b.time, price: b.price }
}
async function deliver({ email, ar, date, time, price }) {
  const user = process.env.GMAIL_USER
  const smtp = require('nodemailer').createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    connectionTimeout: 8000,
    socketTimeout: 12000,
    auth: { user, pass: process.env.GMAIL_APP_PASSWORD.replace(/\s/g, '') },
  })
  const title = ar ? 'تم تأكيد الحجز' : 'Booking confirmed'
  const clock = [Math.floor(time / 60), time % 60].map((x) => String(x).padStart(2, '0')).join(':')
  const total = price == null ? '' : price + (ar ? ' ج.م' : ' EGP')
  await smtp.sendMail({
    from: { name: '7 STUDIO', address: user },
    to: { address: email },
    subject: '7 STUDIO · ' + title,
    text: [
      title,
      date,
      clock + (ar ? ' بتوقيت القاهرة' : ' Cairo time'),
      total,
      new URL(process.env.APP_ORIGIN).origin + '/customer',
    ].join('\n'),
  })
}
module.exports = { confirmation, deliver }
