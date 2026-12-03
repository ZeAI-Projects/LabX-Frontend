import test from 'node:test'
import assert from 'node:assert/strict'
import { createSafeStorage } from '../src/services/storage/local_storage.js'
import { createMockAuthStore } from '../src/features/authentication/services/mock_auth.js'
import { REVIEW_DEMO_ID, REVIEW_DEMO_CREDENTIALS } from '../src/features/authentication/services/review_demo_config.js'
import { REVIEW_SEED_KEY } from '../src/features/authentication/services/review_demo_seed.js'
import { createProjectStore, projectsKey } from '../src/features/projects/services/project_store.js'
import { createRoadmapSnapshot, roadmapWorkflowKey } from '../src/features/roadmap/services/roadmap_workflow.js'
import { createCollaborationStore, COLLABORATION_KEY } from '../src/features/roadmap/services/roadmap_collaboration.js'
import { createProfileStore } from '../src/features/profile/services/profile_store.js'
import { createPassportStore } from '../src/features/profile/services/passport_store.js'
import { createAchievementStore, getAchievementsSnapshot } from '../src/features/achievements/services/mock_achievements.js'
import { createEventStore } from '../src/features/events/services/mock_events.js'
import { normalizeState, sharpKey } from '../src/features/companion/services/sharp_preview.js'
import { createDailySideQuestStore } from '../src/features/dashboard/services/daily_side_quests.js'

const fixture = () => {
  const storage = createSafeStorage()
  const auth = createMockAuthStore({ localStorage: storage, sessionStorage: createSafeStorage(), now: () => Date.parse('2026-11-17T12:00:00Z') })
  return { storage, auth, login: () => auth.login(REVIEW_DEMO_CREDENTIALS.email, REVIEW_DEMO_CREDENTIALS.password) }
}

test('review login seeds usable projects, progress, profile, passport, chats, events and collaboration', async () => {
  const { storage, auth, login } = fixture()
  const { user } = await login()
  const projects = createProjectStore({ storage, auth })
  const list = projects.listProjects(user.id)
  assert.equal(list.length, 7)
  assert.equal(list.filter(item => item.assessment_completed).length, 6)
  assert.equal(list.filter(item => !item.assessment_completed)[0].draft.step, 3)
  const counts = list.filter(item => item.assessment_completed).map(project => createRoadmapSnapshot(project, storage.readJSON(roadmapWorkflowKey(user.id, project.id))).completedCount)
  assert.deepEqual(counts.sort((a, b) => a - b), [0, 1, 3, 7, 18, 42])
  const profile = createProfileStore({ storage, auth })
  assert.equal(profile.read(user.id).startup.name, 'GreenLoop')
  const passport = createPassportStore({ storage, auth, projects }).read(user.id)
  assert.equal(passport.status, 'approved')
  assert.equal(passport.history.length, 4)
  assert.ok(passport.form.evidence[0].dataUrl.startsWith('data:application/pdf;base64,'))
  const events = createEventStore({ storage })
  assert.equal(Object.keys(events.read(user).savedEvents).length, 6)
  assert.equal(Object.keys(events.read(user).registrations).length, 4)
  assert.equal(Object.keys(events.read(user).outcomes).length, 3)
  assert.equal(normalizeState(storage.readJSON(sharpKey(user.id))).sessions.length, 12)
  const daily = createDailySideQuestStore({ storage, now: () => Date.parse('2026-11-17T12:00:00Z') }).read(user)
  assert.equal(daily.completedCount, 2)
  assert.equal(daily.earnedCoins, 130)
  const collaboration = createCollaborationStore({ storage, auth, projects })
  assert.equal(collaboration.listJoinedProjects(user.id).length, 1)
  assert.equal(collaboration.listInvitations(user.id).filter(item => item.status === 'pending').length, 1)
  assert.equal(collaboration.listMyJoinRequests(user.id).length, 1)
  const achievementStore = createAchievementStore({ storage })
  const snapshot = getAchievementsSnapshot(user, achievementStore.read(user), { projectStore: projects, profileStore: profile, eventStore: events, collaborationStore: collaboration, achievementStore })
  assert.equal(snapshot.completedQuests, 71)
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
  assert.equal(storage.readJSON(projectsKey(REVIEW_DEMO_ID)).projects.length, 6)
  assert.equal(storage.readJSON(projectsKey(REVIEW_DEMO_ID)).projects[0].name, 'My review edit')
  assert.equal(storage.readJSON(REVIEW_SEED_KEY).createdAt, seedDate)
  assert.deepEqual(storage.readJSON('unrelated-data'), { keep: true })
  assert.deepEqual(storage.readJSON(COLLABORATION_KEY), collaborations)
})
