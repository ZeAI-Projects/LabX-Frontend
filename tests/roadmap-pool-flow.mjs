import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = fileURLToPath(new URL('../test-results/pool-allocation/', import.meta.url));
const origin = 'http://127.0.0.1:5267';
const executablePath = process.env.LABX_BROWSER_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 5267, strictPort: true } });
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


  await page.goto(origin + '/roadmap/' + fixture.project.id + '?milestone=' + fixture.mission.id);
  await page.getByRole('button', { name: 'Publish Opportunities', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Publish Opportunities', exact: true });
  assert.equal(await dialog.locator('input[type=number]').count(), 0, 'There are no editable percentages');
  for (const role of ['Developer', 'Researcher', 'Designer']) {
    await dialog.getByLabel('Available role', { exact: true }).selectOption(role);
    await dialog.getByRole('button', { name: 'Publish', exact: true }).click();
    await dialog.getByRole('status').filter({ hasText: 'Published' }).waitFor();
  }
  await page.screenshot({ path: output + '/publish-desktop.png', fullPage:true });
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({ path: output + '/publish-mobile.png', fullPage:true });
  await dialog.getByRole('button', {name:'Cancel',exact:true}).click();
  const pill = page.locator('dialog[open] .mission-points-with-info').first();
  assert.match(await pill.innerText(), /50 LabX points/);
  const info = pill.getByRole('button', { name:'How point allocation works' });
  await info.click();
  const tooltip=page.getByRole('tooltip').filter({hasText:'If nobody joins'});
  await tooltip.waitFor();
  const bounds=await tooltip.boundingBox();
  assert.ok(bounds.x>=0 && bounds.x+bounds.width<=390);
  await page.screenshot({path:output+'/tooltip-mobile.png',fullPage:true});
  await page.setViewportSize({width:1440,height:1000});
  await page.reload();
  await page.locator('dialog[open] .mission-points-with-info').filter({hasText:'50 LabX points'}).waitFor();
  await page.getByRole('button',{name:'How point allocation works'}).first().hover();
  await page.getByRole('tooltip').filter({hasText:'If nobody joins'}).waitFor();
  await page.screenshot({path:output+'/tooltip-desktop.png',fullPage:true});
  await page.evaluate(async () => {
    const { mockAuth } = await import('/src/features/authentication/services/mock_auth.js');
    await mockAuth.login('applicant@example.com','RoadmapPass1!');
  });
  await page.goto(origin+'/roadmap?view=available');
  await page.getByLabel('Search mission opportunities').fill('Developer');
  const row = page.locator('.mission-opportunity-row').filter({hasText:'Developer'});
  await row.waitFor();
  assert.match(await row.innerText(), /Equal share on joining/);
  await row.getByRole('button').click();
  await page.locator('dialog[open] .mission-points-with-info').filter({hasText:'50 LabX points'}).waitFor();
  await page.getByRole('button',{name:'Join',exact:true}).click();
  await page.getByRole('button',{name:'Request Sent',exact:true}).waitFor();
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.evaluate(async () => {
    const { mockAuth }=await import('/src/features/authentication/services/mock_auth.js');
    const { collaborationStore }=await import('/src/features/roadmap/services/roadmap_collaboration.js');
    const {user}=await mockAuth.login('owner@example.com','RoadmapPass1!');
    const request=collaborationStore.listReceivedJoinRequests(user.id).find(item=>item.requestedRole==='Developer');
    collaborationStore.respondJoinRequest(request.id,'approved',user.id);
    await mockAuth.login('applicant@example.com','RoadmapPass1!');
  });
  await page.goto(origin+'/roadmap?view=joined');
  await page.getByText('of pool / 50 pts',{exact:false}).waitFor();
  await page.evaluate(async ({project, owner}) => {
    const { mockAuth }=await import('/src/features/authentication/services/mock_auth.js');
    const { collaborationStore }=await import('/src/features/roadmap/services/roadmap_collaboration.js');
    const third = (await mockAuth.register('third@example.com','RoadmapPass1!','Third Member',{role:'founder'})).user;
    await mockAuth.login('owner@example.com','RoadmapPass1!');
    const invite=collaborationStore.inviteMissionByEmail(project.id,third.email,{missionId:'discover-l1-m2',missionRole:'Researcher'},owner.id);
    await mockAuth.login(third.email,'RoadmapPass1!');
    collaborationStore.respondInvitation(invite.id,'accepted',third.id);
    await mockAuth.login('applicant@example.com','RoadmapPass1!');
  }, fixture);
  await page.reload();
  await page.getByText('of pool / 25 pts',{exact:false}).waitFor();
  const solo = await page.evaluate(async () => {
    const { mockAuth }=await import('/src/features/authentication/services/mock_auth.js');
    const { projectStore }=await import('/src/features/projects/services/project_store.js');
    const {user}=await mockAuth.login('owner@example.com','RoadmapPass1!');
    const project=projectStore.createProject('Solo Reward',user.id);
    projectStore.completeProject(project.id,{q1:1,q2:2,q3:1,q4:1,q5:1,q6:1,q7:1,q8:1},user.id);
    return {project,owner:user};
  });
  await page.goto(origin+'/roadmap/'+solo.project.id+'?milestone=discover-l1-m1');
  await page.getByRole('button',{name:'Publish Opportunities',exact:true}).click();
  await dialog.getByLabel('Available role',{exact:true}).selectOption('Developer');
  await dialog.getByRole('button',{name:'Publish',exact:true}).click();
  await dialog.getByRole('status').filter({hasText:'Published'}).waitFor();
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('button',{name:'Transmit Mission Deliverable',exact:true}).click();
  await page.getByText('100 LabX points awarded to you.',{exact:false}).waitFor();
  const saved = await page.evaluate(async ({project,owner}) => {
    const {collaborationStore}=await import('/src/features/roadmap/services/roadmap_collaboration.js');
    return collaborationStore.getMissionRewards(project.id,owner.id,'discover-l1-m1',owner.id);
  },solo);
  assert.equal(saved.founderAwardedPoints,100);
  assert.equal(saved.contributorCount,0);
  assert.deepEqual(errors,[]);
  console.log('PASS: fixed 50/50 publishing, no percentage fields, equal joined shares, tooltip desktop/mobile, solo founder earns 100.');
} finally { await browser?.close(); await server.close(); }
