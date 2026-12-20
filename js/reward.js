const giftStates = {
  redeemed: 'This reward has already been claimed.|تم استلام المكافأة بالفعل',
  expired: 'This reward expired.|انتهت صلاحية المكافأة',
  disabled: 'This reward is disabled.|هذه المكافأة معطلة',
  invalid: 'Invalid reward link.|رابط غير صالح',
}
for (const [state, msg] of Object.entries(giftStates)) messages['gift_' + state] = msg
function transactionList(c) {
  const names = {
    link: 'Reward link|رابط مكافأة',
    manual: 'Points adjustment|تعديل النقاط',
    visit: 'Completed visit|زيارة مكتملة',
    reward: 'Redeemed reward|استبدال مكافأة',
  }
  return !c.transactions
    ? ''
    : !c.transactions.length
      ? empty('No points activity yet|لا توجد معاملات نقاط بعد')
      : `<h2>${t('Points history|سجل النقاط')}</h2>` +
          c.transactions
            .map(
              (x) =>
                `<div class="row panel"><div>${t(names[x.type])} ${esc(x.reason)}<small>${x.at ? new Date(x.at).toLocaleString(ar ? 'ar-EG' : 'en-GB', { timeZone: 'Africa/Cairo' }) : esc(x.date)}</small></div><b dir="ltr">${x.amount > 0 ? '+' : ''}${x.amount}</b></div>`,
            )
            .join('') || empty()
}
function rewardPage() {
  if (location.hash) {
    sessionStorage.pendingGift = /^#key=[a-f0-9]{64}$/.test(location.hash) ? location.hash.slice(5) : ''
    history.replaceState(null, '', location.pathname)
  }
  return `<section class="wrap stack panel" id="gift" aria-live="polite">${t('Checking reward…|جار التحقق من المكافأة')}</section>`
}
async function showGift() {
  const key = sessionStorage.pendingGift,
    box = $('#gift')
  try {
    if (!hosted) throw Error()
    const response = await requestStudio({ op: 'giftInfo', r: { key } })
    if (!response.ok) throw Error()
    const g = await response.json()
    if (!box.isConnected) return
    if (g.state !== 'active') {
      delete sessionStorage.pendingGift
      box.textContent = t(giftStates[g.state] || giftStates.invalid)
      return
    }
    box.innerHTML = !session()
      ? `<h1>${t('Sign in to claim your reward|سجل الدخول لاستلام المكافأة')}</h1>${link('login/customer', t('Login|دخول'), 'gold')}${link('register/customer', t('Register|تسجيل'))}`
      : !customer()
        ? t('Sign in as a customer to claim this reward.|سجل الدخول كعميل لاستلام المكافأة')
        : `<h1>${esc(g.title)}</h1><strong>${g.points} ${t('points|نقطة')}</strong>${g.expires ? esc(g.expires) : ''}${btn('claimGift', t('Claim Reward|استلم المكافأة'), 'gold')}`
  } catch {
    box.textContent = t(messages.server)
  }
}
actions.claimGift = async () => {
  if (!customer() || saving) return
  const key = sessionStorage.pendingGift
  if (await syncStudio({ op: 'claimGift', r: { key } })) {
    delete sessionStorage.pendingGift
    go('customer/loyalty')
    notice('Reward claimed. Points added!|تم استلام المكافأة وإضافة النقاط')
  } else if ($('#gift')) showGift()
}
window.addEventListener('hashchange', () => {
  if (location.pathname === '/reward' && location.hash) render()
})
