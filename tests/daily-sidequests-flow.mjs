import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { DEMO_CREDENTIALS } from '../src/features/authentication/services/mock_auth.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = fileURLToPath(new URL('../test-results/daily-sidequests/', import.meta.url))
const origin = 'http://127.0.0.1:5205'
const executablePath = process.env.LABX_BROWSER_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
await mkdir(output, { recursive: true })
const server = await createServer({ root, envDir: false, logLevel: 'error', server: { host: '127.0.0.1', port: 5205, strictPort: true } })
await server.listen()
let browser
let page

try {
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', timezoneId: 'Asia/Kolkata' })
  const runtimeErrors = []
  const networkErrors = []
  const unexpectedRequests = []
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin) { unexpectedRequests.push(url.href); return route.abort() }
    if (/\/api(?:\/|$)/.test(url.pathname)) unexpectedRequests.push(url.href)
    return route.continue()
  })
  page = await context.newPage()
  page.setDefaultTimeout(10_000)
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  page.on('response', (response) => { if (response.status() >= 400) networkErrors.push(`${response.status()} ${response.url()}`) })
  await page.clock.setFixedTime(new Date('2026-10-23T18:29:00Z'))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const coinStat = () => page.locator('.db-statistics .db-coin-stat')
  const roadmapReadiness = () => page.locator('.db-roadmap-readiness')
  const popup = () => page.getByRole('dialog', { name: 'Daily Quests', exact: true })
  const historyPopup = () => page.getByRole('dialog', { name: 'Quest History', exact: true })
  const response = () => popup().getByRole('textbox', { name: 'Your quest response', exact: true })
  const questStat = () => page.locator('.db-statistics [data-dashboard-stat="Daily Quests"]')
  const assertQuestStat = async completed => {
    assert.equal(await button('Open daily quests').count(), 1, 'Dashboard has one Daily Quests entry point')
    assert.match(await roadmapReadiness().innerText(), /^Roadmaps ready \d+\/\d+\n\d+ assessments in progress$/, 'Roadmap readiness displays live counts in Roadmap Overview')
    assert.equal(await roadmapReadiness().locator('[data-dashboard-stat="Roadmaps ready"]').count(), 1)
    assert.equal(await roadmapReadiness().locator('[data-dashboard-stat="Roadmaps ready"]').evaluate(element => element.closest('.db-stat')), null, 'Roadmap readiness is not a KPI card')
    assert.equal(await page.locator('.db-statistics [data-dashboard-stat="Roadmaps ready"]').count(), 0, 'Roadmaps Ready is absent from the KPI row')
    assert.equal(await coinStat().count(), 1, 'LabX Coins remains on the Dashboard')
    assert.equal(await coinStat().evaluate(element => element.tagName), 'DIV', 'The LabX Coins card is static')
    assert.equal(await coinStat().getByText('View coin rewards', { exact: true }).count(), 0, 'The coins card has no rewards action text')
    assert.equal(await page.locator('.db-statistics').getByRole('button', { name: 'Open daily quests', exact: true }).count(), 1, 'The statistics card opens Daily Quests')
    assert.equal(await page.locator('[data-dashboard-stat="LabX Points"]').count(), 1, 'LabX Points remains a separate dashboard statistic')
    assert.equal(await page.locator('[data-dashboard-stat="LabX Coins"]').count(), 1, 'Lifetime Daily Quest coins have their own dashboard statistic')
    assert.equal(await page.locator('.db-dashboard-columns .sq-card').count(), 0, 'There is no duplicate lower Daily Quests card')
    assert.equal(await questStat().innerText(), `${completed} / 3`, 'The statistics card reflects saved daily completion')
  }
  const open = async (trigger = button('Open daily quests')) => { await trigger.click(); await popup().waitFor() }
  const openHistory = async () => { await popup().getByRole('button', { name: 'Quest History', exact: true }).click(); await historyPopup().waitFor() }
  const closeHistory = async () => {
    const trigger = popup().getByRole('button', { name: 'Quest History', exact: true })
    await historyPopup().getByRole('button', { name: 'Back to daily quests', exact: true }).click()
    await historyPopup().waitFor({ state: 'hidden' })
    await popup().waitFor()
    assert.equal(await trigger.evaluate((element) => element === document.activeElement), true, 'Back restores focus to the history opener in Daily Quests')
  }
  const closeHistoryToDashboard = async () => {
    await historyPopup().getByRole('button', { name: 'Close quest history', exact: true }).click()
    await historyPopup().waitFor({ state: 'hidden' })
    await popup().waitFor({ state: 'hidden' })
    await button('Open daily quests').waitFor()
    assert.equal(await button('Open daily quests').evaluate((element) => element === document.activeElement), true, 'Closing history returns focus to the dashboard')
  }
  const close = async (trigger = button('Open daily quests')) => {
    await page.keyboard.press('Escape')
    await popup().waitFor({ state: 'hidden' })
    assert.equal(await trigger.evaluate((element) => element === document.activeElement), true, 'Escape restores keyboard focus to the popup opener')
  }
  const signIn = async (email = DEMO_CREDENTIALS.email, password = DEMO_CREDENTIALS.password) => {
    await page.goto(`${origin}/login`)
    await page.getByLabel('Email Address', { exact: true }).fill(email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.locator('button[type="submit"]').click()
    await page.waitForURL(`${origin}/dashboard`)
    await page.getByRole('heading', { name: 'Dashboard', exact: true, level: 1 }).waitFor()
  }
  const coinAmount = () => page.locator('.floating-xp').getAttribute('aria-label').then((label) => Number(label.replace(/[^0-9]/g, '')))
  const expectCoins = async (value) => {
    const label = `${value.toLocaleString()} LabX Coins`
    await button(label).waitFor()
    assert.equal(await coinAmount(), value)
    await button(label).focus()
    assert.equal(await page.locator('.floating-xp__amount strong').innerText(), value.toLocaleString(), 'Visible coins and accessible coin label stay in sync under reduced motion')
  }
  const unrelatedStorage = () => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((key) => !key.startsWith('labx.side-quests.')).sort().map((key) => {
    const value = localStorage.getItem(key)
    try { return [key, JSON.parse(value)] } catch { return [key, value] }
  })))
  const pointsBalance = () => page.evaluate(async () => {
    const { getMockPointsBalance } = await import('/src/features/achievements/services/mock_achievements.js')
    return getMockPointsBalance({ id: 'demo-founder', role: 'founder' })
  })
  const sideQuestCoinBalance = () => page.evaluate(async () => {
    const { getSideQuestCoinTotal } = await import('/src/features/dashboard/services/daily_side_quests.js')
    return getSideQuestCoinTotal({ id: 'demo-founder', role: 'founder' })
  })

  await signIn()
  assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true)
  const baseCoins = await coinAmount()
  assert.equal(await page.locator('[data-dashboard-stat="LabX Coins"]').innerText(), String(await sideQuestCoinBalance()))
  const pointsBefore = await pointsBalance()
  const unrelatedBefore = await unrelatedStorage()
  await assertQuestStat(0)
  assert.equal(await page.locator('[data-dashboard-stat="LabX Coins"]').innerText(), String(await sideQuestCoinBalance()))
  await coinStat().click()
  assert.equal(await popup().count(), 0, 'Clicking LabX Coins does not open Daily Quests')
  await open()
  const historyButton = popup().getByRole('button', { name: 'Quest History', exact: true })
  const closeQuestButton = popup().getByRole('button', { name: 'Close daily quests', exact: true })
  assert.equal(await historyButton.getAttribute('title'), 'Quest History', 'The history icon has a tooltip')
  assert.equal(await historyButton.locator('svg').count(), 1, 'Quest History uses an SVG icon')
  const historyBox = await historyButton.boundingBox()
  const closeBox = await closeQuestButton.boundingBox()
  assert.deepEqual([historyBox.width, historyBox.height], [closeBox.width, closeBox.height], 'History and Close buttons share dimensions')
  assert.ok(closeBox.x > historyBox.x + historyBox.width, 'History sits immediately beside Close')
  const historyStyle = await historyButton.evaluate((element) => { const style = getComputedStyle(element); return [style.borderColor, style.backgroundColor, style.borderRadius] })
  const closeStyle = await closeQuestButton.evaluate((element) => { const style = getComputedStyle(element); return [style.borderColor, style.backgroundColor, style.borderRadius] })
  assert.deepEqual(historyStyle, closeStyle, 'History and Close buttons share border and background styling')
  await popup().getByRole('button', { name: /Ask a better customer question/ }).click()
  const unfinishedWork = 'An unfinished response remains here while I check history.'
  await response().fill(unfinishedWork)
  await openHistory()
  const demoHistoryDays = historyPopup().locator('.sq-history-day')
  assert.equal(await demoHistoryDays.count(), 6, 'The demo history contains six days')
  const historyScroller = historyPopup().locator('.sq-history-days')
  assert.equal(await historyScroller.evaluate((element) => element.clientHeight < element.scrollHeight), true, 'Six history days scroll inside a fixed-height area')
  assert.equal(await historyScroller.evaluate((element) => element.clientHeight >= 2 * element.firstElementChild.getBoundingClientRect().height), true, 'The fixed history area shows at least two day cards')
  assert.equal(await historyScroller.evaluate((element) => getComputedStyle(element).scrollbarWidth), 'none', 'The history scrollbar is hidden while scrolling remains available')
  assert.equal(await historyScroller.evaluate((element) => { element.scrollTop = element.scrollHeight; const moved = element.scrollTop > 0; element.scrollTop = 0; return moved }), true, 'History remains scrollable without visible scrollbar UI')
  await demoHistoryDays.nth(0).getByRole('heading', { name: 'Today', exact: true }).waitFor()
  await demoHistoryDays.nth(0).getByRole('progressbar', { name: '2 of 3 quests completed' }).waitFor()
  assert.equal(await demoHistoryDays.nth(0).getByText('Completed', { exact: true }).count(), 2)
  assert.equal(await demoHistoryDays.nth(0).getByText('Not Completed', { exact: true }).count(), 1)
  await demoHistoryDays.nth(0).getByText('Capture one useful insight', { exact: true }).waitFor()
  await demoHistoryDays.nth(0).getByText('Ask a better customer question', { exact: true }).waitFor()
  await demoHistoryDays.nth(0).getByText('Plan one small next step', { exact: true }).waitFor()
  await demoHistoryDays.nth(1).getByRole('heading', { name: 'Yesterday', exact: true }).waitFor()
  await demoHistoryDays.nth(1).getByRole('progressbar', { name: '1 of 3 quests completed' }).waitFor()
  assert.equal(await demoHistoryDays.nth(1).getByText('Completed', { exact: true }).count(), 1)
  assert.equal(await demoHistoryDays.nth(1).getByText('Not Completed', { exact: true }).count(), 2)
  await demoHistoryDays.nth(2).getByRole('heading', { name: '21 Oct 2026', exact: true }).waitFor()
  await demoHistoryDays.nth(2).getByText('2 days ago', { exact: true }).waitFor()
  await demoHistoryDays.nth(3).getByRole('heading', { name: '20 Oct 2026', exact: true }).waitFor()
  await demoHistoryDays.nth(3).getByText('3 days ago', { exact: true }).waitFor()
  await historyPopup().getByText('0 saved · 9 sample', { exact: true }).waitFor()
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 })
    const layout = await historyPopup().evaluate((dialog) => {
      const bounds = dialog.getBoundingClientRect()
      return { x: bounds.x, right: bounds.right, width: bounds.width, scrollWidth: dialog.scrollWidth, clientWidth: dialog.clientWidth }
    })
    assert.ok(layout.x >= 0 && layout.right <= width && layout.scrollWidth <= layout.clientWidth, `Quest History fits ${width}px`)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `Quest History page fits ${width}px`)
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await closeHistory()
  assert.equal(await response().inputValue(), unfinishedWork, 'Opening history preserves unfinished quest responses')
  assert.equal(await popup().getByRole('button', { name: /Ask a better customer question/ }).getAttribute('aria-pressed'), 'true', 'Opening history preserves the selected quest')
  await response().fill('')
  await popup().getByRole('button', { name: /Capture one useful insight/ }).click()
  await close()
  assert.equal(await coinAmount(), baseCoins, 'Viewing demo history does not add coins')
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 })
    await page.evaluate(() => document.fonts.ready)
    const card = page.locator('.db-statistics .db-daily-quest')
    await card.scrollIntoViewIfNeeded()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `Daily Quests statistic fits ${width}px`)
    assert.equal(await card.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, 'Quest statistic content stays inside its card')
    const readinessLayout = await roadmapReadiness().evaluate(element => {
      const bounds = element.getBoundingClientRect()
      const heading = element.closest('.db-journey-heading')
      const title = heading.querySelector('h2').getBoundingClientRect()
      const section = element.closest('.db-journey')
      const sectionBounds = section.getBoundingClientRect()
      return {
        bounds: { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom },
        title: { left: title.left, right: title.right, top: title.top, bottom: title.bottom },
        sectionBounds: { left: sectionBounds.left, right: sectionBounds.right },
        sectionWidth: section.clientWidth,
        sectionScrollWidth: section.scrollWidth,
      }
    })
    assert.equal(readinessLayout.sectionScrollWidth <= readinessLayout.sectionWidth, true, `Roadmap Overview has no horizontal overflow at ${width}px`)
    assert.ok(readinessLayout.bounds.left >= readinessLayout.sectionBounds.left && readinessLayout.bounds.right <= readinessLayout.sectionBounds.right, `Roadmap readiness fits the section at ${width}px`)
    assert.equal(readinessLayout.bounds.right <= readinessLayout.title.left || readinessLayout.bounds.left >= readinessLayout.title.right || readinessLayout.bounds.bottom <= readinessLayout.title.top || readinessLayout.bounds.top >= readinessLayout.title.bottom, true, `Roadmap readiness does not overlap its heading at ${width}px`)
    await card.click({ trial: true })
    await page.screenshot({ path: `${output}daily-quest-stat-${width}.png`, animations: 'disabled' })
  }
  await open()
  assert.equal(await popup().locator('a[href]').count(), 0, 'Side quests stay in their popup with no redirects')
  await popup().getByText('0 / 3 completed today', { exact: true }).waitFor()
  await popup().getByText('Sample quests and rewards · saved in this browser.', { exact: true }).waitFor()
  assert.equal(await popup().getByRole('button', { pressed: true }).count(), 1)

  // Modal focus loops in both directions.
  await historyButton.focus()
  await page.keyboard.press('Shift+Tab')
  assert.equal(await button('Complete & earn 5 coins').evaluate((element) => element === document.activeElement), true)
  await page.keyboard.press('Tab')
  assert.equal(await historyButton.evaluate((element) => element === document.activeElement), true)
  await button('Complete & earn 5 coins').click()
  await popup().getByRole('alert').filter({ hasText: 'Add your response' }).waitFor()
  assert.equal(await response().getAttribute('aria-invalid'), 'true')
  assert.equal(await response().evaluate((element) => element === document.activeElement), true)
  const firstWork = 'I learned to ask about real experiences. I will use this in my next customer conversation.'
  await response().fill(firstWork)
  await button('Complete & earn 5 coins').click()
  await popup().getByText('Completed · reward claimed', { exact: true }).waitFor()
  await popup().getByRole('status').filter({ hasText: '5 sample LabX coins added' }).waitFor()
  await close()
  await expectCoins(baseCoins + 5)
  assert.equal(await page.locator('[data-dashboard-stat="LabX Coins"]').innerText(), String(await sideQuestCoinBalance()), 'The dashboard coin KPI refreshes from the side-quest total')
  await assertQuestStat(1)
  assert.equal(await pointsBalance(), pointsBefore, 'Coin rewards do not change LabX Points')
  assert.deepEqual(await unrelatedStorage(), unrelatedBefore, 'Side quests do not alter roadmap, achievement, profile, or other app storage')

  await open()
  await openHistory()
  const firstHistoryDay = historyPopup().locator('.sq-history-day')
  assert.equal(await firstHistoryDay.count(), 6, 'Saved completions coexist with previews for other dates')
  const savedToday = firstHistoryDay.first()
  await savedToday.getByRole('heading', { name: 'Today', exact: true }).waitFor()
  await historyPopup().getByText('1 saved · 7 sample', { exact: true }).waitFor()
  await historyPopup().getByText('Sample dates are previews; they do not change saved completions or your coin balance.', { exact: true }).waitFor()
  const firstHistoryEntries = savedToday.getByRole('listitem')
  assert.equal(await firstHistoryEntries.count(), 3, 'The date contains a row for every daily quest')
  await firstHistoryEntries.nth(0).getByText('Capture one useful insight', { exact: true }).waitFor()
  await firstHistoryEntries.nth(0).getByText('11:59 PM IST', { exact: true }).waitFor()
  await firstHistoryEntries.nth(0).getByText('+5 coins').waitFor()
  assert.equal(await savedToday.getByText('Completed', { exact: true }).count(), 1)
  assert.equal(await savedToday.getByText('Not Completed', { exact: true }).count(), 2)
  await historyPopup().getByText('1 saved · 7 sample', { exact: true }).waitFor()
  await closeHistory()
  await close()

  await open()
  await popup().getByRole('button', { name: /Capture one useful insight/ }).click()
  assert.equal(await popup().getByRole('button', { name: /Complete & earn/ }).count(), 0, 'Completed quest cannot be claimed again from its UI')
  assert.equal(await popup().locator('.sq-saved-work').innerText(), firstWork)
  const duplicate = await page.evaluate(async () => {
    const { dailySideQuestStore } = await import('/src/features/dashboard/services/daily_side_quests.js')
    const user = { id: 'demo-founder' }
    return dailySideQuestStore.complete(user, 'learning-note', 'A duplicate attempt', dailySideQuestStore.read(user).day)
  })
  assert.equal(duplicate.claimed, false)
  assert.equal(duplicate.earnedCoins, 5)
  await close()
  await page.reload()
  await button('Open daily quests').waitFor()
  await expectCoins(baseCoins + 5)
  await assertQuestStat(1)

  // A browser storage failure leaves both the response and balance intact.
  await open()
  await popup().getByRole('button', { name: /Ask a better customer question/ }).click()
  const secondWork = 'Tell me about the last time you tried to solve this problem. I want to learn where the current process breaks.'
  await response().fill(secondWork)
  await page.clock.setFixedTime(new Date('2026-10-23T18:29:30Z'))
  await page.evaluate(() => {
    window.__sideQuestSetItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('labx.side-quests.')) throw new DOMException('Simulated storage full', 'QuotaExceededError')
      return window.__sideQuestSetItem.call(this, key, value)
    }
  })
  await button('Complete & earn 5 coins').click()
  await popup().getByRole('alert').filter({ hasText: 'Unable to save' }).waitFor()
  assert.equal(await response().inputValue(), secondWork)
  assert.equal(await coinAmount(), baseCoins + 5)
  await page.evaluate(() => { Storage.prototype.setItem = window.__sideQuestSetItem; delete window.__sideQuestSetItem })
  await button('Complete & earn 5 coins').click()
  await popup().getByText('Completed · reward claimed', { exact: true }).waitFor()
  await close()
  await expectCoins(baseCoins + 10)
  await assertQuestStat(2)
  assert.deepEqual(await unrelatedStorage(), unrelatedBefore)
  await open()
  await openHistory()
  const completedDay = historyPopup().locator('.sq-history-day').first()
  const completedEntries = completedDay.getByRole('listitem')
  assert.equal(await completedEntries.count(), 3, 'History includes every quest for the date')
  await completedEntries.nth(1).getByText('Ask a better customer question', { exact: true }).waitFor()
  await completedEntries.nth(1).getByText('+5 coins').waitFor()
  await completedEntries.nth(1).getByText('Completed', { exact: true }).waitFor()
  await completedEntries.nth(0).getByText('Capture one useful insight', { exact: true }).waitFor()
  assert.equal(await completedDay.getByText('Completed', { exact: true }).count(), 2)
  assert.equal(await completedDay.getByText('Not Completed', { exact: true }).count(), 1)
  await historyPopup().getByText('2 saved · 7 sample', { exact: true }).waitFor()
  await closeHistory()
  await close()

  // Midnight in India refreshes the three missions without taking earned coins away.
  await page.clock.setFixedTime(new Date('2026-10-23T18:30:00Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await open()
  await popup().getByText('0 / 3 completed today', { exact: true }).waitFor()
  await popup().getByText('0 coins earned today', { exact: true }).waitFor()
  assert.equal(await response().inputValue(), '', 'The next day begins with a fresh quest response')
  await openHistory()
  const previousDayHistory = historyPopup().locator('.sq-history-day')
  assert.equal(await previousDayHistory.count(), 6, 'History keeps a six-day window after the IST reset')
  await previousDayHistory.nth(0).getByRole('heading', { name: 'Today', exact: true }).waitFor()
  await previousDayHistory.nth(0).getByRole('progressbar', { name: '2 of 3 quests completed' }).waitFor()
  assert.equal(await previousDayHistory.nth(0).getByText('Completed', { exact: true }).count(), 2)
  assert.equal(await previousDayHistory.nth(0).getByText('Not Completed', { exact: true }).count(), 1)
  await previousDayHistory.nth(1).getByRole('heading', { name: 'Yesterday', exact: true }).waitFor()
  assert.equal(await previousDayHistory.nth(1).getByRole('listitem').count(), 3, 'The previous date still includes all daily quests')
  await previousDayHistory.nth(1).getByRole('listitem').nth(1).getByText('Ask a better customer question', { exact: true }).waitFor()
  await closeHistory()
  await close()
  await expectCoins(baseCoins + 10)
  await assertQuestStat(0)
  await page.reload()
  await button('Open daily quests').waitFor()
  await expectCoins(baseCoins + 10)
  await assertQuestStat(0)
  await open()
  await openHistory()
  assert.equal(await historyPopup().locator('.sq-history-day').count(), 6, 'The six-day history persists after reloading the application')
  await closeHistory()
  await close()

  // All missions and input fit narrow phones, including long response content.
  await open()
  await response().fill('A useful insight '.repeat(80))
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 })
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `Page fits ${width}px`)
    assert.equal(await popup().evaluate((element) => element.scrollWidth <= element.clientWidth + 1 && element.getBoundingClientRect().left >= 0 && element.getBoundingClientRect().right <= innerWidth + 1), true, `Daily Quests popup fits ${width}px`)
    const geometry = await popup().evaluate((element) => {
      const rect = element.getBoundingClientRect()
      const backdrop = getComputedStyle(element, '::backdrop')
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, viewportWidth: innerWidth, viewportHeight: innerHeight, position: getComputedStyle(element).position, backdropPosition: backdrop.position, backdropInset: backdrop.inset }
    })
    console.log(`Daily Quests geometry at ${width}px: ${JSON.stringify(geometry)}`)
    await page.screenshot({ path: `${output}daily-quests-${width}.png`, fullPage: false, animations: 'disabled' })
    assert.ok(Math.abs(geometry.x + geometry.width / 2 - geometry.viewportWidth / 2) <= 1, `Daily Quests popup is horizontally centered at ${width}px`)
    assert.ok(Math.abs(geometry.y + geometry.height / 2 - geometry.viewportHeight / 2) <= 1, `Daily Quests popup is vertically centered at ${width}px`)
    assert.equal(geometry.backdropPosition, 'fixed')
    assert.equal(geometry.backdropInset, '0px', 'Backdrop spans the viewport')
    await close()
    await open()
  }
  await close()

  // Signing into a different account reveals only clearly labeled sample history.
  await button('Sign out').click()
  await page.waitForURL(`${origin}/login`)
  await page.goto(`${origin}/register?role=founder`)
  await page.getByLabel('Full Name', { exact: true }).fill('Side Quest Member')
  await page.getByLabel('Email Address', { exact: true }).fill('sidequest-member@example.com')
  await page.getByLabel('Password', { exact: true }).fill('SideQuestPass1!')
  await page.getByLabel('Confirm Password', { exact: true }).fill('SideQuestPass1!')
  await page.locator('button[type="submit"]').click()
  await page.waitForURL(`${origin}/verify-email`)
  const code = (await page.getByTestId('demo-signup-code').innerText()).trim()
  await page.getByLabel('Digit 1 of 6', { exact: true }).fill(code)
  await button('Verify email').click()
  await page.waitForURL(`${origin}/roadmap/new`)
  await page.goto(`${origin}/dashboard`)
  await button('Open daily quests').waitFor()
  await expectCoins(0)
  await assertQuestStat(0)
  await open()
  await popup().getByText('0 / 3 completed today', { exact: true }).waitFor()
  assert.equal(await response().inputValue(), '')
  assert.equal(await popup().locator('.sq-saved-work').count(), 0)
  await openHistory()
  await historyPopup().getByText('Sample dates are previews; they do not change saved completions or your coin balance.', { exact: true }).waitFor()
  assert.equal(await historyPopup().locator('.sq-history-day').count(), 6, 'A new account sees six days of date-grouped sample history')
  await closeHistoryToDashboard()
  await open()
  await response().fill('I will schedule a conversation to understand one real customer problem.')
  await button('Complete & earn 5 coins').click()
  await popup().getByText('Completed · reward claimed', { exact: true }).waitFor()
  await close()
  await expectCoins(5)
  await assertQuestStat(1)
  await button('Sign out').click()
  await page.waitForURL(`${origin}/login`)
  await signIn()
  await expectCoins(baseCoins + 10)
  await assertQuestStat(0)
  await open()
  await popup().getByText('0 / 3 completed today', { exact: true }).waitFor()
  await close()

  assert.deepEqual(runtimeErrors, [])
  assert.deepEqual(networkErrors, [])
  assert.deepEqual(unexpectedRequests, [])
  console.log('Daily side quests browser checks passed: popup, keyboard focus, rewards, duplicate protection, reload, storage failure/retry, midnight IST reset, account isolation, unchanged points/roadmap/achievements, and 320/390/1440px layouts.')
} catch (error) {
  if (page) await page.screenshot({ path: `${output}failure.png`, fullPage: true }).catch(() => {})
  throw error
} finally {
  await browser?.close()
  await server.close()
}
