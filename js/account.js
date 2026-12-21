const accountEvents =
  hosted && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('studio-account') : null
if (accountEvents) accountEvents.onmessage = () => location.reload()
if (hosted)
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload()
  })
let providers = {}
let saving = false
const messages = {
  closed: 'Temporarily unavailable. Contact support for help.|الخدمة غير متاحة مؤقتاً. تواصل مع الدعم.',
  google:
    'Google verification failed. Reload and try again.|تعذر التحقق من جوجل. أعد تحميل الصفحة وحاول مجدداً.',
  link: 'Use the linked Google account. For an existing password account, sign in and connect Google in Profile settings first.|استخدم حساب جوجل المرتبط. للحساب الحالي سجّل الدخول بكلمة المرور واربط جوجل من الإعدادات أولاً.',
  expired:
    'This link is invalid or expired. Request another link.|الرابط غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً.',
  mail: 'Password recovery email is unavailable.|استعادة كلمة المرور بالبريد غير متاحة.',
  server:
    'Could not save or load data. Check the connection and storage configuration.|تعذر حفظ أو تحميل البيانات. تحقق من الاتصال وإعدادات التخزين.',
  invalid: 'Check the entered details.|تحقق من البيانات المدخلة.',
  denied: 'Access denied. Sign in again.|غير مصرح. سجّل الدخول مجدداً.',
  login: 'Check your role, email and password.|تحقق من نوع الحساب والبريد وكلمة المرور.',
  role: 'Your account does not match the selected account type. Please choose the correct login option.|حسابك لا يتطابق مع نوع الحساب المحدد. يرجى اختيار خيار تسجيل الدخول الصحيح.',
  weak: 'Use at least 8 characters including a letter and a number.|استخدم ٨ أحرف على الأقل، منها حرف ورقم.',
  resetWeak: 'Meet all five password requirements.|استوفِ شروط كلمة المرور الخمسة.',
  email: 'Email already used|البريد مستخدم بالفعل',
  slug: 'Invalid or reserved URL. Choose another name.|الرابط غير صالح أو محجوز. اختر اسماً آخر.',
  image:
    'Choose a valid JPG, PNG or WebP up to 3 MB and 25 megapixels.|اختر صورة JPG أو PNG أو WebP بحد أقصى ٣ ميجابايت و٢٥ ميجابكسل.',
  slot: 'Time unavailable. Choose another slot.|الموعد غير متاح. اختر وقتاً آخر.',
  changed: 'Details changed. Review before confirming.|تغيرت البيانات. راجعها قبل التأكيد.',
  policy: 'The change period has ended.|انتهت مهلة التعديل.',
}
function requestStudio(payload) {
  return fetch('/api/studio', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Studio-Client': 'web',
    },
    body: JSON.stringify(payload),
  })
}
async function syncStudio(payload) {
  if (saving) return false
  saving = true
  try {
    const response = await requestStudio(payload)
    const { data, user, code, features } = await response.json()
    if (!response.ok) {
      if (['slot', 'changed', 'policy', 'denied'].includes(code)) {
        const latest = await (await requestStudio({ op: 'load' })).json()
        if (latest.data) {
          Object.assign(db, latest.data)
          activeUserId = latest.user || null
          render(false)
        }
      }
      error(messages[code] || messages.server)
      return false
    }
    if (features) providers = features
    Object.assign(db, data)
    activeUserId = user || null
    if (['login', 'register', 'google', 'logout'].includes(payload.op))
      accountEvents?.postMessage('refresh')
    return true
  } catch {
    error(messages.server)
    return false
  } finally {
    saving = false
  }
}
function localPicture(id, data) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('studio-pictures', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('pictures')
    open.onerror = reject
    open.onsuccess = () => {
      const tx = open.result.transaction('pictures', data ? 'readwrite' : 'readonly')
      const store = tx.objectStore('pictures')
      const op = data ? store.put(data, id) : store.get(id)
      tx.oncomplete = () => {
        open.result.close()
        resolve(op.result)
      }
      tx.onabort = reject
    }
  })
}
const pictures = new Map()
function avatar(record, shop = false) {
  return `<span class="portrait ${shop ? 'logo' : ''}" aria-hidden="true">${icon(shop ? 'store' : 'user', 22)}${record?.image ? `<img alt="" data-picture="${esc(record.image)}">` : ''}</span>`
}
async function displayPicture(img) {
  const id = img.dataset.picture
  img.removeAttribute('data-picture')
  try {
    if (!pictures.has(id))
      pictures.set(
        id,
        hosted
          ? requestStudio({ op: 'picture', id }).then(async (r) => {
              if (!r.ok) throw Error()
              return URL.createObjectURL(await r.blob())
            })
          : localPicture(id),
      )
    const url = await pictures.get(id)
    if (!url) throw Error()
    img.onload = () => img.classList.add('ready')
    img.onerror = () => img.remove()
    img.src = url
  } catch {
    pictures.delete(id)
    img.remove()
  }
}
new MutationObserver(() => document.querySelectorAll('[data-picture]').forEach(displayPicture)).observe(
  document.body,
  { childList: true, subtree: true },
)
function photoField(record, shop = false) {
  return `<div class="photo-edit">${avatar(record, shop)}<div><b>${t(shop ? 'Shop logo|شعار الصالون' : 'Photo|الصورة')}</b>
 <small>JPG · PNG · WebP · 3 MB</small><div class="actions">
 <input hidden type="file" accept="image/jpeg,image/png,image/webp">
 ${btn('pickPhoto', t(record.image ? 'Replace photo|تغيير الصورة' : 'Upload photo|رفع صورة'))}
 ${btn('clearPhoto', t('Remove|إزالة'), 'danger', record.image ? '' : 'hidden')}</div><small role="status"></small></div></div>`
}
const photoBox = () => $('dialog[open] .photo-edit') || $('main .photo-edit')
actions.pickPhoto = () => photoBox().querySelector('input').click()
actions.clearPhoto = () => {
  const box = photoBox()
  box.upload = null
  box.querySelector('img')?.remove()
  box.querySelector('input').value = ''
  box.querySelector('.danger').hidden = true
  box.querySelector('[data-do=pickPhoto]').textContent = t('Upload photo|رفع صورة')
  box.querySelector('[role=status]').textContent = ''
}
document.addEventListener('change', async (e) => {
  const box = e.target.closest('.photo-edit'),
    file = e.target.files?.[0]
  if (!box || !file) return
  const status = box.querySelector('[role=status]')
  box.busy = true
  box.querySelectorAll('button').forEach((b) => (b.disabled = true))
  status.textContent = t('Reading…|جار التحميل…')
  try {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 3000000)
      throw Error()
    const img = new Image()
    img.alt = ''
    img.src = URL.createObjectURL(file)
    try {
      await img.decode()
      if (img.naturalWidth * img.naturalHeight > 25000000) throw Error()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 512
      const size = Math.min(img.naturalWidth, img.naturalHeight)
      canvas
        .getContext('2d')
        .drawImage(
          img,
          (img.naturalWidth - size) / 2,
          (img.naturalHeight - size) / 2,
          size,
          size,
          0,
          0,
          512,
          512,
        )
      box.upload = canvas.toDataURL('image/webp', 0.9)
    } finally {
      URL.revokeObjectURL(img.src)
    }
    img.src = box.upload
    img.className = 'ready'
    box.querySelector('img')?.remove()
    box.querySelector('.portrait').append(img)
    box.querySelector('.danger').hidden = false
    box.querySelector('[data-do=pickPhoto]').textContent = t('Replace photo|تغيير الصورة')
    status.textContent = t('Preview · Save to apply|معاينة · احفظ للتطبيق')
  } catch {
    status.textContent = t(messages.image)
  } finally {
    box.busy = false
    e.target.value = ''
    box.querySelectorAll('button').forEach((b) => (b.disabled = false))
  }
})
async function applyPhoto(record) {
  const box = photoBox()
  if (!box) return
  if (box.busy) throw Error()
  if (!hosted && box.upload !== undefined) {
    const key = box.upload ? uid() : null
    if (key) await localPicture(key, box.upload)
    record.image = key
  }
  return box.upload
}
const signupRules = [
  '8+ characters|٨ أحرف على الأقل',
  'One letter|حرف واحد على الأقل',
  'One number|رقم واحد على الأقل',
]
function registrationPassword() {
  return `<div class="signup-password">
 <div><label for="signup-secret">${t('Password|كلمة المرور')}</label>
 <div class="secret-wrap"><input id="signup-secret" type="password" name="password" required minlength="8" maxlength="1024" autocomplete="new-password" aria-describedby="signup-rules">
 ${btn('reveal', t('Show|إظهار'), 'plain', 'aria-controls="signup-secret" aria-pressed="false"')}</div></div>
 <ul id="signup-rules" aria-live="polite">${signupRules.map((x) => `<li>${t(x)}</li>`).join('')}</ul></div>`
}
document.addEventListener('input', (e) => {
  if (e.target.id !== 'signup-secret') return
  const rules = registrationChecks(e.target.value)
  const f = e.target.form
  f.querySelectorAll('#signup-rules li').forEach((el, i) => el.classList.toggle('met', rules[i]))
  f.querySelector('.gold').disabled = !rules.every(Boolean)
})
const requirements = [
  '10+ characters|١٠ أحرف على الأقل',
  'Uppercase A–Z|حرف كبير A–Z',
  'Lowercase a–z|حرف صغير a–z',
  'Number 0–9|رقم 0–9',
  'Special character|رمز خاص',
]
function passwordHelp() {
  return `<div class="password-help">${btn('reveal', t('Show password|إظهار كلمة المرور'), 'plain')}<meter min="0" max="5" value="0"></meter><strong aria-live="polite"></strong>${requirements.map((x) => `<small>○ ${t(x)}</small>`).join('')}<div role="alert"></div></div>`
}
actions.reveal = () => {
  const f = $('#auth') || $('#reset'),
    show = f.elements.password.type === 'password'
  if (f.id === 'auth') {
    f.elements.password.type = show ? 'text' : 'password'
    const toggle = f.querySelector('[data-do=reveal]')
    toggle.textContent = t(show ? 'Hide|إخفاء' : 'Show|إظهار')
    toggle.setAttribute('aria-pressed', String(show))
    return
  }
  for (const input of [f.elements.password, f.elements.confirmPassword])
    input.type = show ? 'text' : 'password'
  $('[data-do=reveal]').textContent = t(
    show ? 'Hide password|إخفاء كلمة المرور' : 'Show password|إظهار كلمة المرور',
  )
}
document.addEventListener('input', (e) => {
  const f = e.target.form,
    box = f?.querySelector('.password-help')
  if (!box) return
  const pwd = f.elements.password.value,
    confirm = f.elements.confirmPassword.value
  const result = checks(pwd),
    score = result.filter(Boolean).length
  box.querySelector('meter').value = score
  box.querySelector('strong').textContent = t(
    score === 5 ? 'Strong|قوية' : score >= 3 ? 'Medium|متوسطة' : 'Weak|ضعيفة',
  )
  box.querySelectorAll('small').forEach((el, i) => {
    el.textContent = (result[i] ? '✓ ' : '○ ') + t(requirements[i])
    el.classList.toggle('met', result[i])
  })
  box.querySelector('[role=alert]').textContent =
    confirm && confirm !== pwd ? t('Passwords do not match.|كلمتا المرور غير متطابقتين.') : ''
  f.querySelector('.gold').disabled = score !== 5
})
