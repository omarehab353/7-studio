// Only the login client is delivered before server-side authentication.
function start(csrf, mfa, initialize) {
  const $ = (s) => document.querySelector(s)
  const ar = localStorage.lang === 'ar'
  const t = (s) => String(s ?? '').split('|')[+ar] ?? String(s ?? '').split('|')[0]
  document.documentElement.dir = ar ? 'rtl' : 'ltr'
  document.documentElement.lang = ar ? 'ar' : 'en'
  $('#lang').textContent = ar ? 'English' : 'العربية'
  $('#lang').onclick = () => {
    localStorage.lang = ar ? 'en' : 'ar'
    location.reload()
  }
  const credentials = `<label>${t('Password|كلمة المرور')}<input type="password" required name="password" maxlength="256" autocomplete="current-password"></label>${mfa ? '<label>' + t('Authenticator code|رمز المصادقة') + '<input required inputmode="numeric" name="otp" maxlength="6"></label>' : ''}`
  async function send(payload) {
    $('#message').textContent = t('Working…|جار التنفيذ…')
    try {
      const r = await fetch(location.pathname, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Studio-CSRF': csrf },
        body: JSON.stringify(payload),
      })
      if (!r.ok) {
        if ([401, 403].includes(r.status) && ['load', 'logout'].includes(payload.action)) {
          location.reload()
          return
        }
        $('#message').textContent = t(
          r.status === 429
            ? 'Locked for 15 minutes.|محظور لمدة ١٥ دقيقة.'
            : r.status === 401
              ? 'Check credentials or refresh to sign in.|تحقق من البيانات أو أعد تحميل الصفحة.'
              : 'Request rejected. Check details and refresh.|تم رفض الطلب. تحقق من البيانات وأعد التحميل.',
        )
        return
      }
      $('#message').textContent = ''
      return await r.json()
    } catch {
      $('#message').textContent = t('Connection failed|تعذر الاتصال')
    }
  }
  if (initialize) return initialize({ $, t, ar, send, credentials })
  $('main').innerHTML =
    `<form class="login card"><small>7 STUDIO</small><h1>${t('Private sign-in|دخول خاص')}</h1><label>${t('Username|اسم المستخدم')}<input name="username" required autocomplete="username"></label>${credentials}<button>${t('Sign in|تسجيل الدخول')}</button></form>`
  $('form').onsubmit = async (e) => {
    e.preventDefault()
    const f = e.target,
      data = Object.fromEntries(new FormData(f))
    f.reset()
    if (await send({ ...data, action: 'login' })) location.reload()
  }
}
function dashboard({ $, t, ar, send, credentials }) {
  const esc = (x) =>
    String(x ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
  const label = (x) => esc(t(x?.name || '—'))
  const date = (x) =>
    x ? new Date(x).toLocaleString(ar ? 'ar-EG' : 'en-GB', { timeZone: 'Africa/Cairo' }) : '—'
  const day = (ms) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Africa/Cairo' })
  const today = day(Date.now())
  const sections = [
    'Overview|نظرة عامة',
    'Customers|العملاء',
    'Owners|الملاك',
    'Shops|الصالونات',
    'Reviews|التقييمات',
    'Subscriptions|الاشتراكات',
    'Controls|التحكم',
    'Audit|السجل',
  ]
  let d,
    tab = 0,
    days = 30,
    actions = []
  const get = (table, id) => d[table].find((x) => x.id === id)
  const matched = (...fields) =>
    fields.join(' ').toLowerCase().includes($('#q').value.trim().toLowerCase())
  const none = () => '<p>' + t('No records|لا توجد سجلات') + '</p>'
  const card = (title, body) => `<article class="card"><h3>${title}</h3>${body}</article>`
  const details = (title, body) => `<details><summary>${title}</summary>${body || none()}</details>`
  const subscription = (s) => d.subscriptions.filter((a) => a.shop === s.id).at(-1)
  function state(a) {
    return !a
      ? 'none'
      : a.status === 'suspended'
        ? 'suspended'
        : a.end < today
          ? 'expired'
          : a.start > today
            ? 'pending'
            : 'active'
  }
  const statuses = {
    none: 'No plan|بدون خطة',
    suspended: 'Suspended|موقوف',
    active: 'Active|نشط',
    pending: 'Scheduled|مجدول',
    expired: 'Expired|منتهي',
  }
  const shops = () => d.shops.filter((s) => !s.removed)
  const ownerOff = (s) => s.suspended || get('users', s.owner)?.suspended
  function overview() {
    const list = shops(),
      start = new Date(Date.parse(today) - (days - 1) * 86400000).toISOString().slice(0, 10)
    const b = d.bookings.filter((x) => x.date >= start && x.date <= today)
    const total = b.filter((x) => x.status === 1).reduce((n, x) => n + (x.price || 0), 0)
    const count = (k) => list.filter((s) => state(subscription(s)) === k).length
    const nums = [
      ['Customers|العملاء', d.users.filter((u) => u.role === 'customer').length],
      ['Owners|الملاك', d.users.filter((u) => u.role === 'business_owner').length],
      ['Shops|الصالونات', list.length],
      ['Branches|الفروع', d.branches.filter((x) => !x.removed).length],
      ['Active shops|صالونات نشطة', list.filter((s) => !ownerOff(s)).length],
      ['Suspended shops|صالونات موقوفة', list.filter(ownerOff).length],
      ['Active subscriptions|اشتراكات نشطة', count('active')],
      ['Expired subscriptions|اشتراكات منتهية', count('expired')],
      ['Scheduled subscriptions|اشتراكات مجدولة', count('pending')],
      ['All bookings|كل الحجوزات', d.bookings.length],
      ['All completed|المكتملة', d.bookings.filter((x) => x.status === 1).length],
      ['All cancelled|الملغاة', d.bookings.filter((x) => x.status === 2).length],
    ]
    const parts = [0, 1, 2, 3].map((i) => b.filter((x) => x.status === i).length)
    return `<div class="grid">${nums.map(([key, value]) => card(t(key), '<strong>' + value + '</strong>')).join('')}</div><div class="card"><h2>${t('Visits by appointment date · Cairo|الزيارات حسب تاريخ الحجز · القاهرة')}</h2><div class="row">${[1, 7, 30, 365].map((n, i) => `<button data-days="${n}" class="${days === n ? 'active' : ''}">${t(['Today|اليوم', '7 days|٧ أيام', '30 days|٣٠ يوماً', '365 days|٣٦٥ يوماً'][i])}</button>`).join('')}</div><h3>${start} — ${today}</h3><strong>${b.length} ${t('bookings|حجز')}</strong><p>${t('Completed service value · known prices|قيمة الخدمات المكتملة بالأسعار المعروفة')} ${total.toFixed(2)} EGP</p>${parts.map((n, i) => `<div>${t(['Confirmed|مؤكد', 'Completed|مكتمل', 'Cancelled|ملغى', 'No-show|غياب'][i])} · ${n}<progress max="${Math.max(1, b.length)}" value="${n}"></progress></div>`).join('')}</div>`
  }
  const button = (action, table, id, title, extra = {}) =>
    `<button data-act="${actions.push({ action, table, id, title, ...extra }) - 1}">${t(title)}</button>`
  const notes = (table, x) =>
    details(
      t('Private notes|ملاحظات خاصة'),
      d.notes
        .filter((n) => n.table === table && n.id === x.id)
        .map((n) => `<p>${date(n.at)} · ${esc(n.action)} · ${esc(n.note)}</p>`)
        .join('') + button('note', table, x.id, 'Add note|أضف ملاحظة'),
    )
  const controls = (table, x) =>
    `<div class="row">${x.suspended ? t('Suspended|موقوف') : t('Active|نشط')}${x.suspended ? button('reactivate', table, x.id, 'Reactivate|إعادة تفعيل') : button('suspend', table, x.id, 'Suspend|إيقاف')}</div>${notes(table, x)}`
  const booking = (b) =>
    `<p>${esc(b.date)} · ${String(Math.floor(b.time / 60)).padStart(2, '0')}:${String(b.time % 60).padStart(2, '0')} · ${label(get('users', b.user))} · ${label(get('shops', b.shop))} · ${label(get('branches', b.branch))} · ${label(get('barbers', b.barber))} · ${esc(t(b.title))} · ${b.price ?? '—'} EGP · ${t(['Confirmed|مؤكد', 'Completed|مكتمل', 'Cancelled|ملغى', 'No-show|غياب'][b.status])}</p>`
  function shop(s) {
    const branches = d.branches.filter((x) => x.shop === s.id && !x.removed)
    return card(
      label(s),
      `<p>${label(get('users', s.owner))} · ${esc(s.slug)} · ${t(statuses[state(subscription(s))])}</p><p>${esc(s.description)}</p>${controls('shops', s)}${details(
        t('Services|الخدمات'),
        d.services
          .filter((x) => x.shop === s.id && !x.removed)
          .map((x) => '<p>' + label(x) + ' · ' + (x.price ?? '—') + ' EGP</p>')
          .join(''),
      )}${details(
        t('Branches and barbers|الفروع والحلاقون'),
        branches
          .map(
            (x) =>
              `<h3>${label(x)}</h3><p>${esc(t(x.address))} · ${d.barbers
                .filter((p) => p.branch === x.id && !p.removed)
                .map(label)
                .join(', ')}</p>${controls('branches', x)}`,
          )
          .join(''),
      )}${details(
        t('Bookings|الحجوزات'),
        d.bookings
          .filter((x) => x.shop === s.id)
          .map(booking)
          .join(''),
      )}`,
    )
  }
  function accounts() {
    return d.users
      .filter((u) => u.role === (tab === 1 ? 'customer' : 'business_owner'))
      .map((u) => {
        const owned = shops().filter((s) => s.owner === u.id)
        if (!matched(u.name, u.email, u.phone, ...owned.map((s) => s.name))) return ''
        const visits = d.bookings.filter((b) => b.user === u.id)
        return card(
          label(u),
          `<p>${esc(u.email)} · ${esc(u.phone)}</p><small>${t('Joined|تاريخ التسجيل')} ${date(u.createdAt)}</small>${controls('users', u)}${tab === 1 ? details(t('Booking history|سجل الحجوزات') + ' · ' + (visits.filter((b) => b.status === 1).length * 50 - (u.rewards || []).reduce((n, x) => n + x.cost, 0)) + ' ' + t('points|نقطة'), visits.map(booking).join('')) : details(t('Shops|الصالونات'), owned.map(shop).join(''))}`,
        )
      })
      .join('')
  }
  function plans() {
    return (
      '<p>' +
      t('Manual plans only. No payment gateway connected.|إدارة يدوية فقط. لا توجد بوابة دفع.') +
      '</p>' +
      shops()
        .filter((s) => matched(s.name))
        .map((s) => {
          const history = d.subscriptions.filter((x) => x.shop === s.id)
          const a = history.at(-1)
          return card(
            label(s),
            `<p>${t(statuses[state(a)])} · ${esc(a?.plan)} ${a ? esc(a.start) + ' → ' + esc(a.end) : ''}</p><p>${t('Payment unverified|الدفع غير مؤكد')}</p>${button('subscription', 'shops', s.id, 'Change plan or dates|تعديل الخطة أو المدة', { plan: a })}${details(t('History|السجل'), history.map((x) => `<p>${date(x.at)} · ${esc(x.plan)} · ${esc(x.status)} · ${esc(x.start)} → ${esc(x.end)}</p>`).join(''))}`,
          )
        })
        .join('')
    )
  }
  function reviews() {
    return d.reviews
      .filter(
        (x) =>
          matched(
            x.text,
            get('shops', x.shop)?.name,
            get('branches', x.branch)?.name,
            get('users', x.user)?.name,
          ) &&
          ['shop', 'branch', 'rating', 'date'].every(
            (k) =>
              !$('#' + k).value || $('#' + k).value === String(k === 'date' ? day(x.createdAt) : x[k]),
          ),
      )
      .map((x) =>
        card(
          '★ ' + x.rating + ' · ' + date(x.createdAt),
          `<p>${esc(x.text)}</p>${booking(get('bookings', x.booking))}<div class="row">${button(x.hidden ? 'restore' : 'hide', 'reviews', x.id, x.hidden ? 'Restore|استعادة' : 'Hide|إخفاء')}${button(x.flagged ? 'unflag' : 'flag', 'reviews', x.id, x.flagged ? 'Unflag|إزالة العلامة' : 'Flag|تمييز')}</div>${notes('reviews', x)}`,
        ),
      )
      .join('')
  }
  const toggles = {
    customersClosed: 'Pause customer signups|إيقاف تسجيل العملاء',
    shopsClosed: 'Pause owner and shop registrations|إيقاف تسجيل الملاك والصالونات',
    bookingsClosed: 'Pause bookings|إيقاف الحجوزات',
  }
  function settings() {
    return card(
      t('System status|حالة النظام'),
      `<p>${date(d.health.at)} · ${d.health.cloud ? 'PostgreSQL' : 'SQLite'} ✓ · ${t('Blob configured|تهيئة التخزين')} ${d.health.blob ? '✓' : '—'}</p>${Object.entries(
        toggles,
      )
        .map(([k, title]) => '<p>' + t(title) + ' · ' + (d.settings[k] ? '✓' : '—') + '</p>')
        .join(
          '',
        )}<p>${esc(d.settings.announcement)}</p>${button('settings', '', '', 'Edit global controls|تعديل التحكم العام')}`,
    )
  }
  function draw() {
    actions = []
    const html = [
      overview,
      accounts,
      accounts,
      () =>
        shops()
          .filter((s) => matched(s.name, get('users', s.owner)?.name))
          .map(shop)
          .join(''),
      reviews,
      plans,
      settings,
      () =>
        [...d.audit]
          .reverse()
          .filter((x) => matched(x.action, x.target, x.context, x.result))
          .map((x) =>
            card(
              esc(x.action) + ' · ' + esc(x.result),
              `<small>${date(x.at)} · ${esc(x.target)}</small><p>${esc(x.context)}</p>`,
            ),
          )
          .join(''),
    ][tab]()
    $('#results').innerHTML = html || none()
  }
  function render() {
    $('main').innerHTML =
      `<nav class="row">${sections.map((x, i) => `<button class="${tab === i ? 'active' : ''}" data-tab="${i}">${t(x)}</button>`).join('')}</nav><h1>${t(sections[tab])}</h1><input id="q" aria-label="${t('Search|بحث')}" placeholder="${t('Search records…|ابحث في السجلات…')}" ${[0, 6].includes(tab) ? 'hidden' : ''}>
 ${tab === 4 ? `<div class="row">${['shops', 'branches'].map((k, i) => `<select aria-label="${t(sections[4])}" id="${i ? 'branch' : 'shop'}"><option value="">${t(i ? 'All branches|كل الفروع' : 'All shops|كل الصالونات')}</option>${d[k].map((x) => `<option value="${esc(x.id)}">${label(x)}</option>`).join('')}</select>`).join('')}<select id="rating" aria-label="Rating"><option value="">★</option>${[1, 2, 3, 4, 5].map((i) => '<option>' + i + '</option>').join('')}</select><input type="date" id="date" aria-label="Date"></div>` : ''}
 <section id="results"></section>`
    $('main').oninput = draw
    draw()
  }
  async function load() {
    const next = await send({ action: 'load' })
    if (next) {
      d = next
      render()
    }
  }
  function confirmAction(a) {
    const dialog = $('dialog'),
      plan = a.plan
    const extra =
      a.action === 'settings'
        ? Object.entries(toggles)
            .map(
              ([k, title]) =>
                `<label><input type="checkbox" name="${k}" ${d.settings[k] ? 'checked' : ''}> ${t(title)}</label>`,
            )
            .join('') +
          `<label>${t('Public announcement|إعلان عام')}<textarea maxlength="500" name="announcement">${esc(d.settings.announcement)}</textarea></label>`
        : a.action === 'subscription'
          ? `<label>${t('Plan|الخطة')}<input required name="plan" value="${esc(plan?.plan)}"></label><label>${t('Start|البداية')}<input type="date" required name="start" value="${plan?.start || today}"></label><label>${t('End|النهاية')}<input type="date" required name="end" value="${plan?.end || ''}"></label><select name="status">${['active', 'suspended'].map((k) => `<option value="${k}" ${k === plan?.status ? 'selected' : ''}>${t(statuses[k])}</option>`).join('')}</select>`
          : ''
    dialog.innerHTML = `<form><h2>${t(a.title)} · ${label(get(a.table || 'users', a.id))}</h2>${extra}${a.action === 'settings' ? '' : `<label>${t('Private reason or note|السبب أو ملاحظة خاصة')}<textarea name="note" maxlength="1000" ${['suspend', 'note'].includes(a.action) ? 'required' : ''}></textarea></label>`}${credentials}<p role="alert"></p><div class="row"><button class="active">${t('Confirm change|تأكيد التغيير')}</button><button type="button" id="cancel">${t('Cancel|إلغاء')}</button></div></form>`
    $('#cancel').onclick = () => dialog.close()
    dialog.onclose = () => dialog.replaceChildren()
    dialog.querySelector('form').onsubmit = async (e) => {
      e.preventDefault()
      const data = Object.fromEntries(new FormData(e.target))
      e.target.elements.password.value = ''
      e.submitter.disabled = true
      const ok = await send({ ...data, action: a.action, table: a.table, id: a.id, confirm: true })
      if (ok) {
        dialog.close()
        await load()
      } else {
        e.submitter.disabled = false
        dialog.querySelector('[role=alert]').textContent = $('#message').textContent
      }
    }
    dialog.showModal()
  }
  $('main').onclick = (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.dataset.tab !== undefined) {
      tab = Number(b.dataset.tab)
      render()
    } else if (b.dataset.days) {
      days = Number(b.dataset.days)
      draw()
    } else if (b.dataset.act !== undefined) confirmAction(actions[b.dataset.act])
  }
  $('header').insertAdjacentHTML(
    'beforeend',
    `<button id="refresh">${t('Refresh|تحديث')}</button><button id="out">${t('Sign out|خروج')}</button>`,
  )
  $('#out').onclick = async () => {
    if (await send({ action: 'logout' })) location.reload()
  }
  $('#refresh').onclick = load
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload()
  })
  setTimeout(() => location.reload(), 1800000)
  load()
}
module.exports = (
  logged,
  nonce,
  csrf,
  mfa,
) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>7 STUDIO · Private</title>
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui;color:#191629;background:#f7f7fc}header,.row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}header{background:#1746a2;color:white;padding:16px 5%}header b{margin-inline-end:auto;letter-spacing:.08em}main,#message{width:min(1120px,92%);margin:20px auto;overflow-wrap:anywhere}
.card,dialog{background:white;border:1px solid #e6e6ef;border-radius:20px;padding:22px;margin-block:12px;box-shadow:0 6px 25px #1746a209}.login,dialog{width:min(460px,96%);margin:auto}.login{margin-block:10vh}dialog::backdrop{background:#19162988}
button,input,textarea,select{font:inherit;border:1px solid #dadcea;border-radius:12px;background:white;padding:10px 14px;color:inherit;max-width:100%}button,summary{cursor:pointer;color:#1746a2;font-weight:650}button:hover,.active,.login button{color:white;background:#e31b36;border-color:#e31b36}button:focus-visible{outline:3px solid #3478f6}button:hover{background:#b5122b}
input:not([type=checkbox]),textarea{width:100%;margin-block:6px 14px}label,summary{display:block;margin-block:10px}summary{display:list-item}strong{font-size:28px;color:#1746a2}small{color:#626176}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}.grid .card{margin:0}.grid h3{font-size:15px}h3{margin:0 0 6px}progress{width:100%;accent-color:#3478f6}#message,[role=alert]{color:#b5122b}#message:empty{display:none}details{border-top:1px solid #eee;margin-top:12px}
</style></head><body><header><b>7 STUDIO</b><button id="lang">EN / عربي</button></header><p id="message" role="status"></p><main></main><dialog></dialog><script nonce="${nonce}">(${start.toString()})('${csrf}',${mfa},${logged ? dashboard.toString() : 'null'})</script></body></html>`
