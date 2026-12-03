import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'
import { chromium } from 'playwright'
import { AUTH_STORAGE_KEYS } from '../src/features/authentication/services/mock_auth.js'
import { createEmptyDraft } from '../src/features/assessment/services/assessment_draft.js'
import { projectsKey } from '../src/features/projects/services/project_store.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = fileURLToPath(new URL('../test-results/notifications/', import.meta.url))
const origin = 'http://127.0.0.1:5213'
const now = Date.parse('2026-11-05T04:30:00Z')
const day = 24 * 60 * 60 * 1000
const founderSampleCount = 18
const executablePath = process.env.LABX_BROWSER_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync)
const user = {
  id: 'notifications-founder', email: 'notifications@example.com', full_name: 'Notification Founder',
  username: 'notificationfounder', role: 'founder', avatar_url: '', total_points: 0,
  created_at: '2026-09-01T04:30:00Z', assessment_completed: false, assessment_skipped: false,
  assessment_result: null, assessment_answers: null, onboarding_completed: false, onboarding_profile: null,
}
const otherUser = { ...user, id: 'notifications-other', email: 'notifications-other@example.com', username: 'otherfounder', full_name: 'Other Founder' }
const projects = Array.from({ length: 14 }, (_, index) => {
  const date = new Date(now - index * 3 * day - 3600000).toISOString()
  return {
    id: `notifications-project-${index + 1}`, name: `Venture Alpha ${String(index + 1).padStart(2, '0')}`,
    owner_id: user.id, created_by: user.full_name, created_at: date, updated_at: date,
    assessment_completed: false, assessment_result: null, assessment_answers: null, draft: createEmptyDraft(),
  }
})
const projectState = { version: 1, legacy_completed_migrated: true, legacy_draft_migrated: true, projects }
await mkdir(output, { recursive: true })
const server = await preview({ root, envDir: false, logLevel: 'error', preview: { host: '127.0.0.1', port: 5213, strictPort: true } })
let browser
let page
const errors = [], assets = [], external = []

async function createContext(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', timezoneId: 'Asia/Kolkata', ...options })
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin) {
      external.push(url.href)
      return route.abort()
    }
    return route.continue()
  })
  await context.addInitScript(({ users, keys, projectKey, projectState }) => {
    if (localStorage.getItem('labx.notifications.fixture')) return
    localStorage.setItem(keys.profiles, JSON.stringify(users.map(user => ({ user, password_salt: 'notifications-test', password_verifier: '0'.repeat(64), auth_version: 0 }))))
    sessionStorage.setItem(keys.session, JSON.stringify({ version: 1, userId: users[0].id, authVersion: 0, expiresAt: null }))
    localStorage.setItem(projectKey, JSON.stringify(projectState))
    localStorage.setItem('labx.notifications.fixture', 'ready')
  }, { users: [user, otherUser], keys: AUTH_STORAGE_KEYS, projectKey: projectsKey(user.id), projectState })
  const target = await context.newPage()
  target.setDefaultTimeout(10000)
  target.on('pageerror', error => errors.push(error.message))
  target.on('response', response => { if (response.status() >= 400) assets.push(`${response.status()} ${response.url()}`) })
  await target.clock.setFixedTime(new Date(now))
  return { context, page: target }
}

try {
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) })
  ;({ page } = await createContext())
  const popup = page.getByRole('dialog', { name: 'Notifications', exact: true })
  const detail = page.getByRole('dialog', { name: 'Notification details', exact: true })
  const cards = page.locator('.notification-card')
  const rows = page.locator('.notifications-list > li')
  const inbox = () => popup.getByRole('button', { name: /^Inbox \(/ })
  const read = () => popup.getByRole('button', { name: /^Read notifications \(/ })
  const button = name => popup.getByRole('button', { name, exact: true })
  const pager = popup.getByRole('navigation', { name: 'Notification pages', exact: true })
  const search = popup.getByRole('searchbox', { name: 'Search notifications', exact: true })
  const bulk = () => button('Mark all as read')
  const headerBell = page.locator('.labx-navbar').getByRole('button', { name: 'Notifications', exact: true })
  const count = async locator => Number((await locator.getAttribute('aria-label') || await locator.innerText()).match(/\((\d+)\)/)?.[1])
  const waitRead = async expected => {
    await page.getByRole('button', { name: `Read notifications (${expected})`, exact: true }).waitFor()
    assert.equal(await count(read()), expected)
  }
  const waitRows = async expected => {
    await page.waitForFunction(value => document.querySelectorAll('.notifications-list > li').length === value, expected)
    assert.equal(await rows.count(), expected)
  }
  const filter = async (label, value) => {
    const trigger = button('Filter notifications')
    if (await trigger.getAttribute('aria-expanded') !== 'true') await trigger.click()
    await popup.getByLabel(label, { exact: true }).selectOption(value)
  }
  const closeFilters = async () => {
    await page.keyboard.press('Escape')
    assert.equal(await button('Filter notifications').getAttribute('aria-expanded'), 'false')
    assert.ok(await popup.isVisible(), 'Escape closes a filter panel without dismissing the inbox')
  }
  const setSort = async value => {
    await button('Sort notifications').click()
    await popup.getByLabel('Sort order', { exact: true }).selectOption(value)
    await page.keyboard.press('Escape')
    assert.equal(await button('Sort notifications').getAttribute('aria-expanded'), 'false')
    assert.ok(await popup.isVisible())
  }
  const dates = () => cards.evaluateAll(items => items.map(item => Date.parse(item.dataset.createdAt)))
  const assertSorted = async direction => {
    const values = await dates()
    assert.ok(values.length > 1 && values.every(Number.isFinite), 'Rows expose valid source timestamps')
    assert.ok(values.slice(1).every((value, index) => direction === 'latest' ? values[index] >= value : values[index] <= value), `${direction} ordering follows source timestamps`)
  }
  const assertDialogsFit = async width => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1
      && [...document.querySelectorAll('dialog[open]')].every(dialog => {
        const box = dialog.getBoundingClientRect()
        return box.left >= -1 && box.right <= innerWidth + 1 && box.top >= -1 && box.bottom <= innerHeight + 1 && dialog.scrollWidth <= dialog.clientWidth + 1
      })), `Open notification dialogs fit ${width}px without overflow`)
  }
  const assertLayout = async () => {
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 })
      await page.evaluate(() => document.fonts.ready)
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      await assertDialogsFit(width)
      const anchor = await headerBell.boundingBox()
      const panel = await popup.boundingBox()
      assert.ok(anchor && panel && panel.width <= 621, 'The notification inbox stays a compact anchored popup')
      const gapBelowBell = panel.y - anchor.y - anchor.height
      assert.ok(gapBelowBell >= 8 && gapBelowBell <= 14, `The popup opens directly below the notification bell at ${width}px`)
      if (anchor.x + anchor.width - panel.width >= 12) {
        assert.ok(Math.abs(panel.x + panel.width - anchor.x - anchor.width) <= 2, 'Desktop popup aligns with the right edge of the bell')
      } else {
        assert.ok(panel.x >= 0 && panel.x <= 16, 'Narrow layouts clamp the anchored popup within the viewport')
      }
      assert.equal(await popup.evaluate(element => getComputedStyle(element, '::backdrop').backdropFilter), 'none', 'The inbox leaves the page and its bell visible without blurring')
      assert.equal(await popup.evaluate(element => getComputedStyle(element, '::backdrop').backgroundColor), 'rgba(0, 0, 0, 0)', 'The anchored inbox has a transparent backdrop')
      assert.equal(await read().evaluate(element => element.closest('nav')?.getAttribute('aria-label')), 'Notification views', 'The read icon belongs beside the unread collection control')
      const unreadControl = await inbox().boundingBox()
      const readControl = await read().boundingBox()
      assert.ok(unreadControl && readControl && readControl.x - unreadControl.x - unreadControl.width >= 0
        && readControl.x - unreadControl.x - unreadControl.width <= 14
        && Math.abs(readControl.y + readControl.height / 2 - unreadControl.y - unreadControl.height / 2) <= 2,
      'The double tick sits immediately beside Inbox on the same row')
      await button('Filter notifications').click()
      const rect = await popup.getByLabel('Notification category', { exact: true }).boundingBox()
      assert.ok(rect && rect.x >= 0 && rect.x + rect.width <= width + 1, `Filter fields fit ${width}px`)
      await closeFilters()
      assert.ok(await button('Filter notifications').evaluate(element => element === document.activeElement), 'Escape restores focus to filter trigger')
      await page.screenshot({ path: `${output}popup-${width}.png`, fullPage: true, animations: 'disabled' })
      await cards.first().locator('.notification-preview-trigger').click()
      await detail.waitFor()
      await assertDialogsFit(width)
      const centered = await detail.boundingBox()
      assert.ok(centered && Math.abs(centered.x + centered.width / 2 - width / 2) <= 2, 'Notification detail is centered horizontally')
      assert.match(await detail.evaluate(element => getComputedStyle(element, '::backdrop').backdropFilter), /blur\(/, 'Detail blurs the background like Founder Passport')
      await page.screenshot({ path: `${output}detail-${width}.png`, fullPage: true, animations: 'disabled' })
      await page.keyboard.press('Escape')
      await detail.waitFor({ state: 'hidden' })
      assert.ok(await popup.isVisible(), 'Closing a detail preserves the inbox')
    }
  }

  await page.goto(`${origin}/events?view=ongoing#notification-context`)
  await page.getByRole('heading', { name: 'Events & Opportunities', level: 1, exact: true }).waitFor()
  const beforeScroll = await page.locator('#app-page-content').evaluate(element => { element.scrollTop = 160; return element.scrollTop })
  await headerBell.click()
  await popup.waitFor()
  assert.equal(new URL(page.url()).pathname, '/events')
  assert.equal(new URL(page.url()).searchParams.get('view'), 'ongoing')
  assert.equal(new URL(page.url()).searchParams.get('notifications'), '1')
  assert.equal(new URL(page.url()).hash, '#notification-context')
  assert.equal(await page.locator('.notifications-overview, .notifications-stats').count(), 0, 'The screenshot banner and summary cards are removed')
  assert.equal(await popup.getByRole('checkbox').count(), 0, 'The compact inbox uses notification gestures instead of selection rows')
  await waitRows(10)
  const initial = await count(inbox())
  assert.equal(initial, projects.length + founderSampleCount + 1, 'Real project updates and the sample catalog share the inbox')
  assert.equal(await count(read()), 0)
  assert.equal(await read().getAttribute('title'), 'Read notifications (0)')
  assert.equal(await read().locator('svg').count(), 1)
  assert.equal(await headerBell.getAttribute('title'), `${initial} unread notifications`)
  assert.equal(await rows.first().evaluate(element => getComputedStyle(element).animationName), 'none', 'Notification motion respects reduced-motion preference')
  await assertSorted('latest')
  await button('Close notifications').click()
  await popup.waitFor({ state: 'hidden' })
  assert.equal(new URL(page.url()).search, '?view=ongoing')
  assert.equal(await page.locator('#app-page-content').evaluate(element => element.scrollTop), beforeScroll, 'Closing restores the underlying scroll position')
  assert.ok(await headerBell.evaluate(element => element === document.activeElement), 'Closing restores focus to the bell')
  await headerBell.click()
  await popup.waitFor()
  await assertLayout()
  assert.equal(await count(read()), 0, 'Single-click previews do not mark notifications read')

  const firstPreview = cards.first().locator('.notification-preview-trigger')
  await firstPreview.focus()
  await page.keyboard.press('Enter')
  await detail.waitFor()
  await page.keyboard.press('Escape')
  await detail.waitFor({ state: 'hidden' })
  assert.ok(await firstPreview.evaluate(element => element === document.activeElement), 'Detail Escape returns focus to the opening notification')
  await setSort('oldest')
  await assertSorted('oldest')
  await setSort('latest')
  await assertSorted('latest')
  await pager.getByRole('button', { name: 'Next page', exact: true }).click()
  await waitRows(Math.min(10, initial - 10))
  await search.fill('Venture Alpha 01')
  await waitRows(1)
  assert.equal(await pager.getByRole('button', { name: 'Page 1', exact: true }).getAttribute('aria-current'), 'page')
  await search.fill('Welcome to your notification hub')
  await filter('Notification category', 'account')
  await waitRows(1)
  assert.equal(await cards.first().getAttribute('data-category'), 'account')
  assert.equal(await cards.first().getAttribute('data-sample'), 'false', 'The real account welcome remains distinct from samples')
  await search.fill('Venture Alpha')
  await filter('Notification category', 'roadmap')
  await filter('Time range', 'week')
  await waitRows(3)
  assert.ok((await dates()).every(value => value >= now - 7 * day))
  await filter('Time range', 'month')
  await waitRows(10)
  await filter('Priority', 'high')
  await waitRows(0)
  assert.ok(await bulk().isDisabled())
  await filter('Priority', 'all')
  await filter('Time range', 'all')
  await filter('Notification category', 'all')
  await closeFilters()
  await search.fill('no matching activity 746285')
  await waitRows(0)
  await search.fill('')
  await waitRows(10)
  await filter('Priority', 'high')
  await cards.first().waitFor()
  assert.ok(await cards.count() > 0, 'Sample notifications populate the action-needed filter')
  assert.ok(await cards.evaluateAll(items => items.every(item => item.dataset.priority === 'high' && item.dataset.sample === 'true')))
  await filter('Priority', 'all')
  await closeFilters()
  await waitRows(10)

  const sample = cards.filter({ has: page.locator('.notification-sample') }).first()
  const markedTitle = await sample.locator('.notification-title').innerText()
  const sampleCreatedAt = await sample.getAttribute('data-created-at')
  assert.equal(await sample.getAttribute('data-sample'), 'true')
  assert.equal(await sample.locator('.notification-sample').innerText(), 'Sample')
  await sample.locator('.notification-preview-trigger').click()
  await detail.waitFor()
  assert.equal(await detail.getByRole('heading', { level: 2 }).innerText(), markedTitle)
  assert.equal(await detail.locator('.notification-sample').innerText(), 'Sample notification', 'Sample previews are clearly identified')
  await page.keyboard.press('Escape')
  await detail.waitFor({ state: 'hidden' })
  await sample.locator('.notification-preview-trigger').dblclick({ delay: 80 })
  await waitRead(1)
  await page.waitForTimeout(450)
  assert.equal(await detail.count(), 0, 'Double-click cancels the delayed single-click preview')
  assert.equal(await count(inbox()), initial - 1)
  await read().click()
  await waitRows(1)
  assert.equal(await cards.first().locator('.notification-title').innerText(), markedTitle)
  assert.match(await cards.first().locator('.notification-expiry').innerText(), /3 days|72 hours/i)
  await page.reload()
  await popup.waitFor()
  await read().click()
  await waitRows(1)
  assert.equal(await cards.first().locator('.notification-title').innerText(), markedTitle, 'Read state survives refresh')
  assert.equal(await cards.first().getAttribute('data-created-at'), sampleCreatedAt, 'Sample timestamps remain stable across refreshes')
  assert.equal(await cards.first().getAttribute('data-sample'), 'true')

  // Read expiration uses the original read timestamp, including across reloads.
  await page.clock.setFixedTime(new Date(now + 3 * day - 1))
  await page.reload()
  await popup.waitFor()
  await read().click()
  await waitRows(1)
  assert.equal(await cards.first().getAttribute('data-created-at'), sampleCreatedAt, 'Sample timestamps do not move forward with the clock')
  await page.clock.setFixedTime(new Date(now + 3 * day))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await waitRead(0)
  await waitRows(0)
  await inbox().click()
  assert.equal(await count(inbox()), initial - 1, 'Expired read sample notifications do not regenerate unread')
  await search.fill(markedTitle)
  await waitRows(0)
  await page.reload()
  await popup.waitFor()
  await search.fill(markedTitle)
  await waitRows(0)
  await search.fill('')
  await waitRows(10)

  await cards.first().getByRole('button', { name: /^Mark as read:/ }).click()
  await waitRead(1)
  await read().click()
  await waitRows(1)
  await cards.first().getByRole('button', { name: /^Mark as unread:/ }).click()
  await waitRead(0)
  await inbox().click()
  await bulk().click()
  await waitRows(0)
  await waitRead(initial - 1)
  assert.equal(await headerBell.locator('.labx-notification-count').count(), 0)
  await button('Undo').click()
  await waitRows(10)
  await waitRead(0)

  const switchAccount = async id => {
    await page.evaluate(({ key, id }) => sessionStorage.setItem(key, JSON.stringify({ version: 1, userId: id, authVersion: 0, expiresAt: null })), { key: AUTH_STORAGE_KEYS.session, id })
    await page.goto(`${origin}/dashboard?notifications=1`)
    await popup.waitFor()
  }
  await switchAccount(otherUser.id)
  await waitRows(10)
  assert.equal(await count(inbox()), founderSampleCount + 1, 'An account without projects still has a paginated sample inbox')
  assert.equal(await count(read()), 0)
  assert.equal(await popup.getByText(/Venture Alpha/).count(), 0)
  assert.equal(await cards.locator('.notification-sample').count(), 10)
  await pager.getByRole('button', { name: 'Next page', exact: true }).click()
  await waitRows(founderSampleCount + 1 - 10)
  assert.equal(await cards.locator('.notification-sample').count(), founderSampleCount - 10)
  assert.equal(await popup.getByText(/Venture Alpha/).count(), 0, 'The second page cannot expose another account\'s real projects')
  await search.fill(markedTitle)
  await waitRows(1)
  assert.equal(await cards.first().getAttribute('data-sample'), 'true', 'Sample expiration is isolated to the account that read it')
  await switchAccount(user.id)
  await waitRows(10)
  assert.equal(await count(inbox()), initial - 1)

  await page.evaluate(({ key, userId, now }) => {
    const state = JSON.parse(localStorage.getItem(key))
    state.projects.push({ ...state.projects[0], id: 'notifications-new-project', owner_id: userId, name: 'Fresh activity project', created_at: new Date(now).toISOString(), updated_at: new Date(now).toISOString() })
    localStorage.setItem(key, JSON.stringify(state))
    window.dispatchEvent(new Event('storage'))
  }, { key: projectsKey(user.id), userId: user.id, now: now + 3 * day })
  await search.fill('Fresh activity project')
  await waitRows(1)
  await cards.first().locator('.notification-preview-trigger').click()
  await detail.waitFor()
  const destination = await detail.getByRole('link').getAttribute('href')
  assert.equal(destination, '/roadmap/notifications-new-project/assessment')
  await detail.getByRole('link').click()
  await page.waitForURL(`${origin}${destination}`)
  await page.getByText('Fresh activity project', { exact: true }).first().waitFor()
  assert.equal(await page.locator('dialog[open]').count(), 0)

  await page.goto(`${origin}/notifications`)
  await popup.waitFor()
  assert.equal(new URL(page.url()).pathname, '/dashboard', 'Legacy bookmarks open the popup over Dashboard')
  assert.equal(await page.locator('.labx-navbar h1').innerText(), 'Dashboard')
  await page.keyboard.press('Escape')
  await popup.waitFor({ state: 'hidden' })
  await headerBell.click()
  await popup.waitFor()
  await page.mouse.click(2, 2)
  await popup.waitFor({ state: 'hidden' })
  assert.equal(new URL(page.url()).pathname, '/dashboard')
  assert.equal(new URL(page.url()).searchParams.has('notifications'), false, 'Clicking the backdrop dismisses the popup')

  const touch = await createContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const mobile = touch.page
  await mobile.goto(`${origin}/events?view=ongoing`)
  await mobile.getByRole('button', { name: 'More navigation', exact: true }).click()
  await mobile.locator('.mobile-menu__links').getByText('Notifications', { exact: true }).click()
  const mobilePopup = mobile.getByRole('dialog', { name: 'Notifications', exact: true })
  await mobilePopup.waitFor()
  await mobilePopup.getByRole('button', { name: /^Inbox \(/ }).waitFor()
  assert.equal(new URL(mobile.url()).pathname, '/events')
  assert.equal(new URL(mobile.url()).searchParams.get('view'), 'ongoing')
  const mobilePreview = mobile.locator('.notification-preview-trigger').first()
  await mobilePreview.tap()
  await mobilePreview.tap()
  await mobilePopup.getByRole('button', { name: 'Read notifications (1)', exact: true }).waitFor()
  await mobile.waitForTimeout(450)
  assert.equal(await mobile.getByRole('dialog', { name: 'Notification details', exact: true }).count(), 0, 'Touch double-tap marks read without opening a detail')
  await mobile.locator('.notification-preview-trigger').first().tap()
  await mobile.getByRole('dialog', { name: 'Notification details', exact: true }).waitFor()
  await mobile.keyboard.press('Escape')
  await mobile.getByRole('dialog', { name: 'Notification details', exact: true }).waitFor({ state: 'hidden' })
  await mobilePopup.getByRole('button', { name: 'Close notifications', exact: true }).click()
  await mobilePopup.waitFor({ state: 'hidden' })
  assert.equal(new URL(mobile.url()).searchParams.has('notifications'), false)
  await touch.context.close()

  assert.deepEqual(errors, [], 'No browser errors')
  assert.deepEqual(assets, [], 'All assets load successfully')
  assert.deepEqual(external, [], 'Notifications make no external requests')
  console.log('Notification popup checks passed: bell anchoring across resizes, adjacent Inbox/read controls, labeled sample rows/details, centered blurred details, underlying routes/scroll/focus, mouse/touch double-tap, stable sample dates and three-day expiry, pagination without projects, sorting/filters, persistence, bulk/Undo, account isolation, source navigation, and responsive layouts.')
} catch (error) {
  if (page) await page.screenshot({ path: `${output}failure.png`, fullPage: true, animations: 'disabled' }).catch(() => {})
  throw error
} finally {
  await browser?.close()
  await new Promise(resolve => server.httpServer.close(resolve))
}
