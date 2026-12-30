import { ASSESSMENT_QUESTION_COUNT, DOMAIN_OPTIONS, validateAssessmentStep } from '../../assessment/services/mock_assessment.js';
import { normalizeAssessmentDraft } from '../../assessment/services/assessment_draft.js';

export const PROJECTS_PER_PAGE = 10;
export const PROJECT_STATUSES = [
  ['pending', 'Assessment Pending'],
  ['ready', 'Roadmap Ready'],
  ['in-progress', 'Roadmap Inprogress'],
  ['completed', 'Roadmap Completed'],
  ['abandoned', 'Abandoned'],
];
export const PROJECT_SORTS = [
  ['updated', 'Recently updated'],
  ['name-asc', 'Name: A to Z'],
  ['name-desc', 'Name: Z to A'],
  ['status-asc', 'Status: A to Z'],
  ['status-desc', 'Status: Z to A'],
  ['domain-asc', 'Domain: A to Z'],
  ['domain-desc', 'Domain: Z to A'],
  ['creator-asc', 'Creator: A to Z'],
  ['creator-desc', 'Creator: Z to A'],
  ['progress-asc', 'Progress: Low to high'],
  ['progress-desc', 'Progress: High to low'],
  ['newest', 'Newest first'],
  ['oldest', 'Oldest first'],
];
export const UNSET_DOMAIN = '__unset__';
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function formatRoadmapDate(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).replace(', ', ',');
}

export const filterValues = value => String(value || '').split('|').filter(Boolean);
export const matchesFilter = (selection, value) => !selection || filterValues(selection).includes(value);

function assessmentStatus(project) {
  const { answers } = normalizeAssessmentDraft(project.draft);
  const hasSavedDraft = Array.from({ length: ASSESSMENT_QUESTION_COUNT }, (_, index) => index + 1)
    .every((step) => !validateAssessmentStep(answers, step));
  return hasSavedDraft ? 'pending' : 'not-started';
}

export function roadmapStatus(project) {
  const snapshot = project.roadmap_snapshot;
  if (project.visualDemo) {
    if (project.status === 'pending' && !project.assessment_completed) return assessmentStatus(project);
    if (project.status === 'completed' || snapshot?.isComplete) return 'completed';
    if (project.status === 'abandoned') return 'abandoned';
    return (snapshot?.completedCount || project.progressPercent > 0 || project.status === 'in-progress') ? 'in-progress' : 'ready';
  }
  if (!project.assessment_completed) return assessmentStatus(project);
  if (snapshot?.isComplete) return 'completed';
  if (project.status === 'abandoned') return 'abandoned';
  const started = snapshot?.completedCount > 0 || Object.keys(snapshot?.submissionsByMilestone || {}).length > 0
    || Object.keys(snapshot?.founderWorkByMissionId || {}).length > 0
    || [...Object.values(snapshot?.missionWorkflowsById || {}), ...Object.values(snapshot?.missionWorkflowsByAssignment || {})].some(work => (work?.status && work.status !== 'assigned') || work?.versions?.length || work?.evaluationJobs?.length);
  return started ? 'in-progress' : 'ready';
}

// Unreviewed projects remain accessible to the wizard, but stay out of listings.
export const isListedProject = (project) => roadmapStatus(project) !== 'not-started';

export function projectDetails(project) {
  if (project.visualDemo) {
    return {
      answeredCount: 0,
      domain: project.domain || '',
      status: roadmapStatus(project),
      progressPercent: project.progressPercent,
      stage: project.stage || '',
      level: project.level ?? null,
    };
  }
  const answeredCount = Array.from({ length: ASSESSMENT_QUESTION_COUNT }, (_, index) => index + 1)
    .filter((step) => !validateAssessmentStep(project.draft?.answers, step)).length;
  return {
    answeredCount,
    domain: (project.assessment_completed ? project.assessment_result?.domain : DOMAIN_OPTIONS[(project.draft?.answers?.q1 || 0) - 1]) || '',
    status: roadmapStatus(project),
    progressPercent: project.assessment_completed
      ? project.roadmap_snapshot?.progressPercent ?? null
      : Math.round(answeredCount / ASSESSMENT_QUESTION_COUNT * 100),
    stage: project.roadmap_snapshot?.stages?.[project.roadmap_snapshot?.currentStageIndex]?.name || '',
    level: project.roadmap_snapshot?.currentLevel ?? null,
  };
}

export function projectDomains(projects) {
  return [...new Set(projects.filter(isListedProject).map((project) => projectDetails(project).domain || UNSET_DOMAIN))]
    .sort((a, b) => a === UNSET_DOMAIN ? 1 : b === UNSET_DOMAIN ? -1 : collator.compare(a, b));
}

export function selectAllProjects(projects, { query = '', status = '', domain = '', startDate = '', endDate = '', sort = 'updated' } = {}) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const filtered = projects.filter(isListedProject).map((project) => ({ project, details: projectDetails(project) })).filter(({ project, details }) => {
    const text = `${project.name} ${project.description || ''} ${details.domain} ${project.created_by || ''}`.toLocaleLowerCase();
    return matchesFilter(status, details.status)
      && matchesFilter(domain, details.domain || UNSET_DOMAIN)
      && matchesDateRange(project.created_at, startDate, endDate)
      && words.every((word) => text.includes(word));
  });
  const timestamp = (value) => Date.parse(value) || 0;
  const statusOrder = new Map(PROJECT_STATUSES.map(([value], index) => [value, index]));
  const textSorts = {
    'name-asc': (a, b) => collator.compare(a.project.name, b.project.name),
    'name-desc': (a, b) => collator.compare(b.project.name, a.project.name),
    'status-asc': (a, b) => statusOrder.get(a.details.status) - statusOrder.get(b.details.status),
    'status-desc': (a, b) => statusOrder.get(b.details.status) - statusOrder.get(a.details.status),
    'domain-asc': (a, b) => collator.compare(a.details.domain, b.details.domain),
    'domain-desc': (a, b) => collator.compare(b.details.domain, a.details.domain),
    'creator-asc': (a, b) => collator.compare(a.project.created_by || '', b.project.created_by || ''),
    'creator-desc': (a, b) => collator.compare(b.project.created_by || '', a.project.created_by || ''),
  };
  filtered.sort((a, b) => {
    let order = textSorts[sort]?.(a, b);
    if (sort === 'progress-asc') order = (a.details.progressPercent ?? -1) - (b.details.progressPercent ?? -1);
    else if (sort === 'progress-desc') order = (b.details.progressPercent ?? -1) - (a.details.progressPercent ?? -1);
    else if (sort === 'oldest') order = timestamp(a.project.created_at) - timestamp(b.project.created_at);
    else if (sort === 'newest') order = timestamp(b.project.created_at) - timestamp(a.project.created_at);
    else if (sort === 'updated') order = timestamp(b.project.updated_at) - timestamp(a.project.updated_at);
    return order || collator.compare(a.project.name, b.project.name) || collator.compare(a.project.id, b.project.id);
  });
  return { items: filtered.map(({ project }) => project), total: filtered.length };
}

export function selectProjects(projects, { page = 1, ...selection } = {}) {
  const { items, total } = selectAllProjects(projects, selection);
  const pages = Math.max(1, Math.ceil(total / PROJECTS_PER_PAGE));
  const currentPage = Math.min(pages, Math.max(1, Number.isSafeInteger(Number(page)) ? Number(page) : 1));
  const start = (currentPage - 1) * PROJECTS_PER_PAGE;
  return { items: items.slice(start, start + PROJECTS_PER_PAGE), total, pages, page: currentPage, from: total ? start + 1 : 0, to: Math.min(start + PROJECTS_PER_PAGE, total) };
}

export function paginationItems(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1);
  const values = [...new Set([1, pages, ...Array.from({ length: 5 }, (_, index) => Math.min(pages - 2, Math.max(3, page)) - 2 + index)])].sort((a, b) => a - b);
  return values.flatMap((value, index) => index && value - values[index - 1] > 1 ? ['gap-' + value, value] : [value]);
}

// Inclusive calendar dates, interpreted in the same local timezone as displayed dates.
export function matchesDateRange(value, startDate = '', endDate = '') {
  if (!startDate && !endDate) return true;
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return false;
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return (!startDate || day >= new Date(startDate + 'T00:00:00').getTime())
    && (!endDate || day <= new Date(endDate + 'T00:00:00').getTime());
}
