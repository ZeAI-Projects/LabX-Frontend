import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = fileURLToPath(new URL('../test-results/pool-allocation/', import.meta.url));
const origin = 'http://127.0.0.1:5271';
const executablePath = process.env.LABX_BROWSER_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 5271, strictPort: true } });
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



  await page.evaluate(async ({owner,applicant,project})=>{
    const {mockAuth}=await import('/src/features/authentication/services/mock_auth.js');
    const {collaborationStore}=await import('/src/features/roadmap/services/roadmap_collaboration.js');
    const third=(await mockAuth.register('third@example.com','RoadmapPass1!','Third Member',{role:'founder'})).user;
    await mockAuth.login(owner.email,'RoadmapPass1!');
    for (const person of [applicant,third]) {
      const invitation=collaborationStore.inviteMissionByEmail(project.id,person.email,{missionId:'discover-l1-m2',missionRole:person.id===applicant.id?'Developer':'Researcher'},owner.id);
      await mockAuth.login(person.email,'RoadmapPass1!');
      collaborationStore.respondInvitation(invitation.id,'accepted',person.id);
      await mockAuth.login(owner.email,'RoadmapPass1!');
    }
    collaborationStore.publishOpportunity(project.id,{missionId:'discover-l1-m2',roles:['Developer']},owner.id);
  },fixture);
  await page.goto(origin+'/roadmap/'+fixture.project.id+'?milestone=discover-l1-m2');
  assert.match(await page.locator('dialog[open] .mission-pill-points').first().innerText(),/100 LabX points/);
  assert.equal(await page.getByRole('button',{name:'How point allocation works'}).count(),0);
  await page.getByRole('button',{name:'Publish Opportunities',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Publish Opportunities',exact:true});
  const form=dialog.locator('.mission-contributor-allocations');
  await form.getByLabel('Riley Applicant (% of pool)',{exact:true}).fill('70');
  await form.getByLabel('Third Member (% of pool)',{exact:true}).fill('40');
  await form.getByRole('button',{name:'Save allocations'}).click();
  await form.getByRole('alert').filter({hasText:'exceed 100%'}).waitFor();
  await form.getByLabel('Riley Applicant (% of pool)',{exact:true}).fill('60');
  await form.getByLabel('Third Member (% of pool)',{exact:true}).fill('30');
  await form.getByRole('button',{name:'Save allocations'}).click();
  await form.getByRole('status').filter({hasText:'Allocations saved'}).waitFor();
  await page.screenshot({path:output+'/custom-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await form.getByRole('button',{name:'Save allocations'}).scrollIntoViewIfNeeded();
  await page.screenshot({path:output+'/custom-mobile.png',fullPage:true});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.reload();
  await dialog.waitFor();
  assert.equal(await form.getByLabel('Riley Applicant (% of pool)',{exact:true}).inputValue(),'60');
  await page.evaluate(async()=>{
    const {mockAuth}=await import('/src/features/authentication/services/mock_auth.js');
    await mockAuth.login('applicant@example.com','RoadmapPass1!');
  });
  await page.goto(origin+'/roadmap?view=joined');
  await page.getByText('of pool / 30 pts',{exact:false}).waitFor();
  await page.locator('.projects-assignment-mission').first().click();
  assert.match(await page.locator('dialog[open] .mission-pill-points').first().innerText(),/50 LabX points/);
  assert.equal(await page.getByRole('button',{name:'How point allocation works'}).count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS: founder 100 points, member pool 50 points, no info icon, custom 60/30 allocations, 100% limit, persistence, desktop/mobile.');
} finally { await browser?.close(); await server.close(); }
