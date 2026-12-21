const customerTabs = [
  ['overview', 'layout-dashboard', 'Overview|نظرة عامة'],
  ['upcoming', 'calendar-check', 'Upcoming bookings|الحجوزات القادمة'],
  ['history', 'history', 'Booking history|سجل الحجوزات'],
  ['favorites', 'heart', 'Favorites|المفضلة'],
  ['loyalty', 'gift', 'Loyalty points|نقاط الولاء'],
  ['profile', 'user', 'Profile settings|إعدادات الملف الشخصي'],
]
function dashboard(role, tabs, key, content, filter = '') {
  const person = role === 'owner' ? owner() : customer()
  return `<div class="wrap dashboard"><aside>${avatar(person)}<h3>${label(person)}</h3>
    ${person.businessName ? '<small>' + esc(person.businessName) + '</small>' : ''}
    <nav>${tabs.map(([id, i, l]) => link(role + '/' + id, icon(i, 18) + t(l), key === id ? 'active' : '')).join('')}</nav></aside>
    <section><div class="row heading"><h1>${t(tabs.find((x) => x[0] === key)?.[2] || tabs[0][2])}</h1>${filter}</div>${content}</section></div>`
}
const stats = (list) =>
  `<div class="stats">${list.map(([l, n]) => `<div class="panel"><small>${t(l)}</small><strong>${n}</strong></div>`).join('')}</div>`
const byTime = (a, b) => a.date.localeCompare(b.date) || a.time - b.time
function details(b) {
  const s = find('shops', b.shop),
    p = find('barbers', b.barber)
  return `<div class="identity">${avatar(s, true)}<div><b>${label(s)}</b><small>${label(find('branches', b.branch))}</small></div></div>
 <p>${esc(t(b.title))} · ${b.discount ? '<s>' + money(b.originalPrice) + '</s> − ' + money(b.discount) + ' = ' : ''}${money(b.price)} · <span class="status s${b.status}">${t(statuses[b.status])}</span></p>
 <p>${pretty(b.date)} · ${clock(b.time)} – ${clock((b.time + b.duration) % 1440) + (b.time + b.duration >= 1440 ? t(' next day| اليوم التالي') : '')}</p><div class="identity">${avatar(p)}${label(p)}</div>`
}
function customerContact(u) {
  if (!owner() || !u) return ''
  const phone = (u.phone || '').trim()
  const number = phone.replace(/\s/g, '')
  if (!/^\+?\d{7,15}$/.test(number))
    return '<small>' + t('No phone number available|رقم الهاتف غير متاح') + '</small>'
  return (
    '<div class="customer-contact"><bdi dir="ltr">' +
    esc(phone) +
    '</bdi><a class="button" href="tel:' +
    number +
    '">' +
    t('Call Customer|اتصل بالعميل') +
    '</a></div>'
  )
}
function appointmentCustomer(b) {
  const person = find('users', b.user)
  return person && owner()
    ? '<div><b class="identity">' +
        avatar(person) +
        label(person) +
        '</b>' +
        customerContact(person) +
        '</div>'
    : ''
}
function bookingList(list, business = false) {
  return `<div class="stack">${
    list
      .map((b) => {
        const shop = find('shops', b.shop),
          edit = canChange(b)
        return `<article class="panel">
      ${details(b)}
      ${hosted && !business && b.status === 1 && !db.reviews?.some((x) => x.booking === b.id) ? btn('review ' + b.id, t('Leave a review|اكتب تقييماً')) : ''}
      ${
        business
          ? `<div class="row">${appointmentCustomer(b)}${b.status === 0 ? btn('status ' + b.id, t('Update status|تحديث الحالة')) : ''}</div>`
          : b.status === 0
            ? `<small>${policy(shop)}</small><div class="actions">${edit ? link(['book', b.shop, b.branch, b.service, b.barber, b.date].join('/') + '?edit=' + b.id, t('Reschedule|تغيير الموعد'), 'button') : btn('', t('Reschedule|تغيير الموعد'), '', 'disabled')}${btn('cancel ' + b.id, t('Cancel booking|إلغاء الحجز'), 'danger', edit ? '' : 'disabled')}</div>${edit ? '' : '<small>' + t(messages.policy) + '</small>'}`
            : link('book/' + b.shop, t('Book again|احجز مجدداً'), 'plain')
      }
    </article>`
      })
      .join('') || empty()
  }</div>`
}
actions.review = (id) => {
  modal(
    t('Review your visit|قيّم زيارتك'),
    `<form class="stack" id="review">${select(
      'Rating|التقييم',
      'rating',
      [5, 4, 3, 2, 1].map((i) => [i, '★'.repeat(i)]),
      5,
    )}${field('Public review|تقييم علني', 'text', '', 'text', 'required maxlength="1500"')}${submit('Publish|نشر')}</form>`,
  )
  forms.review = (v) =>
    commit('Review published|تم نشر التقييم', {
      op: 'review',
      id,
      r: { rating: +v.rating, text: v.text },
    })
}
actions.cancel = (id) =>
  modal(
    t('Cancel booking?|إلغاء الحجز؟'),
    `${details(find('bookings', id))}${btn('cancelNow ' + id, t('Yes, cancel|نعم، إلغاء'), 'danger')}`,
  )
actions.cancelNow = (id) => {
  const b = find('bookings', id)
  if (canChange(b) && b.user === customer().id) {
    if (!hosted) b.status = 2
    commit('Booking cancelled|تم إلغاء الحجز', { op: 'cancel', id })
  } else {
    actions.close()
    notice('Cancellation period ended|انتهت مهلة الإلغاء')
  }
}
const rewards = [
  ['Free beard trim|تشذيب لحية مجاني', 100],
  ['Free haircut|قص شعر مجاني', 250],
]
actions.redeem = (i) => {
  const user = customer(),
    cost = rewards[i][1]
  if (balance(user) >= cost) {
    if (!hosted) user.rewards.push({ date: day(), cost, i })
    commit(
      hosted
        ? 'Reward redeemed. Your code is ready.|تم الاستبدال. كود الخصم جاهز'
        : 'Reward redeemed|تم استبدال المكافأة',
      { op: 'reward', id: +i, r: { revision: user.rewards.length } },
    )
  }
}
function profile(person) {
  return `<form class="panel stack" id="profile">${photoField(person)}${field('Full name|الاسم الكامل', 'name', person.name)}${field('Email|البريد الإلكتروني', 'email', person.email, 'email', person.googleLinked ? 'required readonly' : 'required')}${phone(person.phone)}${submit()}</form>${person.googleLinked ? '<p>' + t('Google connected|تم ربط جوجل') + '</p>' : providers.google ? googleBox('linkGoogle') : ''}`
}
const phone = (value) =>
  field(
    'Phone number|رقم الهاتف',
    'phone',
    value,
    'tel',
    'required minlength="7" pattern="[+0-9 ]{7,20}"',
  )
forms.profile = async (v) => {
  const person = route[0] === 'owner' ? owner() : customer()
  if (db.users.some((u) => u !== person && u.email.toLowerCase() === v.email.toLowerCase()))
    return error('Email already used|البريد مستخدم بالفعل')
  const image = await applyPhoto(person)
  if (!hosted) Object.assign(person, v)
  await commit(undefined, { op: 'profile', r: v, image })
}
actions.moreHistory = async () => {
  const cursor = db.historyNext,
    user = activeUserId,
    rows = db.bookings
  if (!cursor) return
  try {
    const response = await requestStudio({ op: 'historyPage', r: { cursor } })
    const page = await response.json()
    if (activeUserId !== user || db.bookings !== rows || db.historyNext !== cursor) return
    if (!response.ok) return error(messages[page.code] || messages.server)
    const seen = new Set(rows.map((b) => b.id))
    rows.push(...page.bookings.filter((b) => !seen.has(b.id)))
    db.historyNext = page.next
    render(false)
  } catch {
    error(messages.server)
  }
}
function customerPage(key = 'overview') {
  const c = customer(),
    list = db.bookings.filter((b) => b.user === c.id).sort(byTime)
  const upcoming = list.filter((b) => !b.status && timestamp(b.date, b.time + b.duration) > Date.now()),
    futureIds = new Set(upcoming.map((b) => b.id)),
    past = list.filter((b) => !futureIds.has(b.id)).reverse()
  let content
  switch (key) {
    case 'upcoming':
      content = bookingList(upcoming)
      break
    case 'history':
      content =
        bookingList(past) +
        (hosted && db.historyNext
          ? btn('moreHistory', t('Show older bookings|عرض الحجوزات الأقدم'))
          : '')
      break
    case 'favorites':
      content = cards(active('shops').filter((s) => c.favorites.includes(s.id)))
      break
    case 'profile':
      content = profile(c)
      break
    case 'loyalty':
      content =
        stats([['Points balance|رصيد النقاط', balance(c)]]) +
        codeWallet(c) +
        `<p>${t('Earn 50 points per completed visit.|احصل على 50 نقطة لكل زيارة مكتملة.')}</p><h2>${t('Available rewards|المكافآت المتاحة')}</h2>
        ${rewards.map(([name, cost], i) => `<div class="row panel">${t(name)}${btn('redeem ' + i, t('Redeem|استبدال') + ' · ' + cost, '', balance(c) < cost || c.codes?.some((l) => l.catalog === i && l.state === 'available') ? 'disabled' : '')}</div>`).join('')}
        ${transactionList(c)}
        <h2>${t('Redeemed rewards|المكافآت المستبدلة')}</h2>${c.rewards.map((r) => `<p>${pretty(r.date)} · ${t(rewards[r.i][0])} (−${r.cost})</p>`).join('') || empty()}
        <h2>${t('Completed visits|الزيارات المكتملة')}</h2>${
          list
            .filter((b) => b.status === 1)
            .reverse()
            .map((b) => `<p>${pretty(b.date)} · ${esc(t(b.title))} (+50)</p>`)
            .join('') || empty()
        }`
      break
    default:
      content =
        stats([
          ['Upcoming|القادمة', upcoming.length],
          ['Points|النقاط', balance(c)],
          ['Completed|مكتملة', list.filter((b) => b.status === 1).length],
        ]) +
        `<h2>${t('Next appointment|الموعد القادم')}</h2>` +
        bookingList(upcoming.slice(0, 1)) +
        link('explore', t('Explore shops|اكتشف الصالونات'), 'gold')
  }
  if (key === 'overview' && pendingBooking)
    content =
      `<div class="panel row resume">${t('Your appointment is not confirmed yet.|لم يتم تأكيد موعدك بعد.')}${link(esc(pendingBooking), t('Resume booking|متابعة الحجز'), 'gold')}</div>` +
      content
  return dashboard('customer', customerTabs, key, content)
}
const authRole = (key) => (key === 'owner' ? 'business_owner' : key === 'customer' ? 'customer' : null)
const accountOptions = [
  [
    'customer',
    'user',
    'Customer|عميل',
    'Login to your account to manage bookings, view loyalty points, and explore barbershops.|سجّل الدخول لإدارة حجوزاتك ومتابعة نقاط الولاء واكتشاف صالونات الحلاقة.',
    'Find barbershops, explore services, and book appointments.|اكتشف صالونات الحلاقة، وتصفّح الخدمات، واحجز مواعيدك.',
  ],
  [
    'business_owner',
    'store',
    'Business Owner|صاحب عمل',
    'Login to manage your shops, branches, barbers, services, and appointments.|سجّل الدخول لإدارة صالوناتك وفروعك والحلاقين والخدمات والمواعيد.',
    'Manage your barbershop, branches, services, barbers, and bookings.|أدر صالونك وفروعك وخدماتك والحلاقين والحجوزات.',
  ],
]
actions.choose = (role) =>
  go(route[0] + (role ? '/' + (role === 'business_owner' ? 'owner' : 'customer') : ''))
function recoveryRoles() {
  return (
    '<section class="page narrow stack"><h1>' +
    t('Forgot Password?|نسيت كلمة المرور؟') +
    '</h1>' +
    link('forgot/customer', t('Customer|عميل'), 'gold') +
    link('forgot/owner', t('Business Owner|صاحب عمل'), 'button') +
    '</section>'
  )
}
function forgotPassword(key) {
  return `<section class="page narrow stack">${link('login/' + key, icon('arrow-left') + t('Back to login|العودة لتسجيل الدخول'), 'plain')}
 <h1>${t('Forgot Password?|نسيت كلمة المرور؟')}</h1>
 ${providers.reset ? `<form id="forgot" class="stack">${field('Email|البريد الإلكتروني', 'email', '', 'email')}${submit('Send reset link|إرسال رابط الاستعادة')}</form>` : `<p>${hosted ? t('Password reset email is unavailable. Return to login to retry.|استعادة كلمة المرور بالبريد غير متاحة. ارجع لتسجيل الدخول للمحاولة مجدداً.') : t('This local demo can’t send password reset emails. Return to login to retry or use the demo account.|لا يمكن لهذه النسخة المحلية إرسال رسائل إعادة تعيين كلمة المرور. ارجع لتسجيل الدخول للمحاولة مجددًا أو استخدم الحساب التجريبي.')}</p>`}</section>`
}
function auth(register, key) {
  const role = authRole(key)
  const title = t(register ? 'Create Account|إنشاء حساب' : 'Log in|تسجيل الدخول')
  if (!role)
    return `<section class="wrap role-picker page">
 <div class="eyebrow">${title}</div><h1>${t('Choose your account type|اختر نوع حسابك')}</h1>
 <div class="role-grid">${accountOptions.map(([id, i, name, loginDescription, description]) => btn('choose ' + id, `<span class="role-icon">${icon(i, 32)}</span><strong>${t(name)}</strong><span>${t(register ? description : loginDescription)}</span>${icon('arrow-right', 24)}`, 'role-card')).join('')}</div>${pendingBooking ? btn('abandon', t('Cancel booking process|إلغاء عملية الحجز'), 'plain') : ''}</section>`
  const [, i, name] = accountOptions.find(([id]) => id === role)
  const ownerForm = role === 'business_owner'
  return `<section class="page narrow">
 ${btn('choose', icon('arrow-left') + t('Back|رجوع'), 'plain')}
 <h1>${register ? title : t(ownerForm ? 'Business Owner Login|تسجيل دخول صاحب العمل' : 'Customer Login|تسجيل دخول العميل')}</h1>
 <div class="selected-role">${icon(i, 24)}${t(name)}${icon('circle-check')}</div>
 <form class="stack" id="auth">
 ${pendingBooking && !ownerForm ? `<p>${t('Sign in as a customer to finish booking.|سجّل الدخول كعميل لإتمام الحجز.')}</p>${btn('abandon', t('Cancel booking process|إلغاء عملية الحجز'), 'plain')}` : ''}
 <small>${hosted ? t('You stay signed in on this device. Log out on shared devices.|ستبقى مسجلاً على هذا الجهاز. سجّل الخروج عند استخدام جهاز مشترك.') : t('Local demo only. Use sample details and a test password.|تجربة محلية فقط. استخدم بيانات وكلمة مرور تجريبية.')}</small>
 ${register ? field('Full Name|الاسم الكامل', 'name') + phone() : ''}
 ${field('Email|البريد الإلكتروني', 'email', '', 'email', 'required autocomplete="email"')}
 ${field('Password|كلمة المرور', 'password', '', 'password', `required minlength="6" autocomplete="${register ? 'new' : 'current'}-password"`)}
 ${register ? field('Confirm Password|تأكيد كلمة المرور', 'confirmPassword', '', 'password', 'required minlength="6" autocomplete="new-password"') : ''}
 ${register ? passwordHelp() : ''}
 ${register && ownerForm ? field('Business Name|اسم النشاط التجاري', 'businessName') : ''}
 ${register ? '' : link('forgot/' + key, t('Forgot Password?|نسيت كلمة المرور؟'), 'plain')}
 ${register ? submit(title).replace('<button', '<button disabled') : submit(title)}
 ${providers.google ? googleBox(register ? 'register' : 'login') : '<small>' + t('Google sign-in is unavailable.|تسجيل الدخول بجوجل غير متاح.') + '</small>'}
 ${link((register ? 'login/' : 'register/') + key, t(register ? 'Already registered? Log in|لديك حساب؟ سجّل الدخول' : ownerForm ? 'Business Owner Registration|تسجيل صاحب عمل' : 'Customer Registration|تسجيل عميل'), 'plain')}
 ${register || hosted ? '' : btn('demo ' + role, t('Try demo account|تجربة حساب تجريبي'))}</form></section>`
}
function enterAccount(person) {
  activeUserId = person.id
  if (!hosted) sessionStorage.setItem('studio-demo-user', person.id)
  const next = dashboardView(sessionStorage.getItem('studio-next') || '')
  sessionStorage.removeItem('studio-next')
  const intended = next && next.split('/')[0] === landing().split('/')[0] ? next : landing()
  if (customer() && sessionStorage.pendingGift) return go('reward')
  go(customer() && pendingBooking ? pendingBooking : intended)
}
actions.demo = (role) => {
  if (hosted || session() || route[0] !== 'login' || authRole(route[1]) !== role) return
  enterAccount(find('users', role === 'customer' ? 'guest' : 'demo'))
}
actions.logout = async () => {
  if (hosted) {
    if (saving) return
    if (!(await syncStudio({ op: 'logout' }))) return
    setPictureUser(null)
    $('dialog').replaceChildren()
    $('header').replaceChildren()
    $('main').innerHTML = empty('Signing out…|جار تسجيل الخروج…')
  }
  if (!hosted) sessionStorage.removeItem('studio-demo-user')
  query = {}

  activeUserId = null
  for (const key in filters) filters[key] = ''
  $('#notice').textContent = ''
  go('home')
}
forms.auth = async (v) => {
  const [mode, keyName] = route
  const role = authRole(keyName)
  if (!role || session()) return
  const form = $('#auth')
  if (mode === 'register') {
    if (!/^\+?\d{7,15}$/.test(v.phone.replaceAll(' ', '')))
      return error('Enter a valid phone number.|أدخل رقم هاتف صحيحاً.')
    if (!checks(v.password).every(Boolean)) return error(messages.weak)
    if (v.password !== v.confirmPassword) {
      form.elements.confirmPassword.focus()
      return error('Passwords do not match.|كلمتا المرور غير متطابقتين.')
    }
  }
  if (hosted) {
    if (await syncStudio({ op: mode, r: { ...v, role, confirmPassword: undefined } }))
      enterAccount(session())
    return
  }
  const email = v.email.toLowerCase()
  let person = db.users.find((u) => u.email.toLowerCase() === email)
  const id = person?.id || uid()
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(v.password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: new TextEncoder().encode(id), iterations: 600000, hash: 'SHA-256' },
    key,
    256,
  )
  const verifier = btoa(String.fromCharCode(...new Uint8Array(bits)))
  if (!form.isConnected || session()) return
  if (mode === 'register') {
    if (person) return error('Email already used|البريد مستخدم بالفعل')
    person = {
      id,
      role,
      email,
      name: v.name,
      phone: v.phone,
      ...(role === 'business_owner' ? { businessName: v.businessName } : {}),
      verifier,
      favorites: [],
      rewards: [],
    }
    db.users.push(person)
  } else if (person?.verifier !== verifier)
    return error('Check your role, email and password.|تحقق من نوع الحساب والبريد وكلمة المرور.')
  else if (person.role !== role)
    return error(
      'Your account does not match the selected account type. Please choose the correct login option.|حسابك لا يتطابق مع نوع الحساب المحدد. يرجى اختيار خيار تسجيل الدخول الصحيح.',
    )
  save()
  enterAccount(person)
}
