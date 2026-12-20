const ownerTabs = [
  ['overview', 'layout-dashboard', 'Overview|نظرة عامة'],
  ['shops', 'store', 'Shops|الصالونات'],
  ['share', 'globe', 'Share Your Shop|شارك صالونك'],
  ['branches', 'map-pin', 'Branches|الفروع'],
  ['barbers', 'scissors', 'Barbers|الحلاقون'],
  ['services', 'tags', 'Services|الخدمات'],
  ['calendar', 'calendar-days', 'Booking calendar|تقويم الحجوزات'],
  ['hours', 'clock', 'Working hours|ساعات العمل'],
  ['customers', 'users', 'Customers|العملاء'],
  ['reports', 'chart-column', 'Revenue & reports|الإيرادات والتقارير'],
  ['settings', 'settings', 'Business settings|إعدادات العمل'],
]
const entityNames = {
  shops: 'Shop|صالون',
  branches: 'Branch|فرع',
  services: 'Service|خدمة',
  barbers: 'Barber|حلاق',
}
const filters = { branch: '', staff: '', dateFilter: '' }
const owned = () => active('shops').filter((s) => s.owner === owner().id)
const locations = () => active('branches').filter((b) => owned().some((s) => s.id === b.shop))
const locationPairs = () =>
  locations().map((b) => [b.id, label(find('shops', b.shop)) + ' · ' + label(b)])
for (const key in filters)
  changes[key] = (e) => {
    filters[key] = e.value
    if (key === 'branch') filters.staff = ''
    render(false)
  }
const revenue = (list) =>
  list.reduce((n, b) => n + (b.status === 1 && hasPrice(b.price) ? b.price : 0), 0)
function ownerPage(key = 'overview') {
  if (!locations().some((b) => b.id === filters.branch)) filters.branch = ''
  const branch = find('branches', filters.branch)
  const places = locations().filter((b) => !branch || branch === b)
  const staff = places.flatMap((b) => team(b.id))
  if (!staff.some((p) => p.id === filters.staff)) filters.staff = ''
  const list = db.bookings.filter((b) => places.some((l) => l.id === b.branch)).sort(byTime)
  const control = select(
    'Branch|الفرع',
    'branch',
    [['', t('All branches|كل الفروع')], ...locationPairs()],
    filters.branch,
  )
  let content = ''
  if (key === 'share') content = sharePage()
  else if (entityNames[key] || key === 'hours') {
    const rows = {
      shops: owned(),
      branches: places,
      barbers: staff,
      hours: staff,
      services: owned()
        .filter((s) => !branch || s.id === branch.shop)
        .flatMap((s) => shopServices(s.id)),
    }[key]
    const needShop = !owned().length && key !== 'shops',
      needBranch = !locations().length && ['barbers', 'hours'].includes(key)
    if (needShop || needBranch)
      content =
        link(
          'owner/' + (needShop ? 'shops' : 'branches'),
          t(needShop ? 'Create a shop first|أنشئ صالوناً أولاً' : 'Create a branch first|أنشئ فرعاً أولاً'),
          'gold',
        ) +
        (key === 'branches' && providers.maps
          ? btn('checkLocation', t('Preview a branch location|معاينة موقع فرع'))
          : '')
    else
      content = `<div class="stack">${key === 'hours' ? '' : btn('edit ' + key, icon('plus') + t('Add|إضافة') + ' ' + t(entityNames[key]), 'gold')}
      ${
        rows
          .map((r) => {
            const subtitle = r.branch
              ? [
                  label(find('branches', r.branch)),
                  ...r.services.map((id) => label(find('services', id))),
                ].join(' · ')
              : r.shop
                ? label(find('shops', r.shop)) +
                  (r.address ? ' · ' + esc(t(r.address)) : '') +
                  (r.duration ? ' · ' + money(r.price) + ' · ' + r.duration + ' ' + t('min|دقيقة') : '')
                : policy(r)
            return `<div class="panel row"><div><h3>${['shops', 'barbers', 'hours'].includes(key) ? avatar(r, key === 'shops') : ''}${label(r)}</h3><small>${subtitle}</small></div>
          <div class="actions">${
            key === 'hours'
              ? btn('hours ' + r.id, t('Edit availability|تعديل التوفر'))
              : tool('edit ' + key + ' ' + r.id, 'pencil', 'Edit|تعديل') +
                tool('remove ' + key + ' ' + r.id, 'trash-2', 'Remove|حذف', 'danger')
          }</div></div>`
          })
          .join('') || empty()
      }</div>`
  } else if (key === 'calendar') {
    const filtered = list.filter(
      (b) =>
        (!filters.staff || b.barber === filters.staff) &&
        (!filters.dateFilter || b.date === filters.dateFilter),
    )
    content =
      `<div class="actions filters">${field('Date|التاريخ', 'dateFilter', filters.dateFilter, 'date', '')}${select('Barber|الحلاق', 'staff', [['', t('All barbers|كل الحلاقين')], ...pairs(staff)], filters.staff)}${btn('resetFilters', t('Reset|إعادة ضبط'))}</div>` +
      bookingList(filtered, true)
  } else if (key === 'customers') {
    content =
      Array.from(new Set(list.map((b) => b.user)))
        .map((id) => {
          const u = find('users', id)
          return `<div class="panel row"><span>${avatar(u)}${label(u)}<small>${esc(u.email)}</small>${customerContact(u)}</span>${money(revenue(list.filter((b) => b.user === id)))}</div>`
        })
        .join('') || empty()
  } else if (key === 'settings') {
    content =
      profile(owner()) +
      `<h2>${t('Cancellation policies|سياسة الإلغاء')}</h2>` +
      owned()
        .map(
          (s) =>
            `<div class="panel row"><span>${label(s)}<small>${policy(s)}</small></span>${tool('edit shops ' + s.id, 'pencil', 'Edit|تعديل')}</div>`,
        )
        .join('')
  } else {
    content = stats([
      ['Total bookings|كل الحجوزات', list.length],
      ['Completed|مكتملة', list.filter((b) => b.status === 1).length],
      ['Revenue|الإيرادات', money(revenue(list))],
    ])
    if (key === 'reports') {
      content +=
        `<h2>${t('Revenue by branch|الإيرادات حسب الفرع')}</h2>` +
        places
          .map((b) => {
            const items = list.filter((x) => x.branch === b.id),
              sum = revenue(items)
            return `<div class="panel"><div class="row">${label(b)}<b>${money(sum)}</b></div><progress value="${sum}" max="${revenue(list) || 1}"></progress><small>${statuses.map((s, i) => t(s) + ' ' + items.filter((x) => x.status === i).length).join(' · ')}</small></div>`
          })
          .join('')
    } else
      content += owned().length
        ? `<h2>${t('Today|اليوم')} · ${pretty(day())}</h2>` +
          bookingList(
            list.filter((b) => b.date === day()),
            true,
          ) +
          link('owner/calendar', t('All bookings|كل الحجوزات'), 'plain')
        : link('owner/shops', t('Create your first shop|أنشئ صالونك الأول'), 'gold')
  }
  return dashboard(
    'owner',
    ownerTabs,
    key,
    content,
    ['shops', 'share', 'settings'].includes(key) ? '' : control,
  )
}
actions.resetFilters = () => {
  for (const k in filters) filters[k] = ''
  render(false)
}
actions.status = (id) => {
  const booking = find('bookings', id)
  if (!owner() || !booking) return
  modal(
    t('Update booking|تحديث الحجز'),
    `<div class="stack">${details(booking)}${appointmentCustomer(booking)}${statuses
      .slice(1)
      .map((s, i) => btn('setStatus ' + id + ' ' + (i + 1), t(s)))
      .join('')}</div>`,
  )
}
actions.setStatus = (id, value) => {
  const b = find('bookings', id)
  if (!owner() || !b || !owned().some((shop) => shop.id === b.shop)) return
  if (!hosted && !b.status) b.status = +value
  commit(undefined, { op: 'status', id, status: +value })
}
function assignments(branch, ids) {
  const list = shopServices(find('branches', branch).shop)
  return (
    list
      .map(
        (v) =>
          `<label class="check"><input type="checkbox" name="assigned" value="${v.id}" ${ids.includes(v.id) ? 'checked' : ''}>${label(v)}</label>`,
      )
      .join('') || empty('Create a service to enable appointments.|أضف خدمة لتفعيل الحجز.')
  )
}
changes.assignedBranch = (e) => ($('#assignments').innerHTML = assignments(e.value, []))
actions.edit = (table, id) => {
  const original = find(table, id)
  const r = structuredClone(original || {})
  const branch = r.branch || filters.branch || locations()[0]?.id
  const shop = r.shop || find('branches', branch)?.shop || owned()[0]?.id
  let fields = field(
    'Name|الاسم',
    'name',
    t(r.name || (table === 'shops' && !owned().length ? owner().businessName || '' : '')),
  )
  if (table === 'shops')
    fields += field(
      'Cancellation notice (hours)|مهلة الإلغاء بالساعات',
      'policy',
      r.policy ?? 2,
      'number',
      'required min="0" max="720"',
    )
  if (table === 'shops') {
    fields +=
      photoField(r, true) +
      field('Description|الوصف', 'description', r.description || '', 'text', 'maxlength="500"')
    if (id)
      fields +=
        field(
          'Public URL · /shop/|الرابط العام',
          'slugBase',
          r.slug.slice(0, -r.code.length - 1),
          'text',
          'required maxlength="60" dir="ltr"',
        ) +
        '<small dir="ltr">– ' +
        esc(r.code) +
        '</small>'
  }
  if (table === 'barbers') fields += photoField(r)
  if (table === 'services' || table === 'branches')
    fields += select('Shop|الصالون', 'shop', pairs(owned()), shop, id ? 'disabled' : 'required')
  if (table === 'branches') {
    fields +=
      field(
        'Address, area and city|العنوان والمنطقة والمدينة',
        'address',
        t(r.address || ''),
        'text',
        'maxlength="180" list="egyptCities"',
      ) +
      '<datalist id="egyptCities">' +
      egyptCities.map((city) => '<option value="' + esc(t(city)) + '"></option>').join('') +
      '</datalist>' +
      mapFields(r) +
      '<details><summary>' +
      t('Optional coordinates|إحداثيات اختيارية') +
      '</summary><div class="coords">' +
      field(
        'Latitude|خط العرض',
        'latitude',
        r.latitude ?? '',
        'number',
        'step="any" min="-90" max="90" dir="ltr"',
      ) +
      field(
        'Longitude|خط الطول',
        'longitude',
        r.longitude ?? '',
        'number',
        'step="any" min="-180" max="180" dir="ltr"',
      ) +
      '</div></details>'
  }
  if (table === 'services')
    fields +=
      field(
        'Price (EGP)|السعر (ج.م)',
        'price',
        r.price ?? '',
        'number',
        'required min="0" step="0.01"',
      ) +
      field(
        'Duration (minutes)|المدة بالدقائق',
        'duration',
        r.duration ?? 60,
        'number',
        'required min="5" max="720"',
      )
  if (table === 'barbers')
    fields +=
      select('Branch|الفرع', 'assignedBranch', locationPairs(), branch, id ? 'disabled' : 'required') +
      `<fieldset><legend>${t('Assigned services|الخدمات المسندة')}</legend><div id="assignments">${assignments(branch, r.services || [])}</div></fieldset>`
  modal(
    t(id ? 'Edit|تعديل' : 'Add|إضافة') + ' ' + t(entityNames[table]),
    `<form id="entity" class="stack">${fields}${submit()}</form>`,
  )
  if (table === 'branches') {
    const form = $('#entity')
    form.elements.mapsUrl.oninput = () => {
      $('#mapPreview').replaceChildren()
      form.elements.latitude.value = ''
      form.elements.longitude.value = ''
    }
    if (r.mapsUrl && validPoint(r)) previewPoint(r)
  }
  forms.entity = async (v, fd) => {
    const form = $('#entity')
    if (
      !owner() ||
      (v.shop && !owned().some((s) => s.id === v.shop)) ||
      (v.assignedBranch && !locations().some((b) => b.id === v.assignedBranch))
    )
      return
    if (table === 'branches' && v.mapsUrl) {
      try {
        const result =
          form.preview?.url === v.mapsUrl
            ? form.preview.result
            : v.mapsUrl === r.mapsUrl && validPoint(r)
              ? r
              : await resolveBranch(v.mapsUrl)
        if (!$('dialog').open || !form.isConnected || form.elements.mapsUrl.value.trim() !== v.mapsUrl)
          return
        v.latitude = result.latitude
        v.longitude = result.longitude
        if (result.address && result !== r && (!v.address || v.address === t(r.address || '')))
          v.address = result.address
      } catch (err) {
        if (form.isConnected) error(mapMessages[err.message] || mapMessages.invalid)
        return
      }
    }
    if (table === 'branches' && (v.latitude === '') !== (v.longitude === ''))
      return error('Enter both coordinates or leave both empty.|أدخل الإحداثيين أو اتركهما فارغين.')
    if (table === 'shops' && id && v.slugBase + '-' + r.code !== r.slug) {
      if (!renameSlug(db.shops, r, v.slugBase)) return error(messages.slug)
      if (
        !confirm(
          t(
            'Change public URL? The old link will still work.|تغيير الرابط العام؟ سيظل الرابط القديم متاحاً.',
          ),
        )
      ) {
        Object.assign(r, structuredClone(original))
        return
      }
    }
    const image = await applyPhoto(r)
    if (!id) {
      r.id = uid()
      if (table === 'shops') Object.assign(r, { owner: owner().id, photo: 0, count: 0 })
      if (table === 'barbers')
        Object.assign(r, { branch: v.assignedBranch, hours: schedule(), blocks: [] })
      if (v.shop) r.shop = v.shop
      if (!hosted) db[table].push(r)
    }
    if (t(r.name) !== v.name) r.name = v.name
    if (table === 'branches') {
      if (t(r.address || '') !== v.address) r.address = v.address
      r.mapsUrl = v.mapsUrl
      r.latitude = v.latitude === '' ? null : Number(v.latitude)
      r.longitude = v.longitude === '' ? null : Number(v.longitude)
      delete query.distances
    }
    if (table === 'shops') Object.assign(r, { policy: +v.policy, description: v.description })
    if (table === 'services')
      Object.assign(r, { price: v.price === '' ? null : +v.price, duration: +v.duration })
    if (table === 'barbers') r.services = fd.getAll('assigned')
    filters.branch = ''
    if (!hosted && id) Object.assign(original, r)
    await commit(undefined, { op: 'entity', table, id, r, image })
  }
}
actions.remove = (table, id) => {
  const r = find(table, id)
  if (
    (table === 'shops' && (shopBranches(id).length || shopServices(id).length)) ||
    (table === 'branches' && team(id).length)
  )
    return notice(
      'Remove dependent branches, services or barbers first.|احذف الفروع أو الخدمات أو الحلاقين التابعين أولاً.',
    )
  const ref = { shops: 'shop', branches: 'branch', barbers: 'barber', services: 'service' }[table]
  if (db.bookings.some((b) => b[ref] === id && !b.status))
    return notice('Resolve confirmed bookings first.|أغلق الحجوزات المؤكدة أولاً.')
  modal(t('Remove|حذف') + ' ' + label(r) + '?', btn('removeNow', t('Remove|حذف'), 'danger'))
  actions.removeNow = () => {
    if (hosted) return commit(undefined, { op: 'entity', table, id, r: { removed: true } })
    r.removed = true
    if (table === 'services')
      db.barbers.forEach((p) => (p.services = p.services.filter((x) => x !== id)))
    commit()
  }
}
actions.hours = (id) => {
  const p = find('barbers', id)
  const days = [
    'Sun|الأحد',
    'Mon|الإثنين',
    'Tue|الثلاثاء',
    'Wed|الأربعاء',
    'Thu|الخميس',
    'Fri|الجمعة',
    'Sat|السبت',
  ]
  modal(
    label(p),
    `<form class="stack" id="schedule">
    <small>${t('Cairo time · Uncheck days off. Existing bookings stay confirmed.|بتوقيت القاهرة · أزل علامة أيام العطلة. تبقى الحجوزات الحالية مؤكدة.')}</small>
    ${select('Appointment interval · minutes|الفاصل بين المواعيد بالدقائق', 'interval', [['', t('Use service duration|حسب مدة الخدمة')], ...[30, 45, 60, 90].map((n) => [n, n])], p.interval || '')}
    <small>${t('An earlier closing time ends the shift the next day. Each booking still needs its full service time.|الإغلاق قبل الفتح يعني انتهاء الدوام في اليوم التالي. يُحجز وقت الخدمة بالكامل.')}</small>
    ${p.hours.map((h, i) => `<div class="hours"><label class="check"><input type="checkbox" name="open${i}" ${h ? 'checked' : ''}>${t(days[i])}</label>${field('Start|من', 'start' + i, clock(h?.[0] ?? 600), 'time')}${field('End|إلى', 'end' + i, clock(h?.[1] ?? 1260), 'time')}</div>`).join('')}
    <h3>${t('Weekly breaks|الاستراحات الأسبوعية')}</h3>
    ${(p.breaks || []).map((pause, i) => `<label class="check"><input type="checkbox" name="pause${i}" checked>${pause.weekday == null ? t('Daily|يومياً') : t(days[pause.weekday])} · ${clock(pause.start)} – ${clock(pause.end)}</label>`).join('')}
    ${select('Add a break|أضف استراحة', 'breakDay', [['', t('No new break|بدون استراحة جديدة')], ['daily', t('Daily|يومياً')], ...days.map((d, i) => [i, t(d)])], '')}
    <div class="actions">${field('Break starts|بداية الاستراحة', 'pauseFrom', '13:00', 'time')}${field('Break ends|نهاية الاستراحة', 'pauseTo', '13:30', 'time')}</div>
    <h3>${t('Blocked times|الأوقات المحجوبة')}</h3>
    ${p.blocks.map((b, i) => `<label class="check"><input type="checkbox" name="keep${i}" checked>${pretty(b.date)} · ${clock(b.start)} – ${clock(b.end)}</label>`).join('')}
    ${field('Block a date (optional)|حجب تاريخ (اختياري)', 'block', '', 'date', `min="${day()}"`)}
    <label class="check"><input type="checkbox" name="offDay">${t('Block the entire date|إجازة طوال هذا التاريخ')}</label>
    <div class="actions">${field('From|من', 'from', '00:00', 'time')}${field('To|إلى', 'to', '23:59', 'time')}</div>${submit()}</form>`,
  )
  forms.schedule = (v) => {
    const hours = days.map((_, i) =>
      v['open' + i] ? [minutes(v['start' + i]), minutes(v['end' + i])] : null,
    )
    if (
      hours.some((h) => h && h[0] === h[1]) ||
      (v.block && !v.offDay && v.from >= v.to) ||
      (v.breakDay && v.pauseFrom === v.pauseTo)
    )
      return error('End must follow start.|يجب أن تكون النهاية بعد البداية.')
    const updated = structuredClone(p)
    updated.hours = hours
    updated.interval = +v.interval || null
    updated.breaks = (p.breaks || []).filter((_, i) => v['pause' + i])
    if (v.breakDay)
      updated.breaks.push({
        weekday: v.breakDay === 'daily' ? null : +v.breakDay,
        start: minutes(v.pauseFrom),
        end: minutes(v.pauseTo),
      })
    updated.blocks = p.blocks.filter((_, i) => v['keep' + i])
    if (v.block)
      updated.blocks.push({
        date: v.block,
        start: v.offDay ? 0 : minutes(v.from),
        end: v.offDay ? 1440 : minutes(v.to),
      })
    if (!hosted) Object.assign(p, updated)
    commit(undefined, { op: 'entity', table: 'barbers', id, r: updated })
  }
}
