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
  return `<div class="wrap dashboard"><aside><h3>${label(person)}</h3>
    ${person.businessName ? '<small>' + esc(person.businessName) + '</small>' : ''}
    <nav>${tabs.map(([id, i, l]) => link(role + '/' + id, icon(i, 18) + t(l), key === id ? 'active' : '')).join('')}</nav></aside>
    <section><div class="row heading"><h1>${t(tabs.find((x) => x[0] === key)?.[2] || tabs[0][2])}</h1>${filter}</div>${content}</section></div>`
}
const stats = (list) =>
  `<div class="stats">${list.map(([l, n]) => `<div class="panel"><small>${t(l)}</small><strong>${n}</strong></div>`).join('')}</div>`
const byTime = (a, b) => a.date.localeCompare(b.date) || a.time - b.time
function bookingList(list, business = false) {
  return `<div class="stack">${
    list
      .map((b) => {
        const shop = find('shops', b.shop),
          edit = canChange(b)
        return `<article class="panel">
      <div class="row"><h3>${esc(t(b.title))} · ${money(b.price)}</h3><span class="status s${b.status}">${t(statuses[b.status])}</span></div>
      <p>${pretty(b.date)} · ${clock(b.time)} – ${clock(b.time + b.duration)}</p>
      <p>${[label(shop), label(find('branches', b.branch)), label(find('barbers', b.barber))].join(' · ')}</p>
      ${
        business
          ? `<div class="row"><b>${label(find('users', b.user))}</b>${b.status === 0 ? btn('status ' + b.id, t('Update status|تحديث الحالة')) : ''}</div>`
          : b.status === 0
            ? `<small>${policy(shop)}</small>${edit ? `<div class="actions">${link('book/' + b.shop + '?edit=' + b.id, t('Modify|تعديل'), 'button')}${btn('cancel ' + b.id, t('Cancel booking|إلغاء الحجز'), 'danger')}</div>` : ''}`
            : link('book/' + b.shop, t('Book again|احجز مجدداً'), 'plain')
      }
    </article>`
      })
      .join('') || empty()
  }</div>`
}
actions.cancel = (id) =>
  modal(
    t('Cancel booking?|إلغاء الحجز؟'),
    `<p>${pretty(find('bookings', id).date)}</p>${btn('cancelNow ' + id, t('Yes, cancel|نعم، إلغاء'), 'danger')}`,
  )
actions.cancelNow = (id) => {
  const b = find('bookings', id)
  if (canChange(b) && b.user === customer().id) {
    b.status = 2
    commit('Booking cancelled|تم إلغاء الحجز')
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
    user.rewards.push({ date: day(), cost, i })
    commit('Reward redeemed|تم استبدال المكافأة')
  }
}
function profile(person) {
  return `<form class="panel stack" id="profile">${field('Full name|الاسم الكامل', 'name', person.name)}${field('Email|البريد الإلكتروني', 'email', person.email, 'email')}${phone(person.phone)}${submit()}</form>`
}
const phone = (value) =>
  field(
    'Phone number|رقم الهاتف',
    'phone',
    value,
    'tel',
    'required minlength="7" pattern="[+0-9 ]{7,20}"',
  )
forms.profile = (v) => {
  const person = route[0] === 'owner' ? owner() : customer()
  if (db.users.some((u) => u !== person && u.email.toLowerCase() === v.email.toLowerCase()))
    return error('Email already used|البريد مستخدم بالفعل')
  Object.assign(person, v)
  commit()
}
function customerPage(key = 'overview') {
  const c = customer(),
    list = db.bookings.filter((b) => b.user === c.id).sort(byTime)
  const upcoming = list.filter((b) => !b.status && timestamp(b.date, b.time + b.duration) > Date.now()),
    past = list.filter((b) => !upcoming.includes(b)).reverse()
  let content
  switch (key) {
    case 'upcoming':
      content = bookingList(upcoming)
      break
    case 'history':
      content = bookingList(past)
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
        `<p>${t('Earn 50 points per completed visit.|احصل على 50 نقطة لكل زيارة مكتملة.')}</p><h2>${t('Available rewards|المكافآت المتاحة')}</h2>
        ${rewards.map(([name, cost], i) => `<div class="row panel">${t(name)}${btn('redeem ' + i, t('Redeem|استبدال') + ' · ' + cost, '', balance(c) < cost ? 'disabled' : '')}</div>`).join('')}
        <h2>${t('Redeemed rewards|المكافآت المستبدلة')}</h2>${c.rewards.map((r) => `<p>${pretty(r.date)} · ${t(rewards[r.i][0])} (−${r.cost})</p>`).join('') || empty()}
        <h2>${t('Points history|سجل النقاط')}</h2>${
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
function forgotPassword(key) {
  return `<section class="page narrow stack">${link('login/' + key, icon('arrow-left') + t('Back to login|العودة لتسجيل الدخول'), 'plain')}
 <h1>${t('Forgot Password?|نسيت كلمة المرور؟')}</h1>
 <p>${t('This local demo can’t send password reset emails. Return to login to retry or use the demo account.|لا يمكن لهذه النسخة المحلية إرسال رسائل إعادة تعيين كلمة المرور. ارجع لتسجيل الدخول للمحاولة مجددًا أو استخدم الحساب التجريبي.')}</p></section>`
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
 <small>${t('Local demo only. Use sample details and a test password.|تجربة محلية فقط. استخدم بيانات وكلمة مرور تجريبية.')}</small>
 ${register ? field('Full Name|الاسم الكامل', 'name') + phone() : ''}
 ${field('Email|البريد الإلكتروني', 'email', '', 'email', 'required autocomplete="email"')}
 ${field('Password|كلمة المرور', 'password', '', 'password', `required minlength="6" autocomplete="${register ? 'new' : 'current'}-password"`)}
 ${register ? field('Confirm Password|تأكيد كلمة المرور', 'confirmPassword', '', 'password', 'required minlength="6" autocomplete="new-password"') : ''}
 ${register && ownerForm ? field('Business Name|اسم النشاط التجاري', 'businessName') : ''}
 ${register ? '' : link('forgot/' + key, t('Forgot Password?|نسيت كلمة المرور؟'), 'plain')}
 ${submit(title)}
 <button type="button" disabled>${t(register ? 'Sign up with Google|إنشاء حساب باستخدام Google' : 'Continue with Google|المتابعة عبر Google')}</button>
 <small>${t('Requires future Google OAuth integration.|يتطلب تكامل Google OAuth لاحقاً.')}</small>
 ${link((register ? 'login/' : 'register/') + key, t(register ? 'Already registered? Log in|لديك حساب؟ سجّل الدخول' : ownerForm ? 'Business Owner Registration|تسجيل صاحب عمل' : 'Customer Registration|تسجيل عميل'), 'plain')}
 ${register ? '' : btn('demo ' + role, t('Try demo account|تجربة حساب تجريبي'))}</form></section>`
}
function enterAccount(person) {
  activeUserId = person.id
  go(customer() && pendingBooking ? pendingBooking : landing())
}
actions.demo = (role) => {
  if (session() || route[0] !== 'login' || authRole(route[1]) !== role) return
  enterAccount(find('users', role === 'customer' ? 'guest' : 'demo'))
}
actions.logout = () => {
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
    if (v.password.trim().length < 6)
      return error('Use at least six characters.|استخدم ستة أحرف على الأقل.')
    if (v.password !== v.confirmPassword) {
      form.elements.confirmPassword.focus()
      return error('Passwords do not match.|كلمتا المرور غير متطابقتين.')
    }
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
