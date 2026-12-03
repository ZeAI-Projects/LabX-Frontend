import assert from 'node:assert/strict'
import test from 'node:test'
import { createSafeStorage } from '../src/services/storage/local_storage.js'
import { createNotificationStore, notificationsKey, READ_NOTIFICATION_TTL_MS } from '../src/features/notifications/services/notification_store.js'
import { createProjectStore, projectsKey } from '../src/features/projects/services/project_store.js'
import { createCollaborationStore } from '../src/features/roadmap/services/roadmap_collaboration.js'
import { createRoadmapStore } from '../src/features/roadmap/services/roadmap_workflow.js'
import { createEventStore, EVENT_STORAGE_KEY } from '../src/features/events/services/mock_events.js'
import { createAchievementStore, getAchievementsSnapshot } from '../src/features/achievements/services/mock_achievements.js'
import { NOTIFICATION_SAMPLES } from '../src/features/notifications/services/notification_samples.js'

const owner = { id: 'notification-owner', role: 'founder', full_name: 'Owner', email: 'owner@example.com' }
const member = { id: 'notification-member', role: 'founder', full_name: 'Member', email: 'member@example.com' }
const stranger = { id: 'notification-stranger', role: 'founder', full_name: 'Stranger' }
const answers = { q1: 1, q2: 2, q3: 1, q4: 1, q5: 1, q6: 1, q7: 1, q8: 1 }
const evidence = { notes: 'We interviewed founders, summarized recurring problems, and compared the research findings with available alternatives before deciding our next steps.', url: 'https://example.com/research', file: null }

function fixture() {
  const values = new Map()
  const storage = createSafeStorage({ getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) })
  let user = owner
  let clock = Date.parse('2026-10-14T12:00:00Z')
  let sequence = 0
  let changes = 0
  const now = () => clock
  const auth = { getUser: () => user, findRegisteredMemberById: (id) => [owner, member, stranger].find((item) => item.id === id) }
  const projects = createProjectStore({ storage, auth, now, createId: () => `project-${++sequence}` })
  const collaboration = createCollaborationStore({ storage, auth, projects, now, createId: () => `collaboration-${++sequence}`, notify: () => {} })
  const achievementStore = createAchievementStore({ storage })
  const roadmaps = createRoadmapStore({ storage, auth, now, getAccess: (...args) => collaboration.getAccess(...args), onApproved: (...args) => achievementStore.recordRoadmap(...args) })
  const events = createEventStore({ storage, now })
  const options = { storage, auth, projects, collaboration, roadmaps, events, now, passports: { read: () => ({ history: [] }) },
    achievements: (actor) => getAchievementsSnapshot(actor, achievementStore.read(actor), { projectStore: projects, collaborationStore: collaboration, eventStore: events, achievementStore }),
    notify: () => { changes += 1 } }
  const store = createNotificationStore(options)
  return { storage, values, projects, collaboration, roadmaps, events, store, options,
    read: () => store.getSnapshot({ user }),
    signIn: (next) => { user = next },
    tick: (milliseconds = 1000) => { clock += milliseconds },
    setTime: (value) => { clock = Date.parse(value) },
    changes: () => changes,
  }
}

test('empty accounts get a stable welcome; project notifications use saved data and read state survives reload', () => {
  const app = fixture()
  const initial = app.read()
  assert.equal(initial.items.length, 1)
  app.tick(100000)
  assert.deepEqual(app.read(), initial)
  const project = app.projects.createProject('Climate research', owner.id)
  const notification = app.read().items.find((item) => item.category === 'roadmap')
  assert.equal(notification.title, 'Your next step: Climate research')
  assert.equal(notification.createdAt, project.created_at)
  assert.equal(notification.href, `/roadmap/${project.id}/assessment`)
  app.store.markRead(owner, [notification.id])
  assert.equal(app.changes(), 1)
  const reloaded = createNotificationStore(app.options)
  assert.equal(reloaded.getSnapshot({ user: owner }).items.find((item) => item.id === notification.id).read, true)
  reloaded.markUnread(owner, [notification.id])
  assert.equal(app.read().items.find((item) => item.id === notification.id).read, false)
})

test('new activity remains unread and renaming does not reset dates or read state', () => {
  const app = fixture()
  const project = app.projects.createProject('Launch plan', owner.id)
  app.projects.completeProject(project.id, answers, owner.id)
  const initial = app.read()
  app.store.markRead(owner, initial.items.map((item) => item.id))
  app.tick(60000)
  app.projects.renameProject(project.id, 'Renamed launch', owner.id)
  const renamed = app.read()
  assert.equal(renamed.unreadCount, 0)
  for (const original of initial.items) assert.equal(renamed.items.find((item) => item.id === original.id).createdAt, original.createdAt)
  app.projects.createProject('A new idea', owner.id)
  const next = app.read()
  assert.ok(next.unreadCount > 0)
  assert.ok(next.items.find((item) => item.title === 'Your next step: A new idea' && !item.read))
})

test('accounts, roles and authoritative project deletion are isolated from stale inputs', () => {
  const app = fixture()
  const project = app.projects.createProject('Private idea', owner.id)
  app.store.markRead(owner, app.read().items.map((item) => item.id))
  app.signIn(member)
  assert.equal(app.read().items.length, 1)
  assert.equal(app.read().readCount, 0)
  assert.deepEqual(app.store.getSnapshot({ user: owner, projects: [project] }).items, [])
  assert.throws(() => app.store.markRead(owner, ['account:welcome']), /account changed/)
  app.signIn(owner)
  app.projects.deleteProject(project.id, owner.id)
  assert.ok(!app.store.getSnapshot({ user: owner, projects: [project] }).items.some((item) => item.category === 'roadmap'))
  app.signIn({ ...owner, role: 'mentor' })
  assert.ok(!app.read().items.some((item) => ['roadmap', 'collaboration', 'achievements'].includes(item.category)))
  app.signIn(null)
  assert.deepEqual(app.read(), { items: [], readCount: 0, unreadCount: 0 })
})

test('malformed notification and source storage is ignored without breaking the feed', () => {
  const app = fixture()
  app.storage.writeJSON(notificationsKey(owner.id), { version: 1, userId: stranger.id, firstSeenAt: 'bad-date', readIds: ['account:welcome'], dates: {} })
  app.storage.writeJSON(projectsKey(owner.id), { version: 1, legacy_completed_migrated: true, projects: [{ id: 'bad-project', owner_id: owner.id, name: 'Corrupt' }] })
  app.storage.writeJSON(`${EVENT_STORAGE_KEY}:${owner.id}`, { registrations: { 'customer-workshop': { status: 'registered', registeredAt: 'invalid' } } })
  assert.equal(app.read().items.length, 1)
  assert.equal(app.read().unreadCount, 1)
  app.storage.writeJSON(notificationsKey(owner.id), { version: 1, userId: owner.id, readIds: [null, 42, {}, 'account:welcome'], dates: { 'account:welcome': 'invalid' } })
  assert.equal(app.read().readCount, 1)
})

test('invitations, assignments and reviews expose only authorized metadata, without private evidence', () => {
  const app = fixture()
  const project = app.projects.createProject('Shared research', owner.id)
  app.projects.completeProject(project.id, answers, owner.id)
  app.roadmaps.submitMission(project.id, owner.id, 'discover-l1-m1', evidence, owner.id)
  const invitation = app.collaboration.inviteMember(project.id, member.id, { memberRole: 'member' }, owner.id)
  app.signIn(member)
  const invited = app.read().items.find((item) => item.title === 'You have a roadmap invitation')
  assert.equal(invited.priority, 'high')
  app.store.markRead(member, [invited.id])
  app.collaboration.respondInvitation(invitation.id, 'accepted', member.id)
  app.signIn(owner)
  assert.ok(app.read().items.some((item) => item.title === 'Invitation accepted'))
  app.collaboration.assignMission(project.id, member.id, 'discover-l1-m2', owner.id)
  app.collaboration.assignMission(project.id, member.id, 'discover-l2-m1', owner.id)
  app.signIn(member)
  const assigned = app.read().items.find((item) => item.title === 'A mission is assigned to you' && item.href.endsWith('discover-l1-m2'))
  assert.equal(assigned.priority, 'high')
  assert.equal(assigned.read, false)
  const locked = app.read().items.find((item) => item.title === 'A mission is assigned to you' && item.href.endsWith('discover-l2-m1'))
  assert.equal(locked.priority, 'normal')
  assert.match(locked.description, /prerequisites/)
  app.store.markRead(member, [assigned.id])
  assert.ok(!app.read().items.some((item) => item.title.startsWith('Mission complete:')))
  app.roadmaps.submitToFounder(project.id, owner.id, 'discover-l1-m2', evidence, member.id)
  const submitted = app.read().items.find((item) => item.id === assigned.id)
  assert.equal(submitted.priority, 'normal')
  assert.match(submitted.description, /awaiting founder review/)
  assert.equal(submitted.read, true)
  app.signIn(owner)
  const snapshot = app.read()
  assert.ok(snapshot.items.some((item) => item.title === 'A mission is ready for your review' && item.priority === 'high'))
  assert.ok(!JSON.stringify(snapshot).includes(evidence.notes))
  assert.ok(!JSON.stringify(snapshot).includes(evidence.url))
  assert.ok(snapshot.items.some((item) => item.title === 'Achievement unlocked: First Step'))
  const submission = app.roadmaps.read(project.id, owner.id, owner.id).missionWorkflowsById['discover-l1-m2'].versions.at(-1)
  const reviewed = { version: submission.version, submissionId: submission.id }
  app.roadmaps.reviewSubmission(project.id, owner.id, 'discover-l1-m2', { ...reviewed, decision: 'approved' }, owner.id)
  const uploading = app.roadmaps.beginApprovedUpload(project.id, owner.id, 'discover-l1-m2', reviewed, owner.id)
  const jobId = uploading.missionWorkflowsById['discover-l1-m2'].evaluationJobs.at(-1).id
  for (const action of ['queue', 'evaluate', 'complete_meets']) app.roadmaps.advanceEvaluation(project.id, owner.id, 'discover-l1-m2', { jobId, action }, owner.id)
  app.signIn(member)
  const completed = app.read().items.find((item) => item.id === assigned.id)
  assert.equal(completed.priority, 'normal')
  assert.match(completed.description, /is complete/)
  assert.equal(completed.read, true)
  assert.equal(completed.createdAt, assigned.createdAt)
  app.signIn(stranger)
  assert.ok(!app.read().items.some((item) => item.category === 'collaboration'))
})

test('event reminders appear only for opted-in registered events within the window, retaining stable IDs', () => {
  const app = fixture()
  app.events.register(owner, 'customer-workshop')
  let eventItems = app.read().items.filter((item) => item.category === 'events')
  assert.equal(eventItems.length, 1)
  assert.match(eventItems[0].href, /event=customer-workshop/)
  app.events.setReminder(owner, 'customer-workshop', true)
  assert.equal(app.read().items.filter((item) => item.category === 'events').length, 1)
  app.setTime('2026-10-17T12:00:00Z')
  eventItems = app.read().items.filter((item) => item.category === 'events')
  assert.equal(eventItems.length, 2)
  const reminder = eventItems.find((item) => item.priority === 'high')
  app.store.markRead(owner, [reminder.id])
  const readReminder = app.read().items.find((item) => item.id === reminder.id)
  app.tick(300000)
  assert.deepEqual(app.read().items.find((item) => item.id === reminder.id), readReminder)
  app.events.setReminder(owner, 'customer-workshop', false)
  assert.ok(!app.read().items.some((item) => item.id === reminder.id))
  app.events.setReminder(owner, 'customer-workshop', true)
  assert.equal(app.read().items.find((item) => item.id === reminder.id).read, true)
  app.setTime('2026-10-20T12:00:00Z')
  assert.ok(!app.read().items.some((item) => item.id === reminder.id))
})

test('storage fallback keeps local read controls usable and bulk changes leave source data intact', () => {
  const app = fixture()
  const project = app.projects.createProject('Keep this project', owner.id)
  const sourceBefore = app.storage.getItem(projectsKey(owner.id))
  const store = createNotificationStore({ ...app.options, storage: { getItem() { throw new Error('Unavailable') }, setItem() { throw new Error('Unavailable') }, removeItem() {} } })
  const snapshot = store.getSnapshot({ user: owner })
  store.markRead(owner, snapshot.items.map((item) => item.id))
  assert.equal(store.getSnapshot({ user: owner }).unreadCount, 0)
  assert.equal(app.storage.getItem(projectsKey(owner.id)), sourceBefore)
  assert.equal(app.projects.listProjects(owner.id)[0].id, project.id)
})

test('read notifications expire exactly three days after being read without expiring unread items', () => {
  const app = fixture()
  app.projects.createProject('An unread project', owner.id)
  const unread = app.read().items.find((item) => item.category === 'roadmap')
  assert.equal(unread.readAt, null)
  assert.equal(unread.expiresAt, null)
  app.store.markRead(owner, ['account:welcome'])
  const marked = app.read().items.find((item) => item.id === 'account:welcome')
  assert.equal(marked.readAt, '2026-10-14T12:00:00.000Z')
  assert.equal(marked.expiresAt, '2026-10-17T12:00:00.000Z')
  assert.equal(Date.parse(marked.expiresAt) - Date.parse(marked.readAt), READ_NOTIFICATION_TTL_MS)
  app.tick(READ_NOTIFICATION_TTL_MS - 1)
  assert.equal(app.read().readCount, 1)
  app.tick(1)
  const expired = app.read()
  assert.equal(expired.readCount, 0)
  assert.equal(expired.unreadCount, 1)
  assert.equal(expired.items[0].id, unread.id)
  assert.equal(expired.items[0].read, false)
})

test('read deadlines survive reload and repeated marking; long absences and stale actions cannot resurrect expiry', () => {
  const app = fixture()
  app.read()
  app.store.markRead(owner, ['account:welcome'])
  const original = app.read().items[0]
  app.tick(24 * 60 * 60 * 1000)
  const reloaded = createNotificationStore(app.options)
  reloaded.markRead(owner, [original.id])
  assert.deepEqual(reloaded.getSnapshot({ user: owner }).items[0], original)
  // No snapshots or timers run while this account is away.
  app.tick(90 * READ_NOTIFICATION_TTL_MS)
  reloaded.markUnread(owner, [original.id])
  reloaded.markRead(owner, [original.id])
  assert.deepEqual(reloaded.getSnapshot({ user: owner }), { items: [], unreadCount: 0, readCount: 0 })
  assert.ok(app.storage.readJSON(notificationsKey(owner.id)).expiredIds.includes(original.id))
  const laterReload = createNotificationStore(app.options)
  assert.equal(laterReload.getSnapshot({ user: owner }).items.length, 0)
  // Persisted tombstones also survive a clock moving backwards.
  app.setTime(original.readAt)
  assert.equal(laterReload.getSnapshot({ user: owner }).items.length, 0)
})

test('returning a nonexpired item to the inbox cancels expiry and a later read starts a new window', () => {
  const app = fixture()
  app.store.markRead(owner, ['account:welcome'])
  const firstExpiry = app.read().items[0].expiresAt
  app.tick(READ_NOTIFICATION_TTL_MS - 1000)
  app.store.markUnread(owner, ['account:welcome'])
  app.tick(READ_NOTIFICATION_TTL_MS)
  const returned = app.read().items[0]
  assert.equal(returned.read, false)
  assert.equal(returned.readAt, null)
  assert.equal(returned.expiresAt, null)
  app.store.markRead(owner, [returned.id])
  const reread = app.read().items[0]
  assert.ok(Date.parse(reread.expiresAt) > Date.parse(firstExpiry))
  app.tick(READ_NOTIFICATION_TTL_MS)
  assert.equal(app.read().items.length, 0)
})

test('legacy read IDs migrate once with a full retention window, preserving unread records and source dates', () => {
  const app = fixture()
  const project = app.projects.createProject('Preserved unread activity', owner.id)
  const key = notificationsKey(owner.id)
  app.storage.writeJSON(key, { version: 1, userId: owner.id, firstSeenAt: '2026-10-01T12:00:00.000Z', readIds: ['account:welcome'], dates: { 'account:welcome': '2026-10-01T12:00:00.000Z' } })
  const migrated = app.read().items.find((item) => item.id === 'account:welcome')
  assert.equal(migrated.read, true)
  assert.equal(migrated.readAt, '2026-10-14T12:00:00.000Z')
  assert.equal(migrated.createdAt, '2026-10-01T12:00:00.000Z')
  assert.equal(app.storage.readJSON(key).version, 2)
  app.tick(60000)
  const reloaded = createNotificationStore(app.options)
  assert.deepEqual(reloaded.getSnapshot({ user: owner }).items.find((item) => item.id === migrated.id), migrated)
  app.tick(READ_NOTIFICATION_TTL_MS - 60000)
  const remaining = reloaded.getSnapshot({ user: owner })
  assert.ok(!remaining.items.some((item) => item.id === migrated.id))
  assert.ok(remaining.items.some((item) => item.href.includes(project.id) && !item.read))
})

test('malformed read timestamps repair once and expiry remains isolated between accounts', () => {
  const app = fixture()
  const project = app.projects.createProject('Timestamp repair', owner.id)
  const projectId = JSON.stringify(['project', project.id])
  app.storage.writeJSON(notificationsKey(owner.id), {
    version: 2, userId: owner.id, firstSeenAt: '2026-10-01T12:00:00.000Z',
    readAtById: { 'account:welcome': 'invalid', [projectId]: '2099-01-01T00:00:00.000Z' },
    expiredIds: [null, 44, {}, 'previously-expired'], dates: {},
  })
  const repaired = app.read()
  assert.equal(repaired.readCount, 2)
  assert.ok(repaired.items.every((item) => item.readAt === '2026-10-14T12:00:00.000Z'))
  app.tick(60000)
  assert.deepEqual(app.read(), repaired)
  app.signIn(member)
  assert.equal(app.read().unreadCount, 1)
  app.store.markRead(member, ['account:welcome'])
  app.tick(READ_NOTIFICATION_TTL_MS - 60000)
  assert.equal(app.read().readCount, 1, 'The other account has its own later read deadline')
  app.signIn(owner)
  assert.equal(app.read().items.length, 0)
  app.projects.createProject('New activity after expiry', owner.id)
  assert.equal(app.read().unreadCount, 1)
})

test('sample notifications provide varied stable activity without changing real source records', () => {
  const app = fixture()
  const project = app.projects.createProject('Actual project', owner.id)
  const sourceBefore = new Map(app.values)
  const options = { ...app.options, sampleNotifications: NOTIFICATION_SAMPLES }
  const store = createNotificationStore(options)
  const first = store.getSnapshot({ user: owner })
  const samples = first.items.filter((item) => item.isSample)
  assert.equal(samples.length, 18)
  assert.equal(new Set(samples.map((item) => item.id)).size, 18)
  assert.deepEqual([...new Set(samples.map((item) => item.category))].sort(), ['account', 'achievements', 'collaboration', 'events', 'roadmap'])
  assert.ok(samples.some((item) => item.priority === 'high'))
  assert.ok(samples.some((item) => Date.parse(item.createdAt) < Date.parse('2026-10-07T12:00:00Z')))
  assert.ok(samples.some((item) => Date.parse(item.createdAt) > Date.parse('2026-10-14T11:50:00Z')))
  assert.equal(first.items.find((item) => item.href === `/roadmap/${project.id}/assessment`).isSample, false)
  assert.ok(samples.every((item) => item.id.startsWith('sample:v1:') && item.href.startsWith('/') && !item.read))
  app.tick(7 * 24 * 60 * 60 * 1000)
  assert.deepEqual(createNotificationStore(options).getSnapshot({ user: owner }).items.filter((item) => item.isSample), samples, 'Examples never drift forward on refresh')
  for (const [key, value] of sourceBefore) assert.equal(app.values.get(key), value, `Source ${key} is unchanged`)
  assert.ok([...app.values.keys()].every((key) => sourceBefore.has(key) || key === notificationsKey(owner.id)), 'Only notification state is added')
})

test('sample read state is private, role-aware, and cannot reappear after its three-day expiry', () => {
  const app = fixture()
  const options = { ...app.options, sampleNotifications: NOTIFICATION_SAMPLES }
  const store = createNotificationStore(options)
  const snapshot = store.getSnapshot({ user: owner })
  const sample = snapshot.items.find((item) => item.isSample)
  store.markRead(owner, [sample.id])
  const marked = store.getSnapshot({ user: owner }).items.find((item) => item.id === sample.id)
  assert.equal(Date.parse(marked.expiresAt) - Date.parse(marked.readAt), READ_NOTIFICATION_TTL_MS)
  app.signIn(member)
  assert.equal(store.getSnapshot({ user: member }).items.find((item) => item.id === sample.id).read, false)
  for (const role of ['mentor', 'investor']) {
    const user = { id: `sample-${role}`, role }
    app.signIn(user)
    const samples = store.getSnapshot({ user }).items.filter((item) => item.isSample)
    assert.equal(samples.length, 12)
    assert.ok(samples.every((item) => !['roadmap', 'collaboration'].includes(item.category)))
    assert.ok(samples.every((item) => !item.href.startsWith('/roadmap')))
  }
  app.signIn(owner)
  app.tick(READ_NOTIFICATION_TTL_MS)
  const reloaded = createNotificationStore(options)
  assert.equal(reloaded.getSnapshot({ user: owner }).items.filter((item) => item.isSample).length, 17)
  reloaded.markUnread(owner, [sample.id])
  assert.ok(!reloaded.getSnapshot({ user: owner }).items.some((item) => item.id === sample.id))
  app.tick(READ_NOTIFICATION_TTL_MS * 10)
  assert.ok(!createNotificationStore(options).getSnapshot({ user: owner }).items.some((item) => item.id === sample.id))
})
