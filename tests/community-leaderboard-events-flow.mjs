import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 5257, strictPort: true } })
await server.listen()
let browser
try {
  const executablePath = process.env.LABX_BROWSER_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Kolkata', reducedMotion: 'reduce' })
  await page.clock.setFixedTime(new Date('2026-10-14T06:00:00Z'))
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const go = path => page.goto('http://127.0.0.1:5257' + path)
  await mkdir('test-results/community-updates', { recursive: true })
  await go('/login')
  await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js')
    const { REVIEW_DEMO_CREDENTIALS } = await import('/src/features/authentication/services/review_demo_config.js')
    await mockAuth.login(REVIEW_DEMO_CREDENTIALS.email, REVIEW_DEMO_CREDENTIALS.password)
  })
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 })
    for (const path of ['/guild', '/social']) {
      await go(path)
      const box = page.locator('.feature-coming-soon__box')
      await box.getByRole('heading', { name: 'Coming soon' }).waitFor()
      await box.getByText('Under development', { exact: true }).waitFor()
      assert.equal(await page.locator('.demo-guild-grid, .social-page').count(), 0)
      const bounds = await box.boundingBox()
      const area = await page.locator('#app-page-content').boundingBox()
      assert.ok(Math.abs(bounds.x + bounds.width / 2 - area.x - area.width / 2) < 2)
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width)
      await page.screenshot({ path: `test-results/community-updates/${path.slice(1)}-${width}.png` })
    }
  }
  await go('/login')
  const ownedDomains = await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js')
    const { projectStore, projectsKey } = await import('/src/features/projects/services/project_store.js')
    const { getLeaderboardSnapshot, LEADERBOARD_DOMAINS } = await import('/src/features/leaderboard/services/mock_leaderboard.js')
    const { user } = await mockAuth.register('filters@community.demo', 'RoadmapPass1!', 'Calendar Founder', { role: 'founder' })
    for (const q1 of [1, 2]) {
      projectStore.createProject(`Project ${q1}`, user.id)
    }
    // Completed legacy domains exercise founders shared across two boards.
    const saved = JSON.parse(localStorage.getItem(projectsKey(user.id)))
    saved.projects.forEach((project, index) => {
      project.assessment_completed = true
      project.assessment_result = { domain: LEADERBOARD_DOMAINS[index].name, stage: 'Discover', level: 1 }
      project.assessment_answers = { q1: index + 1 }
    })
    localStorage.setItem(projectsKey(user.id), JSON.stringify(saved))
    return getLeaderboardSnapshot({ user, projects: projectStore.listProjects(user.id) }).userStanding.domains
  })
  assert.equal(ownedDomains.length, 2)
  for (const width of [1440, 390]) {
    await page.clock.setFixedTime(new Date('2026-10-14T06:00:00Z'))
    await page.setViewportSize({ width, height: 1000 })
    for (const scope of ['global', 'domain']) {
      for (const mode of ['labx', 'momentum']) {
        await go(`/leaderboard?scope=${scope}&mode=${mode}&domain=999&domain=${ownedDomains[0].id}&domain=${ownedDomains[1].id}`)
        await page.locator('.lb-podium-card').first().waitFor()
        const ranks = await page.locator('.lb-podium-rank, tbody tr:not([data-personal-position]) .lb-rank-mark').allTextContents()
        assert.ok(ranks.length >= 3)
        assert.equal(new Set(ranks).size, ranks.length, 'Podium and table do not repeat ranks')
        const ids = await page.locator('.lb-podium-card, .lb-table-scroll tbody tr:not([data-personal-position])').evaluateAll(nodes => nodes.map(node => node.dataset.founderId))
        assert.equal(new Set(ids).size, ids.length, 'Founders appear once per board')
        if (scope === 'domain') {
          assert.equal(await page.locator('.lb-hall--domain').count(), 1)
          assert.match(await page.locator('.lb-hall--domain .lb-hall-label').innerText(), /2\/2 domains selected/)
          assert.doesNotMatch(await page.locator('.lb-ranking-subheading').innerText(), /domains selected/)
          assert.equal(ids.length, 5, 'Two domains are consolidated into five unique founders')
        }
        const table = page.locator('.lb-table-scroll table')
        assert.equal(await table.getByRole('columnheader', { name: 'Domain', exact: true }).count(), 0)
        assert.equal(await table.locator('td[data-label="Domain"]').count(), 0)
        const layout = await table.evaluate(element => {
          const headers = [...element.querySelectorAll('thead th')]
          const cells = [...element.querySelector('tbody tr').children]
          return headers.map((header, index) => ({
            headerPadding: getComputedStyle(header).paddingLeft,
            cellPadding: getComputedStyle(cells[index]).paddingLeft,
            headerLeft: header.getBoundingClientRect().left,
            cellLeft: cells[index].getBoundingClientRect().left,
            buttonPadding: getComputedStyle(header.querySelector('button')).paddingLeft,
            clipped: header.querySelector('.grid-sort-label').scrollWidth > header.querySelector('.grid-sort-label').clientWidth + 1,
          }))
        })
        assert.ok(layout.every(column => column.headerPadding === '14px' && column.cellPadding === '14px' && column.buttonPadding === '0px' && Math.abs(column.headerLeft - column.cellLeft) < 1 && !column.clipped), `Headers and cells align: ${scope} ${mode} ${width} ${JSON.stringify(layout)}`)
        await table.scrollIntoViewIfNeeded()
        await page.screenshot({ path: `test-results/community-updates/leaderboard-grid-${scope}-${mode}-${width}.png` })
        await page.getByRole('button', { name: 'Toggle ranking filters', exact: true }).click()
        assert.match(await page.getByRole('button', { name: 'Domain filter', exact: true }).innerText(), scope === 'domain' ? /2\/2 domains selected/ : /0\/2 domains selected/)
        const badgeVisible = await page.locator('.lb-ranking-tools .ui-filter-trigger').evaluate(button => {
          const badge = button.querySelector('span')
          const bounds = (badge || button).getBoundingClientRect()
          for (let ancestor = button.parentElement; ancestor; ancestor = ancestor.parentElement) {
            if (getComputedStyle(ancestor).overflowX !== 'visible') {
              const area = ancestor.getBoundingClientRect()
              if (bounds.left < area.left || bounds.right > area.right) return false
            }
          }
          return bounds.left >= 0 && bounds.right <= innerWidth
        })
        assert.equal(badgeVisible, true, 'The filter button and count badge remain inside clipping boundaries')
        await page.getByRole('button', { name: 'Domain filter', exact: true }).click()
        const options = await page.locator('.lb-select-menu .lb-select-option').allTextContents()
        assert.deepEqual(options.map(text => text.trim()).sort(), ownedDomains.map(domain => domain.name).sort())
        await page.locator('.lb-select-menu .lb-select-option').getByText(ownedDomains[1].name, { exact: true }).click()
        await page.keyboard.press('Escape')
        await page.getByRole('button', { name: 'Apply', exact: true }).click()
        await page.getByRole('button', { name: 'Close filter', exact: true }).click()
        if (scope === 'domain') {
          assert.deepEqual(new URL(page.url()).searchParams.getAll('domain'), [ownedDomains[0].id])
          await page.getByRole('button', { name: 'Toggle ranking filters', exact: true }).click()
          await page.getByRole('button', { name: 'Domain filter', exact: true }).click()
          await page.locator('.lb-select-menu .lb-select-option').getByText(ownedDomains[1].name, { exact: true }).click()
          assert.equal(await page.locator('.lb-select-option[aria-pressed="true"]').count(), 2)
          await page.keyboard.press('Escape')
          await page.getByRole('button', { name: 'Apply', exact: true }).click()
          await page.getByRole('button', { name: 'Close filter', exact: true }).click()
          await page.reload()
          await page.locator('.lb-table-scroll tbody tr').first().waitFor()
          assert.equal(new URL(page.url()).searchParams.getAll('domain').length, 2)
          assert.equal(await page.locator('.lb-podium-card, .lb-table-scroll tbody tr:not([data-personal-position])').count(), 5)
        }
        await page.screenshot({ path: `test-results/community-updates/leaderboard-${scope}-${mode}-${width}.png` })
      }
    }
    const registeredEvent = await page.evaluate(async () => {
      const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js')
      const { getEventCatalogForUser, getEventStoreForUser, getRegistrationAvailability } = await import('/src/features/events/services/mock_events.js')
      const user = mockAuth.getUser()
      const event = getEventCatalogForUser(user).find(event => event.registrationMethod === 'internal' && getRegistrationAvailability(event, user, null).allowed)
      getEventStoreForUser(user).register(user, event.id)
      return { title: event.title, startsAt: event.startsAt }
    })
    await go('/events')
    assert.equal(await page.locator('.events-results-heading').count(), 0)
    await page.locator('.events-results .events-card').first().waitFor()
    const pager = page.getByRole('navigation', { name: 'Event pages', exact: true })
    await pager.getByRole('button', { name: 'First page', exact: true }).waitFor()
    assert.equal(await pager.getByRole('button', { name: 'First page', exact: true }).isDisabled(), true)
    assert.equal(await pager.getByRole('button', { name: 'Page 1', exact: true }).evaluate(node => getComputedStyle(node).borderWidth), '1px')
    await pager.getByRole('button', { name: 'Last page', exact: true }).click()
    assert.equal(await pager.getByRole('button', { name: 'Next page', exact: true }).isDisabled(), true)
    await pager.getByRole('button', { name: 'First page', exact: true }).click()
    assert.equal(await pager.getByRole('button', { name: 'Page 1', exact: true }).getAttribute('aria-current'), 'page')
    await page.getByRole('button', { name: 'My Events', exact: true }).click()
    await page.locator('.events-results').getByRole('heading', { name: registeredEvent.title, exact: true }).waitFor()
    assert.equal(await page.locator('.events-results-heading').count(), 0)
    assert.equal(await page.getByText('Your registrations', { exact: true }).count(), 0)
    assert.equal(await page.locator('.events-my-period').count(), 0)
    assert.equal(await page.getByLabel('My Events period', { exact: true }).count(), 0)
    await page.screenshot({ path: `test-results/community-updates/events-${width}.png` })
    await page.clock.setFixedTime(new Date(Date.parse(registeredEvent.startsAt) + 60000))
    await go('/events?view=ongoing')
    await page.locator('.events-results').getByRole('heading', { name: registeredEvent.title, exact: true }).waitFor()
    assert.equal(await page.locator('.events-results-heading').count(), 0)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
  }
  assert.deepEqual(errors, [])
  console.log('Community placeholders, owned domain filters, unique rankings, and Events pagination passed on desktop and mobile.')
} finally {
  await browser?.close()
  await server.close()
}
