import test from 'node:test'
import assert from 'node:assert/strict'
import { createSafeStorage } from '../src/services/storage/local_storage.js'
import { createMockPointsStore, missionPointAward, pointsKey, saveWithMissionPoints } from '../src/features/achievements/services/mock_points.js'
import { createDailySideQuestStore } from '../src/features/dashboard/services/daily_side_quests.js'
import { createRoadmapStore, roadmapWorkflowKey } from '../src/features/roadmap/services/roadmap_workflow.js'
import { createRoadmapProgressionMockStore } from '../src/features/roadmap/services/roadmap_progression_mock.js'
import { createAchievementStore, getAchievementsSnapshot } from '../src/features/achievements/services/mock_achievements.js'

const date = '2026-12-09T06:00:00.000Z'
const owner = { id: 'demo-founder', role: 'founder' }
const project = { id: 'points-project', owner_id: owner.id, name: 'Demo venture', assessment_completed: true, assessment_result: { domain: 'Smart Education' } }
const evidence = { notes: 'We interviewed the target customers, recorded their recurring problems and compared alternatives to select the next experiment.', url: 'https://example.com/evidence' }
function fixture() {
  const data = new Map()
  let failKey = null
  const storage = createSafeStorage({ getItem: key => data.get(key) ?? null, setItem: (key, value) => {
    if (key === failKey) throw new Error('Storage is full')
    data.set(key, value)
  }, removeItem: key => data.delete(key) })
  return { storage, data, fail: key => { failKey = key }, points: createMockPointsStore({ storage }) }
}
const award = (overrides = {}) => missionPointAward({ userId: owner.id, ownerId: owner.id, projectId: project.id, missionId: 'discover-l1-m1', amount: 100, activity: 'Problem identification', date, ...overrides })
function roadmap(storage, overrides = {}) {
  const achievements = createAchievementStore({ storage })
  return createRoadmapStore({ storage, auth: { getUser: () => owner }, now: () => Date.parse(date),
    getAccess: () => ({ user: owner, project, role: 'owner', assignedMissionIds: [] }),
    onApproved: achievements.recordRoadmap, ...overrides })
}

test('opening demo balances persist without inventing credits or counting pending points', () => {
  const { storage, points } = fixture()
  for (const [user, expected] of [[owner, 450], [{ id: 'demo-review-founder', role: 'founder' }, 1800], [{ id: 'fresh', role: 'founder' }, 0]]) {
    assert.equal(points.initialize(user).balance, expected)
    assert.equal(storage.readJSON(pointsKey(user.id)).userId, user.id)
    assert.equal(createMockPointsStore({ storage }).initialize(user).balance, expected)
  }
  assert.equal(points.read(owner).transactions.filter(item => item.status === 'Pending').length, 1)
  assert.equal(points.read({ ...owner, role: 'mentor' }).balance, 0)
  assert.equal(points.read(null).balance, 0)
})

test('approved missions increase the same total once, persist, and do not double-count badges', () => {
  const { storage, points } = fixture()
  const store = roadmap(storage)
  const snapshot = store.submitMission(project.id, owner.id, 'discover-l1-m1', evidence, owner.id)
  assert.equal(points.read(owner).balance, 450 + snapshot.submissionsByMilestone['discover-l1-m1'].labxPointsAwarded)
  assert.throws(() => store.submitMission(project.id, owner.id, 'discover-l1-m1', evidence, owner.id), /already approved/)
  const achievements = createAchievementStore({ storage })
  achievements.recordRoadmap(owner, project, snapshot)
  achievements.recordRoadmap(owner, project, snapshot)
  const summary = getAchievementsSnapshot(owner, achievements.read(owner), { achievementStore: achievements, pointsStore: points })
  assert.equal(summary.pointsBalance, 550)
  assert.equal(summary.completedQuests, 4, 'Three original demo missions plus the new mission; the points receipt is not another completion')
  assert.equal(createMockPointsStore({ storage }).read(owner).balance, 550)
  storage.removeItem(roadmapWorkflowKey(owner.id, project.id))
  assert.equal(points.read(owner).balance, 550, 'Removing a roadmap does not erase already earned points')
})

test('drafts and failed evidence do not award points', () => {
  const { storage, points } = fixture()
  const store = roadmap(storage)
  store.saveFounderMissionDraft(project.id, owner.id, 'discover-l1-m1', { notes: 'Draft' }, owner.id)
  store.submitMission(project.id, owner.id, 'discover-l1-m1', { notes: 'Too short', url: '' }, owner.id)
  assert.equal(points.read(owner).balance, 450)
  assert.equal(storage.readJSON(pointsKey(owner.id)), null)
})

test('point credits stay separate from the existing 5/5/10 coin rewards', () => {
  const { storage, points } = fixture()
  const coins = createDailySideQuestStore({ storage, now: () => Date.parse(date), emit: () => {} })
  const day = coins.read(owner).day
  coins.complete(owner, 'learning-note', 'One useful lesson', day)
  coins.complete(owner, 'customer-question', 'Ask about the last time the problem occurred', day)
  coins.complete(owner, 'small-next-step', 'Interview three customers', day)
  assert.equal(coins.read(owner).earnedCoins, 20)
  assert.equal(points.read(owner).balance, 450)
  roadmap(storage).submitMission(project.id, owner.id, 'discover-l1-m1', evidence, owner.id)
  assert.equal(points.read(owner).balance, 550)
  assert.equal(coins.read(owner).earnedCoins, 20)
  assert.equal(coins.complete(owner, 'learning-note', 'Retry', day).claimed, false)
})

test('existing fractional shares are credited to the correct accounts without rounding drift or duplicates', () => {
  const { storage, points } = fixture()
  const ownerShare = award({ amount: 50.02 })
  const shares = ['member-a', 'member-b', 'member-c'].map(userId => award({ userId, amount: 16.66 }))
  saveWithMissionPoints(storage, 'source', { completed: true }, [ownerShare, ...shares])
  saveWithMissionPoints(storage, 'source', { completed: true }, [ownerShare, ...shares])
  assert.equal(points.read(owner).balance, 500.02)
  const memberTotals = shares.map(item => points.read({ id: item.userId, role: 'founder' }).balance)
  assert.deepEqual(memberTotals, [16.66, 16.66, 16.66])
  assert.equal(Math.round((points.read(owner).balance - 450 + memberTotals.reduce((a, b) => a + b, 0)) * 100), 10000)
  assert.equal(points.read({ id: 'unrelated', role: 'founder' }).balance, 0)
})

test('failed point or mission writes preserve the previous points and mission, and retries credit once', () => {
  const app = fixture()
  const key = roadmapWorkflowKey(owner.id, project.id)
  const store = roadmap(app.storage)
  app.points.initialize(owner)
  for (const failKey of [pointsKey(owner.id), key]) {
    app.fail(failKey)
    assert.throws(() => store.submitMission(project.id, owner.id, 'discover-l1-m1', evidence, owner.id), /Unable to save/)
    assert.equal(app.points.read(owner).balance, 450)
    assert.equal(app.storage.readJSON(key), null)
  }
  app.fail(null)
  store.submitMission(project.id, owner.id, 'discover-l1-m1', evidence, owner.id)
  assert.equal(app.points.read(owner).balance, 550)
})

test('the existing visual mock mission credits its reward and seeded previews do not generate extra points', () => {
  const { storage, points } = fixture()
  const prototype = createRoadmapProgressionMockStore(storage)
  const visual = { id: 'visual-demo', owner_id: owner.id, domain: 'Retail & Commerce', stage: 'Discover', level: 1, status: 'ready' }
  prototype.read({ ...visual, id: 'preview-complete', status: 'completed' }, owner.id)
  assert.equal(points.read(owner).balance, 450)
  const saved = prototype.completeMission(visual, owner.id, 'discover-l1-m1', { notes: 'Done', submissionMode: 'manual', workOwner: 'founder' })
  assert.equal(saved.founderWorkByMissionId['discover-l1-m1'].labxPointsAwarded, 100)
  assert.equal(points.read(owner).balance, 550)
  assert.throws(() => prototype.completeMission(visual, owner.id, 'discover-l1-m1', { notes: 'Again', submissionMode: 'manual', workOwner: 'founder' }), /already completed/)
  assert.equal(points.read(owner).balance, 550)
})

test('malformed or another account’s ledger cannot change the displayed balance', () => {
  const { storage, points } = fixture()
  storage.writeJSON(pointsKey(owner.id), { version: 1, userId: 'stranger', transactions: [award()] })
  assert.equal(points.read(owner).balance, 450)
  storage.writeJSON(pointsKey(owner.id), { version: 1, userId: owner.id, transactions: [award({ amount: 16.66 }), award({ amount: 16.66 }), { ...award(), amount: -20 }, { ...award(), id: 'invalid', amount: 1000 }] })
  assert.equal(points.read(owner).balance, 466.66)
})

test('reviewed contributors receive their existing shares only after successful evaluation, including later completions', () => {
  const { storage, points } = fixture()
  let user = owner
  const missionId = 'discover-l1-m2'
  const members = [{ id: 'member-one', role: 'founder' }, { id: 'member-two', role: 'founder' }]
  const assignments = members.map((member, index) => ({ id: `assignment-${index}`, ownerId: owner.id, projectId: project.id, missionId, memberId: member.id, role: index ? 'Designer' : 'Researcher' }))
  const memberships = members.map(member => ({ ownerId: owner.id, projectId: project.id, memberId: member.id, status: 'active' }))
  storage.writeJSON('labx:roadmap-collaboration:v1', { assignments, memberships })
  const store = roadmap(storage, { auth: { getUser: () => user }, getAccess: () => ({ user, project, role: user.id === owner.id ? 'owner' : 'member', assignedMissionIds: [missionId], missionAssignments: assignments }) })
  store.submitMission(project.id, owner.id, 'discover-l1-m1', evidence, owner.id)
  for (const [index, member] of members.entries()) {
    user = member
    const submitted = store.submitToFounder(project.id, owner.id, missionId, evidence, member.id, assignments[index].id)
    assert.equal(points.read(member).balance, 0)
    user = owner
    const work = submitted.missionWorkflowsById[missionId]
    const latest = work.versions.at(-1)
    const target = { version: latest.version, submissionId: latest.id, assignmentId: assignments[index].id }
    store.reviewSubmission(project.id, owner.id, missionId, { ...target, decision: 'approved' }, owner.id)
    assert.equal(points.read(member).balance, 0)
    const upload = store.beginApprovedUpload(project.id, owner.id, missionId, target, owner.id)
    const jobId = upload.missionWorkflowsById[missionId].evaluationJobs.at(-1).id
    for (const action of ['queue', 'evaluate', 'complete_meets']) store.advanceEvaluation(project.id, owner.id, missionId, { jobId, action, assignmentId: assignments[index].id }, owner.id)
    assert.equal(points.read(member).balance, 25)
    assert.throws(() => store.advanceEvaluation(project.id, owner.id, missionId, { jobId, action: 'complete_meets', assignmentId: assignments[index].id }, owner.id), /no longer available/)
    assert.equal(points.read(member).balance, 25)
  }
  assert.equal(points.read(owner).balance, 550, 'Reviewing member work does not award the founder their own contribution')
  store.submitMission(project.id, owner.id, missionId, evidence, owner.id)
  assert.equal(points.read(owner).balance, 600, 'Founder receives the saved 50-point share for their own completed work')
  assert.equal(createMockPointsStore({ storage }).read(members[1]).balance, 25)
})
