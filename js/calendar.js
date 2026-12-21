const shiftDate = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10)
const monday = (date) => shiftDate(date, -((new Date(date).getUTCDay() + 6) % 7))
const calendarDate = () => filters.dateFilter || day()
actions.jumpDate = (n) => {
  const target = n === 'today' ? day() : shiftDate(calendarDate(), Number(n))
  if (target < '1900-01-01' || target > '9998-12-31') return
  filters.dateFilter = target
  render(false)
}
actions.scheduleMode = (mode) => {
  filters.scheduleMode = mode
  render(false)
}
function shifts(teamList, date) {
  const days = Array.from({ length: 7 }, (_, i) => shiftDate(monday(date), i))
  const range = (a, b) => `<bdi dir="ltr">${clock(a)} – ${clock(b)}${b < a ? ' +1' : ''}</bdi>`
  return `<div class="planner" tabindex="0"><table class="roster"><thead><tr><th>${t('Barber|الحلاق')}</th>${days.map((d) => `<th>${pretty(d)}</th>`).join('')}</tr></thead><tbody>${teamList
    .map(
      (p) =>
        `<tr><th>${label(p)}<small>${label(find('branches', p.branch))} · ${p.hours.filter(Boolean).length}/7</small></th>${days
          .map((d) => {
            const i = new Date(d).getUTCDay(),
              h = p.hours[i],
              blocks = p.blocks.filter((x) => x.date === d)
            return `<td class="${h ? '' : 'off'}">${h ? range(...h) : t('Day off|إجازة')}${
              h
                ? (p.breaks || [])
                    .filter((x) => x.weekday == null || x.weekday === i)
                    .map((x) => `<small>${t('Break|راحة')} ${range(x.start, x.end)}</small>`)
                    .join('')
                : ''
            }${blocks.map((x) => `<small class="unavailable">${t('Unavailable|غير متاح')} ${range(x.start, x.end)}</small>`).join('')}</td>`
          })
          .join('')}</tr>`,
    )
    .join('')}</tbody></table></div>`
}
function dayItems(bookings, date) {
  const items = []
  for (const b of bookings) {
    const start = (Date.parse(b.date) - Date.parse(date)) / 60000 + b.time,
      end = start + b.duration
    if (end <= 0 || start >= 1440) continue
    items.push({ b, start: Math.max(0, start), end: Math.min(1440, end) })
  }
  // Keep simultaneous visits and cancelled replacements on separate lines within one day.
  const ends = []
  for (const item of items) {
    const free = ends.findIndex((end) => end <= item.start)
    item.track = free < 0 ? ends.length : free
    ends[item.track] = item.end
  }
  return { date, items, tracks: Math.max(1, ends.length) }
}
function calendarBlock({ b, start, end, track }, first, color) {
  const who = find('users', b.user),
    name = who ? label(who) : t('Deleted account|حساب محذوف')
  const time = clock(b.time) + ' – ' + clock((b.time + b.duration) % 1440),
    service = esc(t(b.title)),
    status = t(statuses[b.status])
  const barber = label(find('barbers', b.barber))
  const caption = [time, name, service, barber, status, money(b.price)].join(' · ')
  return btn(
    'status ' + b.id,
    `<b>${barber} · ${name}</b><span><bdi dir="ltr">${clock(b.time)}</bdi> · ${service}</span><span>${status} · ${money(b.price)}</span>`,
    'visit visit-' + b.status + ' barber-' + color,
    `aria-label="${caption}" title="${caption}" style="top:${6 + track * 80}px;inset-inline-start:${(start - first) * 4}px;width:${(end - start) * 4}px"`,
  )
}

function calendarGrid(list, staff, overview = false) {
  if (!overview && !filters.dateFilter)
    filters.dateFilter = list.find((b) => !b.status && b.date >= day())?.date || day()
  const date = overview ? day() : calendarDate(),
    mode = overview ? 'day' : filters.scheduleMode || 'day',
    weekly = mode !== 'day'
  const historical = db.barbers.filter((p) => p.removed && list.some((b) => b.barber === p.id))
  const teamList = (mode === 'shifts' ? staff : [...staff, ...historical]).filter(
    (p) => overview || !filters.staff || filters.staff === p.id,
  )
  const dates = weekly ? Array.from({ length: 7 }, (_, i) => shiftDate(monday(date), i)) : [date]
  const services = owned().flatMap((s) => shopServices(s.id))
  const optionsFor = (name, title, items) =>
    select(title, name, [['', t('All|الكل')], ...items], filters[name])
  const controls = overview
    ? ''
    : `<div class="planner-tools stack"><div class="actions">${['day', 'week', 'shifts'].map((m, i) => btn('scheduleMode ' + m, t(['Day|يوم', 'Week|أسبوع', 'Working shifts|الورديات'][i]), mode === m ? 'gold' : '', 'aria-pressed="' + (mode === m) + '"')).join('')}</div>
 <div class="actions">${btn('jumpDate -' + dates.length, t('Previous|السابق'))}${btn('jumpDate today', t('Today|اليوم'))}${btn('jumpDate ' + dates.length, t('Next|التالي'))}${field('Date · Cairo|التاريخ · القاهرة', 'dateFilter', date, 'date', 'min="1900-01-01" max="9998-12-31"')}</div>
 <div class="actions">${optionsFor('staff', 'Barber|الحلاق', pairs(staff))}${
   mode === 'shifts'
     ? ''
     : optionsFor('serviceFilter', 'Service|الخدمة', pairs(services)) +
       optionsFor(
         'statusFilter',
         'Status|الحالة',
         statuses.map((x, i) => [String(i), t(x)]),
       )
 }${btn('resetFilters', t('Reset|إعادة ضبط'))}</div></div>`
  if (!teamList.length) return controls + empty('No barbers in this branch|لا يوجد حلاقون في هذا الفرع')
  if (mode === 'shifts') return controls + shifts(teamList, date)
  const matches = overview
    ? list
    : list.filter(
        (b) =>
          (!filters.serviceFilter || b.service === filters.serviceFilter) &&
          (!filters.statusFilter || String(b.status) === filters.statusFilter),
      )
  const colors = new Map([...staff, ...historical].map((p, i) => [p.id, i % 4]))
  const selected = new Set(teamList.map((p) => p.id))
  const bookings = matches.filter((b) => selected.has(b.barber))
  const rows = dates.map((d) => dayItems(bookings, d))
  const items = rows.flatMap((row) => row.items)
  if (overview && !items.length) return empty('No appointments today|لا توجد مواعيد اليوم')
  const starts = items.map((x) => x.start),
    ends = items.map((x) => x.end)
  for (const d of dates) {
    const weekday = new Date(d).getUTCDay()
    for (const p of teamList) {
      const shift = p.hours[weekday],
        prior = p.hours[(weekday + 6) % 7]
      if (shift) {
        starts.push(shift[0])
        ends.push(shift[1] < shift[0] ? 1440 : shift[1])
      }
      if (prior && prior[1] < prior[0] && prior[1] > 0) {
        starts.push(0)
        ends.push(prior[1])
      }
    }
  }
  const first = starts.length ? Math.floor(Math.min(...starts) / 60) * 60 : 540
  const last = ends.length ? Math.ceil(Math.max(...ends) / 60) * 60 : 1080
  const hours = Array.from({ length: (last - first) / 60 }, (_, i) => first + i * 60)
  const locale = ar ? 'ar-EG' : 'en-US'
  const formatHour = new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'UTC',
  })
  const dayName = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' })
  const dayDate = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' })
  return (
    controls +
    `<div class="row"><h3>${pretty(dates[0])}${weekly ? ' – ' + pretty(dates[6]) : ''}</h3><small>${items.length ? new Set(items.map((x) => x.b.id)).size + ' ' + t('bookings|حجوزات') : t('No appointments|لا توجد مواعيد')}</small></div>
  <div class="planner timeline" tabindex="0" role="region" aria-label="${t('Appointments by day and hour|المواعيد حسب اليوم والساعة')}">
  <div class="day-grid" style="--hours:${hours.length}">
    <div class="day-heading corner">${t('Day / Date|اليوم والتاريخ')}<small>${t('Cairo|القاهرة')}</small></div>
    <div class="hour-heading">${hours.map((m) => `<bdi>${formatHour.format(m * 60000)}</bdi>`).join('')}</div>
    ${rows
      .map(
        (
          row,
        ) => `<time class="day-heading" datetime="${row.date}">${dayName.format(Date.parse(row.date))}<small>${dayDate.format(Date.parse(row.date))}</small></time>
    <div class="lane" style="height:${row.tracks * 80 + 6}px">${row.items.map((x) => calendarBlock(x, first, colors.get(x.b.barber))).join('')}</div>`,
      )
      .join('')}
  </div></div>`
  )
}
actions.moveVisit = (id) => {
  const b = find('bookings', id)
  if (!owner() || !b || !canChange(b)) return
  modal(
    t('Reschedule|تعديل الموعد'),
    `<form class="stack" id="moveVisit">${details(b)}${field('New date|التاريخ الجديد', 'moveDate', b.date, 'date', 'required min="' + day() + '"')}<div id="moveTimes"></div>${submit('Reschedule|تعديل الموعد')}</form>`,
  )
  const slots = () =>
    availableTimes(
      find('barbers', b.barber),
      { ...find('services', b.service), duration: b.duration },
      $('#moveVisit [name=moveDate]').value,
      id,
      db.bookings,
    ).filter((m) => m !== b.time || $('#moveVisit [name=moveDate]').value !== b.date)
  changes.moveDate = () => {
    const times = slots()
    $('#moveTimes').innerHTML = times.length
      ? select(
          'Time · Cairo|الوقت · القاهرة',
          'moveTime',
          times.map((m) => [m, clock(m)]),
          times[0],
          'required',
        )
      : empty('No available times|لا توجد مواعيد متاحة')
    $('#moveVisit .gold').disabled = !times.length
  }
  changes.moveDate()
  forms.moveVisit = async (v) => {
    const r = { date: v.moveDate, time: Number(v.moveTime), previous: b.date + '/' + b.time }
    if (!canChange(b) || !slots().includes(r.time)) return error(messages.slot)
    if (!hosted) {
      ;(b.history ??= []).push({ date: b.date, time: b.time, changedAt: Date.now() })
      b.date = r.date
      b.time = r.time
    }
    filters.dateFilter = r.date
    await commit('Appointment rescheduled|تم تعديل الموعد', { op: 'move', id, r })
  }
}
