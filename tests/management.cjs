const assert = require('node:assert/strict')
module.exports = async ({
  browser,
  root,
  page,
  post,
  customer,
  owner,
  password,
  transaction,
  change,
}) => {
  for (const actor of [owner, customer]) {
    const denied = await fetch(root + '/control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: root, Authorization: actor.token },
      body: JSON.stringify({ action: 'reviewDelete', id: customer.user }),
    })
    assert.equal(denied.status, 403)
  }
  const newUser = async (name, role = 'customer') =>
    post('register', {
      name,
      role,
      email: name + '@example.org',
      phone: '00000000000',
      businessName: 'Second',
      password,
    })
  const second = await newUser('second'),
    other = await newUser('other', 'business_owner')
  const tab = (i) => page.click('[data-tab="' + i + '"]')
  const refresh = async () => {
    await page.click('#refresh')
    await page.waitForFunction(() => !document.querySelector('#message').textContent)
  }
  await refresh()
  await tab(8)
  const create = async (title) => {
    await change('#results > button', { title, points: '137' })
    return (await page.locator('[aria-label=URL]').first().inputValue()).split('#key=')[1]
  }
  const key = await create('Race')
  const claim = (token, code = key) =>
    post('claimGift', { key: code, points: 999, user: other.user }, token)
  const info = (code) => post('giftInfo', { key: code })
  assert.equal((await info(key)).state, 'active')
  assert.equal((await claim('')).code, 'denied')
  assert.equal((await claim(owner.token)).code, 'denied')
  assert.equal((await claim(customer.token, 'bad')).code, 'gift_invalid')
  await change('button:has-text("Disable")')
  assert.equal((await claim(customer.token)).code, 'gift_disabled')
  await change('button:has-text("Enable")')
  const tries = await Promise.all([customer, second, second, customer].map((x) => claim(x.token)))
  assert.equal(tries.filter((x) => x.data).length, 1)
  assert.equal(tries.filter((x) => x.code === 'gift_redeemed').length, 3)
  for (const actor of [customer, second]) {
    assert.equal((await claim(actor.token)).code, 'gift_redeemed')
    const me = (await post('load', {}, actor.token)).data.users[0]
    assert.equal(
      me.balance,
      (actor === customer ? 50 : 0) + (me.id === tries.find((x) => x.data).user ? 137 : 0),
    )
    assert(me.transactions.every((x) => !x.actor))
  }
  await refresh()
  assert.match(await page.innerText('#results'), /Redeemed/)
  assert.equal(await page.locator('#results button:has-text("Enable")').count(), 0)
  const expired = await create('Expired')
  await transaction((d) => {
    d.rewardLinks.at(-1).expires = '2000-01-01'
  })
  assert.equal((await claim(customer.token, expired)).code, 'gift_expired')
  for (const mode of ['register', 'login']) {
    const gift = await create(mode)
    assert(gift !== key)
    const p = await (await browser.newContext()).newPage()
    p.setDefaultTimeout(7000)
    await p.goto(root + '/reward#key=' + gift)
    await p.click('#gift a[href="/' + mode + '/customer"]')
    if (mode === 'register') {
      await p.fill('[name=name]', 'Invite')
      await p.fill('[name=phone]', '00000000000')
      await p.fill('[name=confirmPassword]', password)
    }
    await p.fill('[name=email]', 'invite@example.org')
    await p.fill('[name=password]', password)
    await p.click('#auth .gold')
    await p.waitForSelector('[data-do=claimGift]')
    await p.reload()
    await p.waitForSelector('[data-do=claimGift]')
    assert.equal((await info(gift)).state, 'active')
    const p2 = await p.context().newPage()
    await p2.goto(root + '/reward#key=' + gift)
    await p2.waitForSelector('[data-do=claimGift]')
    await Promise.all([p, p2].map((x) => x.click('[data-do=claimGift]')))
    await Promise.all(
      [p, p2].map((x) =>
        x.waitForFunction(
          () =>
            location.pathname === '/customer/rewards' ||
            document.querySelector('#gift')?.textContent.includes('already been claimed'),
        ),
      ),
    )
    await p.reload()
    assert.equal((await info(gift)).state, 'redeemed')
    await p.context().close()
  }
  await refresh()
  await tab(9)
  const adjustment = page.waitForRequest(
    (req) => req.method() === 'POST' && req.postDataJSON()?.action === 'adjust',
  )
  for (const points of ['20', '-7']) {
    await page.fill('#q', 'invite@')
    await change('button:has-text("Adjust points")', { points, note: 'Correction' })
  }
  await page.fill('#q', 'invite@')
  assert.equal(await page.innerText('#results strong'), '287 points')
  const original = await adjustment
  const replay = await page.evaluate(
    async ({ body, csrf }) =>
      (
        await fetch('/control', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-studio-csrf': csrf },
          body,
        })
      ).status,
    { body: original.postData(), csrf: await original.headerValue('x-studio-csrf') },
  )
  assert.equal(replay, 400)
  await transaction((d) => {
    const entries = d.adjustments.filter((e) => e.requestId)
    assert.equal(entries.length, 2)
    for (const entry of entries) assert.equal(d.audit.filter((a) => a.entry === entry.id).length, 1)
  })
  await page.click('#results summary')
  assert.match(await page.innerText('#results'), /private-test/)
  console.log(
    'Single-use claims, concurrent accounts and tabs, redirects, link states and manual ledger passed',
  )
  await tab(2)
  await page.fill('#q', 'business_owner@')
  await page.click('button:has-text("Review & delete")')
  assert.equal(await page.locator('dialog .active').count(), 0)
  await page.click('#cancel')
  await page.click('button:has-text("Transfer shop")')
  await page.selectOption('dialog [name=to]', other.user)
  await page.fill('dialog [name=email]', 'other@example.org')
  await page.fill('dialog [name=password]', password)
  await page.click('dialog .active')
  await page.waitForSelector('dialog', { state: 'hidden' })
  assert.equal((await post('load', {}, other.token)).data.bookings.length, 1)
  await tab(1)
  await page.fill('#q', 'second@')
  await change('button:has-text("Suspend")', { note: 'Test' })
  await page.selectOption('#state', 'off')
  await change('button:has-text("Reactivate")')
  await page.fill('#q', 'customer@')
  const advance = () => page.click('dialog .active')
  const wait = (i) => page.waitForSelector('dialog h2:text-matches("^' + i + '")')
  const start = async () => {
    await page.click('button:has-text("Review & delete")')
    await wait(1)
    await advance()
    await wait(2)
    await page.check('dialog [type=checkbox]')
    await advance()
    await wait(3)
  }
  await start()
  await page.fill('dialog [name=password]', 'incorrect')
  await advance()
  await page.waitForSelector('dialog [role=alert]:not(:empty)')
  await page.click('#cancel')
  await page.waitForTimeout(100)
  await start()
  await page.fill('dialog [name=password]', password)
  await advance()
  await wait(4)
  for (const [phrase, email] of [
    ['delete', 'customer@example.org'],
    ['DELETE ACCOUNT', 'wrong@example.org'],
    ['DELETE ACCOUNT', 'Customer@EXAMPLE.ORG'],
  ]) {
    await page.fill('[name=phrase]', phrase)
    await page.fill('dialog [name=email]', email)
    const response = page.waitForResponse((x) => x.request().method() === 'POST')
    await advance()
    const reply = await response
    const invalid = email.startsWith('wrong') || phrase === 'delete'
    assert.equal(reply.status(), invalid ? 409 : 200)
    if (invalid) {
      const reason = phrase === 'delete' ? 'phrase' : 'email'
      assert.equal((await reply.json()).code, reason)
      await page
        .getByRole('alert')
        .filter({ hasText: reason === 'phrase' ? 'exactly' : 'does not match' })
        .waitFor()
    }
  }
  await wait(5)
  assert.equal((await post('load', {}, customer.token)).user, customer.user)
  const finalRequest = page.waitForRequest(
    (r) => r.method() === 'POST' && r.postDataJSON()?.action === 'finalDelete',
  )
  await advance()
  await page.waitForSelector('dialog', { state: 'hidden' })
  const sent = await finalRequest
  const repeat = await page.request.post(root + '/control', {
    headers: { origin: root, 'X-Studio-CSRF': sent.headers()['x-studio-csrf'] },
    data: sent.postDataJSON(),
  })
  assert.equal(repeat.status(), 409)
  assert.equal((await repeat.json()).code, 'missing')
  async function absent(email, index) {
    await page.reload()
    await page.waitForSelector('.grid')
    await tab(index)
    await page.fill('#q', email)
    assert.equal(await page.locator('#results article').count(), 0)
  }
  await absent('customer@example.org', 1)
  assert.equal((await post('load', {}, customer.token)).code, 'denied')
  assert.equal(
    (await post('login', { role: 'customer', email: 'customer@example.org', password })).code,
    'login',
  )
  await transaction((d) => {
    assert(!d.users.some((x) => x.id === customer.user))
    assert.equal(d.bookings.length, 1)
    assert.notEqual(d.bookings[0].user, customer.user)
    assert.equal(d.shops[0].owner, other.user)
    assert.equal(d.reviews.length, 0)
    assert(d.audit.some((x) => x.action === 'deleteAccount'))
  })
  await tab(2)
  await page.fill('#q', 'business_owner@')
  for (const cancel of [true, false]) {
    await start()
    await page.fill('dialog [name=password]', password)
    await advance()
    await wait(4)
    await page.fill('[name=phrase]', 'DELETE ACCOUNT')
    await page.fill('dialog [name=email]', 'business_owner@example.org')
    await advance()
    await wait(5)
    if (cancel) {
      const response = page.waitForResponse((x) => x.request().method() === 'POST')
      await page.click('#cancel')
      await response
      assert.equal((await post('load', {}, owner.token)).user, owner.user)
    } else {
      await advance()
      await page.waitForSelector('dialog', { state: 'hidden' })
      await absent('business_owner@example.org', 2)
      assert.equal((await post('load', {}, owner.token)).code, 'denied')
      assert.equal((await post('load', {}, other.token)).data.bookings.length, 1)
    }
  }
  assert.equal((await claim(second.token)).code, 'denied')
  assert.equal((await info(key)).state, 'redeemed')
  console.log(
    'Admin search, suspension, transfer, confirmation sequence, reauthentication, cancellation, deletion and preservation passed',
  )
}
