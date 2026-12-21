let googleLoader, googleSize
function googleBox(mode) {
  return `<div id="googleButton" data-mode="${mode}" role="group" aria-label="Google">${t('Loading Google…|جار تحميل جوجل…')}</div>`
}
function loadGoogle() {
  if (!googleLoader)
    googleLoader = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.onload = resolve
      script.onerror = () => {
        googleLoader = null
        reject(Error())
      }
      document.head.append(script)
    })
  return googleLoader
}
// Keep the pending nonce in this document only. Language changes redraw the button.
let pendingChallenge
function googleChallenge() {
  if (!pendingChallenge || pendingChallenge.until <= Date.now()) {
    const challenge = { until: Date.now() + 300000 }
    challenge.result = requestStudio({ op: 'googleNonce' })
      .then(async (response) => {
        const { nonce } = await response.json()
        if (!nonce) throw Error()
        return nonce
      })
      .catch((error) => {
        if (pendingChallenge === challenge) pendingChallenge = null
        throw error
      })
    pendingChallenge = challenge
  }
  return pendingChallenge.result
}
async function initGoogle() {
  const box = $('#googleButton'),
    mode = box.dataset.mode
  const role = session()?.role || authRole(route[1])
  try {
    const [nonce] = await Promise.all([googleChallenge(), loadGoogle()])
    if (!box.isConnected) return
    const api = window.google.accounts.id
    api.initialize({
      client_id: providers.google,
      nonce,
      auto_select: false,
      callback: async ({ credential }) => {
        if (!box.isConnected) return
        pendingChallenge = null
        async function finish(values = {}) {
          const ok = await syncStudio({
            op: mode === 'linkGoogle' ? mode : 'google',
            r: { ...values, role, register: mode === 'register', credential },
          })
          if (!ok) {
            if (box.isConnected) initGoogle()
            return
          }
          actions.close()
          if (mode === 'linkGoogle') {
            render(false)
            notice('Google connected|تم ربط جوجل')
          } else enterAccount(session())
        }
        if (mode === 'register') {
          modal(
            t('Complete registration|أكمل التسجيل'),
            `<form class="stack" id="googleProfile">${field('Full name|الاسم الكامل', 'name', $('#auth').elements.name.value)}${phone($('#auth').elements.phone.value)}${role === 'business_owner' ? field('Business name|اسم النشاط التجاري', 'businessName', $('#auth').elements.businessName.value) : ''}${submit('Create account|إنشاء الحساب')}</form>`,
          )
          forms.googleProfile = (values) => box.isConnected && finish(values)
        } else await finish()
      },
    })
    googleSize?.disconnect()
    let previousWidth
    const draw = () => {
      const width = Math.floor(box.getBoundingClientRect().width)
      if (!box.isConnected || !width || width === previousWidth) return
      previousWidth = width
      box.replaceChildren()
      api.renderButton(box, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        logo_alignment: 'center',
        width: Math.min(width, 400),
        locale: ar ? 'ar' : 'en',
      })
    }
    draw()
    googleSize = new ResizeObserver(draw)
    googleSize.observe(box)
  } catch {
    box.textContent = t(messages.google)
  }
}
forms.forgot = async ({ email }) => {
  const form = $('#forgot')
  const response = await requestStudio({ op: 'forgot', r: { email, role: authRole(route[1]), ar } })
  if (!form.isConnected) return
  if (!response.ok) return error(messages.mail)
  form.textContent = t(
    'If the account matches, check your email for a link valid for 15 minutes. Check spam too.|إذا تطابق الحساب، راجع بريدك والرسائل غير المرغوبة لرابط صالح لمدة ١٥ دقيقة.',
  )
}
let resetToken = ''
function resetPage(key, params) {
  if (params.has('token')) {
    resetToken = params.get('token')
    history.replaceState(null, '', routeUrl('reset/' + key))
  }
  if (!resetToken) return forgotPassword(key)
  return `<section class="page narrow stack"><h1>${t('Choose a new password|اختر كلمة مرور جديدة')}</h1><form id="reset" class="stack">
 ${field('New password|كلمة مرور جديدة', 'password', '', 'password', 'required autocomplete="new-password"')}
 ${field('Confirm password|تأكيد كلمة المرور', 'confirmPassword', '', 'password', 'required autocomplete="new-password"')}
 ${passwordHelp()}${submit('Reset password|تغيير كلمة المرور').replace('<button', '<button disabled')}</form>
 ${link('forgot/' + key, t('Request another link|طلب رابط آخر'), 'plain')}</section>`
}
forms.reset = async ({ password, confirmPassword }) => {
  if (!checks(password).every(Boolean)) return error(messages.weak)
  if (password !== confirmPassword) return error('Passwords do not match.|كلمتا المرور غير متطابقتين.')
  const key = route[1]
  const response = await requestStudio({
    op: 'reset',
    r: { token: resetToken, password, role: authRole(key) },
  })
  if (!response.ok) return error(messages[(await response.json()).code] || messages.server)
  resetToken = ''
  go('login/' + key)
  notice('Password changed. Sign in again.|تم تغيير كلمة المرور. سجّل الدخول مجدداً.')
}
