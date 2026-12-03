import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = fileURLToPath(new URL('../test-results/opportunities/', import.meta.url));
const origin = 'http://127.0.0.1:5218';
const executablePath = process.env.LABX_BROWSER_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 5218, strictPort: true } });
await server.listen();
await mkdir(output, { recursive: true });
let browser;
try {
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.goto(`${origin}/login`);
  const fixture = await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js');
    const { projectStore } = await import('/src/features/projects/services/project_store.js');
    const { collaborationStore } = await import('/src/features/roadmap/services/roadmap_collaboration.js');
    const { roadmapStore } = await import('/src/features/roadmap/services/roadmap_store.js');
    const { createMockRoadmap } = await import('/src/features/roadmap/services/mock_roadmap.js');
    const applicant = (await mockAuth.register('applicant@example.com', 'RoadmapPass1!', 'Riley Applicant', { role: 'founder' })).user;
    const owner = (await mockAuth.register('owner@example.com', 'RoadmapPass1!', 'Morgan Owner', { role: 'founder' })).user;
    const project = projectStore.createProject('Mission Collaboration', owner.id);
    projectStore.completeProject(project.id, { q1: 1, q2: 2, q3: 1, q4: 1, q5: 1, q6: 1, q7: 1, q8: 1 }, owner.id);
    roadmapStore.submitMission(project.id, owner.id, 'discover-l1-m1', {
      notes: 'We interviewed five prospective customers, documented their current workarounds, and compared recurring needs to identify a focused problem worth solving.',
      url: 'https://example.com/research',
    }, owner.id);
    const catalog = createMockRoadmap().stages.flatMap((stage) => stage.levels.flatMap((level) => level.milestones));
    for (const mission of catalog.slice(2, 13)) collaborationStore.publishOpportunity(project.id, {
      missionId: mission.id, roles: ['Designer'], rewardPoints: 20,
    }, owner.id);
    return { owner, applicant, project, mission: catalog[1] };
  });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const countIs = async (selector, count) => {
    await page.waitForFunction(({ selector, count }) => document.querySelectorAll(selector).length === count, { selector, count });
    assert.equal(await page.locator(selector).count(), count);
  };
  const collection = () => page.getByRole('navigation', { name: 'Roadmap collection' });
  const availableViews = () => page.getByRole('navigation', { name: 'Available Roadmaps views' });
  const switchUser = async (email) => {
    await page.evaluate(async (email) => {
      const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js');
      await mockAuth.login(email, 'RoadmapPass1!');
    }, email);
    await page.goto(`${origin}/roadmap?view=available`);
    await page.getByRole('heading', { name: /Browse Opportunities/ }).waitFor();
  };

  await page.goto(`${origin}/roadmap/${fixture.project.id}?milestone=${fixture.mission.id}`);
  assert.equal(await page.getByLabel('Available role', { exact: true }).count(), 0, 'Publishing fields are absent from the mission popup');
  await button('Invite Member').click();
  const invite = page.getByRole('dialog', { name: 'Invite Member', exact: true });
  await invite.getByRole('button', { name: 'Send invitation' }).click();
  await invite.getByText("Enter the member's email address.", { exact: true }).waitFor();
  assert.equal(await invite.locator('form').getAttribute('novalidate'), '');
  assert.equal(await invite.locator('a[href^="mailto:"]').count(), 0);
  await invite.getByRole('button', { name: 'Cancel', exact: true }).click();
  await button('Edit mission details').click();
  await page.getByLabel('Mission objective', { exact: true }).fill('Understand customer needs through focused interviews and documented research.');
  await button('Save mission details').click();
  await page.reload();
  await page.getByText('Understand customer needs through focused interviews and documented research.', { exact: true }).waitFor();
  await page.getByLabel('Submission debrief / notes', { exact: true }).fill('Keep this unfinished mission draft while publishing an opportunity.');
  assert.equal(await page.getByText('Already made progress?', { exact: true }).count(), 0);
  assert.equal(await page.getByText('Submission check', { exact: true }).count(), 0);
  assert.equal(await page.getByRole('link', { name: /Zenith/ }).count(), 0);
  assert.deepEqual(await page.locator('.mission-pills > span').allTextContents(), ['CORE MISSION', '100 LabX points', 'AVAILABLE']);
  await page.screenshot({ path: `${output}/reference-mission-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${output}/reference-mission-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  const originalDialog = await page.locator('dialog[open]').elementHandle();
  await button('Publish Opportunities').click();
  await page.getByRole('heading', { name: 'Publish Opportunities', exact: true }).waitFor();
  assert.equal(await originalDialog.evaluate(dialog => dialog === document.querySelector('dialog[open]')), true, 'Publishing retains the same dialog element');
  assert.equal(await page.locator('dialog[open]').count(), 2, 'Publishing opens a compact form above the mission, like Invite Member');
  await page.screenshot({ path: `${output}/publish-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await button('Publish').scrollIntoViewIfNeeded();
  const publishBounds = await button('Publish').boundingBox();
  assert.ok(publishBounds.y + publishBounds.height <= 844, 'Mobile publishing action stays within the viewport');
  await page.screenshot({ path: `${output}/publish-mobile.png`, fullPage: true });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByLabel('Available role', { exact: true }).selectOption('Researcher');
  assert.equal(await button('Add role').count(), 0);
  await page.getByLabel('Role allocation (% of contributor pool)').fill('101');
  await button('Publish').click();
  await page.getByRole('alert').filter({ hasText: /0 to 100/ }).waitFor();
  await page.getByLabel('Role allocation (% of contributor pool)').fill('40.5');
  await button('Publish').click();
  await page.getByRole('alert').filter({ hasText: 'Enter a whole-number percentage from 0 to 100.' }).waitFor();
  assert.equal(await page.getByLabel('Role allocation (% of contributor pool)').getAttribute('step'), '1');
  await page.getByLabel('Role allocation (% of contributor pool)').fill('40');
  assert.equal(await page.getByLabel('Number of contributors').count(), 0);
  assert.equal(await page.getByLabel('Requirements', { exact: true }).count(), 0);
  assert.equal(await page.getByLabel('Mission description', { exact: true }).count(), 0);
  assert.equal(await page.locator('.mission-opportunity-allocation').count(), 0);
  await button('Publish').click();
  await button('Update opportunity').waitFor();
  await page.getByRole('dialog', { name: 'Publish Opportunities', exact: true }).getByRole('button', { name: 'Cancel', exact: true }).click();
  assert.equal(await page.getByLabel('Submission debrief / notes', { exact: true }).inputValue(), 'Keep this unfinished mission draft while publishing an opportunity.');
  await button('Close mission').click();
  await page.goto(`${origin}/roadmap`);
  await collection().waitFor();
  assert.deepEqual(await collection().getByRole('button').allTextContents(), ['My Roadmaps', 'Joined as Member', 'Available Roadmaps', 'Sent Requests']);
  assert.equal(await page.locator('.roadmap-collection-actions').getByRole('button', { name: /Browse Opportunities|Invitations/ }).count(), 0);
  await collection().getByRole('button', { name: 'Available Roadmaps', exact: true }).click();
  await availableViews().getByRole('tab', { name: 'Browse Opportunities', exact: true }).click();
  assert.equal(await availableViews().getByRole('tab', { name: 'Invitations', exact: true }).count(), 1, 'Invitations is nested inside Available Roadmaps');
  assert.equal(await availableViews().getByRole('tab', { name: 'Browse Opportunities', exact: true }).getAttribute('aria-selected'), 'true');
  assert.equal(new URL(page.url()).pathname, '/roadmap');
  assert.equal(new URL(page.url()).searchParams.get('view'), 'available');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.equal(await page.getByText('Signed in as', { exact: false }).count(), 0);
  await countIs('.mission-opportunity-row', 10);
  assert.deepEqual(await page.locator('.mission-opportunity-row [data-label="Role"]').evaluateAll(cells => cells.map(cell => cell.querySelectorAll('span').length)), Array(10).fill(1));
  const opportunityList = page.getByRole('region', { name: 'Mission opportunities list', exact: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await opportunityList.evaluate(list => list.scrollHeight > list.clientHeight), true, 'The opportunity list has scrollable rows');
    await opportunityList.hover();
    await page.mouse.wheel(0, 500);
    await page.waitForFunction(() => document.querySelector('.roadmap-opportunities .projects-list').scrollTop > 0);
    await page.locator('.mission-opportunity-row').last().scrollIntoViewIfNeeded();
    assert.equal(await button('Next page').evaluate(button => { const bounds = button.getBoundingClientRect(); const page = button.closest('.app-shell__page').getBoundingClientRect(); return bounds.top >= page.top && bounds.bottom <= page.bottom; }), true, 'Pagination stays inside the visible workspace');
    await button('Next page').click();
    await countIs('.mission-opportunity-row', 2);
    await button('Previous page').click();
    await countIs('.mission-opportunity-row', 10);
    await page.screenshot({ path: output + '/browse-scroll-' + width + '.png', fullPage: true });
    await opportunityList.evaluate(list => { list.scrollTop = 0; });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const label of ['Mission', 'Project', 'Founder', 'Role', 'Percentage offered']) {
    const heading = page.getByRole('columnheader').filter({ has: page.getByRole('button', { name: 'Sort by ' + label, exact: true }) });
    for (let toggle = 0; toggle < 2; toggle++) {
      await heading.getByRole('button').click();
      const descending = await heading.getAttribute('aria-sort') === 'descending';
      const texts = await page.locator('.mission-opportunity-row [data-label="' + label + '"]').allTextContents();
      const values = label === 'Percentage offered' ? texts.map(value => Number.parseFloat(value)) : texts;
      const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
      for (let index = 1; index < values.length; index++) {
        const order = label === 'Percentage offered' ? values[index - 1] - values[index] : collator.compare(values[index - 1], values[index]);
        if (Number.isFinite(order)) assert.ok(descending ? order >= 0 : order <= 0, label + ' sorts its rows');
      }
    }
  }
  await button('Toggle mission opportunities filters').click();
  const filters = page.getByRole('region', { name: 'mission opportunities filters' });
  const selectFilter = async (name, option) => { await filters.getByRole('combobox', { name, exact: true }).click(); await filters.getByRole('option', { name: option, exact: true }).click(); };
  await selectFilter('Status', 'Filled');
  assert.equal(await page.locator('.mission-opportunity-row').count(), 10, 'Changes wait for Apply');
  await filters.getByRole('button', { name: 'Apply', exact: true }).click();
  await filters.getByRole('button', { name: 'Close filters', exact: true }).click();
  await page.getByText('No missions match your search or filters.', { exact: true }).waitFor();
  await button('Toggle mission opportunities filters').click();
  await filters.getByRole('button', { name: 'Clear', exact: true }).click();
  await countIs('.mission-opportunity-row', 10);
  assert.equal(await filters.isVisible(), true, 'Clear keeps filters open');
  await selectFilter('Role', 'Researcher');
  await filters.getByRole('button', { name: 'Apply', exact: true }).click();
  await filters.getByRole('button', { name: 'Close filters', exact: true }).click();
  await countIs('.mission-opportunity-row', 1);
  await button('Toggle mission opportunities filters').click();
  await filters.getByRole('button', { name: 'Clear', exact: true }).click();
  await filters.getByRole('button', { name: 'Close filters', exact: true }).click();

  await button('Next page').click();
  await countIs('.mission-opportunity-row', 2);
  if (!(await button('First page').isDisabled())) await button('First page').click();
  await page.screenshot({ path: `${output}/available-desktop.png`, fullPage: true });

  await switchUser('applicant@example.com');
  await page.getByLabel('Search mission opportunities').fill(fixture.mission.name);
  await page.locator('.mission-opportunity-row').filter({ hasText: fixture.mission.name }).locator('[data-label="Percentage offered"]').getByText('40%', { exact: false }).waitFor();
  await page.locator('.mission-opportunity-row').filter({ hasText: fixture.mission.name }).locator('td').first().click();
  const preview = page.getByRole('dialog', { name: fixture.mission.name, exact: true });
  assert.equal(await preview.locator('.mission-preview-context > div').filter({ has: page.getByText('Role', { exact: true }) }).locator('dd').innerText(), 'Researcher');
  assert.equal(await preview.locator('select').count(), 0, 'The published role is fixed');
  await preview.getByRole('button', { name: 'Join', exact: true }).click();
  await preview.getByRole('button', { name: 'Request Sent', exact: true }).waitFor();
  assert.equal(await preview.getByRole('button', { name: 'Request Sent' }).isDisabled(), true);
  assert.equal(await preview.locator('.mission-preview-context dt').filter({ hasText: /^Role$/ }).count(), 1);
  await button('Close').click();
  await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js');
    const { collaborationStore } = await import('/src/features/roadmap/services/roadmap_collaboration.js');
    const user = mockAuth.getUser();
    for (const item of collaborationStore.listOpportunities(user.id).filter((item) => !item.ownRequests.length)) {
      collaborationStore.requestToJoin(item.id, { requestedRole: item.roles[0] }, user.id);
    }
  });
  await availableViews().getByRole('tab', { name: 'Invitations', exact: true }).click();
  await page.waitForURL((url) => url.searchParams.get('section') === 'invitations');
  assert.equal(new URL(page.url()).pathname, '/roadmap');
  assert.equal(new URL(page.url()).searchParams.get('view'), 'available');
  assert.equal(new URL(page.url()).searchParams.get('section'), 'invitations');
  assert.equal(await page.locator('dialog[open]').count(), 0, 'Invitations stays inside the Available Roadmaps content');
  assert.equal(await page.getByRole('tab', { name: /Sent Requests|Received Requests/ }).count(), 0);
  await collection().getByRole('button', { name: 'Sent Requests', exact: true }).click();
  assert.equal(new URL(page.url()).searchParams.get('view'), 'sent');
  await countIs('.mission-requests-table tbody tr.project-row', 10);
  assert.equal(await page.getByRole('button', { name: 'Review', exact: true }).count(), 0);
  assert.equal(await page.getByRole('columnheader', { name: 'Actions', exact: true }).count(), 0);
  const sentRow = page.locator('.mission-requests-table tbody tr.project-row').first();
  assert.equal(await sentRow.getAttribute('tabindex'), '0');
  assert.match(await sentRow.locator('[data-label="Percentage offered"]').innerText(), /^\d+%$/);
  await sentRow.locator('td').first().click();
  const sentPopup = page.locator('dialog[open]');
  await sentPopup.getByRole('heading', { name: 'Mission objective', exact: true }).waitFor();
  assert.equal(await sentPopup.getByRole('button', { name: /Approve|Decline|Review/ }).count(), 0);
  assert.equal(await sentPopup.locator('input,textarea,select').count(), 0);
  await page.screenshot({ path: `${output}/sent-request-details.png`, fullPage: true });
  await sentPopup.getByRole('button', { name: /^Close (mission preview|invitation|sent request)$/ }).click();
  await sentRow.focus();
  await sentRow.press('Enter');
  await sentPopup.waitFor();
  await sentPopup.getByRole('button', { name: /^Close (mission preview|invitation|sent request)$/ }).click();

  await button('Next page').click();
  await countIs('.mission-requests-table tbody tr.project-row', 2);

  await switchUser('owner@example.com');
  await availableViews().getByRole('tab', { name: 'Invitations', exact: true }).click();
  await page.getByRole('table', { name: 'Received Requests', exact: true }).waitFor();
  for (const role of ['Researcher']) {
    const row = page.getByRole('row', { name: `Riley Applicant: ${fixture.mission.name}, ${role}`, exact: true });
    if (!(await button('First page').isDisabled())) await button('First page').click();
    await page.waitForURL(url => !url.searchParams.has('page'));
    await countIs('.mission-requests-table tbody tr.project-row', 10);
    if (!(await row.count())) {
      await button('Next page').click();
      await page.waitForURL(url => url.searchParams.get('page') === '2');
      await countIs('.mission-requests-table tbody tr.project-row', 2);
    }
    await row.getByRole('button').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Accept', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^Close (mission preview|invitation|sent request)$/ }).click();
    await row.getByText('Accepted', { exact: true }).waitFor();
  }
  if (!(await button('First page').isDisabled())) await button('First page').click();
  await page.waitForURL(url => !url.searchParams.has('page'));
  await countIs('.mission-requests-table tbody tr.project-row', 10);
  const declining = page.locator('.mission-requests-table tbody tr.project-row').first();
  await declining.getByRole('button').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Decline', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Close (mission preview|invitation|sent request)$/ }).click();
  await declining.getByText('Declined', { exact: true }).waitFor();
  await page.screenshot({ path: `${output}/invitations-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${output}/invitations-mobile.png`, fullPage: true });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Invitation layout must fit mobile viewport');

  await switchUser('applicant@example.com');
  await collection().getByRole('button', { name: 'Joined as Member', exact: true }).click();
  await page.getByLabel('Search assigned missions').fill('Mission Collaboration');
  await countIs('.projects-table--assignments tbody tr', 1);
  await page.getByText('Role: Researcher', { exact: true }).waitFor();
  await page.reload();
  await countIs('.projects-table--assignments tbody tr', 1);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const researcherRow = page.locator('.projects-table--assignments tbody tr').filter({ hasText: 'Role: Researcher' });
  await researcherRow.locator('.projects-assignment-mission').click();
  const researchNotes = 'Researcher findings: We interviewed five customers and documented repeated needs, current workarounds, and the evidence supporting the next product experiment.';
  assert.equal(await button('Publish Opportunities').count(), 0, 'Members cannot publish opportunities');
  assert.equal(await button('Edit mission details').count(), 0, 'Members cannot edit mission details');
  assert.equal(await button('Approve Submission').count(), 0, 'Members cannot approve or push work');
  await page.getByLabel('Submission debrief / notes', { exact: true }).fill(researchNotes);
  await page.getByLabel('Artifact URL (Figma, GitHub, Loom, Notion, Docs)', { exact: true }).fill('https://example.com/research');
  await button('Save draft').click();
  await page.getByText('Draft saved in this browser.', { exact: true }).waitFor();
  const researcherId = new URL(page.url()).searchParams.get('assignment');
  await button('Exit to roadmap').click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  assert.equal(await page.locator('dialog[open]').count(), 0);
  await page.goto(origin + '/roadmap?view=joined&q=Mission+Collaboration');
  await page.locator('.projects-assignment-mission').click();
  assert.equal(await page.getByLabel('Submission debrief / notes', { exact: true }).inputValue(), researchNotes);
  await button('Save work').click();
  await button('Close mission result').click();
  await switchUser('owner@example.com');
  await page.goto(`${origin}/roadmap/${fixture.project.id}?milestone=${fixture.mission.id}&assignment=${researcherId}`);
  await page.getByRole('heading', { name: 'Mission Review and Approval', exact: true }).waitFor();
  await button('Approve Submission').click();
  await page.getByRole('heading', { name: 'Founder Uploads Approved Mission Submission', exact: true }).waitFor();
  await button('Close mission').click();
  await page.goto(`${origin}/roadmap/demo/demo-roadmap-happora?milestone=discover-l1-m1`);
  await button('Publish Opportunities').click();
  await page.getByLabel('Available role', { exact: true }).selectOption('Community researcher');
  await page.getByLabel('Role allocation (% of contributor pool)').fill('100');
  assert.equal(await page.locator('.mission-opportunity-allocation').count(), 0);
  await button('Publish').click();
  await button('Update opportunity').waitFor();
  await page.getByRole('dialog', { name: 'Publish Opportunities', exact: true }).getByRole('button', { name: 'Cancel', exact: true }).click();
  await button('Close mission').click();
  await page.goto(`${origin}/roadmap?view=available`);
  await page.getByLabel('Search mission opportunities').fill('Happora');
  await countIs('.mission-opportunity-row', 1);
  await switchUser('applicant@example.com');
  await page.setViewportSize({ width: 390, height: 844 });
  await collection().getByRole('button', { name: 'Available Roadmaps', exact: true }).click();
  await page.screenshot({ path: `${output}/available-mobile.png`, fullPage: true });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Grid must fit mobile viewport');
  await switchUser('owner@example.com');
  await page.goto(`${origin}/roadmap/${fixture.project.id}?milestone=discover-l1-m1`);
  await page.getByText('Completed - View only', { exact: true }).waitFor();
  assert.equal(await button('Edit mission details').count(), 0);
  assert.equal(await button('Publish Opportunities').count(), 0);
  assert.equal(await page.locator('dialog input, dialog textarea').count(), 0);
  await page.goto(`${origin}/roadmap/${fixture.project.id}?milestone=discover-l1-m1&panel=publish`);
  assert.equal(await page.getByLabel('Role allocation (% of contributor pool)').isDisabled(), true);
  assert.equal(await button('Publish').count(), 0);
  await page.goto(`${origin}/roadmap/demo/demo-roadmap-happora?milestone=discover-l1-m1`);
  await page.getByLabel('Submission debrief / notes', { exact: true }).fill('Done');
  await button('Transmit Mission Deliverable').click();
  await page.getByRole('heading', { name: 'Mission Completed Successfully', exact: true }).waitFor();
  await button('Close mission result').click();
  await page.reload();
  await page.goto(`${origin}/roadmap/demo/demo-roadmap-happora?milestone=discover-l1-m1`);
  await page.getByText('Done', { exact: true }).waitFor();
  assert.equal(await button('Transmit Mission Deliverable').count(), 0);
  await switchUser('applicant@example.com');
  await page.getByLabel('Search mission opportunities').fill('Happora');
  await button('Toggle mission opportunities filters').click();
  await filters.getByRole('combobox', { name: 'Status', exact: true }).click();
  await filters.getByRole('option', { name: 'Completed', exact: true }).click();
  await filters.getByRole('button', { name: 'Apply', exact: true }).click();
  await filters.getByRole('button', { name: 'Close filters', exact: true }).click();
  await countIs('.mission-opportunity-row', 1);
  await page.locator('.mission-opportunity-row').locator('td').first().click();
  const completedPreview = page.locator('dialog[open]');
  await completedPreview.getByText('This mission is completed and no longer accepts new requests.', { exact: true }).waitFor();
  assert.equal(await completedPreview.getByRole('button', { name: 'Completed', exact: true }).isDisabled(), true);
  assert.equal(await completedPreview.getByRole('button', { name: 'Join', exact: true }).count(), 0);
  assert.deepEqual(errors, []);
  console.log('Passed: inline navigation, reward validation, paginated grids/requests, approval/decline, persistent member drafts/reviews and single-role opportunities, demo publishing, mobile layouts.');
} catch (error) {
  const page = browser.contexts()[0].pages()[0];
  console.log(await page.locator('tr.project-row').evaluateAll(rows => rows.map(row => ({ name: row.getAttribute('aria-label'), text: row.innerText }))));
  console.log('Open dialogs:', await page.locator('dialog[open]').count());
  await page.screenshot({ path: `${output}/failure.png`, fullPage: true });
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
