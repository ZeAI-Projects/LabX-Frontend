import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 5262, strictPort: true } })
await server.listen()
let browser
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.LABX_BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const go = path => page.goto('http://127.0.0.1:5262' + path)
  await mkdir('test-results/recovery-roadmap', { recursive: true })
  await go('/forgot-password')
  await page.getByLabel('Email Address', { exact: true }).fill('founder@labx.demo')
  await page.locator('button[type="submit"]').click()
  await page.waitForURL('**/reset-password')
  await page.getByRole('link', { name: 'Back to email address', exact: true }).click()
  await page.waitForURL('**/forgot-password')
  assert.equal(await page.getByLabel('Email Address', { exact: true }).inputValue(), 'founder@labx.demo')
  await page.locator('button[type="submit"]').click()
  await page.waitForURL('**/reset-password')
  const password = page.getByLabel('Enter New Password', { exact: true })
  const confirm = page.getByLabel('Confirm New Password', { exact: true })
  assert.equal(await password.isDisabled(), true)
  assert.equal(await confirm.isDisabled(), true)
  assert.equal(await password.getAttribute('placeholder'), 'Enter your new password')
  await page.getByLabel('Digit 1 of 6', { exact: true }).fill('000000')
  await page.locator('#reset-code-error').waitFor()
  assert.equal(await password.isDisabled(), true)
  await page.getByLabel('Digit 1 of 6', { exact: true }).fill('123456')
  await page.getByLabel('Verification code verified', { exact: true }).waitFor()
  assert.equal(await password.isEnabled(), true)
  assert.equal(await confirm.isEnabled(), true)
  assert.equal(await page.locator('.verification-digit[readonly]').count(), 6)
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 })
    const a = await password.boundingBox()
    const b = await confirm.boundingBox()
    assert.ok(Math.abs(a.y - b.y) < 1 && b.x > a.x + a.width, `Password fields share a row at ${width}`)
    const hint = await page.locator('#reset-password-requirements').evaluate(node => {
      const text = node.querySelector('.grid-text') || node.firstElementChild
      return { height: text.getBoundingClientRect().height, line: parseFloat(getComputedStyle(text).lineHeight), scroll: text.scrollWidth, width: text.clientWidth }
    })
    assert.ok(hint.height <= hint.line + 1, JSON.stringify(hint))
    if (width === 1440) assert.ok(hint.scroll <= hint.width + 1, 'Full desktop requirements fit')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await page.screenshot({ path: `test-results/recovery-roadmap/reset-${width}.png` })
  }
  await page.getByRole('link', { name: 'Back to email address', exact: true }).click()
  await page.getByRole('link', { name: 'Back to sign in', exact: true }).click()
  await page.waitForURL('**/login')
  await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js')
    const { REVIEW_DEMO_CREDENTIALS } = await import('/src/features/authentication/services/review_demo_config.js')
    await mockAuth.login(REVIEW_DEMO_CREDENTIALS.email, REVIEW_DEMO_CREDENTIALS.password)
  })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await go('/roadmap?view=joined&status=completed')
  const completed = page.locator('.projects-table--assignments tbody tr').first()
  await completed.waitFor()
  assert.equal(await completed.getAttribute('aria-disabled'), 'true')
  assert.equal(await completed.locator('[data-label="Status"]').innerText(), 'Completed')
  assert.equal(await completed.locator('[data-label="Status"] svg').count(), 1)
  assert.equal(await completed.locator('[data-label="Mission"] a, [data-label="Project"] a').count(), 0)
  assert.equal(await completed.getByRole('button', { name: /^Leave / }).isDisabled(), true)
  const before = page.url()
  await completed.locator('[data-label="Mission"]').click({ force: true })
  assert.equal(page.url(), before)
  assert.match(await completed.locator('[data-label="Allocation(%)"]').innerText(), /^\d+(\.\d+)?%$/)
  await page.screenshot({ path: 'test-results/recovery-roadmap/joined.png' })
  await go('/roadmap?view=sent')
  await page.locator('.mission-requests-table--sent').waitFor()
  const alignment = await page.locator('.mission-requests-table--sent th, .mission-requests-table--sent td').evaluateAll(cells => cells.every(cell => getComputedStyle(cell).textAlign === 'left'))
  assert.equal(alignment, true, 'Sent requests columns are left aligned')
  await page.getByRole('columnheader', { name: /Allocation\(%\)/ }).waitFor()
  assert.doesNotMatch(await page.locator('main').innerText(), /Assigned after joining|Percentage allocated/)
  const allocationHeading = page.getByRole('columnheader', { name: /Allocation\(%\)/ })
  assert.equal(await allocationHeading.locator('.grid-sort-label').evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, 'Allocation heading is fully visible')
  await page.screenshot({ path: 'test-results/recovery-roadmap/sent.png' })
  const creditedCount = await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js')
    const { projectStore } = await import('/src/features/projects/services/project_store.js')
    const { roadmapStore } = await import('/src/features/roadmap/services/roadmap_store.js')
    const user = mockAuth.getUser()
    const answers = projectStore.listProjects(user.id).find(item => item.assessment_completed).assessment_answers
    const project = projectStore.createProject('Placement credit check', user.id)
    projectStore.completeProject(project.id, answers, user.id)
    const notes = 'We interviewed the intended users, documented their needs, and compared our findings with existing alternatives.'
    return roadmapStore.submitMission(project.id, user.id, 'discover-l1-m1', {
      notes, url: 'https://example.test/evidence', file: null,
      placement: { stageIndex: 0, level: 2, evidence: [{ stageIndex: 0, level: 1, notes, url: 'https://example.test/level-1' }] },
    }, user.id).creditedCount
  })
  assert.equal(creditedCount, 2)
  await go('/dashboard')
  await page.locator('#dashboard-roadmap').waitFor()
  const options = await page.locator('#dashboard-roadmap option').evaluateAll(items => items.map(item => item.value))
  let sawZero = false
  let sawCredits = false
  for (const id of options) {
    await page.locator('#dashboard-roadmap').selectOption(id)
    const credits = page.locator('[data-dashboard-stat="Placement credits"]')
    if (await credits.count()) {
      assert.ok(Number((await credits.innerText()).replaceAll(',', '')) > 0)
      sawCredits = true
    } else {
      sawZero = true
      assert.equal(await page.locator('.db-progress-breakdown > div').count(), 2)
    }
    if (sawZero && sawCredits) break
  }
  assert.ok(sawZero && sawCredits, 'Zero credits are hidden; earned placement credits remain visible')
  assert.deepEqual(errors, [])
  console.log('PASS: recovery back/OTP/side-by-side layout, completed assignments, allocation labels, sent alignment, and conditional placement credits')
} finally {
  await browser?.close()
  await server.close()
}
