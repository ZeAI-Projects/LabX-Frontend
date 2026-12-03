import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = fileURLToPath(new URL('../test-results/pool-allocation/', import.meta.url));
const origin = 'http://127.0.0.1:5273';
const executablePath = process.env.LABX_BROWSER_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 5273, strictPort: true } });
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
  const dialog=page.getByRole('dialog',{name:'Publish Opportunities',exact:true});
  await dialog.getByLabel('Available role',{exact:true}).waitFor();
  assert.deepEqual(await dialog.locator('label').allTextContents(),['Available role','Percentage allocation (%)']);
  assert.equal(await dialog.locator('.mission-contributor-allocations').count(),0);
  await dialog.getByLabel('Available role',{exact:true}).selectOption('Developer');
  await dialog.getByLabel('Percentage allocation (%)',{exact:true}).fill('47');
  await dialog.getByText('53% remaining',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:'Publish',exact:true}).click();
  await dialog.getByRole('status').filter({hasText:'Published'}).waitFor();
  await page.screenshot({path:output+'/role-publish-desktop.png',fullPage:true});
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('button',{name:'Publish Opportunities',exact:true}).click();
  assert.equal(await dialog.getByLabel('Available role',{exact:true}).inputValue(),'');
  await dialog.getByText('53% remaining',{exact:true}).waitFor();
  await dialog.getByLabel('Available role',{exact:true}).selectOption('Researcher');
  await dialog.getByLabel('Percentage allocation (%)',{exact:true}).fill('30');
  await dialog.getByText('23% remaining',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:'Publish',exact:true}).click();
  await dialog.getByRole('status').filter({hasText:'Published'}).waitFor();
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:output+'/role-publish-mobile.png',fullPage:true});
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('button',{name:'Invite Member',exact:true}).click();
  const invite=page.getByRole('dialog',{name:'Invite Member',exact:true});
  await invite.getByLabel('Role',{exact:true}).waitFor();
  assert.deepEqual(await invite.locator('label').allTextContents(),['Role','Percentage allocation (%)','Member email']);
  await invite.getByLabel('Role',{exact:true}).selectOption('Designer');
  await invite.getByLabel('Percentage allocation (%)',{exact:true}).fill('20');
  await invite.getByText('3% remaining',{exact:true}).waitFor();
  await invite.getByLabel('Member email',{exact:true}).fill('applicant@example.com');
  await page.screenshot({path:output+'/role-invite-mobile.png',fullPage:true});
  await invite.getByRole('button',{name:'Send invitation',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.mission-invite-error,.mission-invite-success'));
  if(await invite.getByRole('alert').count()) throw Error(await invite.innerText());
  await invite.getByRole('heading',{name:'Invitation sent',exact:true}).waitFor();
  const saved=await page.evaluate(async ({project,owner})=>{
    const {collaborationStore}=await import('/src/features/roadmap/services/roadmap_collaboration.js');
    return {remaining:collaborationStore.getRemainingPool(project.id,'discover-l1-m2',owner.id),offers:collaborationStore.listOpportunities(owner.id).filter(item=>item.missionId==='discover-l1-m2')};
  },fixture);
  assert.equal(saved.remaining,3);
  assert.deepEqual(saved.offers.map(item=>item.roleAllocationPercentage).sort((a,b)=>a-b),[30,47]);
  assert.deepEqual(errors,[]);
  console.log('PASS: two-field publishing, live 47/53 remainder, reopening for another role, role/percentage/email invitation, shared budget, desktop/mobile.');
} finally {await browser?.close();await server.close();}
