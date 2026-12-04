import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 5258, strictPort: true } })
await server.listen()
let browser
try {
  const executablePath = process.env.LABX_BROWSER_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Kolkata', reducedMotion: 'reduce' })
  page.setDefaultTimeout(8000)
  await page.clock.setFixedTime(new Date('2026-10-20T06:00:00Z'))
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const go = path => page.goto('http://127.0.0.1:5258' + path)
  await mkdir('test-results/general-updates', { recursive: true })
  const shot = name => page.screenshot({ path: `test-results/general-updates/${name}.png` })
  await go('/login')
  const userId = await page.evaluate(async () => {
    const { mockAuth, DEMO_CREDENTIALS } = await import('/src/features/authentication/services/mock_auth.js')
    await mockAuth.login(DEMO_CREDENTIALS.email, DEMO_CREDENTIALS.password)
    return mockAuth.getUser().id
  })
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 })
    await go('/leaderboard')
    const region = page.locator('.lb-table-scroll')
    await region.waitFor()
    await region.scrollIntoViewIfNeeded()
    const pinned = region.locator('[data-personal-position="pinned"]')
    await pinned.waitFor()
    assert.equal(await pinned.getAttribute('aria-hidden'), 'false')
    assert.equal(await region.locator('th,td').evaluateAll(nodes => nodes.every(node => getComputedStyle(node).textAlign === 'left')), true)
    await shot(`rank-pinned-${width}`)
    await region.evaluate(element => { element.scrollTop = 150 })
    assert.equal(await pinned.getAttribute('aria-hidden'), 'false')
    const natural = region.locator(`tr[data-founder-id="${userId}"]:not([data-personal-position])`)
    assert.equal(await natural.locator('td').first().evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(32, 53, 75)', 'Your rank stays highlighted')
    await natural.evaluate(element => {
      const region = element.closest('.lb-table-scroll')
      region.scrollTop += element.getBoundingClientRect().top - region.querySelector('thead').getBoundingClientRect().bottom
    })
    await page.waitForFunction(() => document.querySelector('[data-personal-position="pinned"]')?.getAttribute('aria-hidden') === 'true')
    assert.equal(await natural.isVisible(), true)
    await shot(`rank-natural-${width}`)
    await region.evaluate(element => { element.scrollTop = 0 })
    await page.waitForFunction(() => document.querySelector('[data-personal-position="pinned"]')?.getAttribute('aria-hidden') === 'false')
    await page.getByRole('button', { name: 'How rankings work', exact: true }).click()
    const rules = page.getByRole('dialog', { name: 'How rankings work' })
    assert.equal(await rules.locator('.lb-rules-list li').count(), 4)
    assert.equal(await rules.locator('.lb-rules-list').evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length), 2)
    await shot(`rules-${width}`)
    await page.getByRole('button', { name: 'Close ranking rules' }).click()
    const rankingUrl = page.url()
    const savedScroll = await region.evaluate(node => node.scrollTop)
    await page.locator('.lb-podium-person h3 .person-link').first().click()
    await page.getByRole('dialog', { name: /profile$/ }).waitFor()
    assert.equal(page.url(), rankingUrl)
    await page.locator('.pf-public-profile .pf-detail-group').first().waitFor()
    assert.equal(await page.locator('.pf-public-profile .pf-project').count(), 1)
    assert.equal(await page.locator('.pf-public-profile .pf-badge').count(), 2)
    assert.equal(await page.locator('.pf-public-profile').getByText(/Demo profile/).count(), 0)
    assert.equal(page.context().pages().length, 1)
    await shot(`public-profile-${width}`)
    await page.getByRole('button', { name: 'Close profile', exact: true }).click()
    assert.equal(page.url(), rankingUrl)
    assert.equal(await region.evaluate(node => node.scrollTop), savedScroll)
    await go('/achievements')
    await page.locator('.achievement-card').first().waitFor()
    assert.equal(await page.locator('.achievements-demo-note').count(), 0)
    await page.locator('.achievements-filters').getByRole('button', { name: /^Earned/ }).click()
    await shot(`achievement-cards-${width}`)
    await page.locator('.achievement-card__description').first().click()
    const cardHeights = await page.locator('.achievement-card').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height))
    assert.ok(Math.max(...cardHeights) < 380, `Achievement cards are compact: ${JSON.stringify(await page.locator('.achievement-card').first().evaluate(node => [...node.children].map(child => ({ name: child.className || child.tagName, height: child.getBoundingClientRect().height, margin: getComputedStyle(child).margin, whiteSpace: getComputedStyle(child.querySelector('.grid-text') || child).whiteSpace }))))}`)
    const badge = page.locator('.achievements-dialog')
    await badge.getByRole('heading', { name: 'Description', exact: true }).waitFor()
    assert.equal(await badge.locator('.achievements-dialog__action').count(), 0)
    assert.equal(await badge.locator('.medal').count(), 0)
    const criteria = badge.locator('.achievements-badge-facts .grid-text').last()
    if (await criteria.evaluate(node => node.scrollWidth > node.clientWidth + 1)) {
      await criteria.hover()
      const tooltip = page.getByRole('tooltip')
      await tooltip.waitFor()
      assert.equal(await tooltip.textContent(), await criteria.textContent())
      assert.equal(await tooltip.evaluate(node => node.matches(':popover-open')), true, 'Tooltip appears above the dialog')
      await page.keyboard.press('Escape')
    }
    await shot(`earned-detail-${width}`)
    await page.getByRole('button', { name: 'Close achievement details' }).click()
  }
  await go('/login')
  await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js')
    const { REVIEW_DEMO_CREDENTIALS } = await import('/src/features/authentication/services/review_demo_config.js')
    await mockAuth.login(REVIEW_DEMO_CREDENTIALS.email, REVIEW_DEMO_CREDENTIALS.password)
  })
  await go('/roadmap?view=available')
  const roadmapUrl = page.url()
  await page.locator('.mission-opportunities-table .person-link').first().click()
  await page.locator('.person-profile-dialog .pf-public-profile').waitFor()
  assert.equal(page.url(), roadmapUrl, 'Profiles preserve the roadmap section too')
  await page.getByRole('button', { name: 'Close profile', exact: true }).click()
  assert.equal(await page.locator('.mission-opportunities-table').isVisible(), true)
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 })
    await go('/events')
    await page.locator('.events-card').first().waitFor()
    const heights = await page.locator('.events-card').evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().height)))
    assert.equal(new Set(heights).size, 1)
    assert.ok(Math.max(...heights) < 500, 'Event cards are compact')
    assert.equal(await page.locator('.events-page-footnote').count(), 0)
    await shot(`events-${width}`)
    assert.equal(await page.locator('[title]:not([title=""])').count(), 0, 'Native title hints are replaced')
    await page.getByRole('button', { name: 'Saved', exact: true }).hover()
    await page.locator('.grid-text-tooltip').getByText('Saved', {exact:true}).waitFor()
    await page.keyboard.press('Escape')
    const clipped = page.locator('.events-card__description .grid-text').first()
    await clipped.hover()
    if (await clipped.evaluate(node => node.scrollWidth > node.clientWidth + 1)) {
      await page.getByRole('tooltip').waitFor()
      assert.equal(await page.getByRole('tooltip').textContent(), await clipped.textContent())
      await page.keyboard.press('Escape')
    }
    for (const name of ['Saved', 'Completed', 'Past Events']) {
      await page.getByRole('button', { name, exact: true }).click()
      const dialog = page.locator('.events-collection-dialog')
      await dialog.waitFor()
      const boxes = await dialog.evaluate(node => {
        const title = node.querySelector('.events-collection-toolbar h2').getBoundingClientRect()
        const search = node.querySelector('.events-collection-toolbar .events-search-field').getBoundingClientRect()
        const close = node.querySelector('.events-collection-close').getBoundingClientRect()
        return { aligned: Math.abs(title.top + title.height / 2 - search.top - search.height / 2) < 2, closeAbove: close.bottom <= title.top }
      })
      assert.ok(boxes.aligned && boxes.closeAbove)
      const row = dialog.locator('.events-list-row').first()
      if (await row.count()) {
        assert.equal(await row.locator('.events-list-row__labels .events-status').count(), 1)
        assert.equal(await row.locator('.events-list-row__labels .events-list-row__format').count(), 1)
      }
      await shot(`${name.replaceAll(' ', '-')}-${width}`)
      await page.getByRole('button', { name: 'Close events popup' }).click()
    }
  }
  assert.deepEqual(errors, [])
  console.log('Profiles, floating ranks, grid alignment, readonly achievements, card wrapping, and collection layouts passed.')
} finally {
  await browser?.close()
  await server.close()
}
