import assert from 'node:assert/strict';
import test from 'node:test';
import { formatRoadmapDate, paginationItems, projectDetails, projectDomains, PROJECTS_PER_PAGE, selectProjects, UNSET_DOMAIN } from '../src/features/projects/services/project_list.js';
import { ROADMAP_VISUAL_INVITATION_DATA, ROADMAP_VISUAL_JOINED_DATA, ROADMAP_VISUAL_MOCK_DATA, ROADMAP_VISUAL_MY_DATA } from '../src/features/projects/services/roadmap_visual_mock_data.js';
import { createMockRoadmap } from '../src/features/roadmap/services/mock_roadmap.js';
import { ASSESSMENT_VERSION } from '../src/features/assessment/services/mock_assessment.js';

const savedDraft = { version: ASSESSMENT_VERSION, step: 8, answers: { q1: 2, q2: 1, q3: 1, q4: 1, q5: 1, q6: 1, q7: 1, q8: 1 } };
const project = (id, overrides = {}) => ({ id: String(id), name: `Project ${id}`, created_by: 'Sam', created_at: `2026-10-${String(id).padStart(2, '0')}T12:00:00Z`, updated_at: `2026-10-${String(id).padStart(2, '0')}T12:00:00Z`, draft: savedDraft, ...overrides });
const ready = project(1, { name: 'Health Bridge', assessment_completed: true, assessment_result: { domain: 'Healthcare & MedTech' } });
const pending = project(2, { draft: undefined });
const draft = project(3, { name: 'Learning Loop', draft: { version: ASSESSMENT_VERSION, step: 8, answers: { q1: 2, q2: 1, q3: 1, q4: 1, q5: 1, q6: 1, q7: 1, q8: 1 } } });
const completed = project(4, { name: 'Education Connect', assessment_completed: true, assessment_result: { domain: 'Education' }, roadmap_snapshot: { isComplete: true } });
const projects = [ready, pending, draft, completed];

test('date filters include both boundary days and combine with status and domain', () => {
  assert.deepEqual(selectProjects(projects, { startDate: '2026-10-02', endDate: '2026-10-03', sort: 'oldest' }).items.map(item => item.id), ['3']);
  assert.deepEqual(selectProjects(projects, { startDate: '2026-10-03', endDate: '2026-10-03', domain: 'Education', status: 'pending' }).items.map(item => item.id), ['3']);
  assert.equal(selectProjects(projects, { startDate: '2026-11-01' }).total, 0);
  assert.equal(selectProjects([project(8, { created_at: null })], { endDate: '2026-12-04' }).total, 0);
});

test('status and domains reflect assessment drafts and actual roadmap completion', () => {
  assert.deepEqual(projects.map((value) => projectDetails(value).status), ['ready', 'not-started', 'pending', 'completed']);
  assert.equal(projectDetails(draft).answeredCount, 8);
  assert.equal(projectDetails(draft).domain, 'Education');
  assert.equal(projectDetails(project(5, { draft: { answers: { q1: 999, q2: -1 } } })).status, 'not-started');
  assert.equal(projectDetails({ ...draft, draft: { ...draft.draft, answers: { ...draft.draft.answers, q8: null } } }).status, 'not-started');
  assert.equal(projectDetails({ ...draft, draft: { ...draft.draft, version: 'outdated' } }).status, 'not-started');
  assert.deepEqual(selectProjects(projects, { status: 'pending' }).items, [draft]);
  assert.deepEqual(selectProjects(projects, { status: 'not-started' }).items, []);
  assert.equal(selectProjects(projects).total, 3, 'Unreviewed projects do not count toward the list or pagination');
  assert.deepEqual(selectProjects(projects, { query: pending.name }).items, [], 'Search cannot reveal unreviewed projects');
  const demo = ROADMAP_VISUAL_MY_DATA.find(({ status }) => status === 'pending');
  assert.equal(projectDetails(demo).status, 'not-started');
  assert.equal(selectProjects([demo]).total, 0);
  assert.equal(projectDetails({ ...demo, draft: draft.draft }).status, 'pending');
  assert.deepEqual(projectDomains(projects), ['Education', 'Healthcare & MedTech']);
});

test('roadmap table dates use abbreviated month, day and year', () => {
  assert.equal(formatRoadmapDate('2026-10-23T12:00:00Z'), 'Oct 23,2026');
  assert.equal(formatRoadmapDate('2026-10-01T12:00:00Z'), 'Oct 1,2026');
  assert.equal(formatRoadmapDate('2026-10-02T12:00:00Z'), 'Oct 2,2026');
  assert.equal(formatRoadmapDate('2026-10-03T12:00:00Z'), 'Oct 3,2026');
  assert.equal(formatRoadmapDate('2026-11-11T12:00:00Z'), 'Nov 11,2026');
  assert.equal(formatRoadmapDate('not-a-date'), '—');
  assert.equal(formatRoadmapDate(null), '—');
});

test('search combines case-insensitive words across name, domain and creator with filters', () => {
  assert.deepEqual(selectProjects(projects, { query: '  EDUCATION sam ' }).items.map((p) => p.id), ['4', '3']);
  assert.deepEqual(selectProjects(projects, { query: 'learning', status: 'pending', domain: 'Education' }).items.map((p) => p.id), ['3']);
  assert.equal(selectProjects(projects, { query: 'learning', status: 'completed' }).total, 0);
  assert.deepEqual(selectProjects(projects, { domain: UNSET_DOMAIN }).items, []);
});

test('all sort orders are deterministic and leave the original collection intact', () => {
  const before = structuredClone(projects);
  assert.deepEqual(selectProjects(projects, { sort: 'newest' }).items.map((p) => p.id), ['4', '3', '1']);
  assert.deepEqual(selectProjects(projects, { sort: 'oldest' }).items.map((p) => p.id), ['1', '3', '4']);
  assert.deepEqual(selectProjects(projects, { sort: 'name-asc' }).items.map((p) => p.name), ['Education Connect', 'Health Bridge', 'Learning Loop']);
  assert.equal(selectProjects(projects, { sort: 'name-desc' }).items[0].id, '3');
  assert.equal(selectProjects([...projects, project(5, { updated_at: '2027-01-01' })]).items[0].id, '5');
  assert.deepEqual(projects, before);
});

test('pagination shows ten projects per page, counts filtered results, and never repeats a record', () => {
  const many = Array.from({ length: 23 }, (_, i) => project(i + 1));
  const pages = Array.from({ length: 3 }, (_, index) => selectProjects(many, { page: index + 1 }));
  assert.equal(PROJECTS_PER_PAGE, 10);
  assert.deepEqual(pages.map((value) => value.items.length), [10, 10, 3]);
  assert.deepEqual(pages.map(({ from, to }) => [from, to]), [[1, 10], [11, 20], [21, 23]]);
  assert.equal(new Set(pages.flatMap((value) => value.items.map((p) => p.id))).size, 23);
  const filtered = selectProjects(many, { query: 'Project 2', page: 4 });
  assert.equal(filtered.total, 6);
  assert.equal(filtered.page, 1);
});

test('out-of-range pages clamp after deletion, malformed pages and empty results are safe', () => {
  const four = Array.from({ length: 4 }, (_, i) => project(i + 1));
  assert.equal(selectProjects(four, { page: 2 }).page, 1);
  for (const page of [-1, 'garbage', '2.5', Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.equal(selectProjects(four, { page }).page, 1);
  assert.deepEqual(selectProjects([], { page: 999 }), { items: [], total: 0, pages: 1, page: 1, from: 0, to: 0 });
});

test('numbered pages remain bounded and include the current, first and last page', () => {
  assert.deepEqual(paginationItems(2, 3), [1, 2, 3]);
  for (const page of [1, 2, 5, 50, 99, 100]) {
    const numbers = paginationItems(page, 100).filter((value) => typeof value === 'number');
    assert(numbers.includes(1) && numbers.includes(page) && numbers.includes(100));
    assert(numbers.length <= 7);
    assert(numbers.every((value) => value >= 1 && value <= 100));
  }
});

test('roadmap visual fixtures populate realistic statuses, domains, creators and placements', () => {
  assert.ok(ROADMAP_VISUAL_MOCK_DATA.length > 10);
  assert.equal(new Set(ROADMAP_VISUAL_MOCK_DATA.map(({ id }) => id)).size, ROADMAP_VISUAL_MOCK_DATA.length);
  assert.deepEqual(new Set(ROADMAP_VISUAL_MOCK_DATA.map(({ status }) => status)), new Set(['pending', 'in-progress', 'ready', 'completed']));
  assert.ok(new Set(ROADMAP_VISUAL_MOCK_DATA.map(({ domain }) => domain)).size >= 5);
  assert.ok(new Set(ROADMAP_VISUAL_MOCK_DATA.map(({ created_by }) => created_by)).size >= 5);
  assert.ok(ROADMAP_VISUAL_MOCK_DATA.some(({ name }) => name === 'Happora'));
  assert.ok(ROADMAP_VISUAL_MOCK_DATA.every(({ description, created_by, stage, level, progressPercent }) => description && created_by && stage && level && progressPercent >= 0 && progressPercent <= 100));
});

test('roadmap visual fixtures separate owned, joined and invitation collections', () => {
  assert.equal(ROADMAP_VISUAL_MY_DATA.length, 15);
  assert.ok(ROADMAP_VISUAL_MY_DATA.every(({ visualCollection, owner_id }) => visualCollection === 'my' && owner_id === 'demo-founder'));
  assert.equal(ROADMAP_VISUAL_JOINED_DATA.length, 15);
  assert.ok(ROADMAP_VISUAL_JOINED_DATA.every(({ visualCollection, owner_id }) => visualCollection === 'joined' && !owner_id));
  assert.ok(ROADMAP_VISUAL_JOINED_DATA.every(({ expiresAt, assignmentWorkStatus }) => Number.isFinite(Date.parse(expiresAt)) && ['assigned', 'in_progress', 'completed'].includes(assignmentWorkStatus)));
  assert.ok(ROADMAP_VISUAL_JOINED_DATA.some(({ stage, stageNumber, progressPercent, level, currentMission }) => stage === 'Launch' && stageNumber === 4 && progressPercent > 0 && level && currentMission));
  assert.ok(ROADMAP_VISUAL_JOINED_DATA.some(({ stage, stageNumber, progressPercent, level, currentMission }) => stage === 'Launch' && stageNumber === 4 && progressPercent === 0 && level && currentMission));
  assert.equal(ROADMAP_VISUAL_INVITATION_DATA.length, 2);
  assert.ok(ROADMAP_VISUAL_INVITATION_DATA.every(({ status, visualDemo, project, inviter }) => status === 'pending' && visualDemo && project.description && project.stage && project.level && inviter.full_name));
  assert.equal(projectDomains(ROADMAP_VISUAL_MOCK_DATA).length, 12, 'Domain filters can offer every roadmap prototype domain');
});

test('every owned roadmap and joined mission links to a complete roadmap journey', () => {
  for (const project of [...ROADMAP_VISUAL_MY_DATA, ...ROADMAP_VISUAL_JOINED_DATA]) {
    const roadmap = createMockRoadmap({ domain: project.domain, stage: project.stage, level: project.level, prototype: true });
    assert.equal(roadmap.stages.length, 5, `${project.name} has all roadmap stages`);
    assert.equal(roadmap.stages.flatMap(({ levels }) => levels).length, 25, `${project.name} has all roadmap levels`);
    assert.equal(roadmap.stages.flatMap(({ levels }) => levels.flatMap(({ milestones }) => milestones)).length, 75, `${project.name} has all roadmap missions`);
  }
});

test('joined roadmap fixtures support the shared search, status, domain and creator sort controls', () => {
  const civicThread = selectProjects(ROADMAP_VISUAL_JOINED_DATA, {
    query: 'CivicThread Jordan',
    status: 'ready',
    domain: 'Civic Technology',
  });
  assert.deepEqual(civicThread.items.map(({ name }) => name), ['CivicThread']);
  const creators = selectProjects(ROADMAP_VISUAL_JOINED_DATA, { sort: 'creator-asc' });
  assert.deepEqual(creators.items.map(({ created_by }) => created_by), [...creators.items.map(({ created_by }) => created_by)].sort((a, b) => a.localeCompare(b)));
});

test('mock roadmaps support combined search, status and domain filtering with sorting and inline batches', () => {
  const matching = selectProjects(ROADMAP_VISUAL_MOCK_DATA, {
    query: 'cardiac healthtech Ethan',
    status: 'in-progress',
    domain: 'HealthTech',
    sort: 'name-asc',
  });
  assert.deepEqual(matching.items.map(({ name }) => name), ['PulsePath']);
  const listed = ROADMAP_VISUAL_MOCK_DATA.filter(({ status }) => status !== 'pending');
  const pages = Array.from({ length: Math.ceil(listed.length / PROJECTS_PER_PAGE) }, (_, index) => selectProjects(ROADMAP_VISUAL_MOCK_DATA, { page: index + 1 }));
  assert.equal(pages[0].items.length, PROJECTS_PER_PAGE);
  assert.equal(pages.flatMap(({ items }) => items).length, listed.length);
  assert.equal(new Set(pages.flatMap(({ items }) => items.map(({ id }) => id))).size, listed.length);
});

test('table sort modes order status, domain and roadmap progress', () => {
  const values = [project(1, { visualDemo: true, status: 'pending', domain: 'Zeta', created_by: 'Zed', progressPercent: 0 }), project(2, { visualDemo: true, status: 'completed', domain: 'Alpha', created_by: 'Ada', progressPercent: 100 }), project(3, { visualDemo: true, status: 'ready', domain: 'Middle', created_by: 'Mina', progressPercent: 50 })];
  assert.deepEqual(selectProjects(values, { sort: 'domain-asc' }).items.map(({ id }) => id), ['2', '3', '1']);
  assert.deepEqual(selectProjects(values, { sort: 'progress-asc' }).items.map(({ id }) => id), ['1', '3', '2']);
  assert.deepEqual(selectProjects(values, { sort: 'status-asc' }).items.map(({ id }) => id), ['1', '3', '2']);
  assert.deepEqual(selectProjects(values, { sort: 'creator-asc' }).items.map(({ id }) => id), ['2', '3', '1']);
  assert.deepEqual(selectProjects(values, { sort: 'creator-desc' }).items.map(({ id }) => id), ['1', '3', '2']);
});

test('roadmap status distinguishes placement from work and does not infer abandonment from age', () => {
  assert.equal(projectDetails({ ...ready, roadmap_snapshot: { creditedCount: 30, progressPercent: 40 } }).status, 'ready');
  assert.equal(projectDetails({ ...ready, roadmap_snapshot: { completedCount: 1 } }).status, 'in-progress');
  assert.equal(projectDetails({ ...ready, roadmap_snapshot: { founderWorkByMissionId: { mission: { status: 'draft' } } } }).status, 'in-progress');
  assert.equal(projectDetails({ ...ready, roadmap_snapshot: { missionWorkflowsById: { mission: { status: 'in_progress', versions: [] } } } }).status, 'in-progress');
  assert.equal(projectDetails({ ...ready, updated_at: '2000-01-01', roadmap_snapshot: { completedCount: 1 } }).status, 'in-progress');
  assert.equal(projectDetails({ ...ready, status: 'abandoned' }).status, 'abandoned');
});
test('domain and status multi-select match any chosen value within each filter', () => {
  assert.equal(selectProjects(projects, { domain: 'Education|Healthcare & MedTech', status: 'pending|ready' }).total, 2);
  assert.equal(selectProjects(projects, { domain: 'Education|Healthcare & MedTech', status: 'completed' }).total, 1);
});
