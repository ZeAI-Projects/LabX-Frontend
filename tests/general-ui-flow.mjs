import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { preview } from 'vite'
import { chromium } from 'playwright'
import { createEmptyDraft } from '../src/features/assessment/services/assessment_draft.js'

const origin = 'http://127.0.0.1:5225'
const output = 'test-results/general-ui'
await mkdir(output, { recursive: true })
const server = await preview({ envDir: false, logLevel: 'error', preview: { host: '127.0.0.1', port: 5225, strictPort: true } })
const browser = await chromium.launch({ headless: true, executablePath: process.env.LABX_BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(8000)
const errors = []
page.on('pageerror', error => errors.push(error.message))
const go = async path => { await page.goto(origin + path); await page.locator('.app-shell').waitFor() }
const button = name => page.getByRole('button', { name, exact: true })
async function bounded(locator, name) {
  const box = await locator.boundingBox()
  const { width, height } = page.viewportSize()
  assert.ok(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1, `${name} fits ${width}px: ${JSON.stringify(box)}`)
}
async function filterPanel(label) {
  await button(label).click()
  const panel = page.locator('.ui-filter-panel:popover-open')
  await panel.waitFor()
  assert.equal(await panel.getByRole('button', { name: 'Close filter' }).locator('svg.lucide-x').count(), 1)
  const close = await panel.getByRole('button', { name: 'Close filter' }).boundingBox()
  const bounds = await panel.boundingBox()
  assert.ok(bounds.x + bounds.width - close.x - close.width <= 16 && close.y - bounds.y <= 16, 'Filter X is in the upper-right corner')
  await bounded(panel, label)
  assert.equal(await panel.getByRole('heading', { name: 'Filter', exact: true }).count(), 1)
  return panel
}
try {
  await page.goto(origin + '/login')
  await page.getByLabel('Email Address', { exact: true }).fill('founder@labx.demo')
  await page.getByLabel('Password', { exact: true }).fill('Demo1234!')
  await page.locator('button[type=submit]').click()
  await page.waitForURL('**/dashboard')
  await page.clock.setFixedTime(new Date('2026-10-23T04:30:00Z'))
  await page.evaluate(projects => {
    localStorage.setItem('labx:projects:v1:demo-founder', JSON.stringify({ version: 1, legacy_completed_migrated: true, legacy_draft_migrated: true, projects }))
    const key = 'labx:sharp:v1:demo-founder'
    const state = JSON.parse(localStorage.getItem(key))
    state.sessions.push(...Array.from({ length: 12 }, (_, index) => ({
      id: `layout-chat-${index}`, title: `Layout chat ${index + 1}`, projectId: '',
      messages: [{ id: `layout-message-${index}`, role: 'user', content: `Discussion of project ${index + 1}`, time: '2026-10-22T12:00:00.000Z' }],
    })))
    localStorage.setItem(key, JSON.stringify(state))
  }, ['Layout Alpha', 'Layout Beta'].map((name, index) => ({
    id: `layout-project-${index}`, name, owner_id: 'demo-founder', created_by: 'Founder',
    created_at: '2026-10-20T10:00:00Z', updated_at: '2026-10-20T10:00:00Z',
    assessment_completed: false, assessment_result: null, assessment_answers: null, draft: createEmptyDraft(),
  })))

  for (const route of ['/dashboard', '/leaderboard?scope=domain&domain=1&mode=momentum', '/events', '/achievements', '/profile', '/chats']) {
    await go(route)
    await page.locator('.app-shell--standard-ui').waitFor()
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await page.evaluate(() => document.fonts.ready)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `${route} has no page overflow at ${width}`)
      assert.equal(await page.locator('.app-shell__page').evaluate(el => getComputedStyle(el).scrollbarWidth), 'none')
      await page.screenshot({ path: `${output}/${route.split('?')[0].slice(1)}-${width}.png` })
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await go('/dashboard')
  assert.equal(await page.locator('#dashboard-roadmap').evaluate(el => Math.round(el.getBoundingClientRect().height)), 38)
  await page.locator('#dashboard-roadmap').selectOption('layout-project-1')
  await page.locator('.db-overview-copy').getByRole('heading', { name: 'Layout Beta', exact: true }).waitFor()

  await go('/leaderboard?scope=global')
  const originalRows = await page.locator('.lb-table-scroll tbody tr').count()
  let panel = await filterPanel('Toggle ranking filters')
  await panel.getByRole('button', { name: 'Stage filter', exact: true }).click()
  await panel.getByRole('option', { name: 'Build', exact: true }).click()
  assert.equal(await page.locator('.lb-table-scroll tbody tr').count(), originalRows, 'Draft filters do not affect the active list')
  await panel.getByRole('button', { name: 'Apply', exact: true }).click()
  assert.ok(await panel.isVisible(), 'Apply leaves the panel open')
  const ranks = await page.locator('.lb-table-scroll tbody td:first-child').allTextContents()
  assert.deepEqual(ranks.map(value => Number(value.replace(/\D/g, ''))), ranks.map((_, index) => index + 1))
  assert.equal(await page.locator('.lb-hall--reserved').evaluate(el => getComputedStyle(el).display), 'none', 'Filtered podium leaves no empty gap')
  await panel.getByRole('button', { name: 'Close filter', exact: true }).click()
  await page.getByLabel('Search founders', { exact: true }).fill('no-such-founder')
  await page.getByRole('heading', { name: 'No founders found', exact: true }).waitFor()
  await go('/leaderboard?scope=domain&domain=1&mode=momentum')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByLabel('Sort rankings', { exact: true }).waitFor()
  assert.equal(await page.locator('.lb-table-scroll table').evaluate(el => getComputedStyle(el).display), 'block')
  panel = await filterPanel('Toggle ranking filters')
  await panel.getByRole('button', { name: 'Domain filter', exact: true }).click()
  await bounded(panel, 'Expanded mobile domain filter')
  assert.ok(await panel.locator('.lb-filter-field').evaluateAll(fields => fields.every(field => {
    const control = field.lastElementChild.getBoundingClientRect()
    return Math.abs(field.getBoundingClientRect().bottom - control.bottom) < 2
  })), 'Expanded and collapsed filter fields have no unused vertical space')
  await page.screenshot({ path: `${output}/mobile-filter.png` })
  await panel.getByRole('button', { name: 'Close filter', exact: true }).click()

  await go('/events')
  assert.equal(await button('My Events').count(), 1)
  assert.equal(await button('Saved').count(), 1)
  assert.equal(await page.locator('.events-view-count').count(), 0)
  panel = await filterPanel('Filters')
  await panel.getByLabel('Format', { exact: true }).selectOption('Online')
  await panel.getByRole('button', { name: 'Apply', exact: true }).click()
  assert.ok(await panel.isVisible())
  assert.equal(await button('Filters').getByText('1', { exact: true }).count(), 1)
  await panel.getByRole('button', { name: 'Clear', exact: true }).click()
  assert.ok(await panel.isVisible())
  await panel.getByRole('button', { name: 'Close filter', exact: true }).click()
  await page.getByRole('navigation', { name: 'Event pages', exact: true }).getByRole('button', { name: 'Next page', exact: true }).click()
  await page.getByLabel('Search events', { exact: true }).fill('no-such-event')
  assert.equal(await page.locator('.events-card').count(), 0)
  await page.getByLabel('Search events', { exact: true }).fill('')
  assert.match(await page.locator('.events-pagination').innerText(), /Showing 1[–-]10/)
  const event = page.getByRole('button', { name: /^View details:/ }).first()
  await event.click()
  await bounded(page.locator('.events-dialog[open]'), 'Event details')
  await page.locator('.events-dialog[open]').evaluate(el => { el.scrollTop = el.scrollHeight })
  await bounded(button('Close events popup'), 'Sticky event close control')
  await button('Close events popup').click()

  await go('/achievements')
  await page.getByRole('button', { name: /^View .* badge$/ }).first().click()
  const achievement = page.locator('.achievements-dialog[open]')
  await bounded(achievement, 'Achievement details')
  await achievement.evaluate(el => { el.scrollTop = el.scrollHeight })
  await bounded(achievement.locator('.ui-dialog-heading'), 'Sticky achievement heading')
  await button('Close achievement details').click()

  await go('/profile')
  await button('Edit profile').click()
  await bounded(page.locator('.pf-dialog[open]'), 'Edit profile')
  await page.getByRole('dialog', { name: 'Edit profile', exact: true }).getByRole('button', { name: 'Cancel', exact: true }).click()

  await go('/chats?view=all')
  assert.equal(await page.locator('.chats-all__count').count(), 0)
  await page.getByRole('navigation', { name: 'Chat history pagination', exact: true }).getByRole('button', { name: 'Next page', exact: true }).click()
  assert.match(await page.locator('.projects-grid-pagination > p').innerText(), /Showing 11[–-]12/)
  await page.getByLabel('Search all chats', { exact: true }).fill('Layout chat 12')
  await page.getByLabel('Search all chats', { exact: true }).press('Enter')
  assert.match(await page.locator('.projects-grid-pagination > p').innerText(), /Showing 1[–-]1/)
  await button('Edit chat: Layout chat 12').click()
  await page.getByLabel('Chat name', { exact: true }).fill('Updated layout conversation')
  await button('Rename chat').click()
  assert.ok(page.url().includes('view=all'), 'Editing a chat does not open it')
  await page.getByLabel('Search all chats', { exact: true }).fill('Updated layout conversation')
  await page.getByLabel('Search all chats', { exact: true }).press('Enter')
  await page.screenshot({ path: `${output}/chat-card-mobile.png` })
  await button('Delete chat: Updated layout conversation').click()
  await page.getByRole('dialog', { name: 'Delete this chat?' }).getByRole('button', { name: 'Cancel', exact: true }).click()
  assert.ok(page.url().includes('view=all'), 'Cancelling a row action does not open it')
  await page.getByLabel('Search all chats', { exact: true }).fill('no-such-chat')
  await page.getByLabel('Search all chats', { exact: true }).press('Enter')
  await page.getByText('No chats match your search or filters', { exact: true }).waitFor()

  await go('/dashboard?notifications=1')
  await page.getByRole('dialog', { name: 'Notifications', exact: true }).waitFor()
  panel = await filterPanel('Filter notifications')
  await panel.getByLabel('Notification category', { exact: true }).selectOption('events')
  await panel.getByRole('button', { name: 'Apply', exact: true }).click()
  assert.ok(await panel.isVisible(), 'Nested notification filters stay open after Apply')
  await panel.getByRole('button', { name: 'Close filter', exact: true }).click()
  await button('Close notifications').click()

  for (const route of ['/roadmap', '/social', '/guild']) {
    await go(route)
    assert.equal(await page.locator('.app-shell--standard-ui').count(), 0, `${route} is excluded from shared styles`)
  }
  assert.deepEqual(errors, [])
  console.log('PASS: included screens at 320–1440px; draft/apply/clear filters; nested popovers; live search; removed counts; mobile cards; bounded dialogs; excluded screens unchanged.')
} catch (error) {
  await page.screenshot({ path: `${output}/failure.png` }).catch(() => {})
  throw error
} finally {
  await browser.close()
  await new Promise(resolve => server.httpServer.close(resolve))
}
