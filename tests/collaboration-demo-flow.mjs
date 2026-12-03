import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';
import { chromium } from 'playwright';
const server = await createServer({ server: { host: '127.0.0.1', port: 5229, strictPort: true }, logLevel: 'error' });
await server.listen();
const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const browser = await chromium.launch({ headless: true, executablePath });
try {
  const page = await browser.newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:5229/login');
  const userId = await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js');
    const { projectStore } = await import('/src/features/projects/services/project_store.js');
    const { user } = await mockAuth.register('seed-check@example.com', 'RoadmapPass1!', 'Test Founder', { role: 'founder' });
    projectStore.createProject('Preserve my project', user.id);
    return user.id;
  });
  await page.goto('http://127.0.0.1:5229/roadmap?view=available');
  assert.equal(await page.getByText('Try collaboration with demo data', { exact: true }).count(), 0);
  await page.evaluate(async () => {
    const { loadCollaborationDemo } = await import('/src/features/roadmap/services/collaboration_demo.js');
    await loadCollaborationDemo();
  });
  const result = await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js');
    const { collaborationStore } = await import('/src/features/roadmap/services/roadmap_collaboration.js');
    const { projectStore } = await import('/src/features/projects/services/project_store.js');
    const { loadCollaborationDemo } = await import('/src/features/roadmap/services/collaboration_demo.js');
    const before = JSON.stringify(Object.entries(localStorage).sort());
    await loadCollaborationDemo();
    const user = mockAuth.getUser();
    return { id: user.id, unchanged: before === JSON.stringify(Object.entries(localStorage).sort()), projects: projectStore.listProjects(user.id).map(p => p.name), assignments: collaborationStore.listMyAssignments(user.id).length, opportunities: collaborationStore.listOpportunities(user.id).length };
  });
  assert.equal(result.id, userId); assert.equal(result.unchanged, true); assert.ok(result.projects.includes('Preserve my project')); assert.equal(result.assignments, 1); assert.equal(result.opportunities, 8);
  await page.getByRole('navigation', { name: 'Roadmap collection' }).getByRole('button', { name: 'Joined as Member', exact: true }).click();
  await page.getByText('CareBridge - Demo', { exact: true }).first().waitFor();
  await page.getByRole('navigation', { name: 'Roadmap collection' }).getByRole('button', { name: 'Sent Requests', exact: true }).click();
  for (const name of ['CareBridge - Demo', 'GreenCart - Demo', 'SkillNest - Demo']) await page.locator('.mission-requests-table').getByText(name, { exact: true }).first().waitFor();
  await page.getByRole('navigation', { name: 'Roadmap collection' }).getByRole('button', { name: 'Available Roadmaps', exact: true }).click();
  await page.getByRole('tab', { name: 'Invitations', exact: true }).click();
  await page.locator('.mission-requests-table').getByText('Community Care - Demo', { exact: true }).first().waitFor();
  await page.locator('.mission-collection-filters > summary').click();
  const filters = page.getByRole('group', { name: 'Invitations filters' });
  await filters.getByLabel('Status', { exact: true }).selectOption('declined');
  assert.equal(await page.locator('.mission-requests-table tbody tr.project-row').count(), 1);
  await filters.getByLabel('Status', { exact: true }).selectOption('pending');
  assert.equal(await page.locator('.mission-requests-table tbody tr.project-row').count(), 3);
  await filters.getByRole('button', { name: 'Clear filters' }).click();
  assert.equal(await page.locator('.mission-requests-table tbody tr.project-row').count(), 5);
  await page.reload();
  await page.locator('.mission-requests-table').getByText('Community Care - Demo', { exact: true }).first().waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS: demo records populate all collaboration views, survive reload, preserve current account and existing projects, and load only once.');
} finally { await browser.close(); await server.close(); }
