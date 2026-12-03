import { localStore } from '../../../services/storage/local_storage.js';
import { mockAuth } from '../../authentication/services/mock_auth.js';
import { collaborationStore } from './roadmap_collaboration.js';
import { roadmapStore } from './roadmap_store.js';
import { roadmapProgressionMockStore } from './roadmap_progression_mock.js';

const keyFor = (project, ownerId, missionId) => `labx:mission-brief:v1:${encodeURIComponent(ownerId)}:${encodeURIComponent(project.id)}:${encodeURIComponent(missionId)}`;
export const missionIsComplete = (mission, roadmap, project) => roadmap?.isComplete || project.status === 'completed' || ['completed', 'credited'].includes(mission.state);

export function assertMissionEditable(project, missionId, userId) {
  const actor = mockAuth.getUser();
  if (actor?.id !== userId || actor.role !== 'founder') throw new Error('Sign in as the roadmap founder to edit this mission.');
  if (project.memberView || project.visualCollection === 'joined') throw new Error('Only the roadmap founder can edit or publish this mission.');
  if (!project.visualDemo && collaborationStore.getAccess(project.id, project.owner_id, userId).role !== 'owner') throw new Error('Only the roadmap founder can edit or publish this mission.');
  const roadmap = project.visualDemo ? roadmapProgressionMockStore.read(project, userId) : roadmapStore.read(project.id, project.owner_id, userId);
  const mission = roadmap.stages.flatMap(stage => stage.levels.flatMap(level => level.milestones)).find(item => item.id === missionId);
  if (!mission || missionIsComplete(mission, roadmap, project)) throw new Error('Completed missions are view-only.');
}

export function readMissionBrief(project, ownerId, mission) {
  const saved = localStore.readJSON(keyFor(project, ownerId, mission.id));
  const defaults = {
    objective: mission.objective || mission.description || `Complete ${mission.name} for ${project.name}.`,
    deploymentInstructions: mission.deploymentInstructions || 'Document your work and attach an evidence link or supporting file for review.',
    expectedDeliverable: mission.expectedDeliverable || 'A summary of your findings, supporting evidence, and the next decision this work supports.',
  };
  return Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, typeof saved?.[key] === 'string' && saved[key].trim() ? saved[key] : value]));
}

export function saveMissionBrief(project, missionId, userId, fields) {
  assertMissionEditable(project, missionId, userId);
  const brief = {};
  for (const key of ['objective', 'deploymentInstructions', 'expectedDeliverable']) {
    const value = typeof fields[key] === 'string' ? fields[key].trim() : '';
    if (!value || value.length > 2000) throw new Error('Complete all three mission details using up to 2,000 characters each.');
    brief[key] = value;
  }
  localStore.writeJSONStrict(keyFor(project, userId, missionId), brief);
  return brief;
}
