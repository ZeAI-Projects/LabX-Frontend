export function getEqualMissionAllocation(missionPoints, contributorCount) {
  if (!Number.isInteger(missionPoints) || missionPoints < 0) throw new Error('Mission points must be non-negative whole numbers.');
  if (!Number.isInteger(contributorCount) || contributorCount < 0) throw new Error('Contributor count must be a non-negative whole number.');
  const contributorPoolPoints = missionPoints / 2;
  const contributorRewardPoints = contributorCount ? Math.floor(missionPoints * 50 / contributorCount) / 100 : 0;
  const distributedPoints = Math.round(contributorRewardPoints * 100) * contributorCount / 100;
  return {
    rewardModel: 'equal-share', actualMissionPoints: missionPoints, founderPercentage: 50,
    contributorPoolPoints, contributorCount, contributorRewardPoints, rewardPoints: contributorRewardPoints,
    allocationPercentage: contributorCount ? 100 / contributorCount : null,
    contributorAllocationPercentage: contributorCount ? 100 / contributorCount : null,
    distributedPoints, founderRetainedPoints: (missionPoints * 100 - Math.round(distributedPoints * 100)) / 100,
  };
}

export function getMissionRewardSnapshot(storage, ownerId, projectId, missionId, missionPoints) {
  const saved = storage.readJSON('labx:roadmap-collaboration:v1');
  return buildMissionRewardSnapshot(saved, ownerId, projectId, missionId, missionPoints);
}

export const validPoolPercentage = value => Number.isFinite(value) && value >= 0 && value <= 100
  && Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;

export function reservedPoolPercentage(saved, ownerId, projectId, missionId, ignoredOpportunityId = '') {
  const matches = item => item.ownerId === ownerId && item.projectId === projectId && item.missionId === missionId;
  const offers = (saved?.opportunities || []).filter(item => matches(item) && item.id !== ignoredOpportunityId
    && (item.status === 'published' || (saved?.assignments || []).some(assignment => assignment.opportunityId === item.id)));
  const invitations = (saved?.invitations || []).filter(item => matches(item) && (item.status === 'pending'
    || (saved?.assignments || []).some(assignment => assignment.invitationId === item.id)));
  return [...offers.map(item => item.roleAllocationPercentage), ...invitations.map(item => item.poolAllocationPercentage)]
    .reduce((sum, value) => sum + (validPoolPercentage(value) ? Math.round(value * 100) : 0), 0) / 100;
}

export function buildMissionRewardSnapshot(saved, ownerId, projectId, missionId, missionPoints) {
  const memberIds = [...new Set((saved?.assignments || []).filter(item => item.ownerId === ownerId && item.projectId === projectId
    && item.missionId === missionId && item.memberId !== ownerId
    && (saved?.memberships || []).some(member => member.ownerId === ownerId && member.projectId === projectId
      && member.memberId === item.memberId && member.status === 'active')).map(item => item.memberId))];
  const allocation = getEqualMissionAllocation(missionPoints, memberIds.length);
  const custom = (saved?.contributorAllocations || []).filter(item => item.ownerId === ownerId && item.projectId === projectId
    && item.missionId === missionId && memberIds.includes(item.memberId));
  const matches = item => item.ownerId === ownerId && item.projectId === projectId && item.missionId === missionId;
  const offers = (saved?.opportunities || []).filter(item => matches(item) && validPoolPercentage(item.roleAllocationPercentage));
  const invites = (saved?.invitations || []).filter(item => matches(item) && validPoolPercentage(item.poolAllocationPercentage));
  const hasRoleTerms = offers.length > 0 || invites.length > 0;
  if (!custom.length && !hasRoleTerms) return { ...allocation, contributorRewards: Object.fromEntries(memberIds.map(id => [id, allocation.contributorRewardPoints])) };
  const percentages = hasRoleTerms ? Object.fromEntries(memberIds.map(id => [id, 0])) : Object.fromEntries(custom.map(item => [item.memberId, item.percentage]));
  if (hasRoleTerms) {
    const assignments = (saved?.assignments || []).filter(item => matches(item) && memberIds.includes(item.memberId));
    for (const offer of offers) {
      const members = [...new Set(assignments.filter(item => !item.invitationId && (item.opportunityId === offer.id || (!item.opportunityId && offer.roles?.includes(item.role)))).map(item => item.memberId))];
      for (const id of members) percentages[id] += offer.roleAllocationPercentage / members.length;
    }
    for (const invite of invites) if (assignments.some(item => item.invitationId === invite.id)) percentages[invite.recipientId] += invite.poolAllocationPercentage;
  }
  const total = Object.values(percentages).reduce((sum, value) => sum + Math.round(value * 100), 0);
  if (Object.values(percentages).some(value => !Number.isFinite(value) || value < 0 || value > 100) || total > 10000) throw new Error('Contributor allocations cannot exceed 100% of the pool.');
  const contributorRewards = Object.fromEntries(memberIds.map(id => [id, Math.floor(missionPoints * 50 * Math.round((percentages[id] || 0) * 100) / 10000) / 100]));
  const distributedPoints = Object.values(contributorRewards).reduce((sum, points) => sum + Math.round(points * 100), 0) / 100;
  return { ...allocation, customAllocation: true, contributorPercentages: percentages, contributorRewards,
    allocationPercentage: null, contributorAllocationPercentage: null, rewardPoints: null, contributorRewardPoints: null,
    distributedPoints, founderRetainedPoints: (missionPoints * 100 - Math.round(distributedPoints * 100)) / 100 };
}

export function getPoolAllocation(missionPoints, founderPercentage, allocationPercentage) {
  if (!Number.isInteger(missionPoints) || missionPoints < 0) throw new Error('Mission points must be non-negative whole numbers.');
  for (const percentage of [founderPercentage, allocationPercentage]) {
    if (!Number.isInteger(percentage) || percentage < 0 || percentage > 100) throw new Error('Enter a whole-number percentage from 0 to 100.');
  }
  const founderRetainedPoints = missionPoints * founderPercentage / 100;
  const poolHundredths = missionPoints * (100 - founderPercentage);
  const contributorPoolPoints = poolHundredths / 100;
  // Round down to hundredths so role shares never exceed the pool.
  const rewardPoints = Math.floor(poolHundredths * allocationPercentage / 100) / 100;
  return { rewardModel: 'contributor-pool', actualMissionPoints: missionPoints, founderPercentage,
    founderRetainedPoints, contributorPoolPoints, allocationPercentage,
    contributorAllocationPercentage: allocationPercentage, rewardPoints, contributorRewardPoints: rewardPoints };
}

// Legacy published offers retain their original terms until edited.
// Keep the divisor fixed at the published capacity, never the number who join.
export function getContributorAllocation(missionPoints, percentage, contributorCapacity, completedContributors = 0) {
  if (!Number.isInteger(missionPoints) || missionPoints < 0) throw new Error('Mission points must be non-negative whole numbers.');
  if (!Number.isInteger(percentage) || percentage < 0 || percentage > 100) throw new Error('Enter a whole-number percentage from 0 to 100.');
  if (!Number.isInteger(contributorCapacity) || contributorCapacity < 1 || contributorCapacity > 100) throw new Error('Choose between 1 and 100 contributors.');
  if (!Number.isInteger(completedContributors) || completedContributors < 0 || completedContributors > contributorCapacity) throw new Error('Completed contributors cannot exceed the published capacity.');
  const rewardPoints = Math.floor(missionPoints * percentage / 100);
  // Equal whole-number shares; all division remainders stay with the founder.
  const contributorAllocationPercentage = Math.floor(percentage / contributorCapacity);
  const founderRetainedPercentage = 100 - contributorAllocationPercentage * completedContributors;
  const contributorRewardPoints = Math.floor(missionPoints * contributorAllocationPercentage / 100);
  const distributedPoints = contributorRewardPoints * completedContributors;
  return {
    rewardModel: 'fixed-capacity', actualMissionPoints: missionPoints, allocationPercentage: percentage,
    contributorAllocationPercentage, founderRetainedPercentage,
    contributorCapacity, rewardPoints, contributorRewardPoints, completedContributors,
    distributedPoints, founderRetainedPoints: missionPoints - distributedPoints,
  };
}

export const OPPORTUNITY_ROLES = ['Researcher', 'Designer', 'Product designer', 'Developer', 'Content writer', 'Marketing specialist', 'Data analyst', 'Business analyst', 'Community researcher', 'Tester'];

export const formatOfferedPercentage = value => Number.isFinite(value) ? `${Number(Math.max(0, Math.min(100, value)).toFixed(2))}%` : 'Assigned after joining';
