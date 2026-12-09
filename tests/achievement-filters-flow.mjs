import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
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
  await page.locator('.achievement-card').first().waitFor()
  const apiState = await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js')
    const { mockAchievementsApi } = await import('/src/features/achievements/services/mock_achievements_api.js')
    return mockAchievementsApi.list(mockAuth.getUser(), { search: 'Event Explorer' }).data
  })
  assert.deepEqual(await page.locator('.achievements-summary strong').allTextContents(), [apiState.kpi.labx_points.toLocaleString(), String(apiState.kpi.total_earned_badges), String(apiState.kpi.total_unearned_badges)])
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
    ['Unearned', ['Highest progress', 'Name A to Z', 'Recently earned', 'Name Z to A']],
    ['Earned', ['Highest progress', 'Name A to Z', 'Recently earned', 'Name Z to A']],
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
        assert.deepEqual(values, [...values].sort((a, b) => b - a))
      }
    }
    await open()
    await panel.getByRole('button', { name: 'Clear', exact: true }).click()
    assert.match(await page.getByRole('combobox', { name: 'Sort achievements', exact: true }).innerText(), new RegExp(tab === 'Earned' ? 'Recently earned' : 'Highest progress'))
    await choose(tab === 'Earned' ? 'Name Z to A' : 'Name A to Z')
  }
  await page.locator('.achievements-filters').getByRole('button', { name: /^Unearned/ }).click()
  await open()
  assert.match(await page.getByRole('combobox', { name: 'Sort achievements', exact: true }).innerText(), /Name A to Z/)
  await close()
  await page.locator('.achievements-filters').getByRole('button', { name: /^Earned/ }).click()
  await open()
  assert.match(await page.getByRole('combobox', { name: 'Sort achievements', exact: true }).innerText(), /Name Z to A/)
  await close()
  await page.locator('.achievements-filters').getByRole('button', { name: /^Unearned/ }).click()
  const search = page.getByRole('searchbox', { name: 'Search achievements' })
  await search.fill('Attend 10 events')
  await search.press('Enter')
  assert.equal(await page.locator('.achievement-card').count(), 0, 'Requirement-only text does not match API search')
  await search.fill('Event Explorer')
  await search.press('Enter')
  assert.deepEqual(await names(), ['Event Explorer'])
  await page.getByRole('button', { name: 'View Event Explorer badge', exact: true }).click()
  assert.equal(new URL(page.url()).searchParams.get('badge'), apiState.achievements[0].achievement_uuid)
  const detail = page.getByRole('dialog', { name: 'Event Explorer', exact: true })
  await detail.waitFor()
  assert.equal(await detail.locator('.achievement-description p').innerText(), apiState.achievements[0].description)
  assert.equal(await detail.getByRole('progressbar').getAttribute('aria-valuenow'), String(apiState.achievements[0].current_progress))
  await mkdir('test-results/achievements-api', { recursive: true })
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 })
    assert.ok(await detail.evaluate(node => node.scrollWidth <= node.clientWidth + 1))
    await page.screenshot({ path: `test-results/achievements-api/detail-${width}.png` })
  }
  await page.getByRole('button', { name: 'Close achievement details', exact: true }).click()
  await page.goto('http://127.0.0.1:5254/achievements?badge=event-attendance-explorer')
  await page.getByRole('dialog', { name: 'Event Explorer', exact: true }).waitFor()
  await page.reload()
  await page.getByRole('dialog', { name: 'Event Explorer', exact: true }).waitFor()
  await page.goto('http://127.0.0.1:5254/achievements?badge=550e8400-e29b-41d4-a716-446655440099')
  await page.getByRole('dialog', { name: 'Achievement unavailable', exact: true }).getByRole('alert').waitFor()
  await page.getByRole('button', { name: 'Close achievement details', exact: true }).click()
  assert.equal(new URL(page.url()).searchParams.has('badge'), false)
  assert.deepEqual(errors, [])
  console.log('Swagger KPI mapping, supported sorting, name/description search, UUID details, legacy links, missing badges, and responsive dialogs passed.')
} finally {
  await browser?.close()
  await server.close()
}
