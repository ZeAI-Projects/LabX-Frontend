import assert from 'node:assert/strict'
import test from 'node:test'
import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_UUIDS, toAchievementView } from '../src/features/achievements/services/achievement_contract.js'
import { createMockAchievementsApi } from '../src/features/achievements/services/mock_achievements_api.js'
import { getAchievementPresentation, getAchievementsSnapshot } from '../src/features/achievements/services/mock_achievements.js'
import { REVIEW_DEMO_ID } from '../src/features/authentication/services/review_demo_config.js'

const user = { id: REVIEW_DEMO_ID, role: 'founder' }
const timestamp = '2026-12-03T10:30:00Z'
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const resourceKeys = ['achievement_uuid', 'achievement_name', 'description', 'status', 'achievement_requirement', 'current_progress', 'target_progress', 'progress_percentage', 'progress_unit', 'earned_at', 'category'].sort()

function fixture(participations = 3) {
  const events = Array.from({ length: participations }, (_, index) => `event-${index}`)
  const sources = {
    achievementStore: { readPlatform: () => [] },
    eventStore: { read: () => ({
      registrations: Object.fromEntries(events.map(eventId => [eventId, { eventId, status: 'registered', registeredAt: timestamp }])),
      outcomes: Object.fromEntries(events.map(eventId => [eventId, { status: 'completed', updatedAt: timestamp }])),
    }) },
  }
  const snapshotFor = account => getAchievementsSnapshot(account, [], sources)
  return { snapshot: snapshotFor(user), api: createMockAchievementsApi({ snapshotFor, now: () => timestamp }) }
}

test('list response exposes the Swagger envelope, KPI names, UUIDs, and pagination', () => {
  const { api, snapshot } = fixture()
  const response = api.list(user)
  assert.deepEqual(Object.keys(response).sort(), ['status', 'msg', 'data', 'request_id', 'timestamp'].sort())
  assert.equal(response.status, 200)
  assert.equal(response.msg, 'success')
  assert.match(response.request_id, uuidPattern)
  assert.equal(response.timestamp, '2026-12-03T10:30:00.000Z')
  assert.notEqual(api.list(user).request_id, response.request_id)
  assert.deepEqual(response.data.kpi, { labx_points: 1800, total_earned_badges: snapshot.earnedBadgeCount, total_unearned_badges: 30 - snapshot.earnedBadgeCount })
  assert.deepEqual(response.data.pagination, { page: 1, limit: 10, total_count: 30, total_pages: 3 })
  const all = api.list(user, { limit: 100 }).data.achievements
  assert.equal(new Set(all.map(item => item.achievement_uuid)).size, 30)
  for (const item of all) {
    assert.deepEqual(Object.keys(item).sort(), resourceKeys)
    assert.match(item.achievement_uuid, uuidPattern)
    assert.ok(ACHIEVEMENT_CATEGORIES.includes(item.category))
    assert.ok(item.progress_percentage >= 0 && item.progress_percentage <= 100)
    assert.equal(typeof item.progress_unit, 'string')
    assert.equal(item.earned_at === null, item.status === 'Unearned')
  }
})

test('Event Explorer matches the documented unearned example and detail matches list', () => {
  const { api } = fixture()
  const response = api.list(user, { status: 'Unearned', category: 'Events', search: 'event explorer' })
  const expected = {
    achievement_uuid: '550e8400-e29b-41d4-a716-446655440003',
    achievement_name: 'Event Explorer',
    description: 'Learn and connect through recorded event participation.',
    status: 'Unearned', achievement_requirement: 'Attend 10 events',
    current_progress: 3, target_progress: 10, progress_percentage: 30,
    progress_unit: 'participation records', earned_at: null, category: 'Events',
  }
  assert.deepEqual(response.data.achievements, [expected])
  assert.deepEqual(response.data.pagination, { page: 1, limit: 10, total_count: 1, total_pages: 1 })
  assert.deepEqual(api.detail(user, expected.achievement_uuid).data, expected)
  assert.deepEqual(api.detail(user, expected.achievement_uuid.toUpperCase()).data, expected)
})

test('ten recorded events produce the earned example with a qualifying date', () => {
  const { api } = fixture(10)
  const response = api.detail(user, ACHIEVEMENT_UUIDS['event-attendance-explorer'])
  assert.equal(response.data.status, 'Earned')
  assert.equal(response.data.current_progress, 10)
  assert.equal(response.data.progress_percentage, 100)
  assert.equal(response.data.earned_at, timestamp)
})

test('search only matches names/descriptions; filters do not change global KPIs', () => {
  const { api } = fixture()
  const initial = api.list(user)
  assert.equal(api.list(user, { search: ' ATTEND 10 EVENTS ' }).data.pagination.total_count, 0, 'A requirement-only match is excluded')
  assert.equal(api.list(user, { search: 'recorded event participation' }).data.achievements[0].achievement_name, 'Event Explorer')
  for (const category of ACHIEVEMENT_CATEGORIES) for (const status of ['Earned', 'Unearned']) {
    const response = api.list(user, { category, status, limit: 100 })
    assert.ok(response.data.achievements.every(item => item.category === category && item.status === status))
    assert.deepEqual(response.data.kpi, initial.data.kpi)
  }
})

test('all four documented sorts operate before pagination', () => {
  const { api } = fixture()
  const all = api.list(user, { limit: 100 }).data.achievements
  for (const sort of ['highest_progress', 'name_asc', 'recently_earned', 'name_desc']) {
    const ordered = api.list(user, { sort, limit: 100 }).data.achievements
    for (let index = 1; index < ordered.length; index += 1) {
      const previous = ordered[index - 1]
      const current = ordered[index]
      if (sort === 'highest_progress') assert.ok(previous.progress_percentage >= current.progress_percentage)
      if (sort === 'name_asc') assert.ok(previous.achievement_name.localeCompare(current.achievement_name) <= 0)
      if (sort === 'name_desc') assert.ok(previous.achievement_name.localeCompare(current.achievement_name) >= 0)
      if (sort === 'recently_earned') assert.ok((previous.earned_at ? Date.parse(previous.earned_at) : -Infinity) >= (current.earned_at ? Date.parse(current.earned_at) : -Infinity))
    }
    const pages = [1, 2, 3].flatMap(page => api.list(user, new URLSearchParams({ sort, page: String(page), limit: '10' })).data.achievements)
    assert.deepEqual(pages, ordered)
    assert.equal(new Set(pages.map(item => item.achievement_uuid)).size, all.length)
  }
})

test('empty results and out-of-range pages return truthful totals', () => {
  const { api } = fixture()
  assert.deepEqual(api.list(user, { search: 'no-such-achievement' }).data.pagination, { page: 1, limit: 10, total_count: 0, total_pages: 0 })
  const pastEnd = api.list(user, { page: 9 })
  assert.deepEqual(pastEnd.data.achievements, [])
  assert.deepEqual(pastEnd.data.pagination, { page: 9, limit: 10, total_count: 30, total_pages: 3 })
})

test('invalid parameters use the documented 400 error schema', () => {
  const { api } = fixture()
  for (const query of [null, [], { status: 'earned' }, { category: 'Unknown' }, { search: 1 }, { sort: 'oldest' }, { sort: 'progress-low' }, ...[0, -1, 1.5, '', '1x', true, Infinity].flatMap(value => [{ page: value }, { limit: value }])]) {
    const response = api.list(user, query)
    assert.equal(response.status, 400, JSON.stringify(query))
    assert.equal(response.error_code, 'BAD_REQUEST')
    assert.equal(response.message, 'Bad Request')
    assert.equal(response.error, 'Invalid query parameters')
    assert.match(response.request_id, uuidPattern)
    assert.equal('data' in response, false)
  }
})

test('missing achievements, authentication, rate limits, and failures use Swagger errors', () => {
  const { api } = fixture()
  for (const id of ['not-a-uuid', '550e8400-e29b-41d4-a716-446655440099']) {
    assert.equal(api.detail(user, id).status, 404)
    assert.equal(api.detail(user, id).error_code, 'NOT_FOUND')
  }
  for (const account of [null, { id: '', role: 'founder' }, { id: user.id, role: 'mentor' }]) {
    assert.equal(api.list(account).error_code, 'UNAUTHORIZED')
    assert.equal(api.detail(account, ACHIEVEMENT_UUIDS['first-quest']).status, 401)
  }
  const limited = createMockAchievementsApi({ isRateLimited: () => true })
  assert.equal(limited.list(user).status, 429)
  assert.equal(limited.detail(user, ACHIEVEMENT_UUIDS['first-quest']).error_code, 'TOO_MANY_REQUESTS')
  const failed = createMockAchievementsApi({ snapshotFor: () => { throw new Error('Private implementation detail') } })
  for (const response of [failed.list(user), failed.detail(user, ACHIEVEMENT_UUIDS['first-quest'])]) {
    assert.equal(response.status, 500)
    assert.equal(response.error_code, 'INTERNAL_SERVER_ERROR')
    assert.doesNotMatch(response.error, /Private/)
  }
})

test('new founders keep their own progress and legacy links resolve to stable UUIDs', () => {
  const { api } = fixture(0)
  const empty = api.list({ id: 'new-founder', role: 'founder' })
  assert.deepEqual(empty.data.kpi, { labx_points: 0, total_earned_badges: 0, total_unearned_badges: 30 })
  const presentation = getAchievementPresentation('event-attendance-explorer')
  assert.equal(presentation.uuid, ACHIEVEMENT_UUIDS['event-attendance-explorer'])
  const resource = api.detail(user, presentation.uuid).data
  const view = toAchievementView(resource, presentation)
  assert.equal(view.id, resource.achievement_uuid)
  assert.equal(view.name, resource.achievement_name)
  assert.equal(view.actionPath, '/events')
  assert.equal(view.progressLabel, resource.progress_unit)
})
