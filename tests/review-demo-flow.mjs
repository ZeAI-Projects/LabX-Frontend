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
const errors = []
page.on('pageerror', error => errors.push(error.message))
page.setDefaultTimeout(10000)
const go = async path => { await page.goto(origin + path); await page.locator('.app-shell').waitFor() }
try {
  await page.goto(origin + '/login')
  await page.getByRole('button', { name: 'Fill demo login' }).click()
  assert.equal(await page.getByLabel('Email Address', { exact: true }).inputValue(), 'review@labx.demo')
  await page.locator('button[type=submit]').click()
  await page.waitForURL('**/dashboard')
  await page.locator('.app-shell').waitFor()
  assert.ok((await page.locator('body').innerText()).includes('GreenLoop'))
  await page.screenshot({ path: `${output}/dashboard.png`, fullPage: true })
  for (const path of ['/roadmap', '/roadmap/review-greenloop', '/roadmap?join=1', '/leaderboard', '/achievements', '/events', '/chats', '/profile', '/profile?tab=passport', '/notifications', '/social', '/guild']) {
    await go(path)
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
  assert.equal(before.projects, 7)
  assert.equal(before.chats, 12)
  // A new tab restores the same persisted session and seeded content.
  const second = await context.newPage()
  await second.goto(origin + '/dashboard')
  await second.locator('.app-shell').waitFor()
  assert.equal(await second.evaluate(() => localStorage.getItem('labx:review-demo:seed:v1')), before.marker)
  await second.close()
  await page.setViewportSize({ width: 390, height: 844 })
  for (const path of ['/dashboard', '/profile', '/chats', '/leaderboard']) {
    await go(path)
    await page.screenshot({ path: `${output}/mobile-${path.slice(1)}.png`, fullPage: true })
  }
  assert.deepEqual(errors, [])
  console.log('Review demo: login, populated screens, persisted session, desktop and mobile passed.')
} finally {
  await browser.close()
  await new Promise(resolve => server.httpServer.close(resolve))
}
