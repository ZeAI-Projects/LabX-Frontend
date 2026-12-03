import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = fileURLToPath(new URL('../test-results/pool-allocation/', import.meta.url));
const origin = 'http://127.0.0.1:5276';
const executablePath = process.env.LABX_BROWSER_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 5276, strictPort: true } });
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




  await page.goto(origin+'/roadmap/'+fixture.project.id+'?milestone=discover-l1-m2');
  await page.getByRole('button',{name:'Publish Opportunities',exact:true}).click();
  const publishing=page.getByRole('dialog',{name:'Publish Opportunities',exact:true});
  await publishing.getByLabel('Available role',{exact:true}).selectOption('Developer');
  await publishing.getByRole('button',{name:'Publish',exact:true}).click();
  await publishing.getByRole('alert').waitFor();
  await publishing.getByLabel('Percentage allocation (%)',{exact:true}).fill('0');
  await publishing.getByRole('button',{name:'Publish',exact:true}).click();
  await publishing.getByRole('alert').waitFor();
  await publishing.getByLabel('Percentage allocation (%)',{exact:true}).fill('47');
  await publishing.getByRole('button',{name:'Publish',exact:true}).click();
  await publishing.getByRole('status').filter({hasText:'Published'}).waitFor();
  await page.evaluate(async()=>{const {mockAuth}=await import('/src/features/authentication/services/mock_auth.js');await mockAuth.login('applicant@example.com','RoadmapPass1!');});
  await page.goto(origin+'/roadmap?view=available');
  await page.getByLabel('Search mission opportunities').fill('Developer');
  const row=page.locator('.mission-opportunity-row').filter({hasText:'Developer'});
  await row.getByRole('button',{name:'About percentage allocated'}).hover();
  await page.getByRole('tooltip').filter({hasText:'You would get 47% from the contributor pool.'}).waitFor();
  await row.locator('.project-row__title-link').click();
  const preview=page.locator('dialog[open]');
  await preview.locator('.mission-pill-points').filter({hasText:'23.5 LabX points'}).waitFor();
  await preview.getByText('Percentage allocated',{exact:true}).waitFor();
  await preview.getByRole('button',{name:'About percentage allocated'}).click();
  await preview.getByRole('tooltip').filter({hasText:'47% from the contributor pool'}).waitFor();
  await page.screenshot({path:output+'/allocated-preview-desktop.png',fullPage:true});
  await preview.getByRole('button',{name:'Join',exact:true}).click();
  await preview.getByRole('button',{name:'Request Sent',exact:true}).waitFor();
  await preview.getByRole('button',{name:'Close',exact:true}).click();
  await page.goto(origin+'/roadmap?view=sent');
  await page.getByRole('columnheader',{name:/Percentage allocated/}).waitFor();
  await page.locator('.project-row__title-link').first().click();
  await page.locator('dialog[open] .mission-pill-points').filter({hasText:'23.5 LabX points'}).waitFor();
  await page.evaluate(async ({owner,project,applicant})=>{
    const {mockAuth}=await import('/src/features/authentication/services/mock_auth.js');
    const {collaborationStore}=await import('/src/features/roadmap/services/roadmap_collaboration.js');
    await mockAuth.login(owner.email,'RoadmapPass1!');
    const request=collaborationStore.listReceivedJoinRequests(owner.id)[0];
    collaborationStore.respondJoinRequest(request.id,'approved',owner.id);
    collaborationStore.inviteMissionByEmail(project.id,applicant.email,{missionId:'discover-l1-m2',missionRole:'Designer',poolAllocationPercentage:20},owner.id);
    await mockAuth.login(applicant.email,'RoadmapPass1!');
  },fixture);
  await page.goto(origin+'/roadmap?view=available&section=invitations');
  await page.getByRole('columnheader',{name:/Percentage allocated/}).waitFor();
  await page.locator('.project-row__title-link').first().click();
  await page.locator('dialog[open] .mission-pill-points').filter({hasText:'10 LabX points'}).waitFor();
  await page.goto(origin+'/roadmap?view=joined');
  await page.locator('.projects-assignment-mission').first().click();
  await page.locator('dialog[open] .mission-pill-points').filter({hasText:'23.5 LabX points'}).waitFor();
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:844});
    const centers=await page.locator('dialog[open] .mission-pills > span').evaluateAll(items=>items.map(item=>{const box=item.getBoundingClientRect();return box.y+box.height/2;}));
    assert.ok(Math.max(...centers)-Math.min(...centers)<2,'All three pills align at '+width);
    await page.screenshot({path:output+'/joined-share-'+width+'.png',fullPage:true});
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: required allocations, individual pills in browse/invitations/sent/joined, percentage label tooltip, status alignment desktop/mobile.');
} finally {await browser?.close();await server.close();}
