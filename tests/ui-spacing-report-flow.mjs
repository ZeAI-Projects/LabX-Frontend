import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 5261, strictPort: true } })
await server.listen()
let browser
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.LABX_BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Kolkata', reducedMotion: 'reduce' })
  page.setDefaultTimeout(10000)
  await page.clock.setFixedTime(new Date('2026-10-20T06:00:00Z'))
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const go = path => page.goto('http://127.0.0.1:5261' + path)
  await mkdir('test-results/ui-spacing', { recursive: true })
  const shot = name => page.screenshot({ path: `test-results/ui-spacing/${name}.png` })
  await go('/login')
  const fixture = await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js')
    const { REVIEW_DEMO_CREDENTIALS } = await import('/src/features/authentication/services/review_demo_config.js')
    const { getEventStoreForUser, getEventCatalogForUser, getRegistrationAvailability } = await import('/src/features/events/services/mock_events.js')
    await mockAuth.login(REVIEW_DEMO_CREDENTIALS.email, REVIEW_DEMO_CREDENTIALS.password)
    const user = mockAuth.getUser()
    const store = getEventStoreForUser(user)
    const state = store.read(user)
    const events = getEventCatalogForUser(user)
    const registered = events.find(event => state.registrations[event.id]?.status === 'registered' && Date.parse(event.startsAt) > Date.now())
    const available = events.find(event => event.registrationMethod !== 'external' && getRegistrationAvailability(event, user, state.registrations[event.id], Date.now()).allowed)
    const external = events.find(event => event.registrationMethod === 'external' && getRegistrationAvailability(event, user, state.registrations[event.id], Date.now()).allowed)
    return { registered: registered.id, available: available.id, external: external.id }
  })
  for (const [id, external, width] of [[fixture.available, false, 1440], [fixture.external, true, 390]]) {
    await page.setViewportSize({ width, height: 1000 })
    await go(`/events?event=${id}`)
    await page.locator('.events-register-action button').click()
    if (external) {
      await page.getByLabel('Confirmation reference', { exact: true }).fill('CONFIRMED-123')
      await page.getByRole('button', { name: 'Save external confirmation', exact: true }).click()
    } else {
      await page.getByRole('button', { name: 'Confirm registration', exact: true }).click()
    }
    const confirmation = page.getByRole('dialog', { name: external ? 'Confirmation saved' : 'Registration successful', exact: true })
    await confirmation.waitFor()
    await confirmation.getByRole('status').waitFor()
    assert.equal(await confirmation.locator('.events-report-success__icon').evaluate(node => getComputedStyle(node).animationName), 'none')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    assert.equal(await confirmation.locator('.events-report-success__icon').evaluate(node => getComputedStyle(node).animationName), 'event-report-confirm')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await shot(`registration-success-${width}`)
    const saved = await page.evaluate(async eventId => {
      const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js')
      const { getEventStoreForUser } = await import('/src/features/events/services/mock_events.js')
      const user = mockAuth.getUser()
      return getEventStoreForUser(user).read(user).registrations[eventId]
    }, id)
    assert.equal(saved.status, 'registered')
    await confirmation.getByRole('button', { name: 'View My Events', exact: true }).click()
    await confirmation.waitFor({ state: 'hidden' })
    assert.equal(new URL(page.url()).searchParams.get('view'), 'my')
  }
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 })
    await go(`/events?event=${fixture.available}`)
    await page.locator('.events-detail-panel').waitFor()
    assert.equal(await page.getByText('Registration is saved locally. It does not reserve a place with the organizer.', { exact: true }).count(), 0)
    await go(`/events?event=${fixture.registered}`)
    const next = page.locator('.events-registration--compact')
    await next.scrollIntoViewIfNeeded()
    assert.doesNotMatch(await page.locator('.events-detail-panel').innerText(), /saved locally|not connected yet|on this browser/i)
    assert.ok((await next.boundingBox()).height < 85, 'Registration actions fit in a compact row')
    await shot(`registration-${width}`)
    await page.getByRole('button', { name: 'Report listing', exact: true }).click()
    await page.getByLabel('Reason', { exact: true }).selectOption('Incorrect or outdated information')
    await page.getByLabel('Additional details (optional)').fill('Please check the event time.')
    await page.getByRole('button', { name: 'Save report', exact: true }).click()
    const success = page.getByRole('dialog', { name: 'Report received', exact: true })
    await success.waitFor()
    assert.match(await success.getByRole('status').innerText(), /Your concern has been recorded/)
    assert.equal(await success.locator('.events-report-success__icon').evaluate(node => getComputedStyle(node).animationName), 'none')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    assert.equal(await success.locator('.events-report-success__icon').evaluate(node => getComputedStyle(node).animationName), 'event-report-confirm')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await shot(`report-success-${width}`)
    const recorded = await page.evaluate(async id => {
      const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js')
      const { getEventStoreForUser } = await import('/src/features/events/services/mock_events.js')
      return getEventStoreForUser(mockAuth.getUser()).read(mockAuth.getUser()).reports[id]
    }, fixture.registered)
    assert.equal(recorded.notes, 'Please check the event time.')
    await success.getByRole('button', { name: 'Done', exact: true }).click()
    await success.waitFor({ state: 'hidden' })
    assert.equal(await page.locator('dialog[open]').count(), 0)
    await go('/profile?tab=passport')
    const passport = page.getByRole('button', { name: /Founder Passport preview for/ })
    await passport.hover()
    assert.equal(await passport.getAttribute('aria-expanded'), 'false')
    await passport.focus()
    assert.equal(await passport.getAttribute('aria-expanded'), 'false')
    await passport.click()
    await page.getByRole('dialog', { name: 'Your Founder Identity', exact: true }).waitFor()
    await page.getByRole('button', { name: 'Close Founder Identity', exact: true }).click()
    assert.equal(await passport.getAttribute('aria-expanded'), 'false')
    await go('/dashboard')
    const picker = page.getByRole('combobox', { name: 'Select roadmap', exact: true })
    await picker.selectOption({ index: 1 })
    assert.equal(await page.locator('.db-roadmap-selected-name').innerText(), await picker.locator('option:checked').innerText())
    assert.equal(await picker.evaluate(node => getComputedStyle(node).height), '36px')
    await shot(`dashboard-picker-${width}`)
    await go('/achievements')
    await page.locator('.achievement-card').first().waitFor()
    const cards = await page.locator('.achievement-card').evaluateAll(nodes => nodes.map(node => ({
      height: node.getBoundingClientRect().height,
      footer: node.querySelector('.achievement-card__footer').getBoundingClientRect().height,
      overflow: node.scrollWidth > node.clientWidth + 1,
    })))
    assert.ok(cards.every(card => !card.overflow && card.footer < 60))
    assert.ok(Math.max(...cards.map(card => card.height)) - Math.min(...cards.map(card => card.height)) < 2)
    await shot(`achievements-${width}`)
    await page.locator('.achievement-card h3').first().click()
    await page.locator('.achievements-dialog').waitFor()
    await shot(`achievement-popup-${width}`)
    await page.getByRole('button', { name: 'Close achievement details', exact: true }).click()
    await go('/leaderboard')
    const table = page.locator('.lb-table-scroll')
    await table.waitFor()
    assert.equal(await table.evaluate(node => getComputedStyle(node).scrollbarWidth), 'none')
    assert.equal(await table.evaluate(node => getComputedStyle(node, '::-webkit-scrollbar').display), 'none')
    await table.evaluate(node => { node.scrollTop = 100 })
    assert.ok(await table.evaluate(node => node.scrollTop > 0), 'Hiding the scrollbar preserves scrolling')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
  }
  assert.deepEqual(errors, [])
  console.log('Report confirmation, registration spacing, click-only passport, compact achievements, selector, and hidden scrollbars passed on desktop and mobile.')
} finally {
  await browser?.close()
  await server.close()
}
