import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'
import { chromium } from 'playwright'

const root = fileURLToPath(new URL('../', import.meta.url))
const origin = 'http://127.0.0.1:5192'
const executablePath = process.env.LABX_BROWSER_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync)
const server = await preview({ root, envDir: false, logLevel: 'error', preview: { host: '127.0.0.1', port: 5192, strictPort: true } })
let browser

try {
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const externalRequests = []
  const backendRequests = []
  const runtimeErrors = []
  const routeLocalRequest = (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin) {
      externalRequests.push(request.url())
      return route.abort()
    }
    if (['fetch', 'xhr'].includes(request.resourceType()) || /\/api(?:\/|$)/.test(url.pathname)) backendRequests.push(request.url())
    return route.continue()
  }
  await context.route('**/*', routeLocalRequest)
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  await page.goto(`${origin}/login`)
  await page.getByLabel('Email Address', { exact: true }).fill('founder@labx.demo')
  await page.getByLabel('Password', { exact: true }).fill('Demo1234!')
  await page.locator('button[type="submit"]').click()
  await page.waitForURL('**/dashboard')
  await page.goto(`${origin}/roadmap/demo/demo-roadmap-aurora-materials`)
  await page.getByRole('region', { name: 'Aurora Materials roadmap journey' }).waitFor()
  assert.equal(await page.locator('.rmj-level-node').count(), 5, 'Joined mock roadmaps open the full interactive mountain journey')
  assert.equal(await page.getByRole('link', { name: 'All roadmaps' }).getAttribute('href'), '/roadmap?view=joined', 'Joined mock journeys return to the Joined roadmaps collection')
  await page.goto(`${origin}/roadmap/demo/demo-roadmap-happora`)
  await page.getByRole('region', { name: 'Happora roadmap journey' }).waitFor()

  const nodes = page.locator('.rmj-level-node')
  const map = page.locator('.rmj-mountain-viewport')
  const assertSummitFlag = async (completed, label) => {
    const flag = page.locator('.rmj-peak-flag')
    await flag.waitFor()
    assert.equal(await flag.getAttribute('data-complete'), String(completed), `${label}: the flag reflects Level 5 completion`)
    assert.equal(await flag.evaluate(element => element.classList.contains('is-complete')), completed, `${label}: the completed flag style follows its level state`)
    await page.waitForFunction(expected => {
      const flag = document.querySelector('.rmj-peak-banner')
      const halo = document.querySelector('.rmj-peak-halo')
      if (!flag || !halo) return false
      return (Number(getComputedStyle(halo).opacity) > 0) === expected
        && (getComputedStyle(flag).filter !== 'none') === expected
    }, completed)
    const bounds = await flag.boundingBox()
    const mapBounds = await map.boundingBox()
    assert.ok(bounds && bounds.x >= mapBounds.x - 1 && bounds.y >= mapBounds.y - 1
      && bounds.x + bounds.width <= mapBounds.x + mapBounds.width + 1
      && bounds.y + bounds.height <= mapBounds.y + mapBounds.height + 1, `${label}: the summit flag stays visible inside the mountain map`)
  }
  const assertMountainGeometry = async (label) => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const report = await page.evaluate(() => {
      const path = document.querySelector('.rmj-mountain-road-progress')
      const svg = path.ownerSVGElement
      const d = path.getAttribute('d')
      const shoulder = document.querySelector('.rmj-mountain-road-shoulder')
      const shoulderLength = shoulder?.getTotalLength()
      const totalLength = path.getTotalLength()
      const sampleCount = Math.ceil(totalLength / 2)
      const sampleStep = totalLength / sampleCount
      const samples = Array.from({ length: sampleCount + 1 }, (_, index) => {
        const along = index * sampleStep
        const point = path.getPointAtLength(along)
        return { x: point.x, y: point.y, along }
      })
      const markers = [...document.querySelectorAll('.rmj-level-node')].map(node => {
        const bounds = node.getBoundingClientRect()
        const screen = svg.createSVGPoint()
        screen.x = bounds.left + bounds.width / 2
        screen.y = bounds.top + bounds.height / 2
        const point = screen.matrixTransform(path.getScreenCTM().inverse())
        const distanceAt = along => {
          const curve = path.getPointAtLength(along)
          return Math.hypot(point.x - curve.x, point.y - curve.y)
        }
        let nearest = { distance: Infinity, along: 0 }
        for (const sample of samples) {
          const distance = Math.hypot(point.x - sample.x, point.y - sample.y)
          if (distance < nearest.distance) nearest = { distance, along: sample.along }
        }
        let low = Math.max(0, nearest.along - sampleStep)
        let high = Math.min(totalLength, nearest.along + sampleStep)
        for (let iteration = 0; iteration < 18; iteration += 1) {
          const first = low + (high - low) / 3
          const second = high - (high - low) / 3
          if (distanceAt(first) < distanceAt(second)) high = second
          else low = first
        }
        nearest = { along: (low + high) / 2, distance: distanceAt((low + high) / 2) }
        const beforeTurn = path.getPointAtLength(Math.max(0, nearest.along - 20))
        const afterTurn = path.getPointAtLength(Math.min(totalLength, nearest.along + 20))
        return {
          ...nearest, screenX: screen.x, screenY: screen.y, width: bounds.width,
          approachX: point.x - beforeTurn.x, departureX: afterTurn.x - point.x,
        }
      })
      const summit = svg.createSVGPoint()
      summit.x = 906
      summit.y = 51
      const peak = summit.matrixTransform(path.getScreenCTM())
      const screenPoint = (element, distance) => {
        const point = element.getPointAtLength(distance)
        const screen = svg.createSVGPoint()
        screen.x = point.x
        screen.y = point.y
        return screen.matrixTransform(element.getScreenCTM())
      }
      return {
        d, markers, lineJoin: getComputedStyle(path).strokeLinejoin,
        shoulderPath: shoulder?.getAttribute('d'),
        terrainGap: shoulder ? Math.max(...Array.from({ length: 41 }, (_, index) => {
          const road = screenPoint(path, totalLength * index / 40)
          const hillside = screenPoint(shoulder, shoulderLength * index / 40)
          return Math.hypot(road.x - hillside.x, road.y - hillside.y)
        })) : Infinity,
        backtracking: samples.slice(1).reduce((sum, point, index) => sum + Math.max(0, samples[index].x - point.x), 0),
        viewBoxes: [...document.querySelectorAll('.rmj-mountain-art,.rmj-mountain-road,.rmj-summit-art')].map(element => element.getAttribute('viewBox')),
        summitDistance: Math.hypot(markers.at(-1).screenX - peak.x, markers.at(-1).screenY - peak.y),
      }
    })
    assert.equal(report.viewBoxes.length, 3, `${label}: terrain, road, and summit flag share a coordinate frame`)
    assert.ok(report.viewBoxes.every(value => value === '0 -45 1000 545'), `${label}: shared headroom keeps the summit marker and flag aligned`)
    assert.equal(report.shoulderPath?.replace(/\s+/g, ' ').trim(), report.d.replace(/\s+/g, ' ').trim(), `${label}: the mountain shoulder follows every road bend`)
    assert.ok(report.terrainGap < .5, `${label}: hillside and road stay aligned on screen (${report.terrainGap.toFixed(2)}px maximum gap)`)
    assert.match(report.d, /C/, `${label}: the hairpin road uses smooth curves`)
    assert.equal(report.lineJoin, 'round', `${label}: the hairpin road has rounded joins`)
    assert.ok(report.summitDistance < 1, `${label}: Level 5 is at the mountain summit, within ${report.summitDistance.toFixed(2)}px`)
    assert.ok(report.markers.every(marker => marker.distance < .5), `${label}: every level sits on the road`)
    assert.ok(report.backtracking > 120, `${label}: the road doubles back across the mountainside (${report.backtracking.toFixed(1)} units)`)
    assert.ok(report.markers[1].screenX > report.markers[2].screenX
      && report.markers[2].screenX < report.markers[3].screenX, `${label}: Levels 2, 3, and 4 alternate between right and left hairpin bends`)
    assert.ok(report.markers.slice(1, 4).every(marker => marker.approachX * marker.departureX < 0),
      `${label}: middle-level markers sit where the road reverses horizontal direction`)
    assert.ok(report.markers.slice(1).every((marker, index) => {
      const previous = report.markers[index]
      return marker.along > previous.along && marker.screenY < previous.screenY
        && Math.hypot(marker.screenX - previous.screenX, marker.screenY - previous.screenY) > (marker.width + previous.width) / 2 + 8
    }), `${label}: levels climb in order with clear gaps between markers`)
    return report.d
  }
  const assertFixedMap = async () => {
    assert.equal(await nodes.count(), 5, `Only the selected stage’s five levels are rendered (${page.url()})`)
    const dimensions = await map.evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      overflowY: getComputedStyle(element).overflowY,
    }))
    assert.ok(dimensions.scrollHeight <= dimensions.clientHeight + 1, 'The mountain has no vertical scrolling')
    assert.ok(dimensions.scrollWidth <= dimensions.clientWidth + 1, 'The mountain has no horizontal scrolling')
    assert.equal(dimensions.overflowY, 'hidden')
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), true, 'The roadmap page itself does not scroll')
  }
  const assertCardsClearOfMarkers = async (label) => {
    // Let the measured layout settle after a viewport or active-level change.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const report = await page.evaluate(() => {
      const visible = (element) => {
        const style = getComputedStyle(element)
        return style.display !== 'none' && style.visibility === 'visible' && Number(style.opacity) > 0
          && element.getBoundingClientRect().width > 0
      }
      const bounds = document.querySelector('.rmj-mountain-viewport').getBoundingClientRect()
      const markers = [...document.querySelectorAll('.rmj-level-node,.rmj-level-label')].filter(visible)
      return [...document.querySelectorAll('.rmj-level-card')].filter(visible).map(card => {
        const rect = card.getBoundingClientRect()
        return {
          card: card.getAttribute('aria-label'),
          insideMap: rect.left >= bounds.left - 1 && rect.top >= bounds.top - 1
            && rect.right <= bounds.right + 1 && rect.bottom <= bounds.bottom + 1,
          overlaps: markers.filter(marker => {
            const mark = marker.getBoundingClientRect()
            return rect.left < mark.right - 1 && rect.right > mark.left + 1
              && rect.top < mark.bottom - 1 && rect.bottom > mark.top + 1
          }).map(marker => marker.getAttribute('aria-label') || marker.textContent),
        }
      })
    })
    assert.ok(report.length > 0, `${label}: at least one level card is visible`)
    for (const card of report) {
      assert.ok(card.insideMap, `${label}: ${card.card} stays inside the map`)
      assert.deepEqual(card.overlaps, [], `${label}: ${card.card} does not overlap level icons or labels`)
    }
  }
  const completeMission = async (missionNumber) => {
    const open = page.locator('.rmj-mission-tile.is-clickable').filter({ hasText: 'Ready to begin' }).first()
    await open.click()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    const content = dialog.locator('.rmj-mock-mission-content')
    const notesField = dialog.getByLabel('Submission debrief / notes')
    assert.equal(await content.evaluate((element) => getComputedStyle(element).overflowY), 'auto', 'Mission dialog content remains scrollable')
    assert.equal(await content.evaluate((element) => getComputedStyle(element).scrollbarWidth), 'none', 'Mission dialog scrolling has no visible scrollbar')
    assert.ok(parseFloat(await notesField.evaluate((element) => getComputedStyle(element).minHeight)) >= 100, 'Work field matches the reference writing area')
    assert.equal((await dialog.boundingBox()).width, 700, 'Mission dialog matches the reference width')
    await notesField.fill(`We interviewed local customers, examined their workarounds, and documented evidence to validate the problem and guide our next experiment. Mission ${missionNumber}.`)
    await dialog.getByLabel('Artifact URL (Figma, GitHub, Loom, Notion, Docs)').fill('https://example.test/mission-artifact')
    await dialog.getByRole('button', { name: 'Transmit Mission Deliverable' }).click()
    await dialog.getByRole('heading', { name: 'Mission Completed Successfully', exact: true }).waitFor()
    if (await dialog.locator('.rmj-mock-error').count()) throw new Error(await dialog.locator('.rmj-mock-error').innerText())
    await dialog.getByRole('button', { name: 'Close mission result', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
  }

  assert.equal(await nodes.count(), 5)
  assert.equal(await page.locator('.rmj-stage-step').count(), 5)
  assert.equal(await page.locator('.rmj-progress-summary').count(), 0, 'The large progress summary is removed')
  assert.equal(await page.locator('.rmj-progress-track').count(), 0, 'The overall progress bar is removed')
  assert.equal(await page.locator('.rmj-companion-card').count(), 0, 'The mountain journey has no AI companion card')
  assert.equal(await page.locator('.rmj-breadcrumb-project').innerText(), 'Happora', 'The original compact project heading is restored')
  assert.equal(await page.getByRole('heading', { level: 1, name: 'Roadmap', exact: true }).isVisible(), true, 'The shared navbar stays visible inside a roadmap')
  const lockedStage = page.getByRole('button', { name: /Stage 5: Grow/ })
  assert.equal(await lockedStage.isDisabled(), false, 'Locked stages remain selectable for feedback')
  assert.equal(await page.locator('.rmj-stage-heading').count(), 0, 'The redundant roadmap stages heading is removed')
  const teamButton = page.getByRole('button', { name: 'Manage team', exact: true })
  await teamButton.waitFor()
  assert.equal(await teamButton.innerText(), '', 'Manage team is represented by its icon only')
  assert.equal(await page.locator('.rmj-operations').count(), 0, 'Review actions are not inserted into the roadmap layout')
  const founderReview = page.getByRole('button', { name: /Review and Approve/ })
  await founderReview.waitFor()
  await founderReview.click()
  const emptyReviewQueue = page.getByRole('dialog', { name: 'Review and Approve' })
  await emptyReviewQueue.getByText('There are no member submissions waiting for review.').waitFor()
  await emptyReviewQueue.getByRole('button', { name: 'Close review queue' }).click()
  await emptyReviewQueue.waitFor({ state: 'hidden' })
  await teamButton.click()
  const teamDialog = page.getByRole('dialog', { name: 'Roadmap team' })
  await teamDialog.waitFor()
  assert.equal(await teamDialog.getByText('Direct Member Invitation', { exact: true }).count(), 0, 'Direct invitations belong to a mission, not team settings')
  assert.equal(await teamDialog.getByText('Received Requests', { exact: true }).count(), 0, 'Received requests are shown in Invitations')
  await page.getByRole('button', { name: 'Close roadmap team' }).click()
  await teamDialog.waitFor({ state: 'hidden' })
  await page.goto(`${origin}/roadmap/demo/demo-roadmap-happora?milestone=discover-l1-m1`)
  const publishMission = page.getByRole('dialog', { name: 'Problem Identification', exact: true })
  await publishMission.waitFor()
  await page.screenshot({ path: 'test-results/roadmap/mission-popup-desktop.png', fullPage: true })
  await publishMission.getByRole('button', { name: 'Publish Opportunities', exact: true }).click()
  const publishPage = page.locator('.mission-opportunity-panel')
  await publishPage.getByLabel('Available role', { exact: true }).selectOption('Researcher')
  assert.equal(await publishPage.getByLabel('Requirements', { exact: true }).count(), 0, 'Publishing contains only roles and a percentage')
  await publishPage.getByRole('button', { name: 'Publish', exact: true }).click()
  await publishPage.getByText('Opportunity published. The role and reward are now visible in Available Roadmaps.', { exact: true }).waitFor()
  await publishPage.getByRole('button', { name: 'Close publish opportunities', exact: true }).click()
  await publishMission.getByRole('button', { name: /^(Close mission|Exit to roadmap)$/ }).click()
  await publishMission.waitFor({ state: 'hidden' })
  await page.goto(`${origin}/roadmap/demo/demo-roadmap-circuit-school`)
  await page.getByRole('region', { name: 'Circuit School roadmap journey' }).waitFor()
  await page.getByRole('button', { name: 'Manage team', exact: true }).click()
  const otherRoadmapTeam = page.getByRole('dialog', { name: 'Roadmap team' })
  await otherRoadmapTeam.waitFor()
  assert.equal(await otherRoadmapTeam.getByText('Received Requests', { exact: true }).count(), 0)
  await otherRoadmapTeam.getByText('No mission invitations yet. Open a mission to invite a contributor.').waitFor()
  await page.getByRole('button', { name: 'Close roadmap team' }).click()
  await otherRoadmapTeam.waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: /Review and Approve/ }).click()
  const mockReviewQueue = page.getByRole('dialog', { name: 'Review and Approve' })
  await mockReviewQueue.getByText('Submitted by', { exact: true }).waitFor()
  await mockReviewQueue.getByText('Amara Wilson', { exact: true }).waitFor()
  const mockReviewMissionName = await mockReviewQueue.locator('.roadmap-review-item-heading strong').innerText()
  await mockReviewQueue.getByRole('button', { name: 'Review mission', exact: true }).click()
  const mockSubmittedMission = page.getByRole('dialog', { name: mockReviewMissionName })
  await mockSubmittedMission.getByText('Submitted by Amara Wilson', { exact: true }).waitFor()
  await mockSubmittedMission.getByRole('button', { name: 'Approve and complete mission', exact: true }).click()
  await mockSubmittedMission.getByRole('heading', { name: 'Mission Completed Successfully', exact: true }).waitFor()
  await mockSubmittedMission.getByRole('button', { name: 'Close mission result', exact: true }).click()
  await mockSubmittedMission.waitFor({ state: 'hidden' })
  await page.goto(`${origin}/roadmap/demo/demo-roadmap-atlas-access`)
  await page.getByRole('region', { name: 'Atlas Access roadmap journey' }).waitFor()
  const memberActionOrder = await page.locator('.rmj-breadcrumb-actions button').evaluateAll((buttons) => buttons.map((button) =>
    button.classList.contains('rmj-review-button') ? 'review' : button.classList.contains('rmj-member-exit') ? 'exit' : 'other'))
  assert.deepEqual(memberActionOrder, ['review', 'exit'], 'Pending approval appears before the mission exit action')
  await page.getByRole('button', { name: /Pending Approval/ }).click()
  const memberPendingQueue = page.getByRole('dialog', { name: 'Pending Approval' })
  await memberPendingQueue.getByText('Interview guide', { exact: true }).waitFor()
  await memberPendingQueue.getByText('Submitted by', { exact: true }).waitFor()
  await memberPendingQueue.getByText('Submission details', { exact: true }).waitFor()
  await memberPendingQueue.getByRole('button', { name: 'Open mission', exact: true }).click()
  const memberSubmittedMission = page.getByRole('dialog', { name: 'Interview guide' })
  await memberSubmittedMission.getByText('Submitted to founder · Awaiting review', { exact: true }).waitFor()
  await memberSubmittedMission.getByRole('button', { name: /^(Close mission|Exit to roadmap)$/ }).click()
  await memberSubmittedMission.waitFor({ state: 'hidden' })
  await page.goto(`${origin}/roadmap/demo/demo-roadmap-happora`)
  await page.getByRole('region', { name: 'Happora roadmap journey' }).waitFor()
  await page.reload()
  await page.getByRole('region', { name: 'Happora roadmap journey' }).waitFor()
  await page.goto(`${origin}/roadmap/demo/demo-roadmap-happora?milestone=discover-l1-m1`)
  const savedMission = page.getByRole('dialog', { name: 'Problem Identification', exact: true })
  await savedMission.getByRole('button', { name: 'Publish Opportunities', exact: true }).click()
  await page.getByRole('list', { name: 'Published roles' }).getByText('Researcher', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Close publish opportunities', exact: true }).click()
  await savedMission.getByRole('button', { name: /^(Close mission|Exit to roadmap)$/ }).click()
  await savedMission.waitFor({ state: 'hidden' })
  await page.goto(`${origin}/roadmap?join=1`)
  await page.getByRole('heading', { name: /^Browse Opportunities/ }).waitFor()
  assert.equal(await page.getByRole('navigation', { name: 'Available Roadmaps views' }).getByRole('tab', { name: 'Browse Opportunities', exact: true }).getAttribute('aria-selected'), 'true', 'Legacy opportunity links select the nested browse view')
  assert.equal(await page.getByRole('navigation', { name: 'Available Roadmaps views' }).getByRole('tab', { name: 'Invitations', exact: true }).count(), 1, 'Invitations lives within Available Roadmaps')
  const publishedOpportunity = page.locator('.mission-opportunity-row').filter({ hasText: 'Researcher' })
  await publishedOpportunity.waitFor()
  assert.equal(await publishedOpportunity.getByText('Happora', { exact: true }).count(), 1, 'A published mission opportunity is listed inline in Available Roadmaps')
  assert.equal(await page.getByRole('dialog').count(), 0, 'Available Roadmaps does not open a popup')
  assert.equal(new URL(page.url()).searchParams.get('view'), 'available', 'Legacy join navigation selects Available Roadmaps in the existing screen')
  await page.goto(`${origin}/roadmap/demo/demo-roadmap-happora`)
  await page.getByRole('region', { name: 'Happora roadmap journey' }).waitFor()
  assert.equal(await page.locator('.rmj-level-card:visible').count(), 0, 'Level details start minimized so the mountain road stays visible')
  assert.equal(await nodes.evaluateAll(elements => elements.every(node => node.getAttribute('aria-expanded') === 'false')), true, 'All level markers announce their initially collapsed details')
  assert.equal(await nodes.evaluateAll(elements => elements.every(node => {
    const cardId = node.getAttribute('aria-controls')
    return cardId && document.getElementById(cardId)?.classList.contains('rmj-level-card')
  })), true, 'Every marker is connected to its level details by aria-controls')
  assert.equal(await page.locator('.rmj-level-stop.is-locked .rmj-level-card:visible').count(), 0, 'Locked levels do not reveal their details before interaction')
  assert.equal(await page.locator('.rmj-start-sign').isVisible(), true, 'The reference Start Here marker identifies the journey entrance')
  assert.equal(await page.locator('.rmj-mountain-road-progress').count(), 1, 'Road progress uses one connected path')
  assert.equal(Number.parseFloat(await page.locator('.rmj-mountain-road-progress').evaluate((element) => element.style.strokeDasharray)), 0, 'No road glow appears before any missions are complete')
  assert.equal(await page.locator('.rmj-progress-summary').count(), 0, 'The removed summary stays absent after navigation')
  assert.equal(await page.locator('.rmj-progress-track').count(), 0, 'The overall progress bar stays removed')
  const roadLane = page.locator('.rmj-mountain-road-lane').first()
  assert.equal(await roadLane.evaluate((element) => getComputedStyle(element).strokeLinecap), 'round', 'The unfinished route keeps rounded road dashes')
  assert.notEqual(await roadLane.evaluate((element) => getComputedStyle(element).strokeDasharray), 'none', 'The curved road keeps its dashed centerline')
  const roadSegments = page.locator('.rmj-mountain-road-progress')
  const routeGeometry = await roadSegments.evaluate((element) => {
    const d = element.getAttribute('d')
    const length = element.getTotalLength()
    const start = element.getPointAtLength(0)
    const end = element.getPointAtLength(length)
    const dx = end.x - start.x
    const dy = end.y - start.y
    const squaredLength = dx * dx + dy * dy
    const maxDeviation = Array.from({ length: 101 }, (_, index) => {
      const point = element.getPointAtLength(length * index / 100)
      const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / squaredLength))
      return Math.hypot(point.x - (start.x + dx * t), point.y - (start.y + dy * t))
    }).reduce((max, deviation) => Math.max(max, deviation), 0)
    return {
      d,
      length,
      start: [start.x, start.y],
      end: [end.x, end.y],
      maxDeviation,
    }
  })
  assert.equal((routeGeometry.d.match(/M/g) || []).length, 1, 'The road is one continuous path without segment joins')
  assert.ok(routeGeometry.maxDeviation > 28, `The road has visible hairpin bends (${routeGeometry.maxDeviation.toFixed(1)}px)`)
  assert.match(routeGeometry.d, /C/, 'The road uses smooth curves through its level markers')
  const mountainPath = await assertMountainGeometry('Desktop starting journey')
  await assertSummitFlag(false, 'Before any levels are complete')
  const assertRoadEndsAtLevel = async (levelIndex, message) => {
    const distance = await roadSegments.evaluate((element, index) => {
      const progress = Number.parseFloat(element.style.strokeDasharray);
      const point = element.getPointAtLength(element.getTotalLength() * progress / 1000);
      const screenPoint = element.ownerSVGElement.createSVGPoint();
      screenPoint.x = point.x;
      screenPoint.y = point.y;
      const screen = screenPoint.matrixTransform(element.getScreenCTM());
      const node = document.querySelectorAll('.rmj-level-node')[index].getBoundingClientRect();
      return Math.hypot(screen.x - (node.left + node.width / 2), screen.y - (node.top + node.height / 2));
    }, levelIndex)
    assert.ok(distance < 8, `${message}; endpoint is ${distance.toFixed(2)}px from the level marker`)
  }
  await assertFixedMap()

  const lockedNode = page.getByRole('button', { name: 'Stage 1, Level 2: Audience discovery, locked' })
  await lockedNode.hover()
  assert.equal(await page.locator('.rmj-level-stop.is-locked .rmj-level-card:visible').count(), 0, 'Locked level details do not appear on hover')
  await lockedNode.click()
  const lockedCard = lockedNode.locator('..').locator('.rmj-level-card')
  await lockedCard.waitFor({ state: 'visible' })
  await page.waitForTimeout(800)
  assert.equal(await lockedCard.isVisible(), true, 'Locked level feedback stays readable after the click animation')
  await assertCardsClearOfMarkers('Locked Level 2 feedback')
  assert.match(await lockedCard.innerText(), /Complete Level 1 to unlock this level/)
  assert.doesNotMatch(await lockedCard.innerText(), /Audience discovery/, 'Locked level details stay hidden')
  assert.equal(await lockedNode.locator('..').evaluate((element) => getComputedStyle(element).zIndex), '8', 'The clicked level card remains above adjacent level nodes')
  assert.equal(await page.locator('.rmj-mission-page').count(), 0)
  assert.equal(await lockedNode.evaluate((element) => element.classList.contains('is-rejected')), true, 'Clicking a locked level gives shake feedback')
  await lockedStage.hover()
  assert.equal(await lockedStage.locator('.rmj-stage-lock-hint').evaluate((element) => getComputedStyle(element).visibility), 'hidden', 'Locked stage details do not appear on hover')
  await lockedStage.click()
  assert.equal(await lockedStage.evaluate((element) => element.classList.contains('is-rejected')), true, 'Clicking a locked stage gives shake feedback')
  await lockedStage.locator('.rmj-stage-lock-hint').waitFor({ state: 'visible' })
  assert.equal(await lockedStage.locator('.rmj-stage-lock-hint').evaluate((element) => getComputedStyle(element).visibility), 'visible', 'Clicking a locked stage reveals its smooth unlock hint')
  assert.match(await lockedStage.innerText(), /Complete Launch to unlock/)
  assert.equal(await page.getByRole('region', { name: 'Happora roadmap journey' }).count(), 1, 'A locked stage does not open its content')
  const fourthLevelNode = page.getByRole('button', { name: 'Stage 1, Level 4: Opportunity framing, locked' })
  await fourthLevelNode.hover()
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.rmj-level-stop.is-locked .rmj-level-card'))
    .every((element) => getComputedStyle(element).visibility === 'hidden'))
  assert.equal(await page.locator('.rmj-level-stop.is-locked .rmj-level-card:visible').count(), 0, 'Locked level cards remain hidden on hover')
  await fourthLevelNode.click()
  const hoverCard = page.locator('.rmj-level-stop.is-rejected .rmj-level-card')
  await hoverCard.waitFor({ state: 'visible' })
  await assertCardsClearOfMarkers('Locked Level 4 feedback')
  const hoverCardBounds = await hoverCard.boundingBox()
  const mountainBounds = await map.boundingBox()
  assert.ok(hoverCardBounds.x >= mountainBounds.x && hoverCardBounds.x + hoverCardBounds.width <= mountainBounds.x + mountainBounds.width
    && hoverCardBounds.y >= mountainBounds.y && hoverCardBounds.y + hoverCardBounds.height <= mountainBounds.y + mountainBounds.height, 'Level 4 popup stays inside the mountain map')
  await page.keyboard.press('Escape')
  await hoverCard.waitFor({ state: 'hidden' })
  assert.equal(await fourthLevelNode.getAttribute('aria-expanded'), 'false', 'Locked level feedback can be explicitly minimized')
  assert.equal(await fourthLevelNode.evaluate(element => document.activeElement === element), true, 'Minimizing locked feedback returns focus to its marker')
  const firstLevelNode = page.getByRole('button', { name: 'Stage 1, Level 1: Problem focus, current' })
  const firstLevelCard = firstLevelNode.locator('..').locator('.rmj-level-card')
  await page.mouse.move(0, 0)
  await hoverCard.waitFor({ state: 'hidden' })
  await firstLevelNode.hover()
  assert.equal(await firstLevelCard.isVisible(), false, 'Hovering does not open level details')
  assert.equal(await page.getByRole('button', { name: 'Minimize level details', exact: true }).count(), 0)
  await firstLevelNode.focus()
  await firstLevelNode.press('Enter')
  await firstLevelCard.waitFor({ state: 'visible' })
  assert.equal(await page.locator('.rmj-mission-page').count(), 0, 'Activating the marker shows details without entering missions')
  await firstLevelNode.press('Enter')
  await firstLevelCard.waitFor({ state: 'hidden' })
  assert.equal(await firstLevelNode.getAttribute('aria-expanded'), 'false', 'A second keyboard activation minimizes the card')
  await firstLevelNode.press('Space')
  await firstLevelCard.waitFor({ state: 'visible' })
  await page.keyboard.press('Escape')
  await firstLevelCard.waitFor({ state: 'hidden' })
  assert.equal(await firstLevelNode.getAttribute('aria-expanded'), 'false', 'Escape minimizes the active level details')

  await firstLevelNode.press('Enter')
  await firstLevelCard.waitFor({ state: 'visible' })
  await page.locator('.rmj-breadcrumb-project').click()
  await firstLevelCard.waitFor({ state: 'hidden' })
  assert.equal(await firstLevelNode.getAttribute('aria-expanded'), 'false', 'Clicking outside the level closes its details')

  await firstLevelNode.click()
  await firstLevelCard.waitFor({ state: 'visible' })
  await firstLevelNode.click()
  await firstLevelCard.waitFor({ state: 'hidden' })
  assert.equal(await firstLevelNode.getAttribute('aria-expanded'), 'false', 'Clicking an already expanded marker minimizes it')
  await page.mouse.move(0, 0)
  await firstLevelNode.click()
  await firstLevelCard.waitFor({ state: 'visible' })
  const startButton = page.locator('.rmj-level-card-footer .rmj-level-guidance')
  assert.equal(await startButton.getAttribute('aria-label'), 'Start', 'The first-level icon action has an accessible Start label')
  await startButton.hover()
  assert.equal(await page.locator('.rmj-level-stop.is-current .rmj-level-card').isVisible(), true, 'The current level stays visible while moving the pointer onto its action')
  await startButton.click()
  const levelPage = page.locator('.rmj-mission-page')
  await levelPage.waitFor()
  await page.setViewportSize({ width: 1366, height: 768 })
  assert.equal(await page.locator('.rmj-breadcrumb').count(), 1, 'Mission view retains the top navigation row')
  assert.equal(await page.locator('.rmj-viewport--missions').evaluate((element) => getComputedStyle(element).overflowY), 'hidden', 'The mission page itself does not scroll')
  assert.equal(await page.locator('.rmj-mission-page-list').evaluate((element) => getComputedStyle(element).overflowY), 'hidden', 'Three missions fit without a scroll area')
  assert.equal(await page.locator('.rmj-mission-page-list').evaluate((element) => getComputedStyle(element).scrollbarWidth), 'none', 'The mission-list scrollbar is not visible')
  assert.equal(await page.locator('.rmj-mission-page-list').evaluate((element) => !element.classList.contains('is-scrollable')), true, 'A level with three missions does not enable list scrolling')
  assert.equal(await page.locator('.rmj-mission-page-list').evaluate((element) => element.scrollHeight <= element.clientHeight + 1), true, 'All three missions fit in the viewport at a typical laptop height')
  assert.equal(await page.locator('.rmj-mission-page-list').evaluate((element) => getComputedStyle(element).overflowX), 'hidden', 'The mission list cannot create a horizontal scrollbar')
  assert.equal(await page.getByRole('button', { name: 'Back to journey', exact: true }).evaluate((element) => element.getBoundingClientRect().height), 36, 'Back to journey uses the shared compact button')
  assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), true, 'The mission page does not scroll as a whole')
  assert.deepEqual(await page.locator('.rmj-mission-tile .rmj-mission-state').allTextContents(), ['Ready to begin', 'Locked', 'Locked'])
  assert.equal(await page.locator('.rmj-mission-tile.is-clickable').count(), 1, 'Only Mission 1 is available initially')
  assert.ok(await page.locator('.rmj-mission-tile').first().evaluate(element => element.getBoundingClientRect().height <= 160), 'Mission cards remain compact rather than filling the page')
  await page.screenshot({ path: 'test-results/roadmap/compact-missions-desktop.png', fullPage: true })
  const secondMissionTile = page.locator('.rmj-mission-tile').nth(1)
  assert.doesNotMatch(await secondMissionTile.innerText(), /User needs|Develop user needs/, 'Locked missions hide their content')
  await secondMissionTile.hover()
  assert.equal(await secondMissionTile.evaluate((element) => getComputedStyle(element, '::after').visibility), 'hidden', 'Locked mission hints do not appear on hover')
  await secondMissionTile.click()
  assert.equal(await secondMissionTile.evaluate((element) => element.classList.contains('is-rejected')), true, 'Clicking a locked mission gives shake feedback')
  await page.waitForTimeout(800)
  assert.equal(await secondMissionTile.evaluate((element) => getComputedStyle(element, '::after').visibility), 'visible', 'Locked mission feedback stays readable after the click animation')
  const popupTranslationY = await secondMissionTile.evaluate((element) => Number(getComputedStyle(element, '::after').transform.match(/matrix\([^,]+,[^,]+,[^,]+,[^,]+,[^,]+,([^)]+)\)/)?.[1]))
  assert.ok(popupTranslationY < 0, 'The locked mission hint opens above its centered lock icon')
  assert.match(await secondMissionTile.evaluate((element) => getComputedStyle(element, '::after').content), /Complete Mission 1 to unlock/)
  assert.equal(await page.locator('.rmj-mission-page-list').evaluate((element) => element.scrollWidth <= element.clientWidth), true, 'Clicking a locked mission does not add horizontal overflow')
  assert.equal(await secondMissionTile.locator('.rmj-mission-tile-top').evaluate((element) => getComputedStyle(element).visibility), 'hidden', 'Locked mission tiles show no text')
  assert.equal(await secondMissionTile.locator('.rmj-mission-locked-indicator').evaluate((element) => getComputedStyle(element).display), 'grid', 'Locked mission tiles show only the centered lock icon')
  await completeMission(1)
  assert.deepEqual(await page.locator('.rmj-mission-tile .rmj-mission-state').allTextContents(), ['Completed', 'Ready to begin', 'Locked'])
  await completeMission(2)
  assert.deepEqual(await page.locator('.rmj-mission-tile .rmj-mission-state').allTextContents(), ['Completed', 'Completed', 'Ready to begin'])
  await completeMission(3)
  assert.deepEqual(await page.locator('.rmj-mission-tile .rmj-mission-state').allTextContents(), ['Completed', 'Completed', 'Completed'])
  await page.getByRole('button', { name: 'Back to journey', exact: true }).click()
  await assertFixedMap()
  assert.equal(await page.getByRole('button', { name: 'Stage 1, Level 2: Audience discovery, current' }).getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.rmj-stage-step.is-selected').getAttribute('aria-label'), 'Stage 1: Discover, 1 of 5 levels complete')
  assert.equal(await page.locator('.rmj-level-stop.is-completed .rmj-level-node').count(), 1)
  await assertRoadEndsAtLevel(0, 'Road glow reaches the completed first-level node')
  assert.equal(await page.locator('.rmj-mountain-road-flow').evaluate((element) => element.style.strokeDasharray),
    await page.locator('.rmj-mountain-road-progress').evaluate((element) => element.style.strokeDasharray), 'The flowing neon follows the same uninterrupted progress')
  assert.equal(await page.locator('.rmj-mountain-road-flow').first().evaluate((element) => getComputedStyle(element).stroke), 'url("#rmj-road-glow")', 'The completed path uses the slowly flowing neon gradient')
  await page.getByRole('button', { name: 'Stage 1, Level 2: Audience discovery, current' }).click()
  assert.equal(await page.locator('.rmj-level-card-footer .rmj-level-guidance:visible').getAttribute('aria-label'), 'Continue', 'A progressed roadmap labels its current-level action Continue')
  await page.reload()
  await page.getByRole('region', { name: 'Happora roadmap journey' }).waitFor()
  await assertFixedMap()
  assert.equal(await page.locator('.rmj-progress-summary').count(), 0, 'The removed summary stays absent after refresh')

  await page.evaluate(() => {
    const userId = JSON.parse(localStorage.getItem('labx.demo.session.v1')).userId
    const completedMissionIds = Array.from({ length: 4 }, (_, levelIndex) =>
      [1, 2, 3].map((missionNumber) => `discover-l${levelIndex + 1}-m${missionNumber}`)).flat()
    localStorage.setItem(`labx:roadmap-prototype:v1:${encodeURIComponent(userId)}:demo-roadmap-happora`, JSON.stringify({
      completedMissionIds,
      submissionsByMissionId: {},
    }))
  })
  await page.reload()
  await page.getByRole('region', { name: 'Happora roadmap journey' }).waitFor()
  await assertRoadEndsAtLevel(3, 'Completing Level 4 lights the road precisely through the Level 4 node')
  assert.equal(await page.locator('.rmj-level-stop.is-completed').count(), 4, 'The glow endpoint matches the four completed level markers')
  await assertSummitFlag(false, 'After Level 4 but before Level 5')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await page.getByRole('region', { name: 'Happora roadmap journey' }).waitFor()
  await assertFixedMap()
  assert.equal(await assertMountainGeometry('Mobile Level 5 journey'), mountainPath, 'Mobile follows the same mountain ridges as desktop')
  await assertSummitFlag(false, 'Mobile Level 5 remains unfinished')
  assert.equal(await page.locator('.rmj-level-card:visible').count(), 0, 'Level cards also start minimized on small screens')
  const mapBounds = await map.boundingBox()
  const nodeBounds = await nodes.evaluateAll((elements) => elements.map((node) => {
    const bounds = node.getBoundingClientRect()
    return { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom }
  }))
  assert.ok(nodeBounds.every((bounds) => bounds.left >= mapBounds.x && bounds.right <= mapBounds.x + mapBounds.width
    && bounds.top >= mapBounds.y && bounds.bottom <= mapBounds.y + mapBounds.height), 'All five mobile level nodes remain within the map')
  const mobileCurrentNode = page.locator('.rmj-level-stop.is-current .rmj-level-node')
  await mobileCurrentNode.focus()
  await mobileCurrentNode.press('Enter')
  await page.locator('.rmj-level-stop.is-current .rmj-level-card').waitFor({ state: 'visible' })
  await assertCardsClearOfMarkers('Mobile Level 5 expanded details')
  await page.locator('.rmj-level-card-footer .rmj-level-guidance:visible').click()
  await page.locator('.rmj-mission-page').waitFor()
  assert.equal(await page.locator('.rmj-mission-tile').count(), 3)
  await page.screenshot({ path: 'test-results/roadmap/compact-missions-mobile.png', fullPage: true })

  const touchContext = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    reducedMotion: 'reduce', storageState: await context.storageState(),
  })
  try {
    await touchContext.route('**/*', routeLocalRequest)
    const touchPage = await touchContext.newPage()
    touchPage.on('pageerror', error => runtimeErrors.push(error.message))
    await touchPage.goto(`${origin}/roadmap/demo/demo-roadmap-happora`)
    await touchPage.getByRole('region', { name: 'Happora roadmap journey' }).waitFor()
    const touchNode = touchPage.locator('.rmj-level-stop.is-current .rmj-level-node')
    const touchCard = touchPage.locator('.rmj-level-stop.is-current .rmj-level-card')
    assert.equal(await touchCard.isVisible(), false, 'A touchscreen journey starts with minimized details')
    await touchNode.tap()
    await touchCard.waitFor({ state: 'visible' })
    assert.equal(await touchNode.getAttribute('aria-expanded'), 'true', 'Tapping a mobile marker opens its details')
    assert.equal(await touchPage.locator('.rmj-mission-page').count(), 0, 'A mobile marker tap does not prematurely enter missions')
    await touchNode.tap()
    await touchCard.waitFor({ state: 'hidden' })
    assert.equal(await touchNode.getAttribute('aria-expanded'), 'false', 'Tapping the mobile marker again minimizes its details')
    await touchNode.tap()
    await touchCard.waitFor({ state: 'visible' })
    await touchNode.tap()
    await touchCard.waitFor({ state: 'hidden' })
    await touchNode.tap()
    await touchCard.waitFor({ state: 'visible' })
    await touchCard.locator('.rmj-level-guidance').tap()
    await touchPage.locator('.rmj-mission-page').waitFor()
    assert.equal(await touchPage.locator('.rmj-mission-tile').count(), 3, 'The play action opens the level missions on touchscreens')
  } finally {
    await touchContext.close()
  }

  await page.goto(`${origin}/roadmap/demo/demo-roadmap-happora`)
  await page.evaluate(() => {
    const userId = JSON.parse(localStorage.getItem('labx.demo.session.v1')).userId
    const completedMissionIds = ['discover', 'validate', 'build', 'launch'].flatMap((stage) =>
      Array.from({ length: 5 }, (_, levelIndex) =>
        [1, 2, 3].map((missionNumber) => `${stage}-l${levelIndex + 1}-m${missionNumber}`)).flat())
    localStorage.setItem(`labx:roadmap-prototype:v1:${encodeURIComponent(userId)}:demo-roadmap-happora`, JSON.stringify({
      completedMissionIds,
      submissionsByMissionId: {},
    }))
  })
  await page.reload()
  await page.getByRole('region', { name: 'Grow stage mountain roadmap' }).waitFor()
  assert.equal(await page.getByRole('button', { name: /Stage 5: Grow/ }).isDisabled(), false, 'Completing Launch unlocks Grow')
  await assertFixedMap()
  await assertSummitFlag(false, 'An unlocked Grow stage has no completed summit')
  await page.getByRole('button', { name: /Stage 1: Discover/ }).click()
  await page.getByRole('region', { name: 'Discover stage mountain roadmap' }).waitFor()
  await assertFixedMap()
  assert.equal(await page.locator('.rmj-level-stop.is-completed').count(), 5, 'Completed stages remain selectable for review')
  assert.equal(await page.locator('.rmj-stage-step.is-selected').count(), 1, 'Only the selected stage is highlighted')
  assert.match(await page.locator('.rmj-stage-step.is-selected').evaluate((element) => getComputedStyle(element).backgroundImage), /gradient/, 'The selected stage has its reference gradient highlight')
  assert.equal(await page.getByRole('button', { name: /Stage 2: Validate/ }).evaluate((element) => getComputedStyle(element).backgroundImage), 'none', 'An unselected stage has no gradient highlight')
  assert.equal(await page.locator('.rmj-mountain-road-progress').evaluate((element) => element.style.strokeDasharray), '1000, 1000', 'Completing Level 5 lights the full connected road')
  assert.equal(await page.locator('.rmj-mountain-road-flow').evaluate((element) => element.style.strokeDasharray), '1000, 1000', 'The complete stage has a continuous glow across the full route')
  await assertRoadEndsAtLevel(4, 'Completing Level 5 lights the road exactly to the summit marker')
  await assertSummitFlag(true, 'Reviewing a stage with Level 5 completed')
  await assertMountainGeometry('Completed stage review')
  const discoverPath = await roadLane.getAttribute('d')
  await page.getByRole('button', { name: /Stage 5: Grow/ }).click()
  await page.getByRole('region', { name: 'Grow stage mountain roadmap' }).waitFor()
  await assertFixedMap()
  assert.notEqual(await roadLane.getAttribute('d'), discoverPath, 'Each stage retains its own hairpin-road curve variation')
  assert.equal(await page.locator('.rmj-mountain-canvas.is-premium').count(), 1, 'Grow uses the premium summit treatment')
  await assertSummitFlag(false, 'Returning to incomplete Grow removes the completion glow')

  const savedProgress = await page.evaluate(() => {
    const userId = JSON.parse(localStorage.getItem('labx.demo.session.v1')).userId
    const key = `labx:roadmap-prototype:v1:${encodeURIComponent(userId)}:demo-roadmap-happora`
    return { key, value: localStorage.getItem(key) }
  })
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    for (let currentLevel = 1; currentLevel <= 5; currentLevel += 1) {
      await page.evaluate(({ key, level }) => {
        const completedMissionIds = Array.from({ length: level - 1 }, (_, index) =>
          [1, 2, 3].map(mission => `discover-l${index + 1}-m${mission}`)).flat()
        localStorage.setItem(key, JSON.stringify({ completedMissionIds, submissionsByMissionId: {} }))
      }, { key: savedProgress.key, level: currentLevel })
      await page.mouse.move(0, 0)
      await page.reload()
      await page.getByRole('region', { name: 'Discover stage mountain roadmap' }).waitFor()
      const currentNode = page.locator('.rmj-level-stop.is-current .rmj-level-node')
      assert.match(await currentNode.getAttribute('aria-label'), new RegExp(`Level ${currentLevel}:`))
      const currentCard = page.locator('.rmj-level-stop.is-current .rmj-level-card')
      assert.equal(await currentCard.isVisible(), false, `${viewport.width}px Level ${currentLevel} starts minimized`)
      await currentNode.focus()
      await currentNode.press('Enter')
      await currentCard.waitFor({ state: 'visible' })
      await assertFixedMap()
      await assertCardsClearOfMarkers(`${viewport.width}px current Level ${currentLevel}`)
      await assertMountainGeometry(`${viewport.width}px current Level ${currentLevel}`)
      await page.keyboard.press('Escape')
      await currentCard.waitFor({ state: 'hidden' })
      assert.equal(await currentNode.getAttribute('aria-expanded'), 'false', `${viewport.width}px Level ${currentLevel} can be minimized`)
    }
  }
  await page.evaluate(({ key, value }) => value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value), savedProgress)

  assert.deepEqual(runtimeErrors, [])
  assert.deepEqual(backendRequests, [], 'The prototype does not call backend APIs')
  assert.deepEqual(externalRequests, [], 'The prototype does not depend on external assets or services')
  await context.close()
} finally {
  await browser?.close()
  await server.httpServer.close()
}
