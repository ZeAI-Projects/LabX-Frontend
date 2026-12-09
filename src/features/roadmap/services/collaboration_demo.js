import { migrateDemoPercentageAllocations } from './demo_percentage_allocations.js';
import { mockAuth, createMockAuthStore, AUTH_STORAGE_KEYS } from '../../authentication/services/mock_auth.js';
import { createProjectStore } from '../../projects/services/project_store.js';
import { createCollaborationStore, ROADMAP_CHANGE_EVENT } from './roadmap_collaboration.js';
import { createRoadmapStore } from './roadmap_workflow.js';
import { recordingStorage } from '../../../services/storage/recording_storage.js';

export const demoDataKey = id => `labx:collaboration-demo:v1:${id}`;
export const DEMO_DATA_PASSWORD = 'RoadmapDemo123!';

// Stage records in isolation: registration must never replace the viewer's session.
export async function loadCollaborationDemo({ storage = recordingStorage.local(), viewer = mockAuth.getUser(), getViewer = () => mockAuth.getUser() } = {}) {
  if (viewer?.role !== 'founder') throw new Error('Sign in as a Founder to load demo data.');
  const marker = demoDataKey(viewer.id);
  const existing = storage.getItem(marker);
  if (existing) return migrateDemoPercentageAllocations(storage, marker, JSON.parse(existing));
  const original = new Map(Array.from({ length: storage.length }, (_, i) => { const key = storage.key(i); return [key, storage.getItem(key)]; }));
  const staged = new Map(original);
  const memory = { getItem: key => staged.get(key) ?? null, setItem: (key, value) => staged.set(key, String(value)), removeItem: key => staged.delete(key) };
  const sessions = new Map();
  const authStore = createMockAuthStore({ localStorage: memory, sessionStorage: { getItem: key => sessions.get(key) ?? null, setItem: (key, value) => sessions.set(key, value), removeItem: key => sessions.delete(key) } });
  const suffix = globalThis.crypto.randomUUID().slice(0, 8);
  const people = [];
  for (const [slug, name] of [['aisha', 'Aisha Patel'], ['rohan', 'Rohan Mehta'], ['maya', 'Maya Rao']]) {
    const email = `${slug}.${suffix}@labx.demo`;
    people.push((await authStore.register(email, DEMO_DATA_PASSWORD, name, { role: 'founder' })).user);
  }
  let actor = viewer;
  const auth = { getUser: () => actor, findRegisteredMemberById: id => [viewer, ...people].find(person => person.id === id) || null };
  const projects = createProjectStore({ storage: memory, auth });
  const collaboration = createCollaborationStore({ storage: memory, auth, projects, notify: () => {} });
  const roadmap = createRoadmapStore({ storage: memory, auth, getAccess: (...args) => collaboration.getAccess(...args) });
  const answers = { q1: 1, q2: 2, q3: 1, q4: 1, q5: 1, q6: 1, q7: 1, q8: 1 };
  const records = [];
  for (const [index, owner] of [viewer, ...people].entries()) {
    actor = owner;
    const name = ['Community Care - Demo', 'CareBridge - Demo', 'GreenCart - Demo', 'SkillNest - Demo'][index];
    const project = projects.createProject(name, owner.id);
    projects.completeProject(project.id, answers, owner.id);
    roadmap.submitMission(project.id, owner.id, 'discover-l1-m1', { notes: 'Interviewed five potential users and documented their current problems and workarounds.', url: 'https://example.com/demo-research', submissionMode: 'manual' }, owner.id);
    const opportunities = ['discover-l1-m2', 'discover-l1-m3'].map(missionId => collaboration.publishOpportunity(project.id, {
      missionId, roles: ['Researcher'], roleAllocationPercentage: [50, 40, 60, 30][index], contributorCapacity: 3,
      description: `Help ${name} understand customers and prepare a focused opportunity brief.`,
      skills: 'Customer interviews, synthesis, and clear written documentation',
    }, owner.id));
    records.push({ owner, project, opportunities });
  }
  function request(person, record, index, decision) {
    actor = person;
    const entry = collaboration.requestToJoin(record.opportunities[index].id, { requestedRole: 'Researcher', message: 'I can interview users and document actionable findings for this mission.' }, person.id);
    if (decision) { actor = record.owner; collaboration.respondJoinRequest(entry.id, decision, actor.id); }
  }
  request(viewer, records[1], 0, 'approved');
  request(viewer, records[2], 0);
  request(viewer, records[3], 0, 'declined');
  request(people[0], records[0], 0);
  request(people[1], records[0], 0, 'approved');
  request(people[2], records[0], 0, 'declined');
  request(people[2], records[0], 1);
  actor = people[2];
  collaboration.inviteMember(records[3].project.id, viewer.id, { memberRole: 'member', missionId: 'discover-l1-m3', missionRole: 'Designer', poolAllocationPercentage: 20, message: 'Join SkillNest to help research learning needs.' }, actor.id);
  const result = { percentageAllocationVersion: 1, accounts: people.map(({ email, full_name }) => ({ email, name: full_name })), projects: records.map(({ project }) => ({ id: project.id, name: project.name })), createdAt: new Date().toISOString() };
  staged.set(marker, JSON.stringify(result));
  const changes = [...staged].filter(([key, value]) => key !== AUTH_STORAGE_KEYS.session && value !== original.get(key));
  if (getViewer()?.id !== viewer.id) throw new Error('Your account changed. Load the demo again from your current account.');
  for (const [key] of changes) if (storage.getItem(key) !== (original.get(key) ?? null)) throw new Error('Data changed in another tab. Please try again.');
  const written = [];
  try {
    for (const [key, value] of changes) { storage.setItem(key, value); written.push(key); }
  } catch (error) {
    for (const key of written.reverse()) { const old = original.get(key); if (old == null) storage.removeItem(key); else storage.setItem(key, old); }
    throw new Error('Could not save demo data. Check available browser storage.', { cause: error });
  }
  globalThis.window?.dispatchEvent(new Event(ROADMAP_CHANGE_EVENT));
  return result;
}
