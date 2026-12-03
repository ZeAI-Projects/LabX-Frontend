import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'
import { chromium } from 'playwright'
import { DEMO_CREDENTIALS } from '../src/features/authentication/services/mock_auth.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = fileURLToPath(new URL('../test-results/profile-pending-fixes/', import.meta.url))
const origin = 'http://127.0.0.1:5218'
const executablePath = process.env.LABX_BROWSER_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync)
await mkdir(output, { recursive: true })
const server = await preview({ root, envDir: false, logLevel: 'error', preview: { host: '127.0.0.1', port: 5218, strictPort: true } })
let browser
let page
try {
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) })
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${origin}/login`)
  await page.getByLabel('Email Address', { exact: true }).fill(DEMO_CREDENTIALS.email)
  await page.getByLabel('Password', { exact: true }).fill(DEMO_CREDENTIALS.password)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL(`${origin}/dashboard`)
  await page.goto(`${origin}/profile`)
  await page.getByRole('button', { name: 'Edit profile', exact: true }).waitFor()
  assert.equal(await page.getByText('Your profile, your pace', { exact: true }).count(), 0)
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 })
    const content = page.locator('.pf-panel-content--empty-details')
    await content.scrollIntoViewIfNeeded()
    const centered = await content.evaluate(element => {
      const box = element.getBoundingClientRect()
      const empty = element.querySelector('.pf-empty').getBoundingClientRect()
      return Math.abs((box.top + box.bottom) / 2 - (empty.top + empty.bottom) / 2) < 2
        && Math.abs((box.left + box.right) / 2 - (empty.left + empty.right) / 2) < 2
    })
    assert.ok(centered, `Story empty state is centered at ${width}px`)
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByRole('button', { name: 'Edit profile', exact: true }).click()
  const edit = page.getByRole('dialog', { name: 'Edit profile', exact: true })
  await edit.getByRole('button', { name: 'Details', exact: true }).click()
  const info = edit.getByRole('button', { name: 'More information about Fundraising status', exact: true })
  await info.hover()
  assert.match(await edit.getByRole('tooltip').innerText(), /currently raising/)
  await edit.getByLabel('Fundraising status', { exact: true }).hover()
  assert.equal(await edit.getByRole('tooltip').count(), 0)
  await info.focus()
  assert.match(await edit.getByRole('tooltip').innerText(), /currently raising/)
  await info.press('Escape')
  assert.equal(await edit.getByRole('tooltip').count(), 0)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Founder Passport', exact: true }).click()
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 })
    const geometry = await page.locator('.pf-passport-hero').evaluate(hero => {
      const intro = hero.querySelector('.pf-passport-intro')
      const description = intro.querySelector('p').getBoundingClientRect()
      const status = intro.querySelector('.pf-status').getBoundingClientRect()
      const actions = intro.querySelector('.pf-inline-actions').getBoundingClientRect()
      const glow = getComputedStyle(hero.querySelector('.pf-passport-preview-area'), '::before')
      return { firstGap: status.top - description.bottom, secondGap: actions.top - status.bottom,
        aligned: Math.abs(description.left - status.left) < 1 && Math.abs(status.left - actions.left) < 1,
        glowWidth: parseFloat(glow.width), clipped: getComputedStyle(hero).overflow === 'hidden' }
    })
    assert.equal(geometry.firstGap, 16, 'Description and status have a consistent gap')
    assert.equal(geometry.secondGap, 16, 'Status and apply button have a consistent gap')
    assert.ok(geometry.aligned && geometry.glowWidth <= 270 && geometry.clipped)
    await page.screenshot({ path: `${output}passport-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByRole('button', { name: /Founder Passport preview for/ }).hover()
  const identity = page.getByRole('dialog', { name: 'Your Founder Identity', exact: true })
  await identity.waitFor()
  const corners = await identity.locator('.pf-passport-card__face').evaluateAll(faces => faces.map(face => getComputedStyle(face).borderRadius))
  assert.deepEqual(corners, ['20px', '20px'], 'Both animated card faces retain rounded corners')
  await page.screenshot({ path: `${output}identity.png`, fullPage: true })
  await page.mouse.move(0, 0)
  await page.keyboard.press('Escape')
  await identity.waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: 'Apply for Founder Passport', exact: true }).click()
  const application = page.getByRole('dialog', { name: 'Founder Passport application', exact: true })
  await application.getByLabel('Legal name', { exact: true }).fill(' ')
  await application.getByLabel('Contact email', { exact: true }).fill('invalid')
  await application.getByLabel('Portfolio / evidence link (optional)', { exact: true }).fill('http://example.org')
  await application.getByRole('button', { name: 'Submit application', exact: true }).click()
  async function checkInline(label) {
    const control = application.getByLabel(label, { exact: true })
    assert.equal(await control.getAttribute('aria-invalid'), 'true', `${label} is marked invalid`)
    const errorId = await control.getAttribute('aria-describedby')
    const message = application.locator(`[id="${errorId}"]`)
    assert.ok(await message.innerText(), `${label} has an associated error`)
    const controlBox = await control.boundingBox()
    assert.ok((await message.boundingBox()).y >= controlBox.y + controlBox.height, `${label} error is beneath its control`)
  }
  for (const label of ['Legal name', 'Contact email', 'Country', 'Founder story', 'Portfolio / evidence link (optional)', 'Supporting evidence', 'I confirm these details and supporting files are mine to submit.']) await checkInline(label)
  assert.equal(await application.locator('.pf-message--error').count(), 0)
  const upload = application.getByLabel('Supporting evidence', { exact: true })
  for (const file of [
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Invalid type') },
    { name: 'large.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(1024 * 1024 + 1) },
  ]) {
    await upload.setInputFiles(file)
    await application.getByText('Reading supporting evidence…', { exact: true }).waitFor({ state: 'hidden' })
    await checkInline('Supporting evidence')
    assert.equal(await application.locator('.pf-message--error').count(), 0)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await upload.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${output}upload-errors-mobile.png`, fullPage: true })
  await application.getByLabel('Legal name', { exact: true }).fill('Founder')
  await application.getByLabel('Contact email', { exact: true }).fill(DEMO_CREDENTIALS.email)
  await application.getByLabel('Country', { exact: true }).fill('India')
  await application.getByLabel('Founder story', { exact: true }).fill('I am building my venture.')
  await application.getByLabel('Portfolio / evidence link (optional)', { exact: true }).fill('https://example.org')
  await upload.setInputFiles({ name: 'evidence.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nFounder evidence\n%%EOF') })
  await application.locator('.pf-file-list li').waitFor()
  await application.getByRole('checkbox').check()
  assert.equal(await application.locator('[aria-invalid="true"]').count(), 0, 'Correcting fields and uploads clears errors')
  await application.getByRole('button', { name: 'Save draft', exact: true }).click()
  await application.waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: 'Continue draft', exact: true }).click()
  await application.getByRole('button', { name: 'Submit application', exact: true }).click()
  await application.waitFor({ state: 'hidden' })
  assert.equal(await page.locator('[data-passport-status]').getAttribute('data-passport-status'), 'submitted')
  assert.deepEqual(errors, [])
  console.log('All seven pending profile fixes passed desktop/mobile browser checks; draft and submission passed.')
} catch (error) {
  if (page) await page.screenshot({ path: `${output}failure.png`, fullPage: true }).catch(() => {})
  throw error
} finally {
  await browser?.close()
  await new Promise(resolve => server.httpServer.close(resolve))
}
