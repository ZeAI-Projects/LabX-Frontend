import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 5254, strictPort: true } })
await server.listen()
let browser
try {
  const executablePath = process.env.LABX_BROWSER_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('http://127.0.0.1:5254/login')
  await page.evaluate(async () => {
    const { mockAuth, DEMO_CREDENTIALS } = await import('/src/features/authentication/services/mock_auth.js')
    await mockAuth.login(DEMO_CREDENTIALS.email, DEMO_CREDENTIALS.password)
  })
  await page.goto('http://127.0.0.1:5254/achievements')
  const panel = page.locator('.ui-filter-panel')
  const open = () => page.getByRole('button', { name: 'Filter achievements', exact: true }).click()
  const close = () => page.getByRole('button', { name: 'Close filter', exact: true }).click()
  const choose = async label => {
    await page.getByRole('combobox', { name: 'Sort achievements', exact: true }).click()
    await page.getByRole('option', { name: label, exact: true }).click()
    await panel.getByRole('button', { name: 'Apply', exact: true }).click()
    await close()
  }
  const names = () => page.locator('.achievement-card h3').allTextContents()
  for (const [tab, options] of [
    ['Unearned', ['Highest progress', 'Lowest progress', 'Name A to Z', 'Name Z to A']],
    ['Earned', ['Recently earned', 'Oldest earned', 'Name A to Z', 'Name Z to A']],
  ]) {
    await page.locator('.achievements-filters').getByRole('button', { name: new RegExp('^' + tab) }).click()
    await open()
    await page.getByRole('combobox', { name: 'Sort achievements', exact: true }).click()
    assert.deepEqual(await page.getByRole('option').allTextContents(), options)
    await page.keyboard.press('Escape')
    await close()
    for (const option of options) {
      await open()
      await choose(option)
      const visibleNames = await names()
      assert.ok(visibleNames.length > 1, 'The fixture exercises ordering across multiple badges')
      if (option === 'Name A to Z' || option === 'Name Z to A') {
        assert.deepEqual(visibleNames, [...visibleNames].sort((a, b) => (option === 'Name A to Z' ? 1 : -1) * a.localeCompare(b)))
      } else {
        const values = option.includes('progress')
          ? await page.locator('.achievement-card__progress strong').evaluateAll(nodes => nodes.map(node => parseInt(node.textContent)))
          : await page.locator('.achievement-card time').evaluateAll(nodes => nodes.map(node => Date.parse(node.dateTime)))
        const ascending = option === 'Lowest progress' || option === 'Oldest earned'
        assert.deepEqual(values, [...values].sort((a, b) => ascending ? a - b : b - a))
      }
    }
    await open()
    await panel.getByRole('button', { name: 'Clear', exact: true }).click()
    assert.match(await page.getByRole('combobox', { name: 'Sort achievements', exact: true }).innerText(), new RegExp(options[0]))
    await choose(options[1])
  }
  await page.locator('.achievements-filters').getByRole('button', { name: /^Unearned/ }).click()
  await open()
  assert.match(await page.getByRole('combobox', { name: 'Sort achievements', exact: true }).innerText(), /Lowest progress/)
  await close()
  await page.locator('.achievements-filters').getByRole('button', { name: /^Earned/ }).click()
  await open()
  assert.match(await page.getByRole('combobox', { name: 'Sort achievements', exact: true }).innerText(), /Oldest earned/)
  assert.deepEqual(errors, [])
  console.log('Achievement sort options, ordering, tab-specific defaults and independent selections passed.')
} finally {
  await browser?.close()
  await server.close()
}
