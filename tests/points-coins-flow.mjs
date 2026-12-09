import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const origin = 'http://127.0.0.1:5294'
const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 5294, strictPort: true } })
await server.listen()
const executablePath = process.env.LABX_BROWSER_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(12000)
const errors = []
page.on('pageerror', error => errors.push(error.message))
const go = path => page.goto(origin + path)
async function login(email = 'founder@labx.demo') {
  await go('/login')
  await page.getByLabel('Email Address', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill('Demo1234!')
  await page.locator('button[type=submit]').click()
  await page.waitForURL('**/dashboard')
}
async function dashboard(points, coins) {
  await page.waitForFunction(({ points, coins }) => document.querySelector('[data-dashboard-stat="LabX Points"]')?.textContent.replaceAll(',', '') === String(points)
    && document.querySelector('[data-dashboard-stat="LabX Coins"]')?.textContent.replaceAll(',', '') === String(coins), { points, coins })
  await page.getByRole('button', { name: `${(points + coins).toLocaleString()} LabX Coins`, exact: true }).waitFor()
}
try {
  await login()
  await dashboard(450, 0)
  const projectId = await page.evaluate(async () => {
    const { projectStore } = await import('/src/features/projects/services/project_store.js')
    const project = projectStore.createProject('Points demo', 'demo-founder')
    projectStore.completeProject(project.id, { q1: 1, q2: 2, q3: 1, q4: 1, q5: 1, q6: 1, q7: 1, q8: 1 }, 'demo-founder')
    return project.id
  })
  await go(`/roadmap/${projectId}?milestone=discover-l1-m1`)
  await page.getByRole('button', { name: 'Transmit Mission Deliverable', exact: true }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('labx:points:v1:demo-founder'))?.transactions.some(entry => entry.metric === 'points' && entry.amount === 100))
  await go('/dashboard')
  await dashboard(550, 0)
  await page.evaluate(async () => {
    const { dailySideQuestStore } = await import('/src/features/dashboard/services/daily_side_quests.js')
    const user = { id: 'demo-founder', role: 'founder' }
    dailySideQuestStore.complete(user, 'learning-note', 'Test one assumption before expanding the pilot.', dailySideQuestStore.read(user).day)
  })
  await dashboard(550, 5)
  await page.reload()
  await dashboard(550, 5)
  await go('/achievements')
  assert.equal(await page.locator('.achievements-summary > div').filter({ hasText: 'LabX Points' }).locator('strong').innerText(), '550')
  await go('/profile')
  assert.equal(await page.locator('[data-profile-stat="LabX Points"]').innerText(), '550')
  await go('/leaderboard')
  assert.equal(await page.locator('[data-metric="labx-points"]').innerText(), '550')
  await page.getByRole('button', { name: '555 LabX Coins', exact: true }).waitFor()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.locator('.floating-xp').hover()
  await page.waitForFunction(() => document.querySelector('.floating-xp__amount strong')?.textContent === '555')
  // A second local mission updates an already-open leaderboard through the points event.
  await page.evaluate(async projectId => {
    const { roadmapStore } = await import('/src/features/roadmap/services/roadmap_store.js')
    roadmapStore.submitMission(projectId, 'demo-founder', 'discover-l1-m2', { submissionMode: 'manual', notes: 'Done' }, 'demo-founder')
  }, projectId)
  await page.waitForFunction(() => document.querySelector('[data-metric="labx-points"]')?.textContent === '650')
  await page.getByRole('button', { name: '655 LabX Coins', exact: true }).waitFor()
  await page.waitForFunction(() => document.querySelector('.floating-xp__amount strong')?.textContent === '655')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const duplicate = await page.evaluate(async projectId => {
    const { roadmapStore } = await import('/src/features/roadmap/services/roadmap_store.js')
    try { roadmapStore.submitMission(projectId, 'demo-founder', 'discover-l1-m2', { submissionMode: 'manual' }, 'demo-founder'); return false } catch { return true }
  }, projectId)
  assert.equal(duplicate, true)
  await go('/dashboard')
  await dashboard(650, 5)
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await login('review@labx.demo')
  const reviewCoins = await page.evaluate(async () => {
    const { getSideQuestCoinTotal } = await import('/src/features/dashboard/services/daily_side_quests.js')
    return getSideQuestCoinTotal({ id: 'demo-review-founder', role: 'founder' })
  })
  await dashboard(1800, reviewCoins)
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await login()
  await dashboard(650, 5)
  assert.deepEqual(errors, [])
  console.log('Points and coins: mission rewards, persistent balances, combined coin animation, all existing displays, duplicate protection and account isolation passed.')
} finally {
  await browser.close()
  await server.close()
}
