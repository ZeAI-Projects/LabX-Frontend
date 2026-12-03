import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright';
import { createMockAuthStore } from '../src/features/authentication/services/mock_auth.js';
import { createProjectStore } from '../src/features/projects/services/project_store.js';
import { createCollaborationStore, COLLABORATION_KEY } from '../src/features/roadmap/services/roadmap_collaboration.js';
import { createRoadmapStore, roadmapWorkflowKey } from '../src/features/roadmap/services/roadmap_workflow.js';
import { createSafeStorage } from '../src/services/storage/local_storage.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = fileURLToPath(new URL('../test-results/collaboration-review/', import.meta.url));
const origin = 'http://127.0.0.1:5202';
const executablePath = process.env.LABX_BROWSER_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const password = 'ReviewPass123!';
const evidence = 'We interviewed five prospective users and documented the repeated needs in our research notes. The evidence link contains the anonymized findings, our assumptions, and the next experiment we plan to run.';
const values = new Map();
const storage = createSafeStorage({ getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) });
const auth = createMockAuthStore({ localStorage: storage, sessionStorage: createSafeStorage(null), crypto: webcrypto });
const accounts = {};
for (const [key, full_name] of Object.entries({ owner: 'Alice Founder', public: 'Robin Applicant', direct: 'Devi Invitee' })) {
  accounts[key] = (await auth.register(`${key}@workflow.test`, password, full_name, { role: 'founder', rememberMe: true })).user;
}
await auth.login(accounts.owner.email, password, { rememberMe: true });
let projectSequence = 0;
const projects = createProjectStore({ storage, auth, createId: () => `review-project-${++projectSequence}` });
const project = projects.createProject('Shared Research', accounts.owner.id);
const otherProject = projects.createProject('Separate Venture', accounts.owner.id);
const answers = { q1: 1, q2: 2, q3: 1, q4: 1, q5: 1, q6: 1, q7: 1, q8: 1 };
projects.completeProject(project.id, answers, accounts.owner.id);
projects.completeProject(otherProject.id, answers, accounts.owner.id);
const collaboration = createCollaborationStore({ storage, auth, projects, createId: () => webcrypto.randomUUID(), notify: () => {} });
const roadmap = createRoadmapStore({ storage, auth, getAccess: (...args) => collaboration.getAccess(...args) });
roadmap.submitMission(project.id, accounts.owner.id, 'discover-l1-m1', { notes: evidence, url: 'https://example.test/initial-proof' }, accounts.owner.id);

// The mission opportunities browser scenario covers publishing, request review,
// pagination, and inline tab navigation. Seed both joining branches here so this
// scenario remains focused on evidence versions, founder review, and retries.
const opportunity = collaboration.publishOpportunity(project.id, {
  missionId: 'discover-l1-m2', roles: ['Researcher'], rewardPoints: 25,
  description: 'Investigate the user context and document the research findings.',
  skills: 'Interview planning and qualitative research',
}, accounts.owner.id);
await auth.login(accounts.public.email, password, { rememberMe: true });
const joinRequest = collaboration.requestToJoin(opportunity.id, {
  requestedRole: 'Researcher', message: 'I can interview participants and synthesize the research.',
}, accounts.public.id);
await auth.login(accounts.owner.email, password, { rememberMe: true });
collaboration.respondJoinRequest(joinRequest.id, 'accepted', accounts.owner.id);
const invitation = collaboration.inviteMember(project.id, accounts.direct.id, { memberRole: 'member' }, accounts.owner.id);
await auth.login(accounts.direct.email, password, { rememberMe: true });
collaboration.respondInvitation(invitation.id, 'accepted', accounts.direct.id);
await auth.login(accounts.owner.email, password, { rememberMe: true });
collaboration.assignMission(project.id, accounts.direct.id, 'discover-l1-m3', accounts.owner.id, { role: 'Analyst' });
const ownPath = `/roadmap/${project.id}`;
const joinedPath = `/roadmap/joined/${accounts.owner.id}/${project.id}`;
const workflowKey = roadmapWorkflowKey(accounts.owner.id, project.id);
await mkdir(output, { recursive: true });
const server = await preview({ root, envDir: false, logLevel: 'error', preview: { host: '127.0.0.1', port: 5202, strictPort: true } });
let browser, page;

try {
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', timezoneId: 'Asia/Kolkata' });
  const runtimeErrors = [], assetErrors = [], externalRequests = [];
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin) { externalRequests.push(url.href); return route.abort(); }
    return route.continue();
  });
  page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.clock.setFixedTime(new Date());
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  page.on('response', (response) => { if (response.status() >= 400) assetErrors.push(`${response.status()} ${response.url()}`); });
  const go = (path) => page.goto(`${origin}${path}`);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const read = (key) => page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey)), key);
  const closeDialog = async () => {
    const closeMissionButton = page.getByRole('button', { name: 'Close mission', exact: true });
    if (await closeMissionButton.count()) await closeMissionButton.click();
    else await page.keyboard.press('Escape');
    await page.locator('dialog[open]').waitFor({ state: 'hidden' });
  };
  const switchAccount = async (key) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    if (await page.locator('dialog[open]').count()) await closeDialog();
    await button('Sign out').click();
    await page.waitForURL(`${origin}/login`);
    await page.getByLabel('Email Address', { exact: true }).fill(accounts[key].email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL(`${origin}/dashboard`);
  };
  const layout = async (name, selector, widths = [320, 390, 768, 1440]) => {
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `${name} document fits ${width}px`);
      if (selector) {
        const bounds = await page.locator(selector).evaluate((element) => ({ width: element.clientWidth, scroll: element.scrollWidth }));
        assert.ok(bounds.scroll <= bounds.width + 1, `${name} content fits ${width}px`);
      }
      await page.screenshot({ path: `${output}${name}-${width}.png`, fullPage: true, animations: 'disabled' });
    }
  };
  await go('/login');
  await page.evaluate((entries) => { localStorage.clear(); sessionStorage.clear(); for (const [key, value] of entries) localStorage.setItem(key, value); }, [...values]);
  await go(ownPath);
  const storedCollaboration = await read(COLLABORATION_KEY);
  assert.equal(storedCollaboration.memberships.length, 2, 'Both joining branches establish membership');
  assert.equal(storedCollaboration.assignments.length, 2, 'Each member has a role-specific mission assignment');
  const openCurrentLevel = async () => {
    const marker = page.locator('.rmj-level-node[aria-label$=", current"]');
    await page.mouse.move(0, 0);
    await marker.hover();
    await marker.locator('..').locator('.rmj-level-guidance').click();
    await page.locator('.rmj-mission-page').waitFor();
  };
  const mission = () => page.getByRole('dialog', { name: 'User context', exact: true });
  const work = async () => (await read(workflowKey)).missionWorkflowsById['discover-l1-m2'];
  const status = (label) => mission().locator('.mr-status').filter({ hasText: label }).waitFor();
  const openMemberWork = async (name = 'User context') => {
    await go(joinedPath);
    await openCurrentLevel();
    const level = page.locator('.rmj-mission-page');
    await level.locator('.rmj-mission-tile').filter({ has: page.getByText(name, { exact: true }) }).click();
    await page.getByRole('dialog', { name, exact: true }).waitFor();
  };
  const openFounderReview = async () => {
    await go(ownPath);
    await openCurrentLevel();
    await page.locator('.rmj-mission-page').locator('.rmj-mission-tile').filter({ has: page.getByText('User context', { exact: true }) }).click();
    await mission().waitFor();
  };
  const revise = async (version, note) => {
    await switchAccount('public');
    await openMemberWork();
    await mission().getByRole('button', { name: 'Revise mission', exact: true }).click();
    await status('Revision In Progress');
    await mission().getByLabel('Submission debrief / notes', { exact: true }).fill(`${evidence} ${note}`);
    await mission().getByRole('button', { name: 'Save revised work', exact: true }).click();
    await mission().getByRole('heading', { name: 'Work Saved', exact: true }).waitFor();
    await mission().getByRole('button', { name: 'Close mission result', exact: true }).click();
    await mission().waitFor({ state: 'hidden' });
    await openMemberWork();
    await status('Resubmitted to Founder');
    assert.equal((await work()).latestVersion, version);
    await switchAccount('owner');
    await openFounderReview();
  };
  const approve = async () => {
    await mission().getByRole('button', { name: 'Approve Submission', exact: true }).click();
    await status('Awaiting AI Upload');
  };
  const upload = async () => {
    await mission().getByRole('button', { name: 'Upload Approved Submission for AI Evaluation', exact: true }).click();
    await mission().getByRole('button', { name: 'Confirm approved upload', exact: true }).click();
    await status('Uploading');
  };
  await switchAccount('public');
  await openMemberWork();
  await status('In Progress');
  await mission().getByLabel('Submission debrief / notes', { exact: true }).fill(evidence);
  await mission().getByLabel('Artifact URL (Figma, GitHub, Loom, Notion, Docs)', { exact: true }).fill('https://example.test/research-v1');
  await mission().getByRole('button', { name: 'Save work', exact: true }).click();
  await mission().getByRole('heading', { name: 'Work Saved', exact: true }).waitFor();
  await mission().getByRole('button', { name: 'Close mission result', exact: true }).click();
  await mission().waitFor({ state: 'hidden' });
  await openMemberWork();
  await status('Submitted to Founder');
  assert.equal((await work()).versions[0].review.status, 'pending');
  assert.equal((await work()).evaluationJobs.length, 0);
  assert.equal((await read(workflowKey)).submissionsByMilestone['discover-l1-m2'], undefined, 'Member submission does not complete the mission');
  assert.equal(await mission().getByLabel('Submission debrief / notes', { exact: true }).count(), 0, 'Submitted evidence is frozen');
  await layout('submitted-member', '.mr-dialog', [320, 1440]);
  await switchAccount('owner');
  await openFounderReview();
  await mission().getByRole('button', { name: 'Start founder review', exact: true }).click();
  await status('Under Founder Review');
  await mission().getByRole('button', { name: 'Request Changes', exact: true }).click();
  await mission().locator('#mr-feedback-error').waitFor();
  for (const version of [1, 2]) {
    await mission().getByLabel('Actionable feedback', { exact: false }).fill(`Review ${version}: explain the participant context and connect findings to your proposed next experiment.`);
    await mission().getByRole('button', { name: 'Request Changes', exact: true }).click();
    await status('Changes Requested');
    assert.equal((await work()).evaluationJobs.length, 0);
    await revise(version + 1, `Revision after review ${version}: participant context and next experiment are now explained.`);
  }
  assert.equal((await work()).versions.length, 3, 'The revision loop supports more than one review cycle');
  await approve();
  assert.equal((await work()).versions[2].review.status, 'approved');
  assert.equal((await work()).evaluationJobs.length, 0, 'Founder approval does not automatically upload or evaluate');
  await revise(4, 'A further edit after approval creates a new version that needs a fresh founder decision.');
  assert.equal((await work()).versions[2].review.status, 'approved', 'Previous approval stays in version history');
  assert.equal((await work()).versions[3].review.status, 'pending');
  assert.equal(await mission().getByRole('button', { name: 'Upload Approved Submission for AI Evaluation', exact: true }).count(), 0, 'An old approval cannot upload a new version');
  await approve();
  await upload();
  const approvedSnapshot = structuredClone((await work()).evaluationJobs.at(-1).snapshot);
  await mission().getByRole('button', { name: 'Simulate upload failure', exact: true }).click();
  await status('Evaluation Failed');
  await mission().getByRole('button', { name: 'Retry approved upload', exact: true }).click();
  await status('Uploading');
  assert.deepEqual((await work()).evaluationJobs.at(-1).snapshot, approvedSnapshot);
  await mission().getByRole('button', { name: 'Finish simulated upload', exact: true }).click();
  await status('Queued for Evaluation');
  await mission().getByRole('button', { name: 'Start simulated evaluation', exact: true }).click();
  await status('Evaluating');
  await mission().getByRole('button', { name: 'Simulate technical failure', exact: true }).click();
  await status('Evaluation Failed');
  await layout('evaluation-retry', '.mr-dialog', [320, 1440]);
  await mission().getByRole('button', { name: 'Retry evaluation', exact: true }).click();
  await status('Queued for Evaluation');
  await mission().getByRole('button', { name: 'Start simulated evaluation', exact: true }).click();
  await status('Evaluating');
  await mission().getByRole('button', { name: 'Simulate needs improvement', exact: true }).click();
  await status('Evaluation Completed');
  await mission().getByRole('heading', { name: 'Needs improvement', exact: true }).waitFor();
  assert.equal((await read(workflowKey)).submissionsByMilestone['discover-l1-m2'], undefined, 'Content improvement is not completion or technical failure');
  await revise(5, 'The final revision adds clearer evidence and findings after the simulated improvement outcome.');
  await approve();
  await upload();
  await mission().getByRole('button', { name: 'Finish simulated upload', exact: true }).click();
  await status('Queued for Evaluation');
  await mission().getByRole('button', { name: 'Start simulated evaluation', exact: true }).click();
  await status('Evaluating');
  await mission().getByRole('button', { name: 'Simulate meets requirements', exact: true }).click();
  await status('Evaluation Completed');
  assert.equal((await work()).evaluationJobs.length, 2, 'Retries reuse the job; a new approved version creates a new job');
  assert.equal((await work()).evaluationJobs.at(-1).version, 5);
  assert.equal((await read(workflowKey)).submissionsByMilestone['discover-l1-m2'].reviewVersion, 5);
  await mission().locator('.mr-history > summary').click();
  await layout('approved-version-history', '.mr-dialog', [320, 1440]);
  await closeDialog();
  await page.reload();
  await go(`/roadmap/${otherProject.id}`);
  assert.equal(await page.locator('.rmj-progress-summary').count(), 0, 'Roadmap progress is hidden on other projects too');
  await switchAccount('direct');
  await go(joinedPath);
  await openMemberWork('Opportunity brief');
  await page.getByRole('dialog', { name: 'Opportunity brief', exact: true }).waitFor();
  assert.equal(await page.getByText(evidence, { exact: true }).count(), 0, 'A teammate cannot read another member’s submitted evidence');
  await closeDialog();
  await go(`${joinedPath}?milestone=discover-l1-m2`);
  assert.equal(await page.getByRole('dialog').count(), 0, 'Direct URLs cannot expose an unassigned mission');

  assert.deepEqual(runtimeErrors, [], 'No browser runtime errors');
  assert.deepEqual(assetErrors, [], 'All assets available');
  assert.deepEqual(externalRequests, [], 'No external invitations, evidence uploads or AI requests');
  console.log('PASS: mission-role memberships, founder review, repeated revisions, version-specific approval, immutable upload/evaluation retry snapshots, member access restrictions, and responsive layouts.');
} catch (error) {
  await page?.screenshot({ path: `${output}failure.png`, fullPage: true, animations: 'disabled' }).catch(() => {});
  throw error;
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
}
