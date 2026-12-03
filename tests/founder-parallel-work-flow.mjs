import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:5232';
const output = 'test-results/founder-parallel-work';
const server = await createServer({ server: { host: '127.0.0.1', port: 5232, strictPort: true }, logLevel: 'error' });
await server.listen();
await mkdir(output, { recursive: true });
const executablePath = process.env.LABX_BROWSER_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
page.setDefaultTimeout(10000);
const errors = []; const external = [];
page.on('pageerror', error => errors.push(error.message));
page.on('request', request => { if (!request.url().startsWith(origin) && !request.url().startsWith('data:')) external.push(request.url()); });
const notesLabel = 'Submission debrief / notes';
const urlLabel = 'Artifact URL (Figma, GitHub, Loom, Notion, Docs)';
const founderNotes = 'Founder contribution: mapped the business workflow and drafted the problem assumptions.';
const memberNotes = 'Member contribution: interviewed prospective customers and documented their needs.';
try {
  await page.goto(origin + '/login');
  const fixture = await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js');
    const { projectStore } = await import('/src/features/projects/services/project_store.js');
    const { roadmapStore } = await import('/src/features/roadmap/services/roadmap_store.js');
    const { collaborationStore } = await import('/src/features/roadmap/services/roadmap_collaboration.js');
    const member = (await mockAuth.register('parallel-member@labx.demo', 'RoadmapPass1!', 'Maya Member', { role: 'founder' })).user;
    const owner = (await mockAuth.register('parallel-founder@labx.demo', 'RoadmapPass1!', 'Ravi Founder', { role: 'founder' })).user;
    const project = projectStore.createProject('Shared Mission Work', owner.id);
    projectStore.completeProject(project.id, { q1: 1, q2: 2, q3: 1, q4: 1, q5: 1, q6: 1, q7: 1, q8: 1 }, owner.id);
    roadmapStore.submitMission(project.id, owner.id, 'discover-l1-m1', { notes: 'Initial founder research', submissionMode: 'manual' }, owner.id);
    const invitation = collaborationStore.inviteFounder(project.id, member.email, 'member', owner.id);
    await mockAuth.login(member.email, 'RoadmapPass1!');
    collaborationStore.respondInvitation(invitation.id, 'accepted', member.id);
    await mockAuth.login(owner.email, 'RoadmapPass1!');
    const assignments = ['discover-l1-m2', 'discover-l1-m3'].map(missionId => collaborationStore.assignMission(project.id, member.id, missionId, owner.id, { role: 'Researcher' }));
    return { member, owner, project, assignments };
  });
  const login = async (person, missionId = 'discover-l1-m2', founder = false) => {
    await page.evaluate(async email => { const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js'); await mockAuth.login(email, 'RoadmapPass1!'); }, person.email);
    const route = founder ? `/roadmap/${fixture.project.id}` : `/roadmap/joined/${fixture.owner.id}/${fixture.project.id}`;
    await page.goto(`${origin}${route}?milestone=${missionId}`);
    await page.locator('dialog[open]').waitFor();
  };
  const mission = () => page.locator('dialog[open]').first();
  const read = async () => page.evaluate(({ owner, project }) => JSON.parse(localStorage.getItem(`labx:roadmap-workflow:v1:${encodeURIComponent(owner.id)}:${encodeURIComponent(project.id)}`)), fixture);
  const readSnapshot = async () => page.evaluate(async ({ owner, project }) => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js');
    const { roadmapStore } = await import('/src/features/roadmap/services/roadmap_store.js');
    return roadmapStore.read(project.id, owner.id, mockAuth.getUser().id);
  }, fixture);
  const completeMemberReview = async () => {
    await mission().getByRole('button', { name: 'Approve Submission', exact: true }).click();
    await mission().getByRole('button', { name: 'Upload Approved Submission for AI Evaluation', exact: true }).click();
    await mission().getByRole('button', { name: 'Confirm approved upload', exact: true }).click();
    await mission().getByRole('button', { name: 'Finish simulated upload', exact: true }).click();
    await mission().getByRole('button', { name: 'Start simulated evaluation', exact: true }).click();
    await mission().getByRole('button', { name: 'Simulate meets requirements', exact: true }).click();
    await mission().locator('.mr-status').getByText('Evaluation Completed', { exact: true }).waitFor();
  };

  await login(fixture.member);
  await mission().getByLabel(notesLabel, { exact: true }).fill(memberNotes);
  await mission().getByLabel(urlLabel, { exact: true }).fill('https://example.test/member-draft');
  await mission().getByRole('button', { name: 'Save draft', exact: true }).click();
  await mission().getByRole('status').filter({ hasText: 'Draft saved' }).waitFor();
  await login(fixture.owner, 'discover-l1-m2', true);
  await mission().getByRole('button', { name: 'My work', exact: true }).click();
  assert.equal(await mission().getByLabel(notesLabel, { exact: true }).inputValue(), '', 'Founder starts with separate evidence');
  await mission().getByLabel(notesLabel, { exact: true }).fill(founderNotes);
  await mission().getByLabel(urlLabel, { exact: true }).fill('https://example.test/founder-draft');
  await mission().getByRole('button', { name: 'Save draft', exact: true }).click();
  await mission().getByRole('status').filter({ hasText: 'Your draft is saved.' }).waitFor();
  await mission().getByRole('button', { name: 'Member submissions', exact: true }).click();
  await mission().getByRole('heading', { name: 'Waiting for member submission', exact: true }).waitFor();
  await mission().getByRole('button', { name: 'My work', exact: true }).click();
  assert.equal(await mission().getByLabel(notesLabel, { exact: true }).inputValue(), founderNotes);
  await page.reload();
  assert.equal(await mission().getByLabel(notesLabel, { exact: true }).inputValue(), founderNotes, 'Founder draft survives refresh');
  await page.screenshot({ path: `${output}/founder-own-work.png`, fullPage: true });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mission().getByRole('button', { name: 'Transmit Mission Deliverable', exact: true }).click();
  await mission().getByRole('heading', { name: /Mission Completed Successfully|Your work submitted/ }).waitFor();
  await mission().getByRole('button', { name: 'Close mission result', exact: true }).click();
  await login(fixture.member);
  assert.equal(await mission().getByLabel(notesLabel, { exact: true }).inputValue(), memberNotes, 'Founder completion preserves editable member draft');
  assert.equal(Object.keys((await readSnapshot()).founderWorkByMissionId || {}).length, 0, 'Founder private draft and submission are hidden from members');
  await mission().getByRole('button', { name: 'Save work', exact: true }).click();
  await mission().getByRole('heading', { name: 'Work Saved', exact: true }).waitFor();
  const pending = await read();
  assert.equal(pending.missionWorkflowsByAssignment[fixture.assignments[0].id].versions[0].review.status, 'pending');
  assert.equal(pending.missionWorkflowsByAssignment[fixture.assignments[0].id].evaluationJobs.length, 0, 'Member work still requires founder review');
  await login(fixture.owner, 'discover-l1-m2', true);
  await completeMemberReview();
  await mission().getByRole('button', { name: 'My work', exact: true }).click();
  await mission().getByText(founderNotes, { exact: true }).waitFor();
  assert.equal(await mission().getByRole('button', { name: 'Transmit Mission Deliverable', exact: true }).count(), 0, 'Completed owner contribution cannot be overwritten');
  await page.reload();
  await mission().getByText(founderNotes, { exact: true }).waitFor();
  let snapshot = await readSnapshot();
  assert.equal(snapshot.founderWorkByMissionId['discover-l1-m2'].submission.notes, founderNotes);
  assert.equal(snapshot.missionWorkflowsByAssignment[fixture.assignments[0].id].versions[0].payload.notes, memberNotes);
  assert.equal(snapshot.submissionsByMilestone['discover-l1-m2'].submittedBy, fixture.owner.id, 'Member evaluation does not replace founder completion evidence');

  // The founder can also finish a separate contribution after the member completes first.
  await login(fixture.owner, 'discover-l1-m3', true);
  await mission().getByRole('button', { name: 'My work', exact: true }).click();
  await mission().getByLabel(notesLabel, { exact: true }).fill('Founder opportunity synthesis');
  await mission().getByRole('button', { name: 'Save draft', exact: true }).click();
  await mission().getByRole('status').filter({ hasText: 'Your draft is saved.' }).waitFor();
  await login(fixture.member, 'discover-l1-m3');
  await mission().getByLabel(notesLabel, { exact: true }).fill('Member opportunity interviews');
  await mission().getByRole('button', { name: 'Save work', exact: true }).click();
  await mission().getByRole('heading', { name: 'Work Saved', exact: true }).waitFor();
  await login(fixture.owner, 'discover-l1-m3', true);
  await completeMemberReview();
  await mission().getByRole('button', { name: 'My work', exact: true }).click();
  assert.equal(await mission().getByLabel(notesLabel, { exact: true }).inputValue(), 'Founder opportunity synthesis');
  await mission().getByRole('button', { name: 'Transmit Mission Deliverable', exact: true }).click();
  await mission().getByRole('heading', { name: /Mission Completed Successfully|Your work submitted/ }).waitFor();
  snapshot = await readSnapshot();
  assert.equal(snapshot.founderWorkByMissionId['discover-l1-m3'].submission.notes, 'Founder opportunity synthesis');
  assert.equal(snapshot.submissionsByMilestone['discover-l1-m3'].notes, 'Member opportunity interviews');
  assert.equal(snapshot.submissionsByMilestone['discover-l1-m3'].submittedBy, fixture.member.id, 'Founder completion does not overwrite member completion evidence');
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  console.log('PASS: founder/member parallel contributions, independent drafts and evidence, both completion orders, member approval guard, owner read-only completion, refresh, and mobile layouts.');
} catch (error) { await page.screenshot({ path: `${output}/failure.png`, fullPage: true }).catch(() => {}); throw error; }
finally { await browser.close(); await server.close(); }
