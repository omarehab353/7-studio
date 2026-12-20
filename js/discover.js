let query = { q: '', area: '', date: '' },
  slide = 0
const shopBranches = (id) => active('branches').filter((b) => b.shop === id)
const shopServices = (id) => active('services').filter((s) => s.shop === id)
const team = (id) => active('barbers').filter((b) => b.branch === id)
const rating = (s) =>
  s.count
    ? `<span class="rating">${icon('star', 15)} ${s.rating.toFixed(1)} <small>(${s.count})</small></span>`
    : t('New|جديد')
function searchBar(home = false) {
  const v = home ? {} : query
  const any = t('Any date|أي تاريخ')
  return `<form id="search" class="search">
    <label>${icon('search', 22)}<input aria-label="${t('Search shops and services|ابحث عن صالون أو خدمة')}" name="q" placeholder="${t('Shop or service|صالون أو خدمة')}" value="${esc(v.q)}"></label>
    <label>${icon('map-pin', 22)}<input name="area" aria-label="${t(manualLabel)}" placeholder="${t('City or area|مدينة أو منطقة')}" list="areas" value="${esc(v.area)}"><datalist id="areas">${[t('Cairo|القاهرة'), t('Dubai|دبي'), ...new Set(active('branches').map((b) => t(b.name)))].map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist></label>
    <label class="date">${icon('calendar-days', 21)}<span>${v.date ? pretty(v.date) : any}</span><input type="date" aria-label="${any}" min="${day()}" value="${v.date || ''}" name="date">${icon('chevron-down', 16)}</label>
    ${submit('Search|بحث')}</form>`
}
changes.date = (e) => {
  if (e.closest('.date'))
    e.previousElementSibling.textContent = e.value ? pretty(e.value) : t('Any date|أي تاريخ')
}
forms.search = (v) => {
  query = !v.area && route[0] === 'explore' && query.distances ? { ...query, ...v } : v
  go('explore')
}
actions.popular = (k) => {
  query = { q: t(categories[k]) }
  go('explore')
}
actions.clear = () => {
  query = {}
  go('explore')
}
actions.slide = (d) => {
  slide = (slide + Number(d) + 3) % 3
  $('.hero').dataset.slide = slide
  $('.counter').textContent = '0' + (slide + 1)
}
actions.favorite = (id, el) => {
  if (!customer()) return
  const c = customer(),
    has = c.favorites.includes(id)
  if (hosted) return commit(has ? 'Removed|تمت الإزالة' : 'Saved|تم الحفظ', { op: 'favorite', id })
  c.favorites = has ? c.favorites.filter((x) => x !== id) : [...c.favorites, id]
  save()
  document
    .querySelectorAll('[data-do="favorite ' + id + '"]')
    .forEach((button) => button.setAttribute('aria-pressed', String(!has)))
  if (route[0] === 'customer') render(false)
  notice(
    has ? 'Removed from favorites|تمت الإزالة من المفضلة' : 'Saved to favorites|تم الحفظ في المفضلة',
  )
}
function cards(list, results = false) {
  if (!list.length) return empty('No shops found|لا توجد صالونات')
  return `<div class="cards">${list
    .map((entry) => {
      const { shop: s, branch, km } = results ? entry : { shop: entry }
      const branches = branch ? [branch] : shopBranches(s.id)
      return `<article class="card">
      ${link(
        'shop/' + s.id + (branch ? '/' + branch.id : ''),
        `<img src="assets/${s.photo}.jpg" alt="" loading="lazy"><div class="info">
        <div class="row"><h3 class="identity">${avatar(s, true)}${label(s)}</h3>${rating(s)}</div>
        <p>${icon('map-pin', 16)} ${branches.length ? label(branches[0]) : t('Dubai|دبي')} ${branches.length > 1 ? ' +' + (branches.length - 1) : ''}</p>
        ${branch?.address ? `<small>${esc(t(branch.address))}</small>` : ''}
        ${km != null ? `<strong class="distance">${distanceText(km)}</strong>` : ''}
        </div>`,
      )}
      ${customer() ? btn('favorite ' + s.id, icon('heart', 19), 'heart round', `aria-label="${t('Favorite|المفضلة')} ${label(s)}" aria-pressed="${customer().favorites.includes(s.id)}"`) : ''}
    </article>`
    })
    .join('')}</div>`
}
function home() {
  return `<section class="hero" data-slide="${slide}"><div class="photo"></div><div class="wrap">
    <div class="eyebrow">${t('Premium barber booking|حجوزات صالونات الحلاقة الفاخرة')}</div>
    <h1>${t('Your next cut,|قصّتك القادمة،')}<br><em>${t('perfectly timed.|في الوقت المثالي.')}</em></h1>
    <p>${t('Discover top-rated barbershops and book your appointment in seconds.|اكتشف أفضل صالونات الحلاقة واحجز موعدك في ثوانٍ.')}</p>
    ${searchBar(true)}
    <div class="discover-actions">${nearbyButton()}<div class="popular">${t('Popular|الأكثر طلباً')}${[0, 1, 4, 3].map((i) => btn('popular ' + i, t(categories[i]))).join('')}</div></div>
    <div class="slides"><span class="counter">0${slide + 1}</span><i></i>03 ${tool('slide -1', 'chevron-left', 'Previous image|الصورة السابقة')}${tool('slide 1', 'chevron-right', 'Next image|الصورة التالية')}</div>
  </div></section>
  <section class="wrap featured"><div class="row"><h2>${t('Featured barbershops|صالونات مميزة')}</h2>${btn('clear', t('View all|عرض الكل') + icon('arrow-right', 18), 'plain')}</div>${cards(active('shops').slice(0, 4))}</section>`
}
function explore() {
  const q = query.q?.trim().toLowerCase() || ''
  const nearby = !!query.distances
  const list = []
  for (const shop of active('shops')) {
    const services = shopServices(shop.id).filter(
      (v) => v.name.toLowerCase().includes(q) || shop.name.toLowerCase().includes(q),
    )
    if (!services.length && !shop.name.toLowerCase().includes(q)) continue
    if (!nearby && !query.area && !query.date) {
      list.push({ shop })
      continue
    }
    for (const branch of shopBranches(shop.id)) {
      if (!matchesArea(branch, query.area)) continue
      const km = query.distances?.get(branch.id)
      if (nearby && (km == null || km > query.radius)) continue
      if (
        query.date &&
        !team(branch.id).some((p) => services.some((v) => slots(p, v, query.date).length))
      )
        continue
      list.push({ shop, branch, km })
    }
  }
  if (nearby) list.sort((a, b) => a.km - b.km)
  return `<section class="wrap page"><div class="row explore-heading"><h1>${t('Explore barbershops|اكتشف الصالونات')}</h1>${nearbyButton()}</div>${searchBar()}
  <div class="row result-line">${nearby ? radiusControl() : ''}<p role="status">${list.length} ${t(nearby ? 'branches · nearest first|فروع · الأقرب أولاً' : 'results|نتائج')}</p>${btn('clear', t('Clear filters|مسح الفلاتر'), 'plain')}</div>
  ${nearby && !list.length ? empty('No matching branches nearby. Increase the distance or search by city or area.|لا توجد فروع قريبة مطابقة. زوّد المسافة أو ابحث بالمدينة أو المنطقة.') : cards(list, true)}</section>`
}
const price = (v) =>
  `<span>${label(v)}<small>${v.duration} ${t('min|دقيقة')}</small></span><b>${money(v.price)}</b>`
function shopPage(id, prices = false, selected) {
  let slug
  try {
    slug = decodeURIComponent(id)
  } catch {
    slug = ''
  }
  const s = active('shops').find((s) => s.id === id || s.slug === slug || s.aliases?.includes(slug))
  if (!s && hosted && !prices) {
    const archive = loadRepository()
    migrateLocalDirectory(archive.shops)
    if (archive.shops.some((x) => x.id === id || x.slug === slug || x.aliases?.includes(slug))) {
      location.replace(
        '/shop/' +
          encodeURIComponent(slug) +
          (selected ? '/' + encodeURIComponent(selected) : '') +
          '?local',
      )
      return empty('Opening local archive…|جار فتح الأرشيف المحلي…')
    }
  }
  if (!s) return empty('Shop unavailable in this browser|الصالون غير متاح في هذا المتصفح')
  if (
    !prices &&
    $('meta[name="studio-server"]') &&
    (!selected || shopBranches(s.id).some((b) => b.id === selected))
  )
    history.replaceState(null, '', publicUrl(s, selected ? find('branches', selected) : null))
  id = s.id
  const branches = shopBranches(id)
  const chosen = branches.find((b) => b.id === selected)
  if (selected && !chosen) return empty('Branch unavailable|الفرع غير متاح')
  const suffix = chosen ? '/' + chosen.id : ''
  const menu =
    shopServices(id)
      .map((v) =>
        owner()
          ? '<div class="row panel">' + price(v) + '</div>'
          : link('book/' + id + (chosen ? suffix + '/' : '?service=') + v.id, price(v), 'row panel'),
      )
      .join('') || empty()
  if (chosen) branches.sort((a, b) => Number(b === chosen) - Number(a === chosen))
  return `<section class="wrap page"><div class="banner" style="background-image:linear-gradient(90deg,#080808df,#08080880),url(assets/${s.photo}.jpg)">
    ${avatar(s, true)}${rating(s)}<h1>${label(s)}</h1>${s.description ? '<p>' + esc(s.description) + '</p>' : ''}<p>${chosen ? label(chosen) : branches.map(label).join(' · ')}</p>
    ${branches.length && !owner() ? link('book/' + id + suffix, t('Book Appointment|احجز موعدًا'), 'gold') : ''}</div>
    <div class="tabs">${link('shop/' + id + suffix, t('Branches|الفروع'), prices ? '' : 'active')}${link('services/' + id + suffix, t('Services & prices|الخدمات والأسعار'), prices ? 'active' : '')}</div>
    <div class="stack">${
      prices
        ? menu
        : branches
            .map((b) =>
              owner()
                ? '<div class="panel">' +
                  label(b) +
                  '<small>' +
                  esc(t(b.address || '')) +
                  '</small><small>' +
                  team(b.id)
                    .map((p) => avatar(p) + label(p))
                    .join(' · ') +
                  '</small></div>'
                : link(
                    'book/' + id + '/' + b.id,
                    `<span>${label(b)}${b.address ? `<small>${esc(t(b.address))}</small>` : ''}<small>${team(
                      b.id,
                    )
                      .map((p) => avatar(p) + label(p))
                      .join(' · ')}</small></span>${icon('chevron-right')}`,
                    'row panel',
                  ),
            )
            .join('') || empty()
    }</div>
    ${
      prices
        ? ''
        : '<h2 class="service-title">' +
          t('Services & prices|الخدمات والأسعار') +
          '</h2><div class="stack">' +
          menu +
          '</div>'
    }
    <p>${policy(s)}</p></section>`
}
const policy = (s) =>
  t(
    'Changes and cancellations allowed until ' +
      s.policy +
      ' hours before your appointment.|يمكن التعديل والإلغاء قبل الموعد بـ ' +
      s.policy +
      ' ساعة.',
  )
function booking([, id, bid, vid, pid, date, time], params) {
  const shop = find('shops', id),
    branches = shopBranches(id),
    old = find('bookings', params.get('edit'))
  if (
    !shop ||
    shop.removed ||
    (params.has('edit') && (!old || !canChange(old) || old.user !== customer()?.id || old.shop !== id))
  )
    return empty('Booking unavailable|الحجز غير متاح')
  if (old) {
    bid = old.branch
    vid = old.service
    pid = old.barber
    date ||= old.date
  }
  const suffix = params.size ? '?' + esc(params.toString()) : ''
  const base = 'book/' + id,
    preferred = shopServices(id).find((s) => s.id === params.get('service'))?.id
  const b = branches.find((b) => b.id === bid) || (branches.length === 1 ? branches[0] : null)
  let v = b && shopServices(id).find((v) => v.id === (vid || (!bid && preferred)))
  const staff = b && v ? team(b.id).filter((p) => p.services.includes(v.id)) : []
  const p = staff.find((p) => p.id === pid)
  if (old && !p)
    return empty('The service or barber is no longer available.|الخدمة أو الحلاق لم يعد متاحاً.')
  if (old) v = { ...v, duration: old.duration, price: old.price, name: old.title }
  let title,
    body,
    back = 'shop/' + id,
    step = 1
  const path = base + '/' + b?.id,
    staffPath = path + '/' + v?.id,
    datePath = staffPath + '/' + p?.id
  if (!b) {
    title = 'Choose a branch|اختر الفرع'
    body = branches
      .map((x) =>
        link(
          base + '/' + x.id + (preferred ? '/' + preferred : '') + suffix,
          label(x) + icon('chevron-right'),
          'panel row',
        ),
      )
      .join('')
  } else if (!v) {
    step = 2
    title = 'Choose a service|اختر الخدمة'
    if (branches.length > 1) back = base + suffix
    body = shopServices(id)
      .map((x) => link(path + '/' + x.id + suffix, price(x), 'panel row'))
      .join('')
  } else if (!p) {
    step = 3
    title = 'Choose a barber|اختر الحلاق'
    back = path + suffix
    body = staff
      .map((x) =>
        link(
          staffPath + '/' + x.id + '/' + (query.date >= day() ? query.date : day()) + suffix,
          avatar(x) + label(x) + icon('chevron-right'),
          'panel row',
        ),
      )
      .join('')
  } else {
    step = 4
    back = old ? 'customer/upcoming' : staffPath + suffix
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) date = day()
    const available = slots(p, v, date, old?.id).filter(
      (m) => !old || old.date !== date || old.time !== m,
    )
    title = 'Choose a date & time|اختر التاريخ والوقت'
    body =
      field(
        'Date · Dubai time|التاريخ بتوقيت دبي',
        'slotDate',
        date,
        'date',
        `min="${day()}" data-path="${datePath}"`,
      ) +
      `<div class="slots">${available.map((m) => link(datePath + '/' + date + '/' + m + suffix, clock(m), 'button')).join('') || empty('No appointments available|لا توجد مواعيد متاحة')}</div>`
    if (time && !available.includes(+time))
      body =
        empty(
          'That appointment is no longer available. Choose another time.|هذا الموعد لم يعد متاحًا. اختر وقتًا آخر.',
        ) + body
    if (time && available.includes(+time)) {
      step = 5
      title = 'Review appointment|راجع الموعد'
      back = datePath + '/' + date + suffix
      body = `<div class="panel"><h3>${old ? t('New time|الموعد الجديد') + ' · ' : ''}${pretty(date)} · ${clock(+time)}</h3><p>${customer() ? avatar(customer()) + label(customer()) + ' · ' : ''}${v.duration} ${t('min|دقيقة')}</p><b>${money(v.price)}</b><p>${policy(shop)}</p></div>${btn('confirm', t(old ? 'Confirm reschedule|تأكيد تغيير الموعد' : customer() ? 'Confirm booking|تأكيد الحجز' : 'Log in to confirm booking|سجّل الدخول لتأكيد الحجز'), 'gold')}`
      actions.confirm = async () => {
        if (!customer()) {
          if (owner()) return go(landing())
          setPending(datePath + '/' + date + '/' + time)
          return go('login')
        }
        if (old && old.user !== customer().id) return go(landing())
        const latestBarber = find('barbers', p.id),
          latestService = find('services', v.id)
        if (
          latestBarber !== p ||
          (!old && latestService !== v) ||
          !slots(p, v, date, old?.id).includes(+time) ||
          (old && !canChange(old))
        )
          return render(false)
        const item = appointment(customer().id, p, v, date, +time)
        if (hosted) {
          if (
            !(await syncStudio({
              op: 'book',
              id: old?.id,
              r: { ...item, previous: old?.date + '/' + old?.time },
            }))
          )
            return
        } else {
          if (old) {
            ;(old.history ??= []).push({ date: old.date, time: old.time, changedAt: Date.now() })
            Object.assign(old, { date, time: +time })
          } else db.bookings.push(item)
          save()
        }
        setPending('')
        go('customer/upcoming')
        notice(old ? 'Appointment rescheduled|تم تغيير الموعد' : 'Booking confirmed|تم تأكيد الحجز')
      }
    }
  }
  return `<section class="page narrow stack">${link(back, icon('arrow-left') + t('Back|رجوع'), 'plain')}<div class="eyebrow">${step} / 5</div><h1>${t(title)}</h1><div class="identity">${avatar(shop, true)}${[shop, b, v].filter(Boolean).map(label).join(' · ')}</div>${p ? '<div class="identity">' + avatar(p) + label(p) + '</div>' : ''}${old ? '<b>' + t('Original appointment|الموعد الأصلي') + ' · ' + pretty(old.date) + ' · ' + clock(old.time) + '</b>' : ''}${body || empty('No appointments available|لا توجد مواعيد متاحة')}${pendingBooking ? btn('abandon', t('Cancel booking process|إلغاء عملية الحجز'), 'plain') : ''}</section>`
}
changes.slotDate = (e) => {
  if (e.value >= day())
    go(
      e.dataset.path +
        '/' +
        e.value +
        location.hash
          .split('?')
          .slice(1)
          .map((s) => '?' + s)
          .join(''),
    )
  else render(false)
}
