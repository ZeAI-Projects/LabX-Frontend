import assert from 'node:assert/strict';
import test from 'node:test';
import { webcrypto } from 'node:crypto';
import { createCollaborationStore, COLLABORATION_KEY, getOpportunityBudget, getOpportunityAllocation } from '../src/features/roadmap/services/roadmap_collaboration.js';
import { createProjectStore, projectsKey } from '../src/features/projects/services/project_store.js';
import { createMockAuthStore } from '../src/features/authentication/services/mock_auth.js';
import { createSafeStorage } from '../src/services/storage/local_storage.js';
import { createRoadmapStore } from '../src/features/roadmap/services/roadmap_workflow.js';
import { createRoadmapProgressionMockStore } from '../src/features/roadmap/services/roadmap_progression_mock.js';

const alice = { id: 'alice', full_name: 'Alice Founder', email: 'alice@example.com', role: 'founder' };
const bob = { id: 'bob', full_name: 'Bob Founder', email: 'bob@example.com', role: 'founder' };
const carol = { id: 'carol', full_name: 'Carol Founder', email: 'carol@example.com', role: 'founder' };
const mentor = { id: 'mentor', full_name: 'A Mentor', email: 'mentor@example.com', role: 'mentor' };
const answers = { q1: 1, q2: 2, q3: 1, q4: 1, q5: 1, q6: 1, q7: 1, q8: 1 };

function memory() {
  const values = new Map();
  return createSafeStorage({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  });
}

function fixture() {
  const storage = memory();
  let current = alice;
  let sequence = 0;
  let changes = 0;
  const auth = {
    getUser: () => current,
    findRegisteredFounderByEmail: (email) => [alice, bob, carol].find((user) => user.email === email) ?? null,
    findRegisteredMemberById: (memberId) => {
      const user = [alice, bob, carol].find((item) => item.id === memberId);
      return user ? { id: user.id, full_name: user.full_name, role: user.role } : null;
    },
  };
  const projects = createProjectStore({ storage, auth, createId: () => `project-${++sequence}` });
  const options = { storage, auth, projects, createId: () => `invitation-${++sequence}`, notify: () => { changes += 1; } };
  const store = createCollaborationStore(options);
  const project = projects.createProject('Shared venture', alice.id);
  projects.completeProject(project.id, answers, alice.id);
  return {
    storage, auth, projects, store, project,
    signIn: (user) => { current = user; },
    reload: () => createCollaborationStore(options),
    changes: () => changes,
    invite: (recipient = bob, role = 'member') => store.inviteFounder(project.id, recipient.email, role, alice.id),
  };
}

test('invitations require an existing own project and a different registered Founder', () => {
  const app = fixture();
  for (const email of ['', 'invalid', 'missing@example.com', mentor.email]) {
    assert.throws(() => app.store.inviteFounder(app.project.id, email, 'member', alice.id), /email|Founder/);
  }
  assert.throws(() => app.invite(alice), /already own/);
  assert.throws(() => app.store.inviteFounder(app.project.id, bob.email, 'admin', alice.id), /Co-founder or Member/);
  assert.throws(() => app.store.inviteFounder('missing', bob.email, 'member', alice.id), /no longer available/);
  const invitation = app.store.inviteFounder(app.project.id, ' BOB@EXAMPLE.COM ', 'co-founder', alice.id);
  assert.equal(invitation.recipientId, bob.id);
  assert.equal(invitation.memberRole, 'co-founder');
  assert.equal(invitation.status, 'pending');
  assert.throws(() => app.invite(bob), /pending invitation or belongs/);
  app.signIn(carol);
  assert.throws(() => app.store.inviteFounder(app.project.id, bob.email, 'member', carol.id), /no longer available/);
});

test('only the intended recipient can accept, pending and declined invitations grant no access', () => {
  const app = fixture();
  const invitation = app.invite();
  assert.throws(() => app.store.respondInvitation(invitation.id, 'accepted', alice.id), /no longer available/);
  app.signIn(carol);
  assert.deepEqual(app.store.listInvitations(carol.id), []);
  assert.throws(() => app.store.respondInvitation(invitation.id, 'accepted', carol.id), /no longer available/);
  app.signIn(bob);
  assert.equal(app.store.listInvitations(bob.id).length, 1);
  assert.deepEqual(app.store.listJoinedProjects(bob.id), []);
  assert.throws(() => app.store.getAccess(app.project.id, alice.id, bob.id), /do not have access/);
  app.store.respondInvitation(invitation.id, 'declined', bob.id);
  assert.throws(() => app.store.getAccess(app.project.id, alice.id, bob.id), /do not have access/);
  assert.throws(() => app.store.respondInvitation(invitation.id, 'accepted', bob.id), /no longer available/);
  app.signIn(alice);
  const retry = app.invite();
  assert.notEqual(retry.id, invitation.id);
  app.signIn(bob);
  app.store.respondInvitation(retry.id, 'accepted', bob.id);
  assert.equal(app.store.getAccess(app.project.id, alice.id, bob.id).role, 'member');
});

test('joined access persists and returns a deliberately limited project without answers or draft', () => {
  const app = fixture();
  const invitation = app.invite(bob, 'co-founder');
  app.signIn(bob);
  app.store.respondInvitation(invitation.id, 'accepted', bob.id);
  const access = app.reload().getAccess(app.project.id, alice.id, bob.id);
  assert.equal(access.role, 'member');
  assert.equal(access.memberRole, 'co-founder');
  assert.deepEqual(Object.keys(access.project).sort(), ['assessment_completed', 'assessment_result', 'created_by', 'id', 'name', 'owner_id']);
  assert.deepEqual(Object.keys(access.project.assessment_result), ['domain']);
  assert.equal(access.project.assessment_answers, undefined);
  assert.equal(access.project.draft, undefined);
  assert.deepEqual(app.projects.listProjects(bob.id), [], 'Joining does not copy a project into the owned collection');
  assert.equal(app.store.listJoinedProjects(bob.id)[0].owner_id, alice.id);
  access.project.name = 'Modified copy';
  assert.equal(app.store.getAccess(app.project.id, alice.id, bob.id).project.name, 'Shared venture');
  assert.throws(() => app.store.getTeam(app.project.id, bob.id), /no longer available/);
  assert.throws(() => app.projects.renameProject(app.project.id, 'Renamed', bob.id), /no longer available/);
  assert.throws(() => app.projects.saveDraft(app.project.id, {}, bob.id), /no longer available/);
  assert.throws(() => app.projects.deleteProject(app.project.id, bob.id), /no longer available/);
});

test('owners assign canonical future missions to accepted members and assignments stay recipient scoped', () => {
  const app = fixture();
  const invitationBob = app.invite(bob);
  const invitationCarol = app.invite(carol);
  assert.throws(() => app.store.assignMission(app.project.id, bob.id, 'grow-l5-m3', alice.id), /accepted member/);
  app.signIn(bob);
  app.store.respondInvitation(invitationBob.id, 'accepted', bob.id);
  app.signIn(carol);
  app.store.respondInvitation(invitationCarol.id, 'accepted', carol.id);
  app.signIn(alice);
  assert.throws(() => app.store.assignMission(app.project.id, bob.id, 'not-a-mission', alice.id), /Choose a mission/);
  assert.throws(() => app.store.assignMission(app.project.id, bob.id, 'discover-l1-m1', alice.id), /first mission/);
  app.store.assignMission(app.project.id, bob.id, 'grow-l5-m3', alice.id);
  app.store.assignMission(app.project.id, carol.id, 'discover-l1-m2', alice.id);
  assert.equal(app.store.getTeam(app.project.id, alice.id).members.length, 2);
  app.signIn(bob);
  assert.deepEqual(app.store.getAccess(app.project.id, alice.id, bob.id).assignedMissionIds, ['grow-l5-m3']);
  assert.throws(() => app.store.assignMission(app.project.id, bob.id, 'build-l1-m1', bob.id), /no longer available/);
  app.signIn(carol);
  assert.deepEqual(app.store.getAccess(app.project.id, alice.id, carol.id).assignedMissionIds, ['discover-l1-m2']);
  app.signIn(alice);
  app.store.assignMission(app.project.id, carol.id, 'grow-l5-m3', alice.id);
  app.signIn(bob);
  assert.deepEqual(app.store.getAccess(app.project.id, alice.id, bob.id).assignedMissionIds, []);
  app.signIn(alice);
  app.store.removeAssignment(app.project.id, carol.id, 'grow-l5-m3', alice.id);
  app.signIn(carol);
  assert.deepEqual(app.store.getAccess(app.project.id, alice.id, carol.id).assignedMissionIds, ['discover-l1-m2']);
});

test('members leave assignments immediately, with remaining roles and other members preserved', () => {
  const app = fixture();
  const inviteBob = app.invite(bob);
  const inviteCarol = app.invite(carol);
  app.signIn(bob); app.store.respondInvitation(inviteBob.id, 'accepted', bob.id);
  app.signIn(carol); app.store.respondInvitation(inviteCarol.id, 'accepted', carol.id);
  app.signIn(alice);
  app.store.assignMission(app.project.id, bob.id, 'discover-l1-m2', alice.id, { role: 'Researcher' });
  app.store.assignMission(app.project.id, bob.id, 'discover-l1-m2', alice.id, { role: 'Designer' });
  app.store.assignMission(app.project.id, carol.id, 'discover-l1-m3', alice.id, { role: 'Researcher' });
  app.signIn(bob);
  assert.throws(() => app.store.leaveAssignment(app.project.id, alice.id, 'discover-l1-m3', bob.id, 'Researcher'), /no longer assigned/);
  const write = app.storage.writeJSONStrict;
  app.storage.writeJSONStrict = () => { throw Error('Full'); };
  assert.throws(() => app.store.leaveAssignment(app.project.id, alice.id, 'discover-l1-m2', bob.id, 'Researcher'), /could not be saved/);
  app.storage.writeJSONStrict = write;
  assert.equal(app.reload().listMyAssignments(bob.id).length, 2, 'A failed save does not remove access');
  app.store.leaveAssignment(app.project.id, alice.id, 'discover-l1-m2', bob.id, 'Researcher');
  assert.deepEqual(app.reload().listMyAssignments(bob.id).map(item => item.role), ['Designer']);
  assert.equal(app.store.listJoinedProjects(bob.id).length, 1);
  app.store.leaveAssignment(app.project.id, alice.id, 'discover-l1-m2', bob.id, 'Designer');
  assert.deepEqual(app.reload().listMyAssignments(bob.id), []);
  assert.deepEqual(app.reload().listJoinedProjects(bob.id), []);
  const left = app.reload().listLeftAssignments(bob.id);
  assert.equal(left.length, 2, 'Both exited roles remain in history');
  assert.ok(left.every(item => item.status === 'left' && item.workStatus === 'idle'));
  assert.equal(left[0].project.name, app.project.name);
  assert.throws(() => app.store.getAccess(app.project.id, alice.id, bob.id), /no longer|access|joined/i);
  app.signIn(alice);
  assert.deepEqual(app.store.listLeftAssignments(alice.id), [], 'Exit history is scoped to the signed-in member');
  assert.equal(app.store.getTeam(app.project.id, alice.id).leaveRequests.length, 0);
  assert.equal(app.store.listAssignments(app.project.id, alice.id, alice.id)[0].memberId, carol.id);
});

test('legacy exit request decisions remain readable', () => {
  const app = fixture();
  const invitation = app.invite(bob);
  app.signIn(bob);
  app.store.respondInvitation(invitation.id, 'accepted', bob.id);
  app.signIn(alice);
  app.store.assignMission(app.project.id, bob.id, 'grow-l5-m3', alice.id);

  app.signIn(bob);
  const [assignment] = app.reload().listMyAssignments(bob.id);
  assert.equal(assignment.project.name, 'Shared venture');
  assert.equal(assignment.mission.name, 'Growth review');
  assert.ok(Number.isFinite(Date.parse(assignment.joinedAt)));
  assert.equal(assignment.expiresAt, null);
  assert.equal(assignment.leaveRequest, null);

  const request = app.store.requestAssignmentExit(app.project.id, alice.id, assignment.missionId, bob.id);
  assert.equal(request.status, 'pending');
  assert.equal(app.store.requestAssignmentExit(app.project.id, alice.id, assignment.missionId, bob.id).id, request.id, 'duplicate pending requests reuse the existing request');
  assert.equal(app.store.listMyAssignments(bob.id)[0].leaveRequest.id, request.id);
  assert.throws(() => app.store.respondAssignmentExit(request.id, 'approved', bob.id), /no longer available/);

  app.signIn(alice);
  assert.equal(app.store.getTeam(app.project.id, alice.id).leaveRequests[0].mission.name, 'Growth review');
  app.store.respondAssignmentExit(request.id, 'declined', alice.id);
  assert.equal(app.store.getTeam(app.project.id, alice.id).leaveRequests[0].status, 'declined');
  app.signIn(bob);
  assert.equal(app.store.listMyAssignments(bob.id).length, 1, 'declining does not remove the assignment');

  const secondRequest = app.store.requestAssignmentExit(app.project.id, alice.id, assignment.missionId, bob.id);
  app.signIn(alice);
  app.store.respondAssignmentExit(secondRequest.id, 'approved', alice.id);
  assert.equal(app.store.getTeam(app.project.id, alice.id).leaveRequests.find((item) => item.id === secondRequest.id).status, 'approved');
  app.signIn(bob);
  assert.deepEqual(app.store.listMyAssignments(bob.id), []);
  assert.equal(app.store.listJoinedProjects(bob.id).length, 1, 'leaving one mission does not remove the roadmap membership');
});

test('accepted members see owner, teammates, roles and assignments without gaining team management', () => {
  const app = fixture();
  const invitationBob = app.invite(bob, 'co-founder');
  const invitationCarol = app.invite(carol);
  app.signIn(bob);
  app.store.respondInvitation(invitationBob.id, 'accepted', bob.id);
  app.signIn(carol);
  app.store.respondInvitation(invitationCarol.id, 'accepted', carol.id);
  app.signIn(alice);
  app.store.assignMission(app.project.id, bob.id, 'discover-l1-m2', alice.id);
  app.store.assignMission(app.project.id, carol.id, 'grow-l5-m3', alice.id);
  const ownerTeam = app.store.getTeamOverview(app.project.id, alice.id, alice.id);
  assert.equal(ownerTeam.role, 'owner');
  assert.equal(ownerTeam.memberRole, 'owner');
  assert.equal(ownerTeam.members[1].email, carol.email);
  app.signIn(bob);
  const team = app.reload().getTeamOverview(app.project.id, alice.id, bob.id);
  assert.equal(team.role, 'member');
  assert.equal(team.memberRole, 'co-founder');
  assert.deepEqual(team.owner, { id: alice.id, full_name: alice.full_name });
  assert.deepEqual(team.members, [
    { id: bob.id, full_name: bob.full_name, memberRole: 'co-founder', email: bob.email, assignedMissionIds: ['discover-l1-m2'] },
    { id: carol.id, full_name: carol.full_name, memberRole: 'member', assignedMissionIds: ['grow-l5-m3'] },
  ]);
  assert.equal(team.invitations, undefined, 'Pending invitation details remain owner-only');
  assert.throws(() => app.store.getTeam(app.project.id, bob.id), /no longer available/);
  assert.throws(() => app.store.inviteFounder(app.project.id, carol.email, 'member', bob.id), /no longer available/);
  assert.throws(() => app.store.assignMission(app.project.id, bob.id, 'grow-l1-m1', bob.id), /no longer available/);
  assert.throws(() => app.store.removeAssignment(app.project.id, carol.id, 'grow-l5-m3', bob.id), /no longer available/);
  team.members[0].assignedMissionIds.push('grow-l1-m1');
  assert.deepEqual(app.store.getTeamOverview(app.project.id, alice.id, bob.id).members[0].assignedMissionIds, ['discover-l1-m2']);
});

test('team overview rejects pending, declined, unrelated, revoked and stale sessions', () => {
  const app = fixture();
  const invitation = app.invite();
  app.signIn(carol);
  assert.throws(() => app.store.getTeamOverview(app.project.id, alice.id, carol.id), /do not have access/);
  app.signIn(bob);
  assert.throws(() => app.store.getTeamOverview(app.project.id, alice.id, bob.id), /do not have access/);
  assert.throws(() => app.store.getTeamOverview(app.project.id, alice.id, alice.id), /account changed/);
  app.store.respondInvitation(invitation.id, 'declined', bob.id);
  assert.throws(() => app.store.getTeamOverview(app.project.id, alice.id, bob.id), /do not have access/);
  app.signIn(alice);
  const retry = app.invite();
  app.signIn(bob);
  app.store.respondInvitation(retry.id, 'accepted', bob.id);
  assert.equal(app.store.getTeamOverview(app.project.id, alice.id, bob.id).memberRole, 'member');
  const saved = app.storage.readJSON(COLLABORATION_KEY);
  saved.memberships.find((item) => item.memberId === bob.id).status = 'removed';
  app.storage.writeJSON(COLLABORATION_KEY, saved);
  assert.throws(() => app.store.getTeamOverview(app.project.id, alice.id, bob.id), /do not have access/);
});

test('member team overview disappears when the owner deletes the source project', () => {
  const app = fixture();
  const invitation = app.invite();
  app.signIn(bob);
  app.store.respondInvitation(invitation.id, 'accepted', bob.id);
  app.signIn(alice);
  app.projects.deleteProject(app.project.id, alice.id);
  app.signIn(bob);
  assert.throws(() => app.store.getTeamOverview(app.project.id, alice.id, bob.id), /unavailable/);
});

test('deleted owner projects disappear from invitations and joined access without stale copies', () => {
  const app = fixture();
  const invitation = app.invite();
  app.signIn(bob);
  app.store.respondInvitation(invitation.id, 'accepted', bob.id);
  app.signIn(alice);
  app.projects.deleteProject(app.project.id, alice.id);
  assert.throws(() => app.store.getAccess(app.project.id, alice.id, alice.id), /no longer available/);
  app.signIn(bob);
  assert.deepEqual(app.store.listJoinedProjects(bob.id), []);
  assert.deepEqual(app.store.listInvitations(bob.id), []);
  assert.throws(() => app.store.getAccess(app.project.id, alice.id, bob.id), /unavailable/);
});

test('pending invitation cannot be accepted after project deletion', () => {
  const app = fixture();
  const invitation = app.invite();
  app.projects.deleteProject(app.project.id, alice.id);
  app.signIn(bob);
  assert.throws(() => app.store.respondInvitation(invitation.id, 'accepted', bob.id), /no longer available/);
});

test('account changes and non-Founder sessions cannot reuse a previous screen', () => {
  const app = fixture();
  const invitation = app.invite();
  app.signIn(bob);
  for (const action of [
    () => app.store.getAccess(app.project.id, alice.id, alice.id),
    () => app.store.listJoinedProjects(alice.id),
    () => app.store.listInvitations(alice.id),
    () => app.store.inviteFounder(app.project.id, carol.email, 'member', alice.id),
    () => app.store.respondInvitation(invitation.id, 'accepted', alice.id),
    () => app.store.assignMission(app.project.id, bob.id, 'discover-l1-m2', alice.id),
  ]) assert.throws(action, /account changed/);
  app.signIn(mentor);
  assert.throws(() => app.store.listJoinedProjects(mentor.id), /Founder/);
  app.signIn(null);
  assert.throws(() => app.store.listInvitations(bob.id), /Founder/);
});

test('access rechecks membership and malformed records do not grant access', () => {
  const app = fixture();
  const invitation = app.invite();
  app.signIn(bob);
  app.store.respondInvitation(invitation.id, 'accepted', bob.id);
  const saved = app.storage.readJSON(COLLABORATION_KEY);
  saved.memberships[0].status = 'removed';
  app.storage.writeJSON(COLLABORATION_KEY, saved);
  assert.throws(() => app.store.getAccess(app.project.id, alice.id, bob.id), /do not have access/);
  for (const value of [null, [], { version: 3, invitations: saved.invitations }, { version: 1, invitations: [null, {}, { ...saved.invitations[0], recipientId: alice.id }] }]) {
    app.storage.writeJSON(COLLABORATION_KEY, value);
    assert.deepEqual(app.store.listJoinedProjects(bob.id), []);
  }
});

test('foreign raw storage must match owner identity and returns only the sanitized source', () => {
  const app = fixture();
  const invitation = app.invite();
  app.signIn(bob);
  app.store.respondInvitation(invitation.id, 'accepted', bob.id);
  const saved = app.storage.readJSON(projectsKey(alice.id));
  saved.projects[0].owner_id = carol.id;
  app.storage.writeJSON(projectsKey(alice.id), saved);
  assert.throws(() => app.store.getAccess(app.project.id, alice.id, bob.id), /unavailable/);
});

test('public founder lookup excludes pending and non-Founder accounts and never returns credential fields', async () => {
  const auth = createMockAuthStore({ localStorage: memory(), sessionStorage: memory(), crypto: webcrypto });
  const owner = (await auth.register(alice.email, 'Owner1234!', alice.full_name, { role: 'founder' })).user;
  const recipient = (await auth.register(bob.email, 'Member1234!', bob.full_name, { role: 'founder' })).user;
  await auth.register(mentor.email, 'Mentor1234!', mentor.full_name, { role: 'mentor' });
  await auth.login(alice.email, 'Owner1234!');
  await auth.requestRegistration(carol.email, 'Member1234!', carol.full_name, { role: 'founder' });
  const found = auth.findRegisteredFounderByEmail(' BOB@EXAMPLE.COM ', owner.id);
  assert.deepEqual(found, { id: recipient.id, email: bob.email, full_name: bob.full_name, role: 'founder' });
  assert.equal(auth.findRegisteredFounderByEmail(carol.email, owner.id), null);
  assert.equal(auth.findRegisteredFounderByEmail(mentor.email, owner.id), null);
  assert.throws(() => auth.findRegisteredFounderByEmail(bob.email, recipient.id), /account changed/);
});

const postDetails = {
  title: 'Help understand our users', description: 'Collaborate on customer research for this venture.',
  contribution: 'User research', skills: 'Interviewing and synthesis', expectations: 'Share weekly research notes.',
  clientToken: 'publish-attempt-1',
};
const publish = (app, details = postDetails) => app.store.publishOpportunity(app.project.id, details, alice.id);

test('published posts validate required fields, persist once, and expose only public project context', () => {
  const app = fixture();
  assert.throws(() => publish(app, {}), (error) => {
    assert.deepEqual(Object.keys(error.fields), ['title', 'description', 'contribution', 'skills']);
    return true;
  });
  assert.deepEqual(app.store.listOpportunities(alice.id), []);
  const post = publish(app);
  assert.equal(publish(app).id, post.id, 'Repeat publish token returns the original record');
  assert.equal(app.store.listOpportunities(alice.id).length, 1);
  assert.equal(app.store.listOpportunities(alice.id)[0].relationship, 'owner');
  assert.throws(() => app.store.requestToJoin(post.id, { message: 'My own project' }, alice.id), /own startup/);
  app.signIn(bob);
  const visible = app.reload().listOpportunities(bob.id)[0];
  assert.equal(visible.title, postDetails.title);
  assert.equal(visible.relationship, 'available');
  assert.equal(visible.ownRequest, null);
  assert.deepEqual(visible.founder, { id: alice.id, full_name: alice.full_name });
  assert.equal(visible.project.assessment_answers, undefined);
  assert.equal(visible.project.draft, undefined);
});

test('requests stay pending without membership, deduplicate, and protect other applicants', () => {
  const app = fixture();
  const post = publish(app);
  app.signIn(bob);
  assert.throws(() => app.store.requestToJoin(post.id, { message: ' ' }, bob.id), (error) => Boolean(error.fields.message));
  const request = app.store.requestToJoin(post.id, { message: 'I can conduct interviews.' }, bob.id);
  assert.equal(request.statusLabel, 'Pending Founder Review');
  assert.equal(app.store.listOpportunities(bob.id)[0].relationship, 'pending');
  assert.deepEqual(app.store.listJoinedProjects(bob.id), []);
  assert.throws(() => app.store.getAccess(app.project.id, alice.id, bob.id), /do not have access/);
  assert.throws(() => app.store.requestToJoin(post.id, { message: 'duplicate' }, bob.id), /already pending/);
  assert.throws(() => app.store.listJoinRequests(app.project.id, bob.id), /no longer available/);
  app.signIn(carol);
  const visible = app.store.listOpportunities(carol.id)[0];
  assert.equal(visible.ownRequest, null);
  assert.equal(JSON.stringify(visible).includes('I can conduct interviews'), false);
  assert.deepEqual(app.store.listMyJoinRequests(carol.id), []);
  assert.throws(() => app.store.respondJoinRequest(request.id, 'accepted', carol.id), /no longer available/);
  app.signIn(alice);
  assert.equal(app.store.listJoinRequests(app.project.id, alice.id)[0].applicantId, bob.id);
  assert.equal(app.store.getTeam(app.project.id, alice.id).members.length, 0);
});

test('public acceptance creates one persistent membership and shares the invitation assignment flow', () => {
  const app = fixture();
  const post = publish(app);
  app.signIn(bob);
  const request = app.store.requestToJoin(post.id, { message: 'I can help with research.' }, bob.id);
  app.signIn(alice);
  const result = app.store.respondJoinRequest(request.id, 'accepted', alice.id);
  assert.equal(result.statusLabel, 'Member Joins Startup Team');
  const notificationCount = app.changes();
  assert.equal(app.store.respondJoinRequest(request.id, 'accepted', alice.id).status, 'accepted');
  assert.equal(app.changes(), notificationCount, 'Repeat acceptance does not write or notify again');
  assert.equal(app.store.getTeam(app.project.id, alice.id).members.length, 1);
  const assigned = app.store.assignMission(app.project.id, bob.id, 'discover-l1-m2', alice.id, { instructions: 'Summarize interviews.' });
  assert.equal(assigned.status, 'assigned');
  assert.equal(app.store.assignMission(app.project.id, bob.id, 'discover-l1-m2', alice.id, { instructions: 'Summarize interviews.' }).id, assigned.id);
  assert.equal(app.store.listAssignments(app.project.id, alice.id, alice.id).length, 1);
  app.signIn(bob);
  assert.equal(app.reload().getAccess(app.project.id, alice.id, bob.id).missionAssignments[0].instructions, 'Summarize interviews.');
  assert.equal(app.store.listOpportunities(bob.id)[0].relationship, 'member');
  assert.throws(() => app.store.requestToJoin(post.id, { message: 'again' }, bob.id), /already a team member/);
  const saved = app.storage.readJSON(COLLABORATION_KEY);
  assert.equal(saved.memberships.length, 1);
  assert.equal(saved.memberships[0].source, 'request');
});

test('founder decline is a final request outcome without membership or assignment access', () => {
  const app = fixture();
  const post = publish(app);
  app.signIn(bob);
  const request = app.store.requestToJoin(post.id, { message: 'Please consider me.' }, bob.id);
  app.signIn(alice);
  assert.equal(app.store.respondJoinRequest(request.id, 'declined', alice.id).statusLabel, 'Declined by Founder');
  assert.throws(() => app.store.respondJoinRequest(request.id, 'accepted', alice.id), /final decision/);
  assert.throws(() => app.store.assignMission(app.project.id, bob.id, 'discover-l1-m2', alice.id), /accepted member/);
  app.signIn(bob);
  assert.equal(app.store.listMyJoinRequests(bob.id)[0].status, 'declined');
  assert.equal(app.store.listOpportunities(bob.id)[0].relationship, 'declined');
  assert.deepEqual(app.store.listJoinedProjects(bob.id), []);
});

test('direct member search matches a trimmed exact ID and invitations preserve messages and final decisions', () => {
  const app = fixture();
  assert.deepEqual(app.store.searchMember(app.project.id, ' bob ', alice.id), { id: bob.id, full_name: bob.full_name, role: 'founder' });
  for (const unknown of ['BOB', 'bo', bob.full_name, bob.email, 'unknown']) assert.equal(app.store.searchMember(app.project.id, unknown, alice.id), null);
  assert.throws(() => app.store.searchMember(app.project.id, ' ', alice.id), /Member ID/);
  assert.throws(() => app.store.inviteMember(app.project.id, alice.id, {}, alice.id), /cannot invite yourself/);
  assert.throws(() => app.store.inviteMember(app.project.id, 'unknown', {}, alice.id), /exact Member ID/);
  const invitation = app.store.inviteMember(app.project.id, ' bob ', { message: 'Join our research team.' }, alice.id);
  assert.equal(invitation.statusLabel, 'Pending Member Response');
  assert.equal(invitation.message, 'Join our research team.');
  assert.throws(() => app.store.inviteMember(app.project.id, bob.id, {}, alice.id), /pending invitation/);
  assert.equal(app.store.getTeam(app.project.id, alice.id).members.length, 0);
  app.signIn(bob);
  assert.deepEqual(app.store.listInvitations(bob.id)[0].inviter, { id: alice.id, full_name: alice.full_name });
  assert.equal(app.store.respondInvitation(invitation.id, 'declined', bob.id).statusLabel, 'Declined by Member');
  assert.deepEqual(app.store.listJoinedProjects(bob.id), []);
  assert.throws(() => app.store.respondInvitation(invitation.id, 'accepted', bob.id), /no longer available/);
});

test('both pending joining methods converge once and resolve all other pending paths', () => {
  for (const acceptedPath of ['request', 'invitation']) {
    const app = fixture();
    const first = publish(app);
    const second = publish(app, { ...postDetails, clientToken: 'second-post', title: 'Second opportunity' });
    const invitation = app.store.inviteMember(app.project.id, bob.id, {}, alice.id);
    app.signIn(bob);
    const request = app.store.requestToJoin(first.id, { message: 'Research contribution' }, bob.id);
    app.store.requestToJoin(second.id, { message: 'Other contribution' }, bob.id);
    if (acceptedPath === 'request') {
      app.signIn(alice);
      app.store.respondJoinRequest(request.id, 'accepted', alice.id);
      app.signIn(bob);
      assert.equal(app.store.listInvitations(bob.id)[0].status, 'resolved');
    } else {
      app.store.respondInvitation(invitation.id, 'accepted', bob.id);
      assert.equal(app.store.listMyJoinRequests(bob.id)[0].status, 'resolved');
    }
    assert.equal(app.store.respondInvitation(invitation.id, 'accepted', bob.id).statusLabel, 'Member Joins Startup Team');
    assert.equal(app.store.listJoinedProjects(bob.id).length, 1);
    assert.equal(app.store.listMyJoinRequests(bob.id)[1].status, 'resolved');
    app.signIn(alice);
    assert.equal(app.store.respondJoinRequest(request.id, 'accepted', alice.id).statusLabel, 'Member Joins Startup Team');
    assert.equal(app.store.getTeam(app.project.id, alice.id).members.length, 1);
    assert.equal(app.storage.readJSON(COLLABORATION_KEY).memberships.length, 1);
    assert.throws(() => app.store.inviteMember(app.project.id, bob.id, {}, alice.id), /belongs to this roadmap/);
  }
});

test('private incoming requests and assignments remain scoped to the owner, project and current account', () => {
  const app = fixture();
  const secondProject = app.projects.createProject('Separate venture', alice.id);
  const post = publish(app);
  app.signIn(bob);
  const request = app.store.requestToJoin(post.id, { message: 'Project-specific application' }, bob.id);
  assert.throws(() => app.store.listMyJoinRequests(alice.id), /account changed/);
  app.signIn(alice);
  assert.deepEqual(app.store.listJoinRequests(secondProject.id, alice.id), []);
  app.store.respondJoinRequest(request.id, 'accepted', alice.id);
  assert.throws(() => app.store.assignMission(secondProject.id, bob.id, 'discover-l1-m2', alice.id), /accepted member/);
  app.store.assignMission(app.project.id, bob.id, 'discover-l1-m2', alice.id);
  assert.deepEqual(app.store.listAssignments(secondProject.id, alice.id, alice.id), []);
  app.signIn(carol);
  assert.throws(() => app.store.listAssignments(app.project.id, alice.id, carol.id), /do not have access/);
  assert.throws(() => app.store.publishOpportunity(app.project.id, postDetails, carol.id), /no longer available/);
  app.signIn(bob);
  assert.throws(() => app.store.getAccess(secondProject.id, alice.id, bob.id), /do not have access/);
});

test('failed saves leave publication, pending requests and membership unchanged and allow retries', () => {
  const app = fixture();
  const originalWrite = app.storage.writeJSONStrict.bind(app.storage);
  const fail = () => { throw new Error('Storage quota exceeded'); };
  app.storage.writeJSONStrict = fail;
  assert.throws(() => publish(app), /could not be saved/);
  assert.deepEqual(app.store.listOpportunities(alice.id), []);
  app.storage.writeJSONStrict = originalWrite;
  const post = publish(app);
  app.signIn(bob);
  app.storage.writeJSONStrict = fail;
  assert.throws(() => app.store.requestToJoin(post.id, { message: 'Preserve my application' }, bob.id), /could not be saved/);
  assert.deepEqual(app.store.listMyJoinRequests(bob.id), []);
  app.storage.writeJSONStrict = originalWrite;
  const request = app.store.requestToJoin(post.id, { message: 'Preserve my application' }, bob.id);
  app.signIn(alice);
  app.storage.writeJSONStrict = fail;
  assert.throws(() => app.store.respondJoinRequest(request.id, 'accepted', alice.id), /could not be saved/);
  assert.equal(app.store.getTeam(app.project.id, alice.id).members.length, 0);
  assert.equal(app.store.listJoinRequests(app.project.id, alice.id)[0].status, 'pending');
  app.storage.writeJSONStrict = originalWrite;
  app.store.respondJoinRequest(request.id, 'accepted', alice.id);
  assert.equal(app.store.getTeam(app.project.id, alice.id).members.length, 1);
});

test('legacy accepted invitations migrate to distinct memberships while pending invitations do not', () => {
  const app = fixture();
  const accepted = app.invite(bob);
  const pending = app.invite(carol);
  app.storage.writeJSON(COLLABORATION_KEY, {
    version: 1, invitations: [{ ...accepted, status: 'accepted' }, pending],
    assignments: [{ ownerId: alice.id, projectId: app.project.id, memberId: bob.id, missionId: 'discover-l1-m2', assignedAt: accepted.createdAt }],
  });
  app.signIn(bob);
  assert.deepEqual(app.reload().getAccess(app.project.id, alice.id, bob.id).assignedMissionIds, ['discover-l1-m2']);
  app.signIn(carol);
  assert.deepEqual(app.store.listJoinedProjects(carol.id), []);
  app.signIn(alice);
  publish(app);
  const saved = app.storage.readJSON(COLLABORATION_KEY);
  assert.equal(saved.version, 2);
  assert.equal(saved.memberships.length, 1);
  assert.equal(saved.memberships[0].memberId, bob.id);
  assert.equal(saved.assignments.length, 1);
});

test('unpublished, closed and deleted opportunities never accept applications', () => {
  const app = fixture();
  const post = publish(app);
  const saved = app.storage.readJSON(COLLABORATION_KEY);
  saved.opportunities.push({ ...post, id: 'draft', status: 'draft' });
  saved.opportunities[0].status = 'closed';
  app.storage.writeJSON(COLLABORATION_KEY, saved);
  app.signIn(bob);
  assert.equal(app.store.listOpportunities(bob.id).length, 1);
  assert.equal(app.store.listOpportunities(bob.id)[0].relationship, 'unavailable');
  for (const id of [post.id, 'draft', 'unknown']) assert.throws(() => app.store.requestToJoin(id, { message: 'Try join' }, bob.id), /no longer accepting/);
  app.signIn(alice);
  app.projects.deleteProject(app.project.id, alice.id);
  app.signIn(bob);
  assert.deepEqual(app.store.listOpportunities(bob.id), []);
});

test('member ID auth lookup is exact, credential-free and excludes unregistered or non-Founder accounts', async () => {
  const auth = createMockAuthStore({ localStorage: memory(), sessionStorage: memory(), crypto: webcrypto });
  const owner = (await auth.register(alice.email, 'Owner1234!', alice.full_name, { role: 'founder' })).user;
  const recipient = (await auth.register(bob.email, 'Member1234!', bob.full_name, { role: 'founder' })).user;
  const nonFounder = (await auth.register(mentor.email, 'Mentor1234!', mentor.full_name, { role: 'mentor' })).user;
  await auth.login(alice.email, 'Owner1234!');
  await auth.requestRegistration(carol.email, 'Member1234!', carol.full_name, { role: 'founder' });
  const found = auth.findRegisteredMemberById(` ${recipient.id} `, owner.id);
  assert.equal(found.id, recipient.id);
  assert.equal(found.full_name, bob.full_name);
  assert.deepEqual(Object.keys(found).sort(), ['full_name', 'id', 'role', 'username']);
  assert.equal(found.email, undefined);
  assert.equal(auth.findRegisteredMemberById(recipient.id.slice(0, -1), owner.id), null);
  assert.equal(auth.findRegisteredMemberById(bob.email, owner.id), null);
  assert.equal(auth.findRegisteredMemberById(nonFounder.id, owner.id), null);
  assert.throws(() => auth.findRegisteredMemberById(recipient.id, recipient.id), /account changed/);
});

test('retired points offers are ignored while posts, requests and accepted memberships stay intact', () => {
  const app = fixture();
  const post = publish(app);
  const invitation = app.invite();
  app.signIn(bob);
  const request = app.store.requestToJoin(post.id, { message: 'I can help with the research.' }, bob.id);
  app.store.respondInvitation(invitation.id, 'accepted', bob.id);
  const saved = app.storage.readJSON(COLLABORATION_KEY);
  saved.opportunities[0].offeredPoints = 325;
  saved.invitations[0].offeredPoints = 450;
  app.storage.writeJSON(COLLABORATION_KEY, saved);

  assert.equal(app.reload().getAccess(app.project.id, alice.id, bob.id).role, 'member');
  const visiblePost = app.reload().listOpportunities(bob.id)[0];
  const visibleInvitation = app.reload().listInvitations(bob.id)[0];
  const visibleRequest = app.reload().listMyJoinRequests(bob.id)[0];
  assert.equal(visiblePost.id, post.id);
  assert.equal(visibleInvitation.id, invitation.id);
  assert.equal(visibleInvitation.status, 'accepted');
  assert.equal(visibleRequest.id, request.id);
  for (const record of [visiblePost, visibleInvitation, visibleRequest.opportunity]) assert.equal(Object.hasOwn(record, 'offeredPoints'), false);

  app.signIn(alice);
  app.store.assignMission(app.project.id, bob.id, 'discover-l1-m2', alice.id);
  const persisted = app.storage.readJSON(COLLABORATION_KEY);
  assert.equal(persisted.memberships.length, 1);
  assert.equal(persisted.requests.length, 1);
  assert.equal(persisted.assignments[0].memberId, bob.id);
  assert.equal(Object.hasOwn(persisted.opportunities[0], 'offeredPoints'), false);
  assert.equal(Object.hasOwn(persisted.invitations[0], 'offeredPoints'), false);
});

const publishMission = (app, details = {}) => publish(app, {
  missionId: 'discover-l1-m2', roles: ['Researcher'], rewardPoints: 25, ...details,
});

test('opportunity allocation treats half the actual mission points as the entire budget', () => {
  assert.equal(getOpportunityBudget(200), 100);
  assert.deepEqual(getOpportunityAllocation(200, 100), { actualMissionPoints: 200, opportunityBudget: 100, rewardPoints: 100, allocationPercentage: 100 });
  assert.equal(getOpportunityAllocation(200, 50).allocationPercentage, 50);
  assert.equal(getOpportunityAllocation(75, 37.5).allocationPercentage, 100);
  assert.equal(getOpportunityAllocation(0, 0).allocationPercentage, 0);
  for (const value of [-1, 100.01, NaN, Infinity, '50', undefined]) assert.throws(() => getOpportunityAllocation(200, value), /available opportunity budget/);
  assert.throws(() => getOpportunityBudget(-1), /Mission points/);
});

test('mission publication derives canonical points, validates roles, and updates one persisted opportunity', () => {
  const app = fixture();
  for (const details of [{ roles: [] }, { roles: ['Researcher', 'Designer'] }, { missionId: 'fake-mission' }]) {
    assert.throws(() => publishMission(app, details));
  }
  const first = publishMission(app, { actualMissionPoints: 10000, opportunityBudget: 5000, roles: [' Researcher ', 'researcher'] });
  assert.equal(first.actualMissionPoints, 100);
  assert.equal(first.contributorPoolPoints, 50);
  assert.equal(first.allocationPercentage, null);
  assert.deepEqual(first.roles, ['Researcher']);
  const updated = publishMission(app, { rewardPoints: 50 });
  assert.equal(updated.id, first.id);
  const opportunities = app.reload().listOpportunities(alice.id);
  assert.equal(opportunities.length, 1);
  assert.equal(opportunities[0].rewardPoints, 0);
  assert.equal(opportunities[0].allocationPercentage, null);
  assert.equal(opportunities[0].mission.name, 'User context');
  assert.deepEqual(opportunities[0].availableRoles, ['Researcher']);
});

test('mission approval atomically joins the roadmap and assigns the requested role while preserving other pending missions', () => {
  const app = fixture();
  const opportunity = publishMission(app);
  const other = publishMission(app, { missionId: 'discover-l1-m3' });
  app.signIn(bob);
  assert.throws(() => app.store.requestToJoin(opportunity.id, { requestedRole: 'Unknown' }, bob.id), /available roles/);
  const research = app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, bob.id);
  const secondMission = app.store.requestToJoin(other.id, { requestedRole: 'Researcher' }, bob.id);
  assert.throws(() => app.reload().requestToJoin(opportunity.id, { requestedRole: 'researcher' }, bob.id), /already pending/);
  assert.equal(app.store.listMyAssignments(bob.id).length, 0);
  assert.equal(app.store.listMyJoinRequests(bob.id).length, 2);
  assert.equal(app.store.listOpportunities(bob.id).find((item) => item.id === opportunity.id).ownRequests.length, 1);
  app.signIn(alice);
  assert.equal(app.store.listReceivedJoinRequests(alice.id).length, 2);
  assert.equal(app.store.respondJoinRequest(research.id, 'approved', alice.id).statusLabel, 'Approved');
  assert.equal(app.store.respondJoinRequest(research.id, 'accepted', alice.id).status, 'approved');
  app.signIn(bob);
  assert.equal(app.store.listJoinedProjects(bob.id).length, 1);
  const assignments = app.reload().listMyAssignments(bob.id);
  assert.equal(assignments.length, 1);
  assert.equal(assignments[0].role, 'Researcher');
  assert.equal(assignments[0].opportunityId, opportunity.id);
  assert.deepEqual(app.store.listMyJoinRequests(bob.id).filter((item) => item.status === 'pending').map((item) => item.id), [secondMission.id]);
  assert.deepEqual(app.store.listOpportunities(bob.id).find((item) => item.id === opportunity.id).availableRoles, []);
  assert.throws(() => app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, bob.id), /already assigned/);
  app.signIn(alice);
  publishMission(app, { rewardPoints: 40 });
  assert.equal(app.store.listAssignments(app.project.id, alice.id, alice.id)[0].rewardPoints, 50);
  app.store.respondJoinRequest(secondMission.id, 'accepted', alice.id);
  app.signIn(bob);
  assert.equal(app.store.listMyAssignments(bob.id).find((item) => item.opportunityId === opportunity.id).rewardPoints, 50);
  assert.equal(app.store.listJoinedProjects(bob.id).length, 1);
  assert.equal(app.store.listMyAssignments(bob.id).length, 2);
});

test('single-role mission assignees coexist across missions and approvals never overwrite a filled role', () => {
  const app = fixture();
  const opportunity = publishMission(app);
  const designOpportunity = publishMission(app, { missionId: 'discover-l1-m3', roles: ['Designer'] });
  app.signIn(bob);
  const bobResearch = app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, bob.id);
  app.signIn(carol);
  const carolResearch = app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, carol.id);
  const carolDesign = app.store.requestToJoin(designOpportunity.id, { requestedRole: 'Designer' }, carol.id);
  app.signIn(alice);
  app.store.respondJoinRequest(bobResearch.id, 'accepted', alice.id);
  assert.throws(() => app.store.respondJoinRequest(carolResearch.id, 'accepted', alice.id), /already assigned/);
  app.store.respondJoinRequest(carolResearch.id, 'declined', alice.id);
  app.store.respondJoinRequest(carolDesign.id, 'accepted', alice.id);
  assert.deepEqual(app.reload().listAssignments(app.project.id, alice.id, alice.id).map((item) => [item.memberId, item.role]), [[bob.id, 'Researcher'], [carol.id, 'Designer']]);
  assert.deepEqual(app.store.listOpportunities(alice.id)[0].availableRoles, []);
  app.signIn(carol);
  assert.equal(app.store.listMyJoinRequests(carol.id).find((item) => item.id === carolResearch.id).statusLabel, 'Declined');
  assert.equal(app.store.listMyAssignments(carol.id)[0].role, 'Designer');
});

test('existing members can request another role and pending roles cannot silently disappear on republish', () => {
  const app = fixture();
  const invitation = app.invite();
  const opportunity = publishMission(app, { roles: ['Designer'] });
  app.signIn(bob);
  app.store.respondInvitation(invitation.id, 'accepted', bob.id);
  const request = app.store.requestToJoin(opportunity.id, { requestedRole: 'Designer' }, bob.id);
  app.signIn(alice);
  const research = publishMission(app, { roles: ['Researcher'] });
  assert.notEqual(research.id, opportunity.id);
  assert.deepEqual(app.store.listOpportunities(alice.id).flatMap(item => item.roles).sort(), ['Designer', 'Researcher']);
  app.store.respondJoinRequest(request.id, 'declined', alice.id);
  publishMission(app, { roles: ['Researcher'] });
  assert.equal(app.store.listOpportunities(alice.id)[0].roles.length, 1);
});

test('manual assignments, removals, and exit requests are scoped to their mission role', () => {
  const app = fixture();
  const invitation = app.invite();
  app.signIn(bob);
  app.store.respondInvitation(invitation.id, 'accepted', bob.id);
  app.signIn(alice);
  const research = app.store.assignMission(app.project.id, bob.id, 'discover-l1-m2', alice.id, { role: 'Researcher' });
  app.store.assignMission(app.project.id, bob.id, 'discover-l1-m2', alice.id, { role: 'Designer' });
  app.signIn(bob);
  assert.equal(app.reload().listMyAssignments(bob.id).length, 2);
  assert.deepEqual(app.store.getAccess(app.project.id, alice.id, bob.id).assignedMissionIds, ['discover-l1-m2']);
  const exit = app.store.requestAssignmentExit(app.project.id, alice.id, 'discover-l1-m2', bob.id, 'Researcher');
  assert.equal(exit.assignmentId, research.id);
  app.signIn(alice);
  app.store.respondAssignmentExit(exit.id, 'approved', alice.id);
  assert.equal(app.store.listAssignments(app.project.id, alice.id, alice.id)[0].role, 'Designer');
  app.store.removeAssignment(app.project.id, bob.id, 'discover-l1-m2', alice.id, 'Designer');
  assert.equal(app.store.listAssignments(app.project.id, alice.id, alice.id).length, 0);
});

test('first mission opportunities create durable role assignments and failed approval saves grant no membership', () => {
  const app = fixture();
  const opportunity = publishMission(app, { missionId: 'discover-l1-m1' });
  app.signIn(bob);
  const request = app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, bob.id);
  app.signIn(alice);
  const write = app.storage.writeJSONStrict;
  app.storage.writeJSONStrict = () => { throw new Error('Full'); };
  assert.throws(() => app.store.respondJoinRequest(request.id, 'approved', alice.id), /could not be saved/);
  app.storage.writeJSONStrict = write;
  app.signIn(bob);
  assert.equal(app.store.listMyAssignments(bob.id).length, 0);
  assert.equal(app.store.listJoinedProjects(bob.id).length, 0);
  app.signIn(alice);
  app.store.respondJoinRequest(request.id, 'approved', alice.id);
  app.signIn(bob);
  assert.equal(app.reload().listMyAssignments(bob.id)[0].missionId, 'discover-l1-m1');
});

test('canonical owned sample projects publish through the same requests and assignments store', () => {
  const app = fixture();
  assert.throws(() => app.store.registerDemoProject('demo-roadmap-aurora-materials', alice.id), /owned sample/);
  assert.throws(() => app.store.registerDemoProject('arbitrary-project', alice.id), /owned sample/);
  app.store.registerDemoProject('demo-roadmap-happora', alice.id);
  const opportunity = app.store.publishOpportunity('demo-roadmap-happora', { missionId: 'discover-l1-m1', roles: ['Researcher'], rewardPoints: 50 }, alice.id);
  assert.equal(opportunity.missionName, 'Problem Identification');
  app.signIn(bob);
  const available = app.reload().listOpportunities(bob.id)[0];
  assert.equal(available.project.name, 'Happora');
  assert.equal(available.founder.full_name, alice.full_name);
  assert.equal(available.mission.name, 'Problem Identification');
  assert.equal(available.title, 'Problem Identification');
  const request = app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, bob.id);
  app.signIn(alice);
  assert.equal(app.store.listReceivedJoinRequests(alice.id)[0].mission.name, 'Problem Identification');
  app.store.respondJoinRequest(request.id, 'accepted', alice.id);
  app.signIn(bob);
  assert.equal(app.store.listMyAssignments(bob.id)[0].projectId, 'demo-roadmap-happora');
  assert.equal(app.store.listMyAssignments(bob.id)[0].mission.name, 'Problem Identification');
  const roadmap = createRoadmapStore({ storage: app.storage, auth: app.auth, getAccess: (...args) => app.store.getAccess(...args) })
    .read('demo-roadmap-happora', alice.id, bob.id);
  assert.equal(roadmap.stages[0].levels[0].milestones[0].name, 'Problem Identification');
  assert.equal(app.store.getAccess('demo-roadmap-happora', alice.id, bob.id).role, 'member');
});

test('manual assignments and reassignment receive equal points unaffected by stale manual percentage updates', () => {
  const app = fixture();
  const bobInvite = app.invite(bob);
  const carolInvite = app.invite(carol);
  app.signIn(bob);
  app.store.respondInvitation(bobInvite.id, 'accepted', bob.id);
  app.signIn(carol);
  app.store.respondInvitation(carolInvite.id, 'accepted', carol.id);
  app.signIn(alice);
  const olderAssignment = app.store.assignMission(app.project.id, bob.id, 'discover-l1-m2', alice.id, { role: 'Researcher' });
  const opportunity = publishMission(app);
  app.signIn(bob);
  const olderVisible = app.reload().listMyAssignments(bob.id)[0];
  assert.equal(olderVisible.opportunityId, opportunity.id, 'Assignments created before publication find their matching role');
  assert.equal(olderVisible.rewardPoints, 50);
  app.signIn(alice);
  const linked = app.store.assignMission(app.project.id, bob.id, 'discover-l1-m2', alice.id, { role: 'Researcher' });
  assert.equal(linked.id, olderAssignment.id, 'Linking a reward preserves existing work identity');
  assert.equal(linked.opportunityId, opportunity.id);
  const reassigned = app.store.assignMission(app.project.id, carol.id, 'discover-l1-m2', alice.id, { role: 'Researcher' });
  assert.equal(reassigned.opportunityId, opportunity.id);
  publishMission(app, { rewardPoints: 45 });
  assert.equal(app.reload().listAssignments(app.project.id, alice.id, alice.id)[0].rewardPoints, 50);
  app.signIn(carol);
  assert.equal(app.reload().listMyAssignments(carol.id)[0].rewardPoints, 50);
  app.signIn(bob);
  assert.equal(app.store.listMyAssignments(bob.id).length, 0);
});

test('fixed-capacity opportunities accept multiple contributors in one role and split the pool by actual joined count', () => {
  const app = fixture();
  const opportunity = publishMission(app, { roles: ['Researcher'], allocationPercentage: 40, contributorCapacity: 3 });
  assert.equal(opportunity.rewardPoints, 0);
  assert.equal(opportunity.contributorRewardPoints, 0);
  const people = [bob, carol, { id: 'dave', role: 'founder', full_name: 'Dave', email: 'dave@example.com' }];
  for (const person of people) {
    app.signIn(person);
    const request = app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, person.id);
    app.signIn(alice);
    app.store.respondJoinRequest(request.id, 'approved', alice.id);
  }
  const assignments = app.reload().listAssignments(app.project.id, alice.id, alice.id);
  assert.equal(assignments.length, 3);
  assert.equal(new Set(assignments.map(item => item.memberId)).size, 3);
  for (const assignment of assignments) assert.equal(assignment.rewardPoints, 16.66);
  app.signIn({ id: 'extra', role: 'founder', full_name: 'Extra' });
  assert.throws(() => app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, 'extra'), /filled/);
  app.signIn(alice);
  const visible = app.store.listOpportunities(alice.id).find(item => item.id === opportunity.id);
  assert.equal(visible.filledPlaces, 3);
  assert.equal(visible.founderRetainedPoints, 50.02, 'Rounding remainder belongs to the founder');
  assert.throws(() => publishMission(app, { roles: ['Researcher'], allocationPercentage: 40, contributorCapacity: 1 }), /capacity/);
});

test('mission email invitation persists its terms and acceptance creates one matching assignment', () => {
  const app = fixture();
  const invitation = app.store.inviteMissionByEmail(app.project.id, ' BOB@EXAMPLE.COM ', {
    missionId: 'discover-l1-m2', missionRole: 'Researcher', allocationPercentage: 23, message: 'Interview five users.',
  }, alice.id);
  assert.equal(invitation.notificationType, 'mission_invitation');
  assert.equal(invitation.mission.name, 'User context');
  assert.equal(invitation.missionName, invitation.mission.name);
  app.signIn(bob);
  const pending = app.reload().listInvitations(bob.id)[0];
  assert.equal(pending.missionRole, 'Researcher');
  assert.equal(pending.allocationPercentage, null);
  assert.equal(app.store.listMyAssignments(bob.id).length, 0);
  app.store.respondInvitation(invitation.id, 'accepted', bob.id);
  const [assignment] = app.reload().listMyAssignments(bob.id);
  assert.equal(assignment.missionId, invitation.missionId);
  assert.equal(assignment.role, 'Researcher');
  assert.equal(assignment.allocationPercentage, 100);
  assert.equal(assignment.rewardPoints, 50);
  assert.equal(assignment.invitationId, invitation.id);
  assert.equal(assignment.instructions, 'Interview five users.');
  app.store.respondInvitation(invitation.id, 'accepted', bob.id);
  assert.equal(app.reload().listMyAssignments(bob.id).length, 1, 'Repeated accept never duplicates work');
  assert.equal(app.store.listJoinedProjects(bob.id).length, 1);
});

test('mission invitations remain independent after team membership and preserve multiple contributors in a role', () => {
  const app = fixture();
  const details = { missionId: 'discover-l1-m2', missionRole: 'Researcher', allocationPercentage: 20 };
  const first = app.store.inviteMissionByEmail(app.project.id, bob.email, details, alice.id);
  const second = app.store.inviteMissionByEmail(app.project.id, bob.email, { ...details, missionId: 'discover-l1-m3' }, alice.id);
  const other = app.store.inviteMissionByEmail(app.project.id, carol.email, details, alice.id);
  app.signIn(bob);
  app.store.respondInvitation(first.id, 'accepted', bob.id);
  assert.equal(app.reload().listInvitations(bob.id).find(item => item.id === second.id).status, 'pending');
  app.store.respondInvitation(second.id, 'accepted', bob.id);
  app.signIn(carol);
  app.store.respondInvitation(other.id, 'accepted', carol.id);
  app.signIn(alice);
  assert.equal(app.reload().listAssignments(app.project.id, alice.id, alice.id).length, 3);
  const additionalRole = app.store.inviteMissionByEmail(app.project.id, bob.email, { ...details, missionRole: 'Designer' }, alice.id);
  assert.equal(additionalRole.status, 'pending', 'Existing members can receive another mission role');
});

test('mission invitations validate email, terms, ownership and duplicate assignment before writing', () => {
  const app = fixture();
  const terms = { missionId: 'discover-l1-m2', missionRole: 'Researcher', allocationPercentage: 20 };
  for (const email of ['', 'invalid', 'unknown@example.com', mentor.email]) assert.throws(() => app.store.inviteMissionByEmail(app.project.id, email, terms, alice.id), /email|registered/);
  for (const termsPatch of [{ missionId: 'missing' }, { missionRole: '' }, { missionRole: 'a'.repeat(81) }]) {
    assert.throws(() => app.store.inviteMissionByEmail(app.project.id, bob.email, { ...terms, ...termsPatch }, alice.id), /mission, role, and whole-number/);
  }
  assert.throws(() => app.store.inviteMissionByEmail(app.project.id, alice.email, terms, alice.id), /already own/);
  const invitation = app.store.inviteMissionByEmail(app.project.id, bob.email, terms, alice.id);
  assert.throws(() => app.store.inviteMissionByEmail(app.project.id, bob.email, terms, alice.id), /already has a pending invitation/);
  app.signIn(carol);
  assert.throws(() => app.store.respondInvitation(invitation.id, 'accepted', carol.id), /no longer available/);
  assert.throws(() => app.store.inviteMissionByEmail(app.project.id, bob.email, terms, carol.id), /no longer available/);
  app.signIn(bob);
  app.store.respondInvitation(invitation.id, 'accepted', bob.id);
  app.signIn(alice);
  assert.throws(() => app.store.inviteMissionByEmail(app.project.id, bob.email, terms, alice.id), /already assigned/);
});

test('pending invitations do not reserve or reduce the equal contributor pool', () => {
  const app = fixture();
  publishMission(app);
  const terms = { missionId: 'discover-l1-m2', missionRole: 'Designer' };
  const invitation = app.store.inviteMissionByEmail(app.project.id, bob.email, terms, alice.id);
  const other = app.store.inviteMissionByEmail(app.project.id, carol.email, terms, alice.id);
  assert.equal(app.store.getMissionRewards(app.project.id, alice.id, terms.missionId, alice.id).contributorCount, 0);
  app.signIn(bob);
  app.store.respondInvitation(invitation.id, 'declined', bob.id);
  app.signIn(carol);
  app.store.respondInvitation(other.id, 'accepted', carol.id);
  assert.equal(app.store.listMyAssignments(carol.id)[0].allocationPercentage, 100);
  assert.equal(app.store.listMyAssignments(carol.id)[0].rewardPoints, 50);
});


test('a direct invitation uses the equal share when a public offer exists', () => {
  const app = fixture();
  publishMission(app, { roles: ['Researcher'], allocationPercentage: 40, contributorCapacity: 3 });
  const invitation = app.store.inviteMissionByEmail(app.project.id, bob.email, { missionId: 'discover-l1-m2', missionRole: 'Researcher', allocationPercentage: 20 }, alice.id);
  app.signIn(bob);
  app.store.respondInvitation(invitation.id, 'accepted', bob.id);
  const assignment = app.reload().listMyAssignments(bob.id)[0];
  assert.equal(assignment.allocationPercentage, 100);
  assert.equal(assignment.rewardPoints, 50);
  assert.equal(assignment.opportunityId, '', 'Invitation provenance stays intact');
});

test('a member cannot replace a direct invitation allocation by joining its public role', () => {
  const app = fixture();
  const opportunity = publishMission(app, { roles: ['Researcher'], allocationPercentage: 40, contributorCapacity: 3 });
  const invitation = app.store.inviteMissionByEmail(app.project.id, bob.email, { missionId: 'discover-l1-m2', missionRole: 'Researcher', allocationPercentage: 20 }, alice.id);
  app.signIn(bob);
  app.store.respondInvitation(invitation.id, 'accepted', bob.id);
  assert.throws(() => app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, bob.id), /already assigned/);
  assert.equal(app.reload().listMyAssignments(bob.id)[0].allocationPercentage, 100);
});

test('completed mission invitations cannot be sent or accepted and rejection leaves the pending record intact', () => {
  const app = fixture();
  const terms = { missionId: 'discover-l1-m1', missionRole: 'Researcher', allocationPercentage: 20 };
  const invitation = app.store.inviteMissionByEmail(app.project.id, bob.email, terms, alice.id);
  assert.equal(invitation.missionCompleted, false);
  const roadmap = createRoadmapStore({ storage: app.storage, auth: app.auth, getAccess: (...args) => app.store.getAccess(...args) });
  roadmap.submitMission(app.project.id, alice.id, terms.missionId, { notes: '', submissionMode: 'manual' }, alice.id);
  assert.throws(() => app.store.inviteMissionByEmail(app.project.id, carol.email, terms, alice.id), /Completed missions/);
  app.signIn(bob);
  assert.throws(() => app.store.respondInvitation(invitation.id, 'accepted', bob.id), /Completed missions/);
  assert.equal(app.reload().listInvitations(bob.id)[0].status, 'pending');
  assert.equal(app.reload().listInvitations(bob.id)[0].missionCompleted, true);
  assert.equal(app.store.listMyAssignments(bob.id).length, 0);
  app.store.respondInvitation(invitation.id, 'declined', bob.id);
  assert.equal(app.reload().listInvitations(bob.id)[0].status, 'declined');
});

test('completed published missions keep request history but reject new publication, joining and assignment', () => {
  const app = fixture();
  const missionId = 'discover-l1-m1';
  const terms = { missionId, roles: ['Researcher'], allocationPercentage: 40, contributorCapacity: 3 };
  const opportunity = app.store.publishOpportunity(app.project.id, terms, alice.id);
  app.signIn(bob);
  const accepted = app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, bob.id);
  app.signIn(alice);
  app.store.respondJoinRequest(accepted.id, 'approved', alice.id);
  const [assignment] = app.store.listAssignments(app.project.id, alice.id, alice.id);
  app.signIn(carol);
  const pending = app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, carol.id);
  app.signIn(alice);
  const roadmap = createRoadmapStore({ storage: app.storage, auth: app.auth, getAccess: (...args) => app.store.getAccess(...args) });
  roadmap.submitMission(app.project.id, alice.id, missionId, { submissionMode: 'manual' }, alice.id);
  const before = app.storage.readJSON(COLLABORATION_KEY);
  assert.throws(() => app.store.publishOpportunity(app.project.id, terms, alice.id), /Completed missions/);
  assert.throws(() => app.store.respondJoinRequest(pending.id, 'approved', alice.id), /Completed missions/);
  assert.throws(() => app.store.assignMission(app.project.id, bob.id, missionId, alice.id, { role: 'Designer' }), /Completed missions/);
  assert.equal(app.store.assignMission(app.project.id, bob.id, missionId, alice.id, { role: assignment.role, instructions: assignment.instructions }).id, assignment.id);
  assert.deepEqual(app.storage.readJSON(COLLABORATION_KEY), before, 'Blocked actions leave assignments and pending requests intact');
  app.signIn(carol);
  const visible = app.reload().listOpportunities(carol.id).find(item => item.id === opportunity.id);
  assert.equal(visible.missionCompleted, true);
  assert.equal(visible.status, 'published', 'The opportunity remains readable in history');
  assert.equal(visible.relationship, 'unavailable');
  assert.deepEqual(visible.availableRoles, []);
  assert.throws(() => app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, carol.id), /Completed missions/);
  assert.equal(app.store.listMyJoinRequests(carol.id)[0].status, 'pending');
  assert.equal(app.store.listMyJoinRequests(carol.id)[0].opportunity.missionCompleted, true);
  app.signIn(bob);
  const ownWork = roadmap.saveMissionDraft(app.project.id, alice.id, missionId, { notes: 'My independent contribution', submissionMode: 'manual' }, bob.id, assignment.id);
  assert.equal(ownWork.missionWorkflowsById[missionId].draft.notes, 'My independent contribution', 'Existing members can continue their separate contribution');
  app.signIn(alice);
  assert.equal(app.store.respondJoinRequest(pending.id, 'declined', alice.id).status, 'declined', 'The founder can still resolve a stale pending request');
});

test('prototype completion also closes published opportunities and preserves their pending requests', () => {
  const app = fixture();
  const sample = app.store.registerDemoProject('demo-roadmap-happora', alice.id);
  const terms = { missionId: 'discover-l1-m1', roles: ['Researcher'], allocationPercentage: 40, contributorCapacity: 3 };
  const opportunity = app.store.publishOpportunity(sample.id, terms, alice.id);
  app.signIn(bob);
  const request = app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, bob.id);
  app.signIn(alice);
  createRoadmapProgressionMockStore(app.storage).completeMission(sample, alice.id, terms.missionId, { submissionMode: 'manual' });
  assert.throws(() => app.store.publishOpportunity(sample.id, terms, alice.id), /Completed missions/);
  assert.throws(() => app.store.respondJoinRequest(request.id, 'approved', alice.id), /Completed missions/);
  app.signIn(bob);
  assert.equal(app.reload().listOpportunities(bob.id)[0].missionCompleted, true);
  assert.equal(app.store.listMyJoinRequests(bob.id)[0].status, 'pending');
  assert.throws(() => app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, bob.id), /Completed missions/);
});

test('sample missions completed before the first saved prototype record are view-only', () => {
  const app = fixture();
  for (const sampleId of ['demo-roadmap-circuit-school', 'demo-roadmap-haven-home']) {
    app.store.registerDemoProject(sampleId, alice.id);
    assert.throws(() => app.store.publishOpportunity(sampleId, { missionId: 'discover-l1-m1', roles: ['Researcher'], allocationPercentage: 40, contributorCapacity: 3 }, alice.id), /Completed missions/);
    assert.throws(() => app.store.inviteMissionByEmail(sampleId, bob.email, { missionId: 'discover-l1-m1', missionRole: 'Researcher', allocationPercentage: 20 }, alice.id), /Completed missions/);
  }
});

test('legacy multi-role offers retain every role and its existing requests and assignments', () => {
  const app = fixture();
  const opportunity = publishMission(app, { allocationPercentage: 40, contributorCapacity: 3 });
  app.signIn(bob);
  const request = app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, bob.id);
  const legacy = app.storage.readJSON(COLLABORATION_KEY);
  legacy.opportunities[0].roles.push('Designer');
  legacy.requests[0].requestedRole = 'Designer';
  app.storage.writeJSONStrict(COLLABORATION_KEY, legacy);
  const visible = app.reload().listOpportunities(bob.id)[0];
  assert.deepEqual(visible.roles, ['Researcher', 'Designer']);
  assert.deepEqual(visible.availableRoles, ['Researcher', 'Designer']);
  assert.equal(visible.ownRequests[0].requestedRole, 'Designer');
  assert.deepEqual(app.storage.readJSON(COLLABORATION_KEY), legacy, 'Browsing preserves legacy history');
  app.signIn(carol);
  app.store.requestToJoin(opportunity.id, { requestedRole: 'Designer' }, carol.id);
  app.store.requestToJoin(opportunity.id, { requestedRole: 'Researcher' }, carol.id);
  app.signIn(alice);
  app.store.respondJoinRequest(request.id, 'accepted', alice.id);
  app.signIn(bob);
  assert.equal(app.reload().listMyAssignments(bob.id)[0].role, 'Designer');
  assert.deepEqual(app.store.listOpportunities(bob.id)[0].roles, ['Researcher', 'Designer']);
});

test('separate role publications preserve histories and share the mission allocation budget', () => {
  const app = fixture();
  const research = publishMission(app, { roles: ['Researcher'], allocationPercentage: 40, contributorCapacity: 3 });
  const design = publishMission(app, { roles: ['Designer'], allocationPercentage: 30, contributorCapacity: 3 });
  assert.notEqual(research.id, design.id);
  publishMission(app, { roles: ['Developer'] });
  const updated = publishMission(app, { roles: ['Researcher'], allocationPercentage: 50, contributorCapacity: 3 });
  assert.equal(updated.id, research.id);
  assert.equal(app.reload().listOpportunities(alice.id).length, 3);
  assert.equal(app.store.listOpportunities(alice.id).find(item => item.id === design.id).allocationPercentage, null);
});


test('equal sharing ignores old founder percentages and follows actual unique contributors', () => {
  const app = fixture();
  const developer = publishMission(app, { roles: ['Developer'], founderPercentage: 40, allocationPercentage: 50 });
  const researcher = publishMission(app, { roles: ['Researcher'] });
  assert.equal(developer.founderPercentage, 50);
  assert.equal(developer.contributorPoolPoints, 50);
  app.signIn(bob);
  const first = app.store.requestToJoin(developer.id, { requestedRole: 'Developer' }, bob.id);
  app.signIn(carol);
  const second = app.store.requestToJoin(researcher.id, { requestedRole: 'Researcher' }, carol.id);
  app.signIn(alice);
  app.store.respondJoinRequest(first.id, 'approved', alice.id);
  assert.equal(app.store.listAssignments(app.project.id, alice.id, alice.id)[0].rewardPoints, 50);
  app.store.respondJoinRequest(second.id, 'approved', alice.id);
  publishMission(app, { roles: ['Developer'], founderPercentage: 20, allocationPercentage: 90 });
  assert.ok(app.reload().listAssignments(app.project.id, alice.id, alice.id).every(item => item.rewardPoints === 25 && item.allocationPercentage === 50));
  const extra = app.store.inviteMissionByEmail(app.project.id, bob.email, { missionId: 'discover-l1-m2', missionRole: 'Designer' }, alice.id);
  app.signIn(bob);
  app.store.respondInvitation(extra.id, 'accepted', bob.id);
  assert.equal(app.store.listMyAssignments(bob.id)[0].contributorCount, 2, 'One person with two roles counts once');
  app.store.leaveAssignment(app.project.id, alice.id, 'discover-l1-m2', bob.id, 'Designer');
  assert.equal(app.store.listMyAssignments(bob.id)[0].rewardPoints, 25);
});


test('founder earns every mission point when completing with no joined contributors', () => {
  const app = fixture();
  publishMission(app, { missionId: 'discover-l1-m1' });
  app.store.inviteMissionByEmail(app.project.id, bob.email, { missionId: 'discover-l1-m1', missionRole: 'Researcher' }, alice.id);
  assert.equal(app.store.getMissionRewards(app.project.id, alice.id, 'discover-l1-m1', alice.id).founderAwardedPoints, 0);
  const roadmap = createRoadmapStore({ storage: app.storage, auth: app.auth, getAccess: (...args) => app.store.getAccess(...args) });
  const completed = roadmap.submitMission(app.project.id, alice.id, 'discover-l1-m1', { submissionMode: 'manual' }, alice.id);
  assert.equal(completed.founderWorkByMissionId['discover-l1-m1'].submission.labxPointsAwarded, 100);
  const reward = app.reload().getMissionRewards(app.project.id, alice.id, 'discover-l1-m1', alice.id);
  assert.equal(reward.founderAwardedPoints, 100);
  assert.equal(reward.contributorCount, 0);
  assert.equal(roadmap.read(app.project.id, alice.id, alice.id).submissionsByMilestone['discover-l1-m1'].labxPointsAwarded, 100);
});


test('completion persists equal rewards and leaving later cannot rewrite earned founder points', () => {
  const app = fixture();
  const one = app.store.inviteMissionByEmail(app.project.id, bob.email, {missionId:'discover-l1-m1',missionRole:'Researcher'},alice.id);
  const two = app.store.inviteMissionByEmail(app.project.id, carol.email, {missionId:'discover-l1-m1',missionRole:'Designer'},alice.id);
  app.signIn(bob); app.store.respondInvitation(one.id,'accepted',bob.id);
  app.signIn(carol); app.store.respondInvitation(two.id,'accepted',carol.id);
  app.signIn(alice);
  const roadmap = createRoadmapStore({storage:app.storage,auth:app.auth,getAccess:(...args)=>app.store.getAccess(...args)});
  roadmap.submitMission(app.project.id,alice.id,'discover-l1-m1',{submissionMode:'manual'},alice.id);
  const before = app.store.getMissionRewards(app.project.id,alice.id,'discover-l1-m1',alice.id);
  assert.equal(before.founderAwardedPoints,50);
  assert.deepEqual(before.contributorRewards,{bob:25,carol:25});
  app.signIn(bob); app.store.leaveAssignment(app.project.id,alice.id,'discover-l1-m1',bob.id,'Researcher');
  app.signIn(alice);
  assert.deepEqual(app.reload().getMissionRewards(app.project.id,alice.id,'discover-l1-m1',alice.id),before);
});


test('founder sets different contributor percentages within the fixed half pool', () => {
  const app = fixture();
  const details = {missionId:'discover-l1-m1',missionRole:'Researcher'};
  const first = app.store.inviteMissionByEmail(app.project.id,bob.email,details,alice.id);
  const second = app.store.inviteMissionByEmail(app.project.id,carol.email,details,alice.id);
  app.signIn(bob); app.store.respondInvitation(first.id,'accepted',bob.id);
  app.signIn(carol); app.store.respondInvitation(second.id,'accepted',carol.id);
  assert.throws(()=>app.store.setContributorAllocations(app.project.id,details.missionId,{bob:60,carol:40},carol.id),/no longer available/);
  app.signIn(alice);
  assert.throws(()=>app.store.setContributorAllocations(app.project.id,details.missionId,{bob:70,carol:40},alice.id),/exceed/);
  assert.throws(()=>app.store.setContributorAllocations(app.project.id,details.missionId,{stranger:20},alice.id),/assigned/);
  app.store.setContributorAllocations(app.project.id,details.missionId,{bob:60,carol:30},alice.id);
  const members=app.reload().listAssignments(app.project.id,alice.id,alice.id);
  assert.deepEqual(members.map(item=>[item.memberId,item.allocationPercentage,item.rewardPoints]),[['bob',60,30],['carol',30,15]]);
  assert.equal(app.store.getMissionRewards(app.project.id,alice.id,details.missionId,alice.id).founderRetainedPoints,55);
  const roadmap=createRoadmapStore({storage:app.storage,auth:app.auth,getAccess:(...args)=>app.store.getAccess(...args)});
  roadmap.submitMission(app.project.id,alice.id,details.missionId,{submissionMode:'manual'},alice.id);
  const earned=app.reload().getMissionRewards(app.project.id,alice.id,details.missionId,alice.id);
  assert.deepEqual(earned.contributorRewards,{bob:30,carol:15});
  assert.equal(earned.founderAwardedPoints,55);
});


test('published roles and direct invitations reserve percentages of one contributor pool', () => {
  const app=fixture();
  const publish=(role,percentage)=>publishMission(app,{roles:[role],roleAllocationPercentage:percentage});
  const developer=publish('Developer',47);
  assert.equal(app.store.getRemainingPool(app.project.id,'discover-l1-m2',alice.id),53);
  assert.equal(app.store.getRemainingPool(app.project.id,'discover-l1-m2',alice.id,'Developer'),100);
  publish('Researcher',30);
  const invite=app.store.inviteMissionByEmail(app.project.id,carol.email,{missionId:'discover-l1-m2',missionRole:'Designer',poolAllocationPercentage:20},alice.id);
  assert.equal(app.store.getRemainingPool(app.project.id,'discover-l1-m2',alice.id),3);
  assert.throws(()=>publish('Tester',4),/Only 3%/);
  assert.throws(()=>app.store.inviteMissionByEmail(app.project.id,bob.email,{missionId:'discover-l1-m2',missionRole:'Tester',poolAllocationPercentage:4},alice.id),/Only 3%/);
  assert.equal(app.reload().listOpportunities(alice.id).find(item=>item.id===developer.id).allocationPercentage,47);
  app.signIn(bob);
  const request=app.store.requestToJoin(developer.id,{requestedRole:'Developer'},bob.id);
  app.signIn(alice);app.store.respondJoinRequest(request.id,'approved',alice.id);
  app.signIn(bob);
  assert.equal(app.store.listMyAssignments(bob.id)[0].rewardPoints,23.5);
  app.signIn(carol);app.store.respondInvitation(invite.id,'accepted',carol.id);
  assert.equal(app.store.listMyAssignments(carol.id)[0].rewardPoints,10);
  assert.equal(app.store.listMyAssignments(carol.id)[0].allocationPercentage,20);
  app.signIn(alice);
  assert.equal(app.store.getRemainingPool(app.project.id,'discover-l1-m2',alice.id),3,'Accepted invitations are not counted twice');
  publish('Developer',40);
  assert.equal(app.store.getRemainingPool(app.project.id,'discover-l1-m2',alice.id),10);
});


test('publishing form requires a positive explicit percentage before saving',()=>{
  const app=fixture();
  for(const percentage of [undefined,0,-1,101,NaN]) assert.throws(()=>publishMission(app,{requireAllocation:true,roleAllocationPercentage:percentage}),/Allocate a percentage/);
  assert.equal(app.store.listOpportunities(alice.id).length,0);
  assert.equal(publishMission(app,{requireAllocation:true,roleAllocationPercentage:47}).roleAllocationPercentage,47);
});
