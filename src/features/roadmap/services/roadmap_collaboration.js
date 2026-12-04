import { getEqualMissionAllocation, buildMissionRewardSnapshot, reservedPoolPercentage, validPoolPercentage } from './opportunity_rewards.js';
import { roadmapWorkflowKey } from './roadmap_workflow.js';
import { createSafeStorage, localStore } from '../../../services/storage/local_storage.js';
import { mockAuth } from '../../authentication/services/mock_auth.js';
import { projectStore, projectsKey } from '../../projects/services/project_store.js';
import { createMockRoadmap } from './mock_roadmap.js';
import { ROADMAP_VISUAL_MY_DATA } from '../../projects/services/roadmap_visual_mock_data.js';

// Keep the existing key so accepted invitations migrate without losing access.
export const COLLABORATION_KEY = 'labx:roadmap-collaboration:v1';
export const ROADMAP_CHANGE_EVENT = 'labx:roadmap-change';
export const TEAM_JOINED_LABEL = 'Member Joins Startup Team';
const roles = new Set(['co-founder', 'member']);
const statuses = new Set(['pending', 'accepted', 'approved', 'declined', 'resolved']);
const catalog = createMockRoadmap().stages.flatMap((stage) => stage.levels.flatMap((level) => level.milestones));
const missionIds = new Set(catalog.map((mission) => mission.id));
const firstMissionId = catalog[0].id;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value) => typeof value === 'string' ? value.trim() : '';
const validDate = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const clone = (value) => JSON.parse(JSON.stringify(value));
const sameProject = (item, ownerId, projectId) => item.ownerId === ownerId && item.projectId === projectId;
const identityKey = (item) => JSON.stringify([item.ownerId, item.projectId, item.memberId]);
const normalizeRoles = (value) => (Array.isArray(value) ? value : []).map(text).filter((role, index, values) => role && values.findIndex((value) => value.toLocaleLowerCase() === role.toLocaleLowerCase()) === index);
const sameRole = (left, right) => text(left).toLocaleLowerCase() === text(right).toLocaleLowerCase();
const validMissionTerms = (item) => missionIds.has(item.missionId) && text(item.missionRole).length > 0 && text(item.missionRole).length <= 80 && Number.isInteger(item.allocationPercentage) && item.allocationPercentage >= 0 && item.allocationPercentage <= 100;
const assignmentKey = (item) => JSON.stringify([item.ownerId, item.projectId, item.missionId, text(item.role).toLocaleLowerCase()]);
const DEMO_PROJECTS_KEY = 'labx:roadmap-opportunity-demo-projects:v1';
const missionRequestLabel = (item) => item.status === 'pending' ? 'Pending' : item.status === 'declined' ? 'Declined' : 'Approved';

export function getOpportunityBudget(actualMissionPoints) {
  if (typeof actualMissionPoints !== 'number' || !Number.isFinite(actualMissionPoints) || actualMissionPoints < 0) throw new Error('Mission points must be a valid non-negative number.');
  return actualMissionPoints * 0.5;
}

export function getOpportunityAllocation(actualMissionPoints, rewardPoints) {
  const opportunityBudget = getOpportunityBudget(actualMissionPoints);
  if (typeof rewardPoints !== 'number' || !Number.isFinite(rewardPoints) || rewardPoints < 0 || rewardPoints > opportunityBudget) {
    throw new Error(`Enter a reward from 0 to ${opportunityBudget} LabX points, within the available opportunity budget.`);
  }
  return { actualMissionPoints, opportunityBudget: Math.floor(opportunityBudget), rewardPoints: Math.floor(rewardPoints), allocationPercentage: opportunityBudget ? Math.floor(rewardPoints / opportunityBudget * 100) : 0 };
}

function canonicalMission(project, missionId) {
  const sample = project?.assessment_result?.prototype && ROADMAP_VISUAL_MY_DATA.find((item) => item.id === project.id);
  const missions = sample ? createMockRoadmap({ domain: sample.domain, prototype: true, requireEveryMission: true })
    .stages.flatMap((stage) => stage.levels.flatMap((level) => level.milestones)) : catalog;
  return missions.find((mission) => mission.id === missionId);
}

function missionOpportunityFields(item, project) {
  const mission = canonicalMission(project, item.missionId);
  if (!mission) return {};
  return { missionId: mission.id, missionName: mission.name, title: mission.name, roles: normalizeRoles(item.roles),
    ...getEqualMissionAllocation(mission.labxPoints, 0), ...(validPoolPercentage(item.roleAllocationPercentage) ? { roleAllocationPercentage: item.roleAllocationPercentage } : {}), ...(Number.isInteger(item.contributorCapacity) && item.contributorCapacity > 1 ? { contributorCapacity: item.contributorCapacity } : {}) };
}
const statusLabel = (item, type) => item.status === 'pending'
  ? type === 'request' ? 'Pending Founder Review' : 'Pending Member Response'
  : item.status === 'declined' ? type === 'request' ? 'Declined by Founder' : 'Declined by Member' : TEAM_JOINED_LABEL;

function publicProject(value, ownerId, projectId, sample = false) {
  if (!isObject(value) || value.owner_id !== ownerId || value.id !== projectId
    || !text(value.id) || !text(value.name) || value.name.length > 100
    || typeof value.created_by !== 'string') return null;
  return {
    id: value.id, name: value.name.trim(), owner_id: ownerId, created_by: value.created_by,
    ...(value.status === 'completed' ? { status: 'completed' } : {}),
    assessment_completed: value.assessment_completed === true,
    assessment_result: value.assessment_completed === true && text(value.assessment_result?.domain)
      ? { domain: value.assessment_result.domain.trim(), ...(sample ? { prototype: true } : {}) } : null,
  };
}

function validRows(value, validate, map) {
  const seen = new Set();
  return (Array.isArray(value) ? value : []).filter((item) => {
    if (!isObject(item) || !text(item.id) || seen.has(item.id) || !validate(item)) return false;
    seen.add(item.id);
    return true;
  }).map(map);
}

export function createCollaborationStore({
  storage = localStore, auth = mockAuth, projects = projectStore, now = Date.now,
  createId = () => globalThis.crypto.randomUUID(),
  notify = () => globalThis.window?.dispatchEvent(new Event(ROADMAP_CHANGE_EVENT)),
} = {}) {
  const local = storage?.readJSON ? storage : createSafeStorage(storage);
  const timestamp = () => new Date(now()).toISOString();

  function actor(expectedUserId) {
    const user = auth.getUser();
    if (!user || user.role !== 'founder') throw new Error('Sign in as a Founder to access roadmap collaboration.');
    if (user.id !== expectedUserId) throw new Error('Your signed-in account changed. Reopen this roadmap before continuing.');
    return user;
  }

  function read() {
    const saved = local.readJSON(COLLABORATION_KEY);
    const entries = isObject(saved) && [1, 2].includes(saved.version) ? saved : {};
    const invitations = validRows(entries.invitations,
      (item) => text(item.ownerId) && text(item.projectId) && text(item.recipientId)
        && item.ownerId !== item.recipientId && typeof item.recipientName === 'string'
        && roles.has(item.memberRole) && statuses.has(item.status) && validDate(item.createdAt)
        && (!item.missionId || validMissionTerms(item)),
      (item) => ({
        id: item.id, ownerId: item.ownerId, projectId: item.projectId, recipientId: item.recipientId,
        recipientEmail: text(item.recipientEmail), recipientName: item.recipientName,
        ...(validPoolPercentage(item.poolAllocationPercentage) ? { poolAllocationPercentage: item.poolAllocationPercentage } : {}),
        memberRole: item.memberRole, message: text(item.message), status: item.status, createdAt: item.createdAt,
        ...(item.missionId && Number.isInteger(item.allocationPercentage) ? { missionId: item.missionId, missionRole: text(item.missionRole), allocationPercentage: item.allocationPercentage } : {}),
        respondedAt: validDate(item.respondedAt) ? item.respondedAt : null,
      }));
    const opportunities = validRows(entries.opportunities,
      (item) => text(item.ownerId) && text(item.projectId) && text(item.title) && text(item.description)
        && text(item.contribution) && text(item.skills) && ['published', 'closed'].includes(item.status) && validDate(item.createdAt)
        && (!item.missionId || (missionIds.has(item.missionId) && normalizeRoles(item.roles).length > 0
          && Number.isFinite(item.rewardPoints) && item.rewardPoints >= 0 && item.rewardPoints <= (['fixed-capacity', 'contributor-pool'].includes(item.rewardModel) ? catalog.find((mission) => mission.id === item.missionId).labxPoints : getOpportunityBudget(catalog.find((mission) => mission.id === item.missionId).labxPoints))
          && (item.rewardModel !== 'contributor-pool' || (Number.isInteger(item.founderPercentage) && item.founderPercentage >= 0 && item.founderPercentage <= 100 && Number.isInteger(item.allocationPercentage) && item.allocationPercentage >= 0 && item.allocationPercentage <= 100))
          && (item.rewardModel !== 'fixed-capacity' || (Number.isFinite(item.allocationPercentage) && item.allocationPercentage >= 0 && item.allocationPercentage <= 100 && Number.isInteger(item.contributorCapacity) && item.contributorCapacity >= 1 && item.contributorCapacity <= 100)))),
      (item) => ({
        id: item.id, ownerId: item.ownerId, projectId: item.projectId, title: text(item.title),
        description: text(item.description), contribution: text(item.contribution), skills: text(item.skills),
        expectations: text(item.expectations), clientToken: text(item.clientToken), status: item.status, createdAt: item.createdAt,
        ...missionOpportunityFields(item, foreignProject(item.ownerId, item.projectId)), updatedAt: validDate(item.updatedAt) ? item.updatedAt : item.createdAt,
      }));
    const requests = validRows(entries.requests,
      (item) => text(item.ownerId) && text(item.projectId) && text(item.applicantId) && item.ownerId !== item.applicantId
        && opportunities.some((opportunity) => opportunity.id === item.opportunityId && sameProject(opportunity, item.ownerId, item.projectId))
        && text(item.applicantName) && text(item.message) && statuses.has(item.status) && validDate(item.createdAt),
      (item) => ({
        id: item.id, ownerId: item.ownerId, projectId: item.projectId, opportunityId: item.opportunityId,
        applicantId: item.applicantId, applicantName: item.applicantName, message: text(item.message),
        missionId: text(item.missionId), requestedRole: text(item.requestedRole),
        status: item.status, createdAt: item.createdAt, respondedAt: validDate(item.respondedAt) ? item.respondedAt : null,
      }));
    const memberships = validRows(entries.memberships,
      (item) => text(item.ownerId) && text(item.projectId) && text(item.memberId) && item.memberId !== item.ownerId
        && typeof item.memberName === 'string' && roles.has(item.memberRole) && ['active', 'removed'].includes(item.status) && validDate(item.joinedAt),
      (item) => ({
        id: item.id, ownerId: item.ownerId, projectId: item.projectId, memberId: item.memberId,
        memberName: item.memberName, memberEmail: text(item.memberEmail), memberRole: item.memberRole,
        status: item.status, joinedAt: item.joinedAt, source: item.source === 'request' ? 'request' : 'invitation', sourceId: text(item.sourceId),
      }));
    if (entries.version === 1) {
      for (const item of invitations.filter((invitation) => invitation.status === 'accepted')) {
        if (!memberships.some((member) => sameProject(member, item.ownerId, item.projectId) && member.memberId === item.recipientId)) {
          memberships.push({
            id: `membership:${item.id}`, ownerId: item.ownerId, projectId: item.projectId, memberId: item.recipientId,
            memberName: item.recipientName, memberEmail: item.recipientEmail, memberRole: item.memberRole,
            status: 'active', joinedAt: item.respondedAt || item.createdAt, source: 'invitation', sourceId: item.id,
          });
        }
      }
    }
    const uniqueMemberships = [...new Map(memberships.map((item) => [identityKey(item), item])).values()];
    const leaveRequests = validRows(entries.leaveRequests,
      (item) => text(item.ownerId) && text(item.projectId) && text(item.memberId) && item.memberId !== item.ownerId
        && missionIds.has(item.missionId) && text(item.assignmentId)
        && ['pending', 'approved', 'declined', 'resolved'].includes(item.status) && validDate(item.createdAt)
        && uniqueMemberships.some((member) => member.status === 'active' && sameProject(member, item.ownerId, item.projectId) && member.memberId === item.memberId),
      (item) => ({
        id: item.id, ownerId: item.ownerId, projectId: item.projectId, memberId: item.memberId,
        missionId: item.missionId, assignmentId: item.assignmentId, status: item.status,
        createdAt: item.createdAt, respondedAt: validDate(item.respondedAt) ? item.respondedAt : null,
      }));
    const assignments = (Array.isArray(entries.assignments) ? entries.assignments : [])
      .filter((item) => isObject(item) && text(item.ownerId) && text(item.projectId) && text(item.memberId)
        && missionIds.has(item.missionId) && (item.missionId !== firstMissionId || text(item.role)) && validDate(item.assignedAt)
        && uniqueMemberships.some((member) => member.status === 'active' && sameProject(member, item.ownerId, item.projectId) && member.memberId === item.memberId))
      .map((item) => ({
        id: text(item.id) || `assignment:${item.ownerId}:${item.projectId}:${item.missionId}`,
        ownerId: item.ownerId, projectId: item.projectId, memberId: item.memberId,
        missionId: item.missionId, instructions: text(item.instructions), status: 'assigned', assignedAt: item.assignedAt,
        role: text(item.role), opportunityId: text(item.opportunityId),
        ...(text(item.invitationId) && Number.isInteger(item.allocationPercentage) && item.allocationPercentage >= 0 && item.allocationPercentage <= 100 ? { invitationId: item.invitationId, allocationPercentage: item.allocationPercentage } : {}),
      }));
    // Keep each member-role assignment; rewards count each member once.
    const uniqueAssignments = [...new Map(assignments.map((item) => [assignmentKey(item) + ':' + item.memberId, item])).values()];
    const contributorAllocations = (entries.contributorAllocations || []).filter(item => isObject(item) && text(item.ownerId) && text(item.projectId) && missionIds.has(item.missionId) && text(item.memberId) && Number.isFinite(item.percentage) && item.percentage >= 0 && item.percentage <= 100);
    const leftAssignments = validRows(entries.leftAssignments,
      item => text(item.memberId) && text(item.ownerId) && text(item.projectId) && missionIds.has(item.missionId)
        && item.status === 'left' && validDate(item.leftAt) && isObject(item.project) && isObject(item.mission),
      item => ({ ...item, status: 'left', workStatus: 'idle' }));
    return { version: 2, contributorAllocations, invitations, opportunities, requests, memberships: uniqueMemberships, assignments: uniqueAssignments, leaveRequests, leftAssignments };
  }

  function write(data) {
    try {
      if (local.writeJSONStrict) local.writeJSONStrict(COLLABORATION_KEY, data);
      else local.writeJSON(COLLABORATION_KEY, data);
    } catch {
      throw new Error('This change could not be saved in this browser. Your previous state is unchanged. Try again.');
    }
    notify();
  }

  function foreignProject(ownerId, projectId) {
    const data = local.readJSON(projectsKey(ownerId));
    const project = isObject(data) && data.version === 1 && Array.isArray(data.projects)
      ? publicProject(data.projects.find((item) => item?.id === projectId), ownerId, projectId) : null;
    if (project) return project;
    const samples = local.readJSON(DEMO_PROJECTS_KEY);
    return Array.isArray(samples) && ROADMAP_VISUAL_MY_DATA.some((item) => item.id === projectId)
      ? publicProject(samples.find((item) => item?.owner_id === ownerId && item.id === projectId), ownerId, projectId, true) : null;
  }

  function ownProject(user, projectId) {
    const project = projects.listProjects(user.id).find((item) => item.id === projectId && item.owner_id === user.id)
      || foreignProject(user.id, projectId);
    if (!project) throw new Error('This project is no longer available to your account.');
    return project;
  }

  function isMissionCompleted(project, missionId) {
    if (!missionId) return false;
    if (project.status === 'completed') return true;
    const workflow = local.readJSON(roadmapWorkflowKey(project.owner_id, project.id));
    if (workflow?.submissionsByMilestone?.[missionId]?.status === 'approved') return true;
    const prototype = local.readJSON(`labx:roadmap-prototype:v1:${encodeURIComponent(project.owner_id)}:${encodeURIComponent(project.id)}`);
    if (Array.isArray(prototype?.completedMissionIds)) return prototype.completedMissionIds.includes(missionId);
    const sample = project.assessment_result?.prototype && ROADMAP_VISUAL_MY_DATA.find(item => item.id === project.id);
    return Boolean(sample && createMockRoadmap({ ...sample, prototype: true, requireEveryMission: true })
      .stages.some(stage => stage.levels.some(level => level.milestones.some(mission => mission.id === missionId && mission.state === 'completed'))));
  }

  function assertMissionOpen(project, missionId) {
    if (isMissionCompleted(project, missionId)) throw new Error('Completed missions are view-only and cannot accept new collaborators or opportunity changes.');
  }

  const memberFor = (data, ownerId, projectId, memberId) => data.memberships.find((item) =>
    sameProject(item, ownerId, projectId) && item.memberId === memberId && item.status === 'active');
  const opportunityForAssignment = (data, assignment) => !assignment.invitationId && data.opportunities.find((opportunity) =>
    sameProject(opportunity, assignment.ownerId, assignment.projectId) && opportunity.missionId === assignment.missionId
      && opportunity.roles?.some((role) => sameRole(role, assignment.role))
      && (opportunity.id === assignment.opportunityId || opportunity.status === 'published'));
  const assignmentsFor = (data, ownerId, projectId, memberId) => data.assignments
    .filter((item) => sameProject(item, ownerId, projectId) && (!memberId || item.memberId === memberId))
    .map((item) => ({ ...item, memberName: memberFor(data, ownerId, projectId, item.memberId)?.memberName || 'Team member',
      opportunityId: opportunityForAssignment(data, item)?.id || item.opportunityId,
      ...allocationDetails(data, item) }));
  const assignedFor = (data, ownerId, projectId, memberId) => [...new Set(assignmentsFor(data, ownerId, projectId, memberId).map((item) => item.missionId))];
  const decorateInvitation = (item) => {
    const project = foreignProject(item.ownerId, item.projectId);
    return project ? { ...item, ...allocationDetails(read(), item), ...(item.missionId ? { mission: canonicalMission(project, item.missionId), missionName: canonicalMission(project, item.missionId)?.name, missionCompleted: isMissionCompleted(project, item.missionId), notificationType: 'mission_invitation' } : {}), statusLabel: statusLabel(item, 'invitation'), project, inviter: { id: item.ownerId, full_name: project.created_by } } : null;
  };
  const decorateRequest = (data, item) => {
    const project = foreignProject(item.ownerId, item.projectId);
    const opportunity = data.opportunities.find((record) => record.id === item.opportunityId);
    return project && opportunity ? { ...item, statusLabel: opportunity.missionId ? missionRequestLabel(item) : statusLabel(item, 'request'), project,
      mission: canonicalMission(project, opportunity.missionId) || null,
      founder: { id: item.ownerId, full_name: project.created_by }, opportunity: { ...opportunity, ...allocationDetails(data, { ...opportunity, applicantId: item.applicantId }), missionCompleted: isMissionCompleted(project, opportunity.missionId) } } : null;
  };

  function joinTeam(data, record, type) {
    const memberId = type === 'request' ? record.applicantId : record.recipientId;
    let membership = memberFor(data, record.ownerId, record.projectId, memberId);
    if (!membership) {
      membership = {
        id: createId(), ownerId: record.ownerId, projectId: record.projectId, memberId,
        memberName: type === 'request' ? record.applicantName : record.recipientName,
        memberEmail: type === 'request' ? '' : record.recipientEmail,
        memberRole: type === 'request' ? 'member' : record.memberRole,
        status: 'active', joinedAt: timestamp(), source: type, sourceId: record.id,
      };
      data.memberships = data.memberships.filter((item) => identityKey(item) !== identityKey(membership));
      data.memberships.push(membership);
    }
    record.status = 'accepted'; record.respondedAt = timestamp();
    // Resolve only pending alternatives; earlier final decisions stay in history.
    for (const item of data.invitations) {
      if (sameProject(item, record.ownerId, record.projectId) && item.recipientId === memberId && item.status === 'pending' && !item.missionId) {
        item.status = 'resolved'; item.respondedAt = record.respondedAt;
      }
    }
    for (const item of data.requests) {
      if (sameProject(item, record.ownerId, record.projectId) && item.applicantId === memberId && item.status === 'pending'
        && !data.opportunities.find((opportunity) => opportunity.id === item.opportunityId)?.missionId) {
        item.status = 'resolved'; item.respondedAt = record.respondedAt;
      }
    }
    return membership;
  }

  function allocationDetails(data, item) {
    const mission = canonicalMission(foreignProject(item.ownerId, item.projectId), item.missionId);
    if (!mission) return {};
    const workflow = local.readJSON(roadmapWorkflowKey(item.ownerId, item.projectId));
    const prototype = local.readJSON(`labx:roadmap-prototype:v1:${encodeURIComponent(item.ownerId)}:${encodeURIComponent(item.projectId)}`);
    const saved = workflow?.submissionsByMilestone?.[item.missionId]?.rewardAllocation || prototype?.submissionsByMissionId?.[item.missionId]?.rewardAllocation || prototype?.founderWorkByMissionId?.[item.missionId]?.rewardAllocation;
    const split = saved?.rewardModel === 'equal-share' ? saved : buildMissionRewardSnapshot(data, item.ownerId, item.projectId, item.missionId, mission.labxPoints);
    const memberId = item.memberId || item.recipientId || item.applicantId;
    const promised = item.roleAllocationPercentage ?? item.poolAllocationPercentage;
    if (validPoolPercentage(promised)) return { ...split, allocationPercentage: promised, rewardPoints: Math.floor(mission.labxPoints * 50 * Math.round(promised * 100) / 10000) / 100 };
    if (!split.customAllocation || !memberId || !Object.hasOwn(split.contributorRewards, memberId)) return split;
    const percentage = split.contributorPercentages[memberId] || 0;
    const points = split.contributorRewards[memberId] || 0;
    return { ...split, allocationPercentage: percentage, contributorAllocationPercentage: percentage, rewardPoints: points, contributorRewardPoints: points };
  }

  function assertMissionInvitationAvailable(data, project, invitation) {
    if (!project.assessment_completed || !canonicalMission(project, invitation.missionId)) throw new Error('Complete the project assessment before inviting a mission member.');
    assertMissionOpen(project, invitation.missionId);
    if (data.assignments.some(item => sameProject(item, invitation.ownerId, invitation.projectId) && item.missionId === invitation.missionId && item.memberId === invitation.recipientId && sameRole(item.role, invitation.missionRole))) throw new Error('This member is already assigned to this mission and role.');
  }

  function saveInvitation(projectId, recipient, details, expectedUserId) {
    if (details?.missionId) details = { ...details, allocationPercentage: 0 };
    const user = actor(expectedUserId);
    const project = ownProject(user, projectId);
    if (details?.missionId && (!canonicalMission(project, details.missionId) || !validMissionTerms(details))) throw new Error('Choose a mission, role, and whole-number allocation from 0 to 100%.');
    const memberRole = details?.memberRole || 'member';
    if (!roles.has(memberRole)) throw new Error('Choose Co-founder or Member.');
    if (recipient.id === user.id) throw new Error('You already own this roadmap. You cannot invite yourself.');
    const data = read();
    if (details?.missionId) {
      if (details.poolAllocationPercentage !== undefined) {
        const remaining = 100 - reservedPoolPercentage(data, user.id, projectId, details.missionId);
        if (!validPoolPercentage(details.poolAllocationPercentage)) throw new Error('Enter a percentage from 0 to 100 with up to two decimal places.');
        if (Math.round(details.poolAllocationPercentage * 100) > Math.round(remaining * 100)) throw new Error(`Only ${remaining}% of the contributor pool remains.`);
      }
      assertMissionInvitationAvailable(data, project, { ...details, ownerId: user.id, projectId, recipientId: recipient.id });
      if (data.invitations.some(item => sameProject(item, user.id, projectId) && item.recipientId === recipient.id && item.status === 'pending' && item.missionId === details.missionId && sameRole(item.missionRole, details.missionRole))) throw new Error('This member already has a pending invitation for this mission and role.');
    } else if (memberFor(data, user.id, projectId, recipient.id) || data.invitations.some((item) => sameProject(item, user.id, projectId)
      && item.recipientId === recipient.id && item.status === 'pending' && !item.missionId)) {
      throw new Error('This member already has a pending invitation or belongs to this roadmap.');
    }
    const invitation = {
      id: createId(), ownerId: user.id, projectId, recipientId: recipient.id,
      recipientEmail: text(recipient.email), recipientName: recipient.full_name,
      ...(details?.missionId ? { missionId: details.missionId, missionRole: text(details.missionRole), allocationPercentage: details.allocationPercentage } : {}),
      ...(validPoolPercentage(details?.poolAllocationPercentage) ? { poolAllocationPercentage: details.poolAllocationPercentage } : {}),
      memberRole, message: text(details?.message), status: 'pending', createdAt: timestamp(), respondedAt: null,
    };
    data.invitations.push(invitation);
    actor(expectedUserId); ownProject(user, projectId);
    write(data);
    return clone(decorateInvitation(invitation));
  }

  function ensureContributorPlace(data, opportunity, memberId, role) {
    const assignments = data.assignments.filter(item => item.opportunityId === opportunity.id);
    if (data.assignments.some(item => sameProject(item, opportunity.ownerId, opportunity.projectId) && item.missionId === opportunity.missionId && item.memberId === memberId && sameRole(item.role, role))) throw new Error('This mission role is already assigned to you.');
    const members = new Set(assignments.map(item => item.memberId));
    if (!members.has(memberId) && members.size >= opportunity.contributorCapacity) throw new Error('All contributor places for this opportunity are filled.');
  }

  const api = {
    registerDemoProject(projectId, expectedUserId) {
      const user = actor(expectedUserId);
      const sample = ROADMAP_VISUAL_MY_DATA.find((item) => item.id === projectId);
      if (!sample) throw new Error('Choose an owned sample roadmap.');
      const project = { ...sample, owner_id: user.id, created_by: user.full_name, assessment_completed: true, assessment_result: { domain: sample.domain } };
      const previous = local.readJSON(DEMO_PROJECTS_KEY);
      const samples = Array.isArray(previous) ? previous.filter((item) => !(item.owner_id === user.id && item.id === projectId)) : [];
      local.writeJSONStrict(DEMO_PROJECTS_KEY, [...samples, project]);
      return clone(project);
    },
    getRemainingPool(projectId, missionId, expectedUserId, role = '') {
      const user = actor(expectedUserId);
      ownProject(user, projectId);
      const data = read();
      const previous = data.opportunities.find(item => sameProject(item, user.id, projectId) && item.missionId === missionId && item.roles?.some(value => sameRole(value, role)));
      return Math.max(0, 100 - reservedPoolPercentage(data, user.id, projectId, missionId, previous?.id));
    },
    setContributorAllocations(projectId, missionId, percentages, expectedUserId) {
      const user = actor(expectedUserId);
      const project = ownProject(user, projectId);
      assertMissionOpen(project, missionId);
      if (!canonicalMission(project, missionId)) throw new Error('Choose a mission from this roadmap.');
      const data = read();
      const members = new Set(data.assignments.filter(item => sameProject(item, user.id, projectId) && item.missionId === missionId).map(item => item.memberId));
      if (!isObject(percentages) || Object.keys(percentages).some(id => !members.has(id))) throw new Error('Only contributors assigned to this mission can receive an allocation.');
      const entries = Object.entries(percentages);
      if (entries.some(([, value]) => !Number.isFinite(value) || value < 0 || value > 100 || Math.abs(value * 100 - Math.round(value * 100)) > 0.000001)) throw new Error('Enter percentages from 0 to 100, with up to two decimal places.');
      if (entries.reduce((sum, [, value]) => sum + Math.round(value * 100), 0) > 10000) throw new Error('Contributor allocations cannot exceed 100% of the pool.');
      data.contributorAllocations = data.contributorAllocations.filter(item => !(sameProject(item, user.id, projectId) && item.missionId === missionId));
      data.contributorAllocations.push(...[...members].map(memberId => ({ ownerId: user.id, projectId, missionId, memberId, percentage: percentages[memberId] || 0 })));
      actor(expectedUserId); ownProject(user, projectId);
      write(data);
      return clone(allocationDetails(data, { ownerId: user.id, projectId, missionId }));
    },
    getMissionRewards(projectId, ownerId, missionId, expectedUserId) {
      actor(expectedUserId);
      const project = foreignProject(ownerId, projectId);
      if (!project) throw new Error('This roadmap is unavailable.');
      const data = read();
      const workflow = local.readJSON(roadmapWorkflowKey(ownerId, projectId));
      const prototype = local.readJSON(`labx:roadmap-prototype:v1:${encodeURIComponent(ownerId)}:${encodeURIComponent(projectId)}`);
      const submission = workflow?.submissionsByMilestone?.[missionId]?.status === 'approved' ? workflow.submissionsByMilestone[missionId] : workflow?.founderWorkByMissionId?.[missionId]?.submission;
      const mockWork = prototype?.founderWorkByMissionId?.[missionId] || prototype?.submissionsByMissionId?.[missionId];
      const completed = submission?.status === 'approved' || mockWork?.status === 'completed';
      const allocation = submission?.rewardAllocation || mockWork?.rewardAllocation || allocationDetails(data, { ownerId, projectId, missionId });
      return { ...allocation, founderAwardedPoints: completed ? allocation.founderRetainedPoints : 0, completed };
    },
    getAccess(projectId, ownerId, expectedUserId) {
      const user = actor(expectedUserId);
      const data = read();
      if (ownerId === user.id) return {
        project: clone(ownProject(user, projectId)), user: clone(user), role: 'owner', assignedMissionIds: [],
        missionAssignments: assignmentsFor(data, ownerId, projectId),
      };
      const member = memberFor(data, ownerId, projectId, user.id);
      const project = member ? foreignProject(ownerId, projectId) : null;
      if (!project) throw new Error('This joined roadmap is unavailable or you do not have access.');
      return {
        project, user: clone(user), role: 'member', memberRole: member.memberRole,
        assignedMissionIds: assignedFor(data, ownerId, projectId, user.id), missionAssignments: assignmentsFor(data, ownerId, projectId, user.id),
      };
    },

    listJoinedProjects(expectedUserId) {
      const user = actor(expectedUserId);
      const data = read();
      return data.memberships.filter((item) => item.memberId === user.id && item.status === 'active').flatMap((item) => {
        const project = foreignProject(item.ownerId, item.projectId);
        return project ? [{ ...project, memberRole: item.memberRole, assignedMissionIds: assignedFor(data, item.ownerId, item.projectId, user.id) }] : [];
      });
    },

    listLeftAssignments(expectedUserId) {
      const user = actor(expectedUserId);
      return clone(read().leftAssignments.filter(item => item.memberId === user.id));
    },

    listMyAssignments(expectedUserId) {
      const user = actor(expectedUserId);
      const data = read();
      return data.assignments.filter((item) => item.memberId === user.id).flatMap((assignment) => {
        const membership = memberFor(data, assignment.ownerId, assignment.projectId, user.id);
        const project = membership ? foreignProject(assignment.ownerId, assignment.projectId) : null;
        const mission = canonicalMission(project, assignment.missionId);
        if (!membership || !project || !mission) return [];
        const leaveRequest = data.leaveRequests.find((item) => item.assignmentId === assignment.id && item.status === 'pending');
        return [{
          ...assignment,
          opportunityId: opportunityForAssignment(data, assignment)?.id || assignment.opportunityId,
          ...allocationDetails(data, assignment),
          project,
          mission,
          memberRole: membership.memberRole,
          joinedAt: membership.joinedAt,
          expiresAt: null,
          leaveRequest: leaveRequest ? { ...leaveRequest } : null,
        }];
      }).sort((a, b) => Date.parse(b.assignedAt) - Date.parse(a.assignedAt));
    },

    listInvitations(expectedUserId) {
      const user = actor(expectedUserId);
      return read().invitations.filter((item) => item.recipientId === user.id).map(decorateInvitation).filter(Boolean)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    },

    getTeam(projectId, expectedUserId) {
      const user = actor(expectedUserId);
      ownProject(user, projectId);
      const data = read();
      return {
        members: data.memberships.filter((item) => sameProject(item, user.id, projectId) && item.status === 'active').map((item) => ({
          id: item.memberId, full_name: item.memberName, email: item.memberEmail,
          memberRole: item.memberRole, assignedMissionIds: assignedFor(data, user.id, projectId, item.memberId),
        })),
        invitations: data.invitations.filter((item) => sameProject(item, user.id, projectId)).map(decorateInvitation).filter(Boolean),
        joinRequests: data.requests.filter((item) => sameProject(item, user.id, projectId)).map((item) => decorateRequest(data, item)).filter(Boolean),
        leaveRequests: data.leaveRequests.filter((item) => sameProject(item, user.id, projectId)).map((item) => ({
          ...item,
          memberName: memberFor(data, item.ownerId, item.projectId, item.memberId)?.memberName || 'Team member',
          mission: canonicalMission(foreignProject(item.ownerId, item.projectId), item.missionId) || null,
        })),
        opportunities: data.opportunities.filter((item) => sameProject(item, user.id, projectId)),
      };
    },

    getTeamOverview(projectId, ownerId, expectedUserId) {
      const user = actor(expectedUserId);
      const data = read();
      const isOwner = ownerId === user.id;
      const membership = isOwner ? null : memberFor(data, ownerId, projectId, user.id);
      const project = isOwner ? ownProject(user, projectId) : membership ? foreignProject(ownerId, projectId) : null;
      if (!project) throw new Error('This joined roadmap is unavailable or you do not have access.');
      return {
        role: isOwner ? 'owner' : 'member', memberRole: isOwner ? 'owner' : membership.memberRole,
        owner: { id: ownerId, full_name: project.created_by },
        members: data.memberships.filter((item) => sameProject(item, ownerId, projectId) && item.status === 'active').map((item) => ({
          id: item.memberId, full_name: item.memberName, memberRole: item.memberRole,
          ...(isOwner || item.memberId === user.id ? { email: item.memberEmail } : {}),
          assignedMissionIds: assignedFor(data, ownerId, projectId, item.memberId),
        })),
      };
    },

    searchMember(projectId, memberIdInput, expectedUserId) {
      const user = actor(expectedUserId);
      ownProject(user, projectId);
      const memberId = text(memberIdInput);
      if (!memberId) throw new Error('Enter a Member ID.');
      const recipient = auth.findRegisteredMemberById(memberId, user.id);
      actor(expectedUserId); ownProject(user, projectId);
      return recipient ? clone(recipient) : null;
    },

    inviteMember(projectId, memberIdInput, details, expectedUserId) {
      const recipient = api.searchMember(projectId, memberIdInput, expectedUserId);
      if (!recipient) throw new Error('No registered member with this exact Member ID was found in this browser.');
      return saveInvitation(projectId, recipient, details, expectedUserId);
    },

    inviteMissionByEmail(projectId, emailInput, details, expectedUserId) {
      const user = actor(expectedUserId);
      ownProject(user, projectId);
      const email = text(emailInput).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid member email address.');
      details = { ...details, allocationPercentage: 0 };
      if (!validMissionTerms(details || {})) throw new Error('Choose a mission, role, and whole-number allocation from 0 to 100%.');
      const recipient = auth.findRegisteredFounderByEmail(email, user.id);
      if (!recipient) throw new Error('No registered member with this email was found. Ask them to register before sending an invitation.');
      return saveInvitation(projectId, recipient, { ...details, memberRole: 'member' }, expectedUserId);
    },

    inviteFounder(projectId, emailInput, memberRole, expectedUserId) {
      const user = actor(expectedUserId);
      ownProject(user, projectId);
      const email = text(emailInput).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid founder email address.');
      if (!roles.has(memberRole)) throw new Error('Choose Co-founder or Member.');
      const recipient = auth.findRegisteredFounderByEmail(email, user.id);
      if (!recipient) throw new Error('No registered Founder with this email was found on this browser.');
      return saveInvitation(projectId, recipient, { memberRole }, expectedUserId);
    },

    respondInvitation(id, response, expectedUserId) {
      const user = actor(expectedUserId);
      if (!['accepted', 'declined'].includes(response)) throw new Error('Choose Accept or Decline.');
      const data = read();
      const invitation = data.invitations.find((item) => item.id === id && item.recipientId === user.id);
      if (!invitation || !foreignProject(invitation.ownerId, invitation.projectId)) throw new Error('This invitation is no longer available.');
      if (invitation.status !== 'pending') {
        if (response === 'accepted' && ['accepted', 'resolved'].includes(invitation.status)
          && memberFor(data, invitation.ownerId, invitation.projectId, user.id)) return clone(decorateInvitation(invitation));
        throw new Error('This invitation is no longer available for a decision.');
      }
      if (response === 'accepted') {
        if (invitation.missionId) {
          assertMissionInvitationAvailable(data, foreignProject(invitation.ownerId, invitation.projectId), invitation);
        }
        joinTeam(data, invitation, 'invitation');
        if (invitation.missionId) data.assignments.push({
          id: createId(), ownerId: invitation.ownerId, projectId: invitation.projectId, memberId: invitation.recipientId,
          missionId: invitation.missionId, role: invitation.missionRole, allocationPercentage: invitation.allocationPercentage,
          invitationId: invitation.id, opportunityId: '', instructions: invitation.message, status: 'assigned', assignedAt: timestamp(),
        });
      }
      else { invitation.status = 'declined'; invitation.respondedAt = timestamp(); }
      actor(expectedUserId);
      write(data);
      return clone(decorateInvitation(invitation));
    },

    publishOpportunity(projectId, details, expectedUserId) {
      const user = actor(expectedUserId);
      const project = ownProject(user, projectId);
      if (details?.missionId) {
        const mission = canonicalMission(project, details.missionId);
        if (!mission) throw new Error('Choose a mission from this roadmap.');
        assertMissionOpen(project, mission.id);
        if (details.requireAllocation && (!validPoolPercentage(details.roleAllocationPercentage) || details.roleAllocationPercentage <= 0)) throw new Error('Allocate a percentage greater than 0 before publishing.');
        const offeredRoles = normalizeRoles(details.roles);
        if (offeredRoles.length !== 1 || offeredRoles.some((role) => role.length > 80)) {
          throw new Error('Choose exactly one available role, with at most 80 characters.');
        }
        const data = read();
        const previous = data.opportunities.find(item => sameProject(item, user.id, projectId) && item.missionId === mission.id && item.roles.some(role => sameRole(role, offeredRoles[0])));
        const allocation = allocationDetails(data, { ownerId: user.id, projectId, missionId: mission.id });
        if (details.roleAllocationPercentage !== undefined) {
          const remaining = 100 - reservedPoolPercentage(data, user.id, projectId, mission.id, previous?.id);
          if (!validPoolPercentage(details.roleAllocationPercentage)) throw new Error('Enter a percentage from 0 to 100 with up to two decimal places.');
          if (Math.round(details.roleAllocationPercentage * 100) > Math.round(remaining * 100)) throw new Error(`Only ${remaining}% of the contributor pool remains.`);
          allocation.roleAllocationPercentage = details.roleAllocationPercentage;
        } else if (validPoolPercentage(previous?.roleAllocationPercentage)) allocation.roleAllocationPercentage = previous.roleAllocationPercentage;
        // Per-member overrides belong to the earlier editor; role offers now define the shares.
        delete allocation.customAllocation; delete allocation.contributorPercentages; delete allocation.contributorRewards;
        allocation.rewardPoints = validPoolPercentage(allocation.roleAllocationPercentage) ? Math.floor(mission.labxPoints * 50 * Math.round(allocation.roleAllocationPercentage * 100) / 10000) / 100 : allocation.rewardPoints ?? 0;
        const contributorCapacity = previous?.contributorCapacity || details.contributorCapacity;
        if (contributorCapacity !== undefined && (!Number.isInteger(contributorCapacity) || contributorCapacity < 1 || contributorCapacity > 100)) throw new Error('Choose between 1 and 100 contributors.');
        if (previous?.contributorCapacity && details.contributorCapacity !== undefined && details.contributorCapacity !== previous.contributorCapacity && data.assignments.some(item => item.opportunityId === previous.id)) throw new Error('Keep the contributor capacity while contributors are assigned.');
        if (contributorCapacity > 1) allocation.contributorCapacity = contributorCapacity;
        // Publishing another role creates a separate offer; existing role histories stay intact.
        const opportunity = {
          id: previous?.id || createId(), ownerId: user.id, projectId, missionId: mission.id, missionName: mission.name,
          title: mission.name, description: text(details.description) || mission.description,
          roles: previous?.roles?.length > 1 ? previous.roles : offeredRoles, contribution: (previous?.roles?.length > 1 ? previous.roles : offeredRoles).join(', '),
          skills: text(details.skills) || text(details.requirements) || mission.expectedDeliverable,
          expectations: text(details.expectations) || mission.deploymentInstructions,
          ...allocation, clientToken: text(details.clientToken), status: 'published',
          createdAt: previous?.createdAt || timestamp(), updatedAt: timestamp(),
        };
        if (previous) data.opportunities = data.opportunities.map((item) => item.id === previous.id ? opportunity : item);
        else data.opportunities.push(opportunity);
        actor(expectedUserId); ownProject(user, projectId);
        write(data);
        return clone(opportunity);
      }
      const fields = {};
      for (const [key, label] of Object.entries({ title: 'opportunity title', description: 'description', contribution: 'role or contribution', skills: 'relevant skills or experience' })) {
        if (!text(details?.[key])) fields[key] = `Enter the ${label}.`;
      }
      if (Object.keys(fields).length) {
        const error = new Error('Complete the required collaboration post fields.'); error.fields = fields; throw error;
      }
      const data = read();
      const clientToken = text(details.clientToken);
      const previous = clientToken && data.opportunities.find((item) => sameProject(item, user.id, projectId) && item.clientToken === clientToken);
      if (previous) return clone(previous);
      const opportunity = {
        id: createId(), ownerId: user.id, projectId, title: text(details.title), description: text(details.description),
        contribution: text(details.contribution), skills: text(details.skills), expectations: text(details.expectations),
        clientToken, status: 'published', createdAt: timestamp(),
      };
      data.opportunities.push(opportunity);
      actor(expectedUserId); ownProject(user, projectId);
      write(data);
      return clone(opportunity);
    },

    listOpportunities(expectedUserId) {
      const user = actor(expectedUserId);
      const data = read();
      return data.opportunities.map((opportunity) => {
        const project = foreignProject(opportunity.ownerId, opportunity.projectId);
        if (!project) return null;
        const requests = data.requests.filter((item) => item.opportunityId === opportunity.id && item.applicantId === user.id);
        const ownRequest = requests.find((item) => item.status === 'pending') || requests.at(-1) || null;
        const mission = canonicalMission(project, opportunity.missionId) || null;
        const publishedRoles = opportunity.roles;
        const missionCompleted = isMissionCompleted(project, opportunity.missionId);
        const occupiedRoles = data.assignments.filter((item) => sameProject(item, opportunity.ownerId, opportunity.projectId)
          && item.missionId === opportunity.missionId).map((item) => item.role);
        const assigned = data.assignments.filter(item => item.opportunityId === opportunity.id);
        const filledPlaces = new Set(assigned.map(item => item.memberId)).size;
        const split = allocationDetails(data, { ...opportunity, memberId: user.id });
        const availableRoles = missionCompleted ? [] : opportunity.contributorCapacity
          ? filledPlaces < opportunity.contributorCapacity || assigned.some(item => item.memberId === user.id) ? publishedRoles : []
          : (publishedRoles || []).filter((role) => !occupiedRoles.some((occupied) => sameRole(role, occupied)));
        const relationship = opportunity.ownerId === user.id ? 'owner'
          : !mission && memberFor(data, opportunity.ownerId, opportunity.projectId, user.id) ? 'member'
            : opportunity.status !== 'published' || missionCompleted ? 'unavailable'
              : ownRequest?.status === 'pending' ? 'pending' : ownRequest?.status === 'declined' ? 'declined' : 'available';
        const decorateOwnRequest = (request) => ({ ...request, statusLabel: mission ? missionRequestLabel(request) : statusLabel(request, 'request') });
        return { ...opportunity, roles: publishedRoles, ...split, filledPlaces, mission, missionCompleted, missionPoints: opportunity.actualMissionPoints, availableRoles, occupiedRoles, project,
          founder: { id: opportunity.ownerId, full_name: project.created_by }, relationship,
          ownRequests: requests.map(decorateOwnRequest),
          ownRequest: ownRequest ? decorateOwnRequest(ownRequest) : null };
      }).filter(Boolean).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    },

    requestToJoin(opportunityId, details, expectedUserId) {
      const user = actor(expectedUserId);
      const data = read();
      const opportunity = data.opportunities.find((item) => item.id === opportunityId);
      if (!opportunity || opportunity.status !== 'published' || !foreignProject(opportunity.ownerId, opportunity.projectId)) throw new Error('This collaboration opportunity is no longer accepting requests.');
      if (opportunity.ownerId === user.id) throw new Error('You cannot request to join your own startup.');
      if (opportunity.missionId) assertMissionOpen(foreignProject(opportunity.ownerId, opportunity.projectId), opportunity.missionId);
      const requestedRole = opportunity.missionId
        ? opportunity.roles.find((role) => sameRole(role, details?.requestedRole)) : '';
      if (opportunity.missionId && !requestedRole) throw new Error('Choose one of the available roles for this mission.');
      if (!opportunity.missionId && memberFor(data, opportunity.ownerId, opportunity.projectId, user.id)) throw new Error('You are already a team member.');
      if (opportunity.contributorCapacity) ensureContributorPlace(data, opportunity, user.id, requestedRole);
      if (opportunity.missionId && !opportunity.contributorCapacity && data.assignments.some((item) => sameProject(item, opportunity.ownerId, opportunity.projectId)
        && item.missionId === opportunity.missionId && sameRole(item.role, requestedRole))) throw new Error('This mission role is already assigned. Choose another available role.');
      if (data.requests.some((item) => (opportunity.missionId ? sameProject(item, opportunity.ownerId, opportunity.projectId) && item.missionId === opportunity.missionId : item.opportunityId === opportunity.id) && item.applicantId === user.id && item.status === 'pending'
        && (!opportunity.missionId || sameRole(item.requestedRole, requestedRole)))) throw new Error('Your request is already pending founder review for this mission and role.');
      const message = text(details?.message) || (opportunity.missionId ? `Request to join as ${requestedRole}.` : '');
      if (!message) { const error = new Error('Explain your interest or intended contribution.'); error.fields = { message: error.message }; throw error; }
      const request = {
        id: createId(), ownerId: opportunity.ownerId, projectId: opportunity.projectId, opportunityId,
        missionId: opportunity.missionId || '', requestedRole,
        applicantId: user.id, applicantName: user.full_name, message, status: 'pending', createdAt: timestamp(), respondedAt: null,
      };
      data.requests.push(request);
      actor(expectedUserId);
      write(data);
      return clone(decorateRequest(data, request));
    },

    listJoinRequests(projectId, expectedUserId) {
      const user = actor(expectedUserId);
      ownProject(user, projectId);
      const data = read();
      return data.requests.filter((item) => sameProject(item, user.id, projectId)).map((item) => decorateRequest(data, item)).filter(Boolean);
    },

    listMyJoinRequests(expectedUserId) {
      const user = actor(expectedUserId);
      const data = read();
      return data.requests.filter((item) => item.applicantId === user.id).map((item) => decorateRequest(data, item)).filter(Boolean);
    },

    listReceivedJoinRequests(expectedUserId) {
      const user = actor(expectedUserId);
      const data = read();
      return data.requests.filter((item) => item.ownerId === user.id).map((item) => decorateRequest(data, item)).filter(Boolean)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    },

    respondJoinRequest(id, response, expectedUserId) {
      const user = actor(expectedUserId);
      if (!['approved', 'accepted', 'declined'].includes(response)) throw new Error('Choose Approve or Decline.');
      const data = read();
      const request = data.requests.find((item) => item.id === id && item.ownerId === user.id);
      if (!request) throw new Error('This join request is no longer available.');
      ownProject(user, request.projectId);
      const opportunity = data.opportunities.find((item) => item.id === request.opportunityId);
      const approving = response === 'accepted' || response === 'approved';
      if (request.status !== 'pending') {
        if (approving && ['approved', 'accepted', 'resolved'].includes(request.status)
          && memberFor(data, request.ownerId, request.projectId, request.applicantId)) return clone(decorateRequest(data, request));
        throw new Error('This join request already has a final decision.');
      }
      if (approving && opportunity?.missionId) {
        assertMissionOpen(ownProject(user, request.projectId), opportunity.missionId);
        if (opportunity.status !== 'published' || !opportunity.roles.some((role) => sameRole(role, request.requestedRole))) throw new Error('This mission role is no longer available.');
        if (opportunity.contributorCapacity) ensureContributorPlace(data, opportunity, request.applicantId, request.requestedRole);
        if (!opportunity.contributorCapacity && data.assignments.some((item) => sameProject(item, request.ownerId, request.projectId)
          && item.missionId === opportunity.missionId && sameRole(item.role, request.requestedRole))) throw new Error('This mission role is already assigned.');
        joinTeam(data, request, 'request');
        request.status = 'approved';
        data.assignments.push({ id: createId(), ownerId: request.ownerId, projectId: request.projectId,
          memberId: request.applicantId, missionId: opportunity.missionId, role: request.requestedRole,
          opportunityId: opportunity.id, instructions: opportunity.expectations, status: 'assigned', assignedAt: timestamp() });
      }
      else if (approving) joinTeam(data, request, 'request');
      else { request.status = 'declined'; request.respondedAt = timestamp(); }
      actor(expectedUserId); ownProject(user, request.projectId);
      write(data);
      return clone(decorateRequest(data, request));
    },

    listAssignments(projectId, ownerId, expectedUserId) {
      return api.getAccess(projectId, ownerId, expectedUserId).missionAssignments;
    },

    assignMission(projectId, memberId, missionId, expectedUserId, details = {}) {
      const user = actor(expectedUserId);
      const project = ownProject(user, projectId);
      if (!missionIds.has(missionId)) throw new Error('Choose a mission from this roadmap.');
      const role = text(details.role);
      if (role.length > 80) throw new Error('Keep the role to 80 characters or fewer.');
      if (missionId === firstMissionId && !role) throw new Error('The first mission must be completed by the owner.');
      const data = read();
      if (!memberFor(data, user.id, projectId, memberId)) throw new Error('Only an accepted member can receive a mission.');
      const published = opportunityForAssignment(data, { ownerId: user.id, projectId, missionId, role });
      const fixed = Boolean(published?.contributorCapacity);
      const existing = data.assignments.find((item) => sameProject(item, user.id, projectId) && item.missionId === missionId && sameRole(item.role, role) && (!fixed || item.memberId === memberId));
      if (fixed && !existing) ensureContributorPlace(data, published, memberId, role);
      const instructions = text(details.instructions);
      const opportunityId = opportunityForAssignment(data, { ownerId: user.id, projectId, missionId, role, opportunityId: existing?.opportunityId })?.id || '';
      if (isMissionCompleted(project, missionId)) {
        if (existing?.memberId === memberId && existing.instructions === instructions) return clone(existing);
        assertMissionOpen(project, missionId);
      }
      if (existing?.memberId === memberId && existing.instructions === instructions) {
        if (existing.opportunityId !== opportunityId) {
          existing.opportunityId = opportunityId;
          actor(expectedUserId); ownProject(user, projectId);
          write(data);
        }
        return clone(existing);
      }
      const assignment = { id: createId(), ownerId: user.id, projectId, memberId, missionId, role, opportunityId, instructions, status: 'assigned', assignedAt: timestamp() };
      if (existing) {
        for (const request of data.leaveRequests) {
          if (request.assignmentId === existing.id && request.status === 'pending') {
            request.status = 'resolved';
            request.respondedAt = timestamp();
          }
        }
      }
      data.assignments = data.assignments.filter((item) => !(sameProject(item, user.id, projectId) && item.missionId === missionId && sameRole(item.role, role) && (!fixed || item.memberId === memberId)));
      data.assignments.push(assignment);
      actor(expectedUserId); ownProject(user, projectId);
      write(data);
      return clone(assignment);
    },

    leaveAssignment(projectId, ownerId, missionId, expectedUserId, role) {
      const user = actor(expectedUserId);
      const data = read();
      const member = memberFor(data, ownerId, projectId, user.id);
      if (!member || !foreignProject(ownerId, projectId)) throw new Error('You no longer have access to this roadmap.');
      const assignment = data.assignments.find(item => sameProject(item, ownerId, projectId)
        && item.memberId === user.id && item.missionId === missionId && (role === undefined || sameRole(item.role, role)));
      if (!assignment) throw new Error('This mission is no longer assigned to you.');
      const project = foreignProject(ownerId, projectId);
      data.leftAssignments.push({ ...assignment, ...allocationDetails(data, assignment),
        project, mission: canonicalMission(project, missionId), joinedAt: member.joinedAt,
        expiresAt: null, status: 'left', workStatus: 'idle', leftAt: timestamp() });
      data.assignments = data.assignments.filter(item => item.id !== assignment.id);
      data.leaveRequests = data.leaveRequests.filter(item => item.assignmentId !== assignment.id);
      if (!data.assignments.some(item => sameProject(item, ownerId, projectId) && item.memberId === user.id)) member.status = 'removed';
      actor(expectedUserId);
      write(data);
      return clone(assignment);
    },

    requestAssignmentExit(projectId, ownerId, missionId, expectedUserId, role) {
      const user = actor(expectedUserId);
      const data = read();
      if (!memberFor(data, ownerId, projectId, user.id) || !foreignProject(ownerId, projectId)) {
        throw new Error('You no longer have access to this roadmap.');
      }
      const assignment = data.assignments.find((item) => sameProject(item, ownerId, projectId)
        && item.memberId === user.id && item.missionId === missionId && (role === undefined || sameRole(item.role, role)));
      if (!assignment) throw new Error('This mission is no longer assigned to you.');
      const existing = data.leaveRequests.find((item) => item.assignmentId === assignment.id && item.status === 'pending');
      if (existing) return clone(existing);
      const request = {
        id: createId(), ownerId, projectId, memberId: user.id, missionId,
        assignmentId: assignment.id, status: 'pending', createdAt: timestamp(), respondedAt: null,
      };
      data.leaveRequests.push(request);
      actor(expectedUserId);
      write(data);
      return clone(request);
    },

    respondAssignmentExit(requestId, response, expectedUserId) {
      const user = actor(expectedUserId);
      if (!['approved', 'declined'].includes(response)) throw new Error('Choose Approve or Decline.');
      const data = read();
      const request = data.leaveRequests.find((item) => item.id === requestId && item.ownerId === user.id);
      if (!request) throw new Error('This exit request is no longer available.');
      ownProject(user, request.projectId);
      if (request.status !== 'pending') throw new Error('This exit request already has a final decision.');
      if (response === 'approved') {
        const assignment = data.assignments.find((item) => item.id === request.assignmentId
          && sameProject(item, request.ownerId, request.projectId) && item.memberId === request.memberId);
        if (!assignment) throw new Error('The assigned mission changed before this request was reviewed.');
        data.assignments = data.assignments.filter((item) => item.id !== assignment.id);
      }
      request.status = response;
      request.respondedAt = timestamp();
      actor(expectedUserId);
      ownProject(user, request.projectId);
      write(data);
      return clone(request);
    },

    removeAssignment(projectId, memberId, missionId, expectedUserId, role) {
      const user = actor(expectedUserId);
      ownProject(user, projectId);
      const data = read();
      const assignment = data.assignments.find((item) => sameProject(item, user.id, projectId) && item.memberId === memberId && item.missionId === missionId && (role === undefined || sameRole(item.role, role)));
      if (assignment) {
        for (const request of data.leaveRequests) {
          if (request.assignmentId === assignment.id && request.status === 'pending') {
            request.status = 'resolved';
            request.respondedAt = timestamp();
          }
        }
      }
      data.assignments = data.assignments.filter((item) => !(sameProject(item, user.id, projectId) && item.memberId === memberId && item.missionId === missionId && (role === undefined || sameRole(item.role, role))));
      write(data);
    },
  };
  return api;
}

export const collaborationStore = createCollaborationStore();
