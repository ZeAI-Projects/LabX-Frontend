import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { preview } from 'vite'
import { chromium } from 'playwright'

const origin = 'http://127.0.0.1:5226'
const output = 'test-results/review-demo'
await mkdir(output, { recursive: true })
const server = await preview({ logLevel: 'error', preview: { host: '127.0.0.1', port: 5226, strictPort: true } })
const browser = await chromium.launch({ headless: true, executablePath: process.env.LABX_BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
const page = await context.newPage()
await page.clock.setFixedTime(new Date('2026-12-03T06:30:00Z'))
const errors = []
page.on('pageerror', error => errors.push(error.message))
page.setDefaultTimeout(10000)
const go = async path => { await page.goto(origin + path); await page.locator('.app-shell').waitFor() }
try {
  await page.goto(origin + '/login')
  await page.getByLabel('Email Address', { exact: true }).fill('review@labx.demo')
  await page.getByLabel('Password', { exact: true }).fill('Demo1234!')
  assert.equal(await page.getByLabel('Email Address', { exact: true }).inputValue(), 'review@labx.demo')
  await page.locator('button[type=submit]').click()
  await page.waitForURL('**/dashboard')
  await page.locator('.app-shell').waitFor()
  assert.ok((await page.locator('body').innerText()).includes('GreenLoop'))
  const badges = page.locator('.db-badge-card')
  assert.equal(await badges.count(), 3)
  assert.equal(await page.locator('.db-badge-card.is-earned').count(), 0)
  assert.ok((await badges.evaluateAll(cards => cards.map(card => card.getAttribute('aria-label')))).every(label => label.includes('unearned')))
  const progress = await badges.getByRole('progressbar').evaluateAll(bars => bars.map(bar => Number(bar.getAttribute('aria-valuenow')) / Number(bar.getAttribute('aria-valuemax'))))
  assert.deepEqual(progress, [...progress].sort((a, b) => b - a))
  assert.equal(await page.getByText('Roadmap progress belongs to the selected project. Points and badges reflect your account.', { exact: true }).count(), 0)
  const events = page.getByRole('region', { name: 'Upcoming events', exact: true })
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    for (const tab of ['For you', 'My events']) {
      await events.getByRole('button', { name: tab, exact: true }).click()
      assert.equal(await events.locator('.db-event-list > li').count(), 3)
      const starts = await events.locator('time').evaluateAll(elements => elements.map(element => Date.parse(element.dateTime)))
      assert.ok(starts.every(start => start > Date.parse('2026-12-03T06:30:00Z')))
      assert.deepEqual(starts, [...starts].sort((a, b) => a - b))
      const bounds = await events.boundingBox()
      const last = await events.locator('.db-event-list > li').last().boundingBox()
      assert.ok(last.y + last.height <= bounds.y + bounds.height, `All three events fit at ${width}px`)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    }
  }
  assert.equal(await page.locator('#dashboard-roadmap option').count(), 18)
  await page.screenshot({ path: `${output}/dashboard.png`, fullPage: true })
  for (const path of ['/roadmap', '/roadmap/review-greenloop', '/roadmap?join=1', '/leaderboard', '/achievements', '/events', '/chats', '/profile', '/profile?tab=passport', '/notifications', '/social', '/guild']) {
    await go(path)
    if (path === '/social') await page.locator('.social-post').first().waitFor()
    await page.screenshot({ path: `${output}/${path.replaceAll(/[^a-z0-9]/g, '-')}.png`, fullPage: true })
    assert.ok((await page.locator('body').innerText()).length > 150, `Rendered ${path}`)
  }
  await go('/chats')
  assert.ok((await page.locator('body').innerText()).includes('GreenLoop pilot plan'))
  await go('/profile')
  assert.ok((await page.locator('body').innerText()).includes('Alex Morgan'))
  const before = await page.evaluate(() => ({
    marker: localStorage.getItem('labx:review-demo:seed:v1'),
    projects: JSON.parse(localStorage.getItem('labx:projects:v1:demo-review-founder')).projects.length,
    chats: JSON.parse(localStorage.getItem('labx:sharp:v1:demo-review-founder')).sessions.filter(item => item.messages.length).length,
  }))
  assert.equal(before.projects, 18)
  assert.equal(before.chats, 23)
  await go('/guild')
  assert.equal(await page.locator('.demo-guild-grid article').count(), 15)
  await go('/social')
  await page.locator('.social-post').first().waitFor()
  assert.equal(await page.locator('.social-post').count(), 20)
  // A new tab restores the same persisted session and seeded content.
  const second = await context.newPage()
  await second.goto(origin + '/dashboard')
  await second.locator('.app-shell').waitFor()
  assert.equal(await second.evaluate(() => localStorage.getItem('labx:review-demo:seed:v1')), before.marker)
  await second.close()
  await page.setViewportSize({ width: 390, height: 844 })
  for (const path of ['/dashboard', '/profile', '/chats', '/leaderboard', '/social', '/guild']) {
    await go(path)
    if (path === '/social') await page.locator('.social-post').first().waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${path} fits mobile`)
    await page.screenshot({ path: `${output}/mobile-${path.slice(1)}.png`, fullPage: true })
  }
  assert.deepEqual(errors, [])
  console.log('Review demo: login, populated screens, persisted session, desktop and mobile passed.')
} finally {
  await browser.close()
  await new Promise(resolve => server.httpServer.close(resolve))
}
