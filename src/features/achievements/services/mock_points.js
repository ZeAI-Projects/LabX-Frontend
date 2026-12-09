import { createSafeStorage, localStore } from '../../../services/storage/local_storage.js'
import { REVIEW_DEMO_ID, REVIEW_DEMO_POINTS } from '../../authentication/services/review_demo_config.js'

export const POINTS_CHANGE_EVENT = 'labx:points-change'
export const pointsKey = userId => `labx:points:v1:${encodeURIComponent(userId)}`
const eligible = user => user?.role === 'founder' && typeof user.id === 'string' && user.id.trim()
const copy = value => JSON.parse(JSON.stringify(value))
const DEMO_TRANSACTIONS = [
  { id: 'DEMO-001', date: '2026-10-05T10:00:00Z', type: 'Quest approval', activity: 'Define your problem', metric: 'quests', amount: 100, status: 'Approved' },
  { id: 'DEMO-002', date: '2026-10-08T11:00:00Z', type: 'Quest approval', activity: 'Explore your audience', metric: 'quests', amount: 100, status: 'Approved' },
  { id: 'DEMO-003', date: '2026-10-10T09:30:00Z', type: 'Quest approval', activity: 'Write your value proposition', metric: 'quests', amount: 100, status: 'Approved' },
  { id: 'DEMO-004', date: '2026-10-11T12:00:00Z', type: 'Milestone completion', activity: 'Problem discovery', metric: 'milestones', amount: 150, status: 'Approved' },
  { id: 'DEMO-005', date: '2026-10-12T10:00:00Z', type: 'Quest submission', activity: 'Plan customer interviews', metric: 'quests', amount: 100, status: 'Pending' },
]
const seedFor = user => !eligible(user) ? [] : copy(user.id === REVIEW_DEMO_ID ? REVIEW_DEMO_POINTS : user.id === 'demo-founder' ? DEMO_TRANSACTIONS : [])
const write = (storage, key, value) => storage.writeJSONStrict ? storage.writeJSONStrict(key, value) : storage.writeJSON(key, value)
const announce = () => globalThis.window?.dispatchEvent(new Event(POINTS_CHANGE_EVENT))

// Only existing mission rewards enter this ledger. Badges, placement credits,
// daily quests and seeded roadmap previews never create extra point awards.
export function missionPointAward({ userId, ownerId, projectId, missionId, amount, date, activity }) {
  if (![userId, ownerId, projectId, missionId, activity].every(value => typeof value === 'string' && value.trim())
    || !Number.isFinite(amount) || amount < 0 || !Number.isFinite(Date.parse(date))) throw new Error('This mission reward is invalid. Reopen the mission and try again.')
  return { id: JSON.stringify(['mission', ownerId, projectId, missionId, userId]), userId, ownerId, projectId, missionId,
    amount: Math.round(amount * 100) / 100, date, activity, type: 'Mission reward', metric: 'points', status: 'Approved' }
}

export function createMockPointsStore({ storage = localStore } = {}) {
  const local = storage?.readJSON ? storage : createSafeStorage(storage)
  function transactions(user) {
    const seed = seedFor(user)
    if (!eligible(user)) return seed
    const saved = local.readJSON(pointsKey(user.id))
    if (saved?.version !== 1 || saved.userId !== user.id || !Array.isArray(saved.transactions)) return seed
    const entries = new Map(seed.map(item => [item.id, item]))
    for (const entry of saved.transactions) {
      if (entry?.userId !== user.id || entry.metric !== 'points' || entry.status !== 'Approved') continue
      try {
        const reward = missionPointAward(entry)
        if (reward.id === entry.id && !entries.has(reward.id)) entries.set(reward.id, reward)
      } catch { /* Invalid browser-local records do not become rewards. */ }
    }
    return [...entries.values()]
  }
  function snapshot(user) {
    const entries = transactions(user)
    const approvedHundredths = entries.filter(item => item.status === 'Approved').reduce((sum, item) => sum + Math.round(item.amount * 100), 0)
    return { transactions: entries, balance: approvedHundredths / 100 }
  }
  function initialize(user) {
    if (!eligible(user)) return snapshot(user)
    const saved = local.readJSON(pointsKey(user.id))
    if (saved?.version !== 1 || saved.userId !== user.id || !Array.isArray(saved.transactions)) {
      // The unchanged opening mock balance can use the normal demo fallback.
      local.writeJSON(pointsKey(user.id), { version: 1, userId: user.id, transactions: seedFor(user) })
    }
    return snapshot(user)
  }
  return { read: snapshot, initialize }
}

// Stage point credits before the associated mission write, and restore them if
// that write fails. Notify the UI only after both writes succeed. Mission IDs
// make repeated saves/reviews/reloads idempotent, including multiple team roles.
export function saveWithMissionPoints(storage, key, value, awards = []) {
  const points = createMockPointsStore({ storage })
  const pending = new Map()
  for (const input of awards) {
    const award = missionPointAward(input)
    const user = { id: award.userId, role: 'founder' }
    const accountKey = pointsKey(user.id)
    if (!pending.has(accountKey)) {
      const before = storage.readJSON(accountKey)
      const transactions = points.read(user).transactions
      pending.set(accountKey, { before, next: { version: 1, userId: user.id, transactions }, changed: false })
    }
    const account = pending.get(accountKey)
    if (!account.next.transactions.some(item => item.id === award.id)) {
      account.next.transactions.push(award)
      account.changed = true
    }
  }
  const written = []
  try {
    for (const [accountKey, account] of pending) {
      if (!account.changed) continue
      write(storage, accountKey, account.next)
      written.push([accountKey, account.before])
    }
    write(storage, key, value)
  } catch (error) {
    for (const [accountKey, before] of written.reverse()) write(storage, accountKey, before)
    throw error
  }
  if (written.length) announce()
}

export const mockPointsStore = createMockPointsStore()
