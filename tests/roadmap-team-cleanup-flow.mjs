import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 5254, strictPort: true } });
await server.listen();
const origin = 'http://127.0.0.1:5254';
const output = 'test-results/roadmap-team-cleanup';
await mkdir(output, { recursive: true });
const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const browser = await chromium.launch({ headless: true, executablePath });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
page.setDefaultTimeout(10000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const shot = name => page.screenshot({ path: `${output}/${name}.png`, fullPage: true });
const switchUser = email => page.evaluate(async email => {
  const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js');
  await mockAuth.login(email, 'RoadmapPass1!');
}, email);
try {
  await page.goto(origin + '/login');
  const fixture = await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js');
    const { projectStore } = await import('/src/features/projects/services/project_store.js');
    const { roadmapStore } = await import('/src/features/roadmap/services/roadmap_store.js');
    const { collaborationStore } = await import('/src/features/roadmap/services/roadmap_collaboration.js');
    const member = (await mockAuth.register('member@team-cleanup.demo', 'RoadmapPass1!', 'Maya Member', { role: 'founder' })).user;
    const colleague = (await mockAuth.register('colleague@team-cleanup.demo', 'RoadmapPass1!', 'Sam Contributor', { role: 'founder' })).user;
    const owner = (await mockAuth.register('owner@team-cleanup.demo', 'RoadmapPass1!', 'Ravi Founder', { role: 'founder' })).user;
    const project = projectStore.createProject('CareBridge', owner.id);
    const emptyProject = projectStore.createProject('New Venture', owner.id);
    const answers = { q1: 1, q2: 2, q3: 1, q4: 1, q5: 1, q6: 1, q7: 1, q8: 1 };
    projectStore.completeProject(project.id, answers, owner.id);
    projectStore.completeProject(emptyProject.id, answers, owner.id);
    roadmapStore.submitMission(project.id, owner.id, 'discover-l1-m1', { notes: 'Completed research', submissionMode: 'manual' }, owner.id);
    const opportunity = collaborationStore.publishOpportunity(project.id, { missionId: 'discover-l1-m2', roles: ['Researcher'], allocationPercentage: 30, contributorCapacity: 3, description: 'Research customer needs', skills: 'Interview customers' }, owner.id);
    const invitation = collaborationStore.inviteMember(project.id, colleague.id, { memberRole: 'member' }, owner.id);
    await mockAuth.login(colleague.email, 'RoadmapPass1!');
    collaborationStore.respondInvitation(invitation.id, 'accepted', colleague.id);
    await mockAuth.login(member.email, 'RoadmapPass1!');
    collaborationStore.requestToJoin(opportunity.id, { requestedRole: 'Researcher', message: 'I can interview customers.' }, member.id);
    await mockAuth.login(owner.email, 'RoadmapPass1!');
    return { owner, member, project, emptyProject };
  });

  // Request status belongs in the header, including immediately after acceptance.
  await page.goto(origin + '/roadmap?view=available&section=invitations');
  await page.locator('.mission-clickable-row').filter({ hasText: 'CareBridge' }).first().click();
  const request = page.locator('.mission-opportunity-preview[open]');
  assert.equal(await request.locator('.mission-pill-state').innerText(), 'PENDING');
  assert.equal(await request.locator('.mission-request-status').count(), 0);
  await shot('pending-request');
  await request.getByRole('button', { name: 'Accept', exact: true }).click();
  await request.locator('.mission-pill-state').filter({ hasText: 'ACCEPTED' }).waitFor();
  assert.equal(await request.locator('.mission-request-status').count(), 0);
  await shot('accepted-request');
  await request.getByRole('button', { name: /^Close (mission preview|invitation|sent request)$/ }).click();

  await page.goto(`${origin}/roadmap/${fixture.project.id}`);
  await page.locator('.rmj-mountain-road-progress').waitFor();
  assert.equal(await page.locator('.rmj-project-title').count(), 0);
  const ownerGlow = await page.locator('.rmj-mountain-road-progress').evaluate(el => el.style.strokeDasharray);
  assert.ok(parseFloat(ownerGlow) > 0);
  await page.getByRole('button', { name: 'Manage team', exact: true }).click();
  const team = page.getByRole('dialog', { name: 'Roadmap team', exact: true });
  const member = team.getByRole('article', { name: 'Member: Maya Member', exact: true });
  assert.equal(await team.locator('.roadmap-team-assignment').count(), 0);
  assert.equal(await team.getByText(/Build together|Your role|Member ID|Member Joins Startup Team/).count(), 0);
  assert.equal(await team.locator('.roadmap-team-owner').count(), 1);
  assert.equal(await team.locator('.roadmap-team-history').evaluate(el => el.open), false);
  await member.getByText('1 assigned mission', { exact: true }).waitFor();
  await shot('team-summary');

  await member.getByRole('button', { name: 'Assign mission', exact: true }).click();
  assert.equal(await team.locator('.roadmap-team-assignment').count(), 1);
  const review = member.getByRole('button', { name: 'Review assignment for Maya Member', exact: true });
  assert.equal(await review.isDisabled(), true);
  await member.getByLabel('Mission for Maya Member', { exact: true }).selectOption('discover-l1-m3');
  assert.equal(await review.isDisabled(), true);
  await member.getByLabel('Assignment role', { exact: true }).fill('Analyst');
  assert.equal(await review.isEnabled(), true);
  assert.equal(await member.getByLabel('Founder instructions', { exact: true }).isVisible(), false);
  await member.locator('.roadmap-team-optional > summary').click();
  await member.getByLabel('Founder instructions', { exact: true }).fill('Summarize the customer evidence and propose the next experiment.');
  const order = await member.locator('form').evaluate(form => [...form.querySelectorAll('select, input, textarea, button')].map(el => el.tagName));
  assert.deepEqual(order, ['SELECT', 'INPUT', 'TEXTAREA', 'BUTTON']);
  await shot('assignment-form');
  await review.click();
  await member.getByRole('button', { name: 'Edit assignment', exact: true }).click();
  assert.equal(await member.getByLabel('Assignment role', { exact: true }).inputValue(), 'Analyst');
  await review.click();
  await member.getByRole('button', { name: 'Confirm assignment', exact: true }).click();
  await member.getByText('2 assigned missions', { exact: true }).waitFor();
  assert.equal(await member.locator('form').count(), 0);
  const assignment = member.locator('.roadmap-team-assigned li').filter({ hasText: 'Analyst' });
  assert.equal(await assignment.locator('details').evaluate(el => el.open), false);
  assert.equal(await assignment.getByText(/Founder instructions:/).isVisible(), false);
  await assignment.locator('summary').click();
  await assignment.getByText('Founder instructions: Summarize the customer evidence and propose the next experiment.', { exact: true }).waitFor();

  // Only content scrolls, with a visible header and close control on short/mobile screens.
  await team.locator('.roadmap-team-history > summary').click();
  for (const [width, height] of [[1366, 500], [390, 640], [320, 568]]) {
    await page.setViewportSize({ width, height });
    const before = await team.locator('.roadmap-team-heading').boundingBox();
    const dimensions = await team.evaluate(el => {
      const content = el.querySelector('.roadmap-team-content');
      content.scrollTop = content.scrollHeight;
      const box = el.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, right: box.right, left: box.left, scroll: el.scrollHeight, height: el.clientHeight, contentScroll: content.scrollHeight, contentHeight: content.clientHeight, overflowX: content.scrollWidth - content.clientWidth };
    });
    assert.ok(dimensions.top >= 0 && dimensions.bottom <= height && dimensions.left >= 0 && dimensions.right <= width, JSON.stringify(dimensions));
    assert.ok(dimensions.scroll <= dimensions.height + 2 && dimensions.overflowX <= 1, JSON.stringify(dimensions));
    assert.ok(dimensions.contentScroll > dimensions.contentHeight, 'Fixture exercises content scrolling');
    assert.deepEqual(await team.locator('.roadmap-team-heading').boundingBox(), before);
    await shot(`team-${width}`);
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await assignment.getByRole('button', { name: /Remove assignment:/ }).click();
  await member.getByText('1 assigned mission', { exact: true }).waitFor();
  await team.getByRole('button', { name: 'Close roadmap team', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Manage team', exact: true }).click();
  await member.getByText('1 assigned mission', { exact: true }).waitFor();
  assert.equal(await member.locator('form').count(), 0);
  await team.getByRole('button', { name: 'Close roadmap team', exact: true }).click();
  await page.goto(`${origin}/roadmap/${fixture.emptyProject.id}`);
  await page.getByRole('button', { name: 'Manage team', exact: true }).click();
  await team.locator('.roadmap-team-history > summary').click();
  await team.getByText('No invitations yet.', { exact: true }).waitFor();
  await team.getByRole('button', { name: 'Close roadmap team', exact: true }).click();

  await switchUser(fixture.member.email);
  await page.goto(`${origin}/roadmap/joined/${fixture.owner.id}/${fixture.project.id}`);
  await page.locator('.rmj-mountain-road-progress').waitFor();
  assert.equal(await page.locator('.rmj-mountain-road-progress').evaluate(el => el.style.strokeDasharray), ownerGlow, 'Joined and owned journeys have the same progress glow');
  assert.equal(await page.locator('.rmj-mountain-road-progress').evaluate(el => getComputedStyle(el).opacity), '1');
  await shot('joined-glow');
  await page.getByRole('button', { name: /Pending Approval/ }).click();
  const queue = page.getByRole('dialog', { name: 'Pending Approval', exact: true });
  const surface = await queue.locator('.roadmap-review-list > li').first().evaluate(el => {
    const style = getComputedStyle(el);
    return [style.borderWidth, style.backgroundColor, style.padding];
  });
  assert.deepEqual(surface, ['0px', 'rgba(0, 0, 0, 0)', '0px']);
  await shot('pending-approval');
  await queue.getByRole('button', { name: 'Close review queue', exact: true }).click();
  await page.goto(`${origin}/roadmap/joined/${fixture.owner.id}/${fixture.project.id}?milestone=discover-l1-m1`);
  await page.locator('.rmj-shell').waitFor();
  assert.equal(await page.locator('dialog[open]').count(), 0, 'Glow does not grant access to unassigned work');
  await page.goto(origin + '/roadmap?view=sent');
  await page.locator('.mission-clickable-row').filter({ hasText: 'CareBridge' }).first().click();
  assert.equal(await request.locator('.mission-pill-state').innerText(), 'ACCEPTED');
  assert.equal(await request.locator('.mission-request-status').count(), 0);
  await request.getByRole('button', { name: /^Close (mission preview|invitation|sent request)$/ }).click();
  const demo = await page.evaluate(async userId => {
    const { ROADMAP_VISUAL_JOINED_DATA } = await import('/src/features/projects/services/roadmap_visual_mock_data.js');
    const { roadmapProgressionMockStore } = await import('/src/features/roadmap/services/roadmap_progression_mock.js');
    const { buildMountainGeometry, mountainProgressUnits } = await import('/src/features/roadmap/services/mountain_geometry.js');
    const project = ROADMAP_VISUAL_JOINED_DATA.find(project => project.id === 'demo-roadmap-fieldwise');
    const roadmap = roadmapProgressionMockStore.read(project, userId);
    const stage = roadmap.stages.find(stage => stage.isCurrent);
    return { id: project.id, glow: mountainProgressUnits(stage.levels, buildMountainGeometry(stage.levels, stage.index)) };
  }, fixture.member.id);
  await page.goto(`${origin}/roadmap/demo/${demo.id}`);
  await page.locator('.rmj-mountain-road-progress').waitFor();
  assert.ok(demo.glow > 0);
  assert.equal(await page.locator('.rmj-mountain-road-progress').evaluate(el => parseFloat(el.style.strokeDasharray)), demo.glow, 'Demo member journeys also retain the shared glow');
  await shot('demo-joined-glow');
  assert.deepEqual(errors, []);
  console.log('PASS: team summaries, assignment review/removal, collapsed details/history, mobile scrolling, request statuses, shared journey glow and borderless Pending Approval.');
} catch (error) { await shot('failure').catch(() => {}); throw error; }
finally { await browser.close(); await server.close(); }
