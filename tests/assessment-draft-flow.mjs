import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright';
import { DEMO_CREDENTIALS } from '../src/features/authentication/services/mock_auth.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = fileURLToPath(new URL('../test-results/assessment-draft/', import.meta.url));
await mkdir(output, { recursive: true });
const server = await preview({ root, envDir: false, logLevel: 'error', preview: { host: '127.0.0.1', port: 5198, strictPort: true } });
const origin = 'http://127.0.0.1:5198';
const executablePath = process.env.LABX_BROWSER_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
let browser;
let page;
try {
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const button = name => page.getByRole('button', { name, exact: true });
  const step = number => page.getByText(`Step ${number} of 8`, { exact: false }).waitFor();
  const snapshot = () => page.evaluate(() => Object.fromEntries(Object.keys(localStorage)
    .filter(key => key.startsWith('labx:projects:') || key.startsWith('labx:assessment-draft:'))
    .sort().map(key => [key, localStorage.getItem(key)])));
  await page.goto(`${origin}/login`);
  await page.getByLabel('Email Address', { exact: true }).fill(DEMO_CREDENTIALS.email);
  await page.getByLabel('Password', { exact: true }).fill(DEMO_CREDENTIALS.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL(`${origin}/dashboard`);

  for (const mode of ['project', 'demo']) {
    if (mode === 'project') {
      await page.goto(`${origin}/roadmap/new`);
      await page.getByLabel('Project name', { exact: true }).fill('Draft checkpoint');
      await button('Start assessment').click();
    } else {
      await page.goto(`${origin}/roadmap/demo/demo-roadmap-orbit-learn/assessment`);
    }
    await step(1);
    const assessmentUrl = page.url();
    const initial = await snapshot();
    await button('Next Step').click();
    await page.getByRole('alert').waitFor();
    await page.locator('.assessment-option').first().click();
    await button('Next Step').click();
    await step(2);
    await page.locator('.assessment-option').first().click();
    assert.deepEqual(await snapshot(), initial, 'Answering and advancing do not persist a draft');

    for (const width of [390, 1366]) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 768 });
      const { card, back, question } = await page.evaluate(() => ({
        card: document.querySelector('.assessment-card').getBoundingClientRect().toJSON(),
        back: document.querySelector('button[aria-label="Back"]').getBoundingClientRect().toJSON(),
        question: document.querySelector('.assessment-question__heading').getBoundingClientRect().toJSON(),
      }));
      assert(back.x >= card.x && back.x < card.x + 35, 'Back arrow is at the left inside the card');
      assert(back.y >= card.y && back.y + back.height <= question.y, 'Back arrow is above the question inside the card');
      assert.equal(await page.locator('.assessment-controls .ui-back-control').count(), 0, 'Footer has no back arrow');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'No horizontal overflow');
      await page.screenshot({ path: `${output}${mode}-${width}.png`, fullPage: true });
    }
    await button('Back').click();
    await step(1);
    assert.equal(await page.locator('.assessment-option').first().getAttribute('aria-pressed'), 'true', 'Back preserves local selections');
    await page.getByRole('link', { name: 'All projects', exact: true }).click();
    if (mode === 'project') {
      await page.locator('.projects-empty').waitFor();
      assert.equal(await page.getByRole('row', { name: 'Draft checkpoint', exact: true }).count(), 0, 'An unfinished assessment is not listed');
      await page.reload();
      await page.locator('.projects-empty').waitFor();
      assert.equal(await page.locator('.project-row').count(), 0, 'Unreviewed projects stay hidden after refresh');
      await page.goto(`${origin}/roadmap?status=pending`);
      await page.locator('.projects-empty').waitFor();
      await page.goto(`${origin}/dashboard`);
      await page.locator('.db-roadmap-status').waitFor();
      assert.equal(await page.locator('.db-roadmap-status').innerText(), 'No projects');
    }
    await page.goto(assessmentUrl);
    await step(1);
    assert.equal(await page.locator('.assessment-option[aria-pressed=true]').count(), 0, 'Leaving discards unfinished answers');
    await page.locator('.assessment-option').first().click();
    await button('Next Step').click();
    await page.reload();
    await step(1);
    assert.equal(await page.locator('.assessment-option[aria-pressed=true]').count(), 0, 'Refresh discards unfinished answers');

    for (let number = 1; number <= 8; number++) {
      await step(number);
      await page.locator('.assessment-option').first().click();
      assert.deepEqual(await snapshot(), initial, `Question ${number} does not save before review`);
      if (number < 8) await button('Next Step').click();
    }
    // Demo storage reports write failures; project storage has a memory fallback.
    if (mode === 'demo') {
      await page.evaluate(() => {
        const original = Storage.prototype.setItem;
        window.restoreAssessmentStorage = () => { Storage.prototype.setItem = original; };
        Storage.prototype.setItem = function (key, value) {
          if (key.startsWith('labx:assessment-draft:')) throw new DOMException('Storage full', 'QuotaExceededError');
          return original.call(this, key, value);
        };
      });
      await button('Review Answers').click();
      await page.getByRole('alert').waitFor();
      assert.equal(page.url(), assessmentUrl, 'Save failure keeps the user on the assessment');
      assert.deepEqual(await snapshot(), initial, 'Save failure leaves storage unchanged');
      await page.evaluate(() => window.restoreAssessmentStorage());
    }
    await button('Review Answers').click();
    await button('Edit Answers').waitFor();
    const reviewed = await snapshot();
    assert.notDeepEqual(reviewed, initial, 'Opening the summary saves the completed draft');
    await page.reload();
    await button('Edit Answers').waitFor();
    assert.equal(await page.locator('.assessment-result dd').count(), 8);
    assert.equal(await page.locator('.assessment-result dd').first().innerText(), 'Healthcare & MedTech');
    if (mode === 'project') {
      const summaryUrl = page.url();
      await page.goto(`${origin}/roadmap?status=pending`);
      const status = page.getByRole('row', { name: 'Draft checkpoint', exact: true }).locator('.project-status');
      await status.waitFor();
      assert.equal(await status.innerText(), 'Assessment Pending', 'Only a saved review draft is pending');
      await page.reload();
      await status.waitFor();
      assert.equal(await status.innerText(), 'Assessment Pending', 'The saved draft remains listed after refresh');
      await page.goto(`${origin}/dashboard`);
      await page.locator('.db-roadmap-status').waitFor();
      assert.equal(await page.locator('.db-roadmap-status').innerText(), 'Assessment pending');
      await page.goto(summaryUrl);
    }
    await button('Edit Answers').click();
    await step(1);
    assert.deepEqual(await snapshot(), reviewed, 'Entering edit mode does not write the draft');
    await page.locator('.assessment-option').nth(1).click();
    await button('Next Step').click();
    await button('Back').click();
    assert.deepEqual(await snapshot(), reviewed, 'Editing and navigation preserve the last reviewed draft');
    await page.reload();
    await step(1);
    assert.equal(await page.locator('.assessment-option').first().getAttribute('aria-pressed'), 'true', 'Refresh restores the last reviewed answers');
    await page.locator('.assessment-option').nth(1).click();
    await button('Return to summary').click();
    await button('Edit Answers').waitFor();
    await page.reload();
    assert.equal(await page.locator('.assessment-result dd').first().innerText(), 'Education', 'Returning to summary saves edits');
    await button('Submit Assessment').click();
    if (mode === 'project') {
      await button('Enter My Roadmap').waitFor();
      assert.equal(await button('Edit Answers').count(), 0, 'Final submission locks answers');
    } else {
      await page.waitForURL(`${origin}/roadmap/demo/demo-roadmap-orbit-learn`);
    }
  }
  assert.deepEqual(errors, [], 'No browser runtime errors');
  console.log('PASS: project and demo drafts save only at review; refresh, editing, save retries, final submission, and desktop/mobile back-arrow placement.');
} catch (error) {
  await page?.screenshot({ path: `${output}failure.png`, fullPage: true }).catch(() => {});
  throw error;
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
}
