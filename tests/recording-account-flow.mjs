import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:5295';
const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 5295, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ headless: true, executablePath: process.env.LABX_BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
page.setDefaultTimeout(12000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const snapshot = () => page.evaluate(() => [Object.fromEntries(Object.entries(localStorage)), Object.fromEntries(Object.entries(sessionStorage))]);
async function signup(name = 'Maya Dev', email = 'recording@example.test') {
  await page.getByLabel('Full Name', { exact: true }).fill(name);
  await page.getByLabel('Role', { exact: true }).selectOption('founder');
  await page.getByLabel('Email Address', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('Recording123!');
  await page.getByLabel('Confirm Password', { exact: true }).fill('Recording123!');
  await page.getByRole('button', { name: 'Sign up', exact: true }).last().click();
  await page.waitForURL('**/verify-email');
}
async function verify() {
  await page.getByRole('button', { name: 'Verify email', exact: true }).waitFor();
  assert.equal(await page.locator('.verification-demo-notice, [data-testid="demo-signup-code"]').count(), 0);
  assert.equal(await page.getByLabel('Digit 1 of 6', { exact: true }).inputValue(), '');
  await page.getByLabel('Digit 1 of 6', { exact: true }).fill('000000');
  await page.locator('button[type=submit]').click();
  await page.getByRole('alert').waitFor();
  await page.getByRole('button', { name: 'Resend code', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Verification renewed' }).waitFor();
  await page.getByLabel('Digit 1 of 6', { exact: true }).fill('123456');
  await page.locator('button[type=submit]').click();
  await page.waitForURL('**/roadmap/new');
}
try {
  await page.goto(origin + '/login');
  assert.equal(await page.getByRole('button', { name: 'Fill demo login' }).count(), 0);
  assert.equal(await page.getByLabel('Email Address', { exact: true }).inputValue(), '');
  assert.equal(await page.getByLabel('Password', { exact: true }).inputValue(), '');
  assert.equal(await page.getByLabel('Email Address', { exact: true }).getAttribute('autocomplete'), 'off');
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  const before = await snapshot();
  await signup();
  assert.deepEqual(await snapshot(), before);
  await page.reload();
  await page.getByRole('alert').filter({ hasText: 'Enter your sign-up details first' }).waitFor();
  await page.getByRole('link', { name: 'Back to sign up', exact: true }).click();
  await signup();
  await verify();
  await page.getByRole('textbox', { name: 'Project name', exact: true }).fill('Recording project');
  await page.getByRole('button', { name: 'Start assessment', exact: true }).click();
  await page.waitForURL(/\/roadmap\/[^/]+\/assessment$/);
  await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js');
    const { projectStore } = await import('/src/features/projects/services/project_store.js');
    const { roadmapStore } = await import('/src/features/roadmap/services/roadmap_store.js');
    const { dailySideQuestStore } = await import('/src/features/dashboard/services/daily_side_quests.js');
    const { localStore, sessionStore } = await import('/src/services/storage/local_storage.js');
    const { persistConversationState } = await import('/src/features/companion/services/companion_history.js');
    const user = mockAuth.getUser();
    const projectId = location.pathname.split('/')[2];
    projectStore.completeProject(projectId, { q1: 1, q2: 2, q3: 1, q4: 1, q5: 1, q6: 1, q7: 1, q8: 1 }, user.id);
    roadmapStore.submitMission(projectId, user.id, 'discover-l1-m1', { submissionMode: 'manual', notes: 'Completed during recording' }, user.id);
    dailySideQuestStore.complete(user, 'learning-note', 'Capture one lesson', dailySideQuestStore.read(user).day);
    if (!persistConversationState(localStore, `labx:recording-chat:${user.id}`, { title: 'Recording conversation' })) throw new Error('Recording chat did not save in memory');
    sessionStore.writeJSON('recording-session-only', { userId: user.id });
  });
  assert.deepEqual(await snapshot(), before, 'Signup, project, assessment, rewards and chat do not touch browser storage');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.waitForURL('**/login');
  assert.equal(await page.getByLabel('Email Address', { exact: true }).inputValue(), '');
  assert.deepEqual(await snapshot(), before);
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await signup();
  await verify();
  assert.deepEqual(await snapshot(), before);
  await page.reload();
  await page.waitForURL('**/login');
  assert.deepEqual(await snapshot(), before);
  // Normal accounts still persist, survive refresh and can sign back in.
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await signup('Normal Founder', 'normal@example.test');
  await verify();
  const normalId = await page.evaluate(async () => (await import('/src/features/authentication/services/mock_auth.js')).mockAuth.getUser().id);
  await page.reload();
  await page.waitForURL('**/roadmap/new');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.waitForURL('**/login');
  assert.equal(await page.getByLabel('Email Address', { exact: true }).inputValue(), '');
  assert.equal(await page.getByLabel('Password', { exact: true }).inputValue(), '');
  await page.getByLabel('Email Address', { exact: true }).fill('normal@example.test');
  await page.getByLabel('Password', { exact: true }).fill('Recording123!');
  await page.locator('button[type=submit]').click();
  await page.waitForURL('**/dashboard');
  assert.equal(await page.evaluate(async () => (await import('/src/features/authentication/services/mock_auth.js')).mockAuth.getUser().id), normalId);
  assert.deepEqual(errors, []);
  console.log('Recording account: repeated signup, verification reset, sign-out/refresh reset, memory-only activity, hidden credential helpers and normal account persistence passed.');
} finally {
  await browser.close();
  await server.close();
}
