import test from 'node:test'
import assert from 'node:assert/strict'
import { createSafeStorage } from '../src/services/storage/local_storage.js'
import { createMockAuthStore } from '../src/features/authentication/services/mock_auth.js'
import { REVIEW_DEMO_ID, REVIEW_DEMO_CREDENTIALS } from '../src/features/authentication/services/review_demo_config.js'
import { REVIEW_SEED_KEY } from '../src/features/authentication/services/review_demo_seed.js'
import { REVIEW_DEMO_PROJECTS } from '../src/features/authentication/services/review_demo_catalog.js'
import { DOMAIN_OPTIONS } from '../src/features/assessment/services/mock_assessment.js'
import { createProjectStore, projectsKey } from '../src/features/projects/services/project_store.js'
import { createRoadmapSnapshot, roadmapWorkflowKey } from '../src/features/roadmap/services/roadmap_workflow.js'
import { createCollaborationStore, COLLABORATION_KEY } from '../src/features/roadmap/services/roadmap_collaboration.js'
import { createProfileStore } from '../src/features/profile/services/profile_store.js'
import { createPassportStore } from '../src/features/profile/services/passport_store.js'
import { createAchievementStore, getAchievementsSnapshot } from '../src/features/achievements/services/mock_achievements.js'
import { createEventStore, EVENT_STORAGE_KEY, getEventCatalogForUser } from '../src/features/events/services/mock_events.js'
import { getDashboardSnapshot } from '../src/features/dashboard/services/dashboard_snapshot.js'
import { getLeaderboardSnapshot, LEADERBOARD_DOMAINS } from '../src/features/leaderboard/services/mock_leaderboard.js'
import { normalizeState, sharpKey } from '../src/features/companion/services/sharp_preview.js'
import { createDailySideQuestStore } from '../src/features/dashboard/services/daily_side_quests.js'

const fixture = () => {
  const records = new Map()
  const storage = createSafeStorage({
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
    removeItem: key => records.delete(key),
  })
  const auth = createMockAuthStore({ localStorage: storage, sessionStorage: createSafeStorage(), now: () => Date.parse('2026-11-17T12:00:00Z') })
  return { storage, auth, login: () => auth.login(REVIEW_DEMO_CREDENTIALS.email, REVIEW_DEMO_CREDENTIALS.password) }
}

test('review login seeds usable projects, progress, profile, passport, chats, events and collaboration', async () => {
  const { storage, auth, login } = fixture()
  const { user } = await login()
  const projects = createProjectStore({ storage, auth })
  const list = projects.listProjects(user.id)
  assert.equal(list.length, 18)
  assert.equal(list.filter(item => item.assessment_completed).length, 17)
  assert.deepEqual(new Set(list.filter(item => item.assessment_completed).map(item => item.assessment_result.domain)), new Set(DOMAIN_OPTIONS))
  assert.equal(list.filter(item => !item.assessment_completed)[0].draft.step, 3)
  const counts = list.filter(item => item.assessment_completed).map(project => createRoadmapSnapshot(project, storage.readJSON(roadmapWorkflowKey(user.id, project.id))).completedCount)
  assert.deepEqual(counts.sort((a, b) => a - b), REVIEW_DEMO_PROJECTS.map(project => project.completedMissions).sort((a, b) => a - b))
  const profile = createProfileStore({ storage, auth })
  assert.equal(profile.read(user.id).startup.name, 'GreenLoop')
  const passport = createPassportStore({ storage, auth, projects }).read(user.id)
  assert.equal(passport.status, 'approved')
  assert.equal(passport.history.length, 4)
  assert.ok(passport.form.evidence[0].dataUrl.startsWith('data:application/pdf;base64,'))
  const events = createEventStore({ storage })
  assert.equal(Object.keys(events.read(user).savedEvents).length, 23)
  assert.equal(Object.keys(events.read(user).registrations).length, 10)
  assert.equal(Object.keys(events.read(user).outcomes).length, 3)
  assert.equal(normalizeState(storage.readJSON(sharpKey(user.id))).sessions.length, 23)
  assert.equal(new Set(normalizeState(storage.readJSON(sharpKey(user.id))).sessions.map(session => session.projectId)).size, 17)
  const daily = createDailySideQuestStore({ storage, now: () => Date.parse('2026-11-17T12:00:00Z') }).read(user)
  assert.equal(daily.completedCount, 2)
  assert.equal(daily.earnedCoins, 130)
  const collaboration = createCollaborationStore({ storage, auth, projects })
  assert.deepEqual(new Set(collaboration.listOpportunities(user.id).filter(item => item.ownerId === user.id).map(item => item.project.assessment_result.domain)), new Set(DOMAIN_OPTIONS))
  assert.equal(collaboration.listJoinedProjects(user.id).length, 1)
  const pending = collaboration.listInvitations(user.id).filter(item => item.status === 'pending')
  assert.equal(pending.length, 1)
  assert.equal(pending[0].allocationPercentage, 25)
  const sent = collaboration.listMyJoinRequests(user.id)
  assert.equal(sent.length, 6)
  const missions = sent.filter(item => item.missionId)
  assert.equal(missions.length, 5)
  assert.deepEqual(new Set(missions.map(item => item.status)), new Set(['approved', 'pending', 'declined']))
  assert.ok(missions.every(item => item.opportunity.roles.includes(item.requestedRole) && item.opportunity.allocationPercentage > 0))
  const accepted = missions.find(item => item.status === 'approved')
  assert.ok(collaboration.listAssignments(accepted.projectId, accepted.ownerId, user.id)
    .some(item => item.opportunityId === accepted.opportunityId && item.role === accepted.requestedRole))
  const achievementStore = createAchievementStore({ storage })
  const snapshot = getAchievementsSnapshot(user, achievementStore.read(user), { projectStore: projects, profileStore: profile, eventStore: events, collaborationStore: collaboration, achievementStore })
  assert.equal(snapshot.completedQuests, counts.reduce((total, count) => total + count, 0))
  assert.equal(snapshot.pointsBalance, 1800)
  assert.ok(snapshot.earnedBadgeCount >= 10)
})

test('review seed is account-scoped and does not recreate deleted data or overwrite edits on login', async () => {
  const { storage, auth, login } = fixture()
  storage.writeJSON('unrelated-data', { keep: true })
  storage.writeJSON(COLLABORATION_KEY, { version: 1, invitations: [{ id: 'unrelated-invitation' }] })
  await assert.rejects(auth.login(REVIEW_DEMO_CREDENTIALS.email, 'wrong-password'))
  assert.equal(storage.readJSON(REVIEW_SEED_KEY), null)
  await auth.login('founder@labx.demo', 'Demo1234!')
  assert.equal(storage.readJSON(REVIEW_SEED_KEY), null)
  auth.logout()
  await login()
  const data = storage.readJSON(projectsKey(REVIEW_DEMO_ID))
  data.projects.pop()
  data.projects[0].name = 'My review edit'
  storage.writeJSON(projectsKey(REVIEW_DEMO_ID), data)
  const seedDate = storage.readJSON(REVIEW_SEED_KEY).createdAt
  const collaborations = storage.readJSON(COLLABORATION_KEY)
  assert.equal(collaborations.version, 1)
  assert.ok(collaborations.invitations.some(item => item.id === 'unrelated-invitation'))
  auth.logout()
  await login()
  assert.equal(storage.readJSON(projectsKey(REVIEW_DEMO_ID)).projects.length, 17)
  assert.equal(storage.readJSON(projectsKey(REVIEW_DEMO_ID)).projects[0].name, 'My review edit')
  assert.equal(storage.readJSON(REVIEW_SEED_KEY).createdAt, seedDate)
  assert.deepEqual(storage.readJSON('unrelated-data'), { keep: true })
  assert.deepEqual(storage.readJSON(COLLABORATION_KEY), collaborations)
})

test('Browse Opportunities adds joinable mission roles on a version 3 upgrade and preserves requests on later logins', async () => {
  const { storage, auth, login } = fixture()
  const { user } = await login()
  const collaboration = createCollaborationStore({ storage, auth, projects: createProjectStore({ storage, auth }) })
  const listings = () => collaboration.listOpportunities(user.id).filter(item => item.status === 'published' && item.missionId)
  const fresh = listings()
  assert.equal(fresh.length, 12)
  const saved = storage.readJSON(COLLABORATION_KEY)
  saved.opportunities = saved.opportunities.filter(item => !item.missionId)
  saved.requests = saved.requests.filter(item => !item.missionId)
  saved.assignments = saved.assignments.filter(item => !item.opportunityId)
  storage.writeJSON(COLLABORATION_KEY, saved)
  storage.writeJSON(REVIEW_SEED_KEY, { ...storage.readJSON(REVIEW_SEED_KEY), version: 3 })
  auth.logout()
  await login()
  assert.deepEqual(listings().map(item => item.id).sort(), fresh.map(item => item.id).sort())
  const open = listings().filter(item => item.relationship === 'available' && !item.ownRequest)
  assert.equal(open.length, 4)
  assert.ok(open.every(item => item.mission?.name && item.availableRoles.length && item.allocationPercentage > 0))
  const offer = open[0]
  collaboration.requestToJoin(offer.id, { requestedRole: offer.roles[0] }, user.id)
  auth.logout()
  await login()
  assert.equal(listings().length, 12)
  assert.equal(listings().find(item => item.id === offer.id).ownRequest.status, 'pending')
})

test('upgrading Sent Requests preserves existing applications and skips deleted offers', async () => {
  const { storage, auth, login } = fixture()
  const { user } = await login()
  const saved = storage.readJSON(COLLABORATION_KEY)
  const sample = saved.requests.find(item => item.missionId && item.status === 'pending')
  const existing = { ...sample, id: 'my-earlier-request', message: 'My earlier application' }
  const deletedOffer = saved.requests.find(item => item.status === 'declined').opportunityId
  saved.requests = [...saved.requests.filter(item => !item.missionId), existing]
  saved.assignments = saved.assignments.filter(item => !item.opportunityId)
  saved.opportunities = saved.opportunities.filter(item => item.id !== deletedOffer)
  storage.writeJSON(COLLABORATION_KEY, saved)
  storage.writeJSON(REVIEW_SEED_KEY, { ...storage.readJSON(REVIEW_SEED_KEY), version: 4 })
  auth.logout()
  await login()
  const collaboration = createCollaborationStore({ storage, auth, projects: createProjectStore({ storage, auth }) })
  const sent = collaboration.listMyJoinRequests(user.id)
  assert.equal(sent.length, 5)
  assert.deepEqual(sent.filter(item => item.opportunityId === existing.opportunityId).map(item => item.message), [existing.message])
  assert.ok(sent.every(item => item.opportunityId !== deletedOffer))
  auth.logout()
  await login()
  assert.deepEqual(collaboration.listMyJoinRequests(user.id), sent)
})

test('an earlier review seed gains new domains once while preserving edits and deletions', async () => {
  const { storage, auth, login } = fixture()
  const { user } = await login()
  const data = storage.readJSON(projectsKey(user.id))
  data.projects = data.projects.filter(project => project.id === 'review-greenloop')
  data.projects[0].name = 'My edited pilot'
  storage.writeJSON(projectsKey(user.id), data)
  const workflow = storage.readJSON(roadmapWorkflowKey(user.id, 'review-greenloop'))
  storage.removeItem(roadmapWorkflowKey(user.id, 'review-carepath'))
  for (const project of REVIEW_DEMO_PROJECTS.slice(6)) storage.removeItem(roadmapWorkflowKey(user.id, project.id))
  const chat = storage.readJSON(sharpKey(user.id))
  chat.sessions = chat.sessions.slice(0, 1)
  chat.sessions[0].title = 'My edited chat'
  storage.writeJSON(sharpKey(user.id), chat)
  storage.writeJSON(`${EVENT_STORAGE_KEY}:${user.id}`, { registrations: {}, savedEvents: {}, outcomes: {}, reports: {} })
  storage.writeJSON(COLLABORATION_KEY, { version: 2, opportunities: [], invitations: [{ id: 'keep-me' }] })
  const createdAt = '2026-10-01T12:00:00Z'
  storage.writeJSON(REVIEW_SEED_KEY, { version: 1, userId: user.id, createdAt })
  auth.logout()
  await login()
  const upgraded = storage.readJSON(projectsKey(user.id))
  assert.equal(upgraded.projects.length, 12)
  assert.equal(upgraded.projects[0].name, 'My edited pilot')
  assert.equal(upgraded.projects.some(project => project.id === 'review-carepath'), false)
  assert.equal(storage.getItem(roadmapWorkflowKey(user.id, 'review-carepath')), null)
  assert.deepEqual(storage.readJSON(roadmapWorkflowKey(user.id, 'review-greenloop')), workflow)
  assert.equal(storage.readJSON(sharpKey(user.id)).sessions[0].title, 'My edited chat')
  assert.equal(storage.readJSON(sharpKey(user.id)).sessions.length, 12)
  assert.equal(storage.readJSON(`${EVENT_STORAGE_KEY}:${user.id}`).registrations['customer-workshop'], undefined)
  assert.deepEqual(storage.readJSON(COLLABORATION_KEY).invitations, [{ id: 'keep-me' }])
  assert.equal(storage.readJSON(REVIEW_SEED_KEY).version, 5)
  assert.equal(storage.readJSON(REVIEW_SEED_KEY).createdAt, createdAt)
  auth.logout()
  await login()
  assert.deepEqual(storage.readJSON(projectsKey(user.id)), upgraded)
})

test('review events provide three future listings in both tabs and use the same catalog as Events', async () => {
  const { storage, login } = fixture()
  const { user } = await login()
  const events = createEventStore({ storage })
  const registrations = events.read(user).registrations
  const catalog = getEventCatalogForUser(user)
  for (const date of ['2026-11-17T12:00:00Z', '2026-12-03T12:00:00Z']) {
    const now = Date.parse(date)
    const dashboard = getDashboardSnapshot({ user, registrations, now })
    for (const entries of [dashboard.upcomingEvents, dashboard.registeredEvents]) {
      assert.equal(entries.length, 3)
      assert.ok(entries.every(event => Date.parse(event.startsAt) > now && catalog.some(item => item.id === event.id)))
      assert.deepEqual(entries.map(event => event.startsAt), entries.map(event => event.startsAt).sort())
    }
    assert.ok(dashboard.registeredEvents.every(event => registrations[event.id]?.status === 'registered'))
  }
  assert.equal(getEventCatalogForUser({ id: 'new-founder', role: 'founder' }).some(event => event.id.startsWith('review-event-')), false)
  assert.equal(Object.keys(events.read({ id: 'new-founder', role: 'founder' }).registrations).length, 0)
  assert.equal(getDashboardSnapshot({ user, registrations, now: Date.parse('2028-01-01T00:00:00Z') }).upcomingEvents.length, 0)
})

test('every leaderboard domain has a populated demo podium for the review account', () => {
  const user = { id: REVIEW_DEMO_ID, role: 'founder', full_name: 'Review Founder' }
  for (const domain of LEADERBOARD_DOMAINS) {
    const board = getLeaderboardSnapshot({ user, scope: 'domain', domainId: domain.id })
    assert.ok(board.rankings.length >= 3, domain.name)
    assert.ok(board.rankings.every(founder => founder.domain === domain.name))
  }
})
