import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'
import { chromium } from 'playwright'
import { DEMO_CREDENTIALS } from '../src/features/authentication/services/mock_auth.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const origin = 'http://127.0.0.1:5202'
const executablePath = process.env.LABX_BROWSER_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
const server = await preview({ root, envDir: false, logLevel: 'error', preview: { host: '127.0.0.1', port: 5202, strictPort: true } })
let browser
try {
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const go = path => page.goto(origin + path)
  const button = name => page.getByRole('button', { name, exact: true })
  const assertNoNotice = async label => assert.equal(await page.locator('.chats-page .sharp-notice').count(), 0, label)
  const send = async text => {
    await page.getByLabel('Message Zenith', { exact: true }).fill(text)
    await button('Send message').click()
    await page.locator('.sharp-message--assistant').waitFor()
    await page.getByText('Preparing a reply', { exact: true }).waitFor({ state: 'hidden' })
  }
  await go('/login')
  await page.getByLabel('Email Address', { exact: true }).fill(DEMO_CREDENTIALS.email)
  await page.getByLabel('Password', { exact: true }).fill(DEMO_CREDENTIALS.password)
  await page.locator('button[type=submit]').click()
  await page.waitForURL('**/dashboard')
  await go('/chats')
  await page.waitForURL(url => url.searchParams.has('chat'))
  await send('Business Idea')
  const savedId = new URL(page.url()).searchParams.get('chat')
  await button('New chat').click()
  await page.getByRole('heading', { name: 'New chat', exact: true }).waitFor()
  await send('Temporary discussion')
  const deletedId = new URL(page.url()).searchParams.get('chat')
  await button('View all chats').click()
  await button('Delete chat: Temporary discussion').click()
  await page.getByRole('dialog', { name: 'Delete this chat?' }).getByRole('button', { name: 'Delete chat', exact: true }).click()
  await page.waitForURL(url => url.searchParams.get('chat') === savedId && url.searchParams.get('view') === 'all')
  await button('Temporary discussion').waitFor({ state: 'hidden' })
  await assertNoNotice('Deleting the active conversation must not report it as unavailable')
  assert.equal(await page.locator('.chats-table tbody tr').count(), 1)
  const workspace = await page.locator('.chats-workspace--all').boundingBox()
  const table = await page.locator('.chats-table-scroll').boundingBox()
  assert.ok(Math.abs(workspace.x - table.x) < 1 && Math.abs(workspace.width - table.width) < 1, 'Chat history fills the workspace')

  for (const chatId of [deletedId, 'missing-or-other-account-chat']) {
    await go(`/chats?chat=${encodeURIComponent(chatId)}&view=all&prompt=quest`)
    await page.locator('.chats-all').waitFor()
    await page.waitForURL(url => url.searchParams.get('chat') !== chatId && !url.searchParams.has('prompt'))
    await assertNoNotice('Stale chat links recover without leaving a notice in All chats')
    assert.equal(await page.locator('.chats-table tbody tr').count(), 1, 'Saved history survives stale links')
    await button('Back to chat').click()
    await page.getByRole('heading', { name: 'New chat', exact: true }).waitFor()
    await assertNoNotice('Recovered drafts have no stale warning')
    assert.equal(await page.locator('.sharp-message').count(), 0, 'An unavailable chat does not open or send messages')
    await button('View all chats').click()
    await button('Business Idea').click()
    await page.waitForURL(url => url.searchParams.get('chat') === savedId && !url.searchParams.has('view'))
    await page.locator('.sharp-message--user').filter({ hasText: 'Business Idea' }).waitFor()
  }
  assert.deepEqual(errors, [])
  console.log('Chat navigation: active deletion, stale links, saved history, and full-width layout passed.')
} finally { await browser?.close(); await server.close() }
