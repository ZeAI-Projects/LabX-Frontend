import { buildMissionRewardSnapshot, validPoolPercentage } from './opportunity_rewards.js';
import { createMockRoadmap } from './mock_roadmap.js';

// Upgrade only records belonging to the generated demo projects. Preserve IDs,
// account sessions, decisions, evidence, and percentages already set by users.
export function migrateDemoPercentageAllocations(storage, marker, summary) {
  if (summary.percentageAllocationVersion === 1) return summary;
  const projectIds = new Set((summary.projects || []).map(item => item.id));
  const key = 'labx:roadmap-collaboration:v1';
  const raw = storage.getItem(key);
  const data = raw ? JSON.parse(raw) : null;
  const updates = new Map();
  const positive = value => validPoolPercentage(value) && value > 0;
  if (data) {
    const groups = new Map();
    for (const item of [...(data.opportunities || []), ...(data.invitations || [])]) {
      if (!projectIds.has(item.projectId) || !item.missionId) continue;
      const id = JSON.stringify([item.ownerId, item.projectId, item.missionId]);
      if (!groups.has(id)) groups.set(id, { offers: [], invitations: [] });
      groups.get(id)[item.roles ? 'offers' : 'invitations'].push(item);
    }
    const missions = createMockRoadmap().stages.flatMap(stage => stage.levels.flatMap(level => level.milestones));
    for (const [id, group] of groups) {
      let remaining = 10000 - [...group.offers.map(item => item.roleAllocationPercentage), ...group.invitations.map(item => item.poolAllocationPercentage)]
        .reduce((sum, value) => sum + (positive(value) ? Math.round(value * 100) : 0), 0);
      const missing = [...group.offers.filter(item => !positive(item.roleAllocationPercentage)), ...group.invitations.filter(item => !positive(item.poolAllocationPercentage))];
      for (const [index, item] of missing.entries()) {
        const value = Math.min(5000, Math.floor(Math.max(0, remaining) / (missing.length - index)));
        item[item.roles ? 'roleAllocationPercentage' : 'poolAllocationPercentage'] = value / 100;
        remaining -= value;
      }
      const [ownerId, projectId, missionId] = JSON.parse(id);
      const mission = missions.find(item => item.id === missionId);
      if (!mission || !missing.length) continue;
      const workflowKey = `labx:roadmap-workflow:v1:${encodeURIComponent(ownerId)}:${encodeURIComponent(projectId)}`;
      const workflowRaw = updates.get(workflowKey) || storage.getItem(workflowKey);
      if (!workflowRaw) continue;
      const workflow = JSON.parse(workflowRaw);
      const rewardAllocation = buildMissionRewardSnapshot(data, ownerId, projectId, missionId, mission.labxPoints);
      for (const submission of [workflow.submissionsByMilestone?.[missionId], workflow.founderWorkByMissionId?.[missionId]?.submission]) {
        if (submission?.status !== 'approved') continue;
        submission.rewardAllocation = rewardAllocation;
        submission.labxPointsAwarded = submission.submittedBy === ownerId ? rewardAllocation.founderRetainedPoints : rewardAllocation.contributorRewards[submission.submittedBy] || 0;
      }
      updates.set(workflowKey, JSON.stringify(workflow));
    }
    updates.set(key, JSON.stringify(data));
  }
  const result = { ...summary, percentageAllocationVersion: 1 };
  updates.set(marker, JSON.stringify(result));
  const originals = new Map([...updates.keys()].map(id => [id, storage.getItem(id)]));
  const written = [];
  try { for (const [id, value] of updates) { storage.setItem(id, value); written.push(id); } }
  catch (error) {
    for (const id of written.reverse()) { const value = originals.get(id); if (value === null) storage.removeItem(id); else storage.setItem(id, value); }
    throw error;
  }
  return result;
}
