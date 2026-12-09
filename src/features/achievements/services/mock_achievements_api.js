import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_SORTS, toAchievementResource } from './achievement_contract.js'
import { getAchievementsSnapshot } from './mock_achievements.js'

const positiveInteger = (value, fallback) => {
  if (value === undefined) return fallback
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) return null
  const number = Number(value)
  return Number.isSafeInteger(number) && number > 0 ? number : null
}

function parseQuery(parameters) {
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) return null
  const query = parameters instanceof URLSearchParams ? Object.fromEntries(parameters) : parameters
  const { status, category, search = '', sort = 'highest_progress' } = query
  const page = positiveInteger(query.page, 1)
  const limit = positiveInteger(query.limit, 10)
  if ((status !== undefined && !['Earned', 'Unearned'].includes(status))
    || (category !== undefined && !ACHIEVEMENT_CATEGORIES.includes(category))
    || !ACHIEVEMENT_SORTS.includes(sort) || typeof search !== 'string' || !page || !limit) return null
  return { status, category, search: search.trim().toLocaleLowerCase(), sort, page, limit }
}

function compareAchievements(left, right, sort) {
  const byName = left.achievement_name.localeCompare(right.achievement_name)
    || left.achievement_uuid.localeCompare(right.achievement_uuid)
  if (sort === 'name_asc') return byName
  if (sort === 'name_desc') return -byName
  if (sort === 'recently_earned') {
    const leftDate = left.earned_at ? Date.parse(left.earned_at) : -Infinity
    const rightDate = right.earned_at ? Date.parse(right.earned_at) : -Infinity
    return (leftDate === rightDate ? 0 : rightDate - leftDate) || byName
  }
  return right.progress_percentage - left.progress_percentage || byName
}

// Browser-local equivalents of the two GET endpoints in docs/api/achievements.yaml.
// Keep recognition live so mock activity, dashboard totals, and API KPIs agree.
export function createMockAchievementsApi({
  snapshotFor = getAchievementsSnapshot,
  now = () => new Date(),
  requestId = () => globalThis.crypto.randomUUID(),
  isRateLimited = () => false,
} = {}) {
  const envelope = payload => ({ ...payload, request_id: requestId(), timestamp: new Date(now()).toISOString() })
  const error = (status, message, error_code, detail) => ({ status, message, error_code, error: detail })
  const respond = (user, operation, failureMessage) => {
    let payload
    try {
      if (user?.role !== 'founder' || typeof user?.id !== 'string' || !user.id.trim()) {
        payload = error(401, 'Unauthorized', 'UNAUTHORIZED', 'An authenticated Founder account is required.')
      } else if (isRateLimited(user)) {
        payload = error(429, 'Too Many Requests', 'TOO_MANY_REQUESTS', 'The request rate limit has been exceeded.')
      } else payload = operation()
    } catch {
      payload = error(500, 'Internal Server Error', 'INTERNAL_SERVER_ERROR', failureMessage)
    }
    return envelope(payload)
  }

  return {
    list(user, parameters = {}) {
      return respond(user, () => {
        const query = parseQuery(parameters)
        if (!query) return error(400, 'Bad Request', 'BAD_REQUEST', 'Invalid query parameters')
        const snapshot = snapshotFor(user)
        const achievements = snapshot.badges.map(toAchievementResource)
          .filter(item => (!query.status || item.status === query.status)
            && (!query.category || item.category === query.category)
            && `${item.achievement_name} ${item.description}`.toLocaleLowerCase().includes(query.search))
          .sort((left, right) => compareAchievements(left, right, query.sort))
        return { status: 200, msg: 'success', data: {
          kpi: {
            labx_points: snapshot.pointsBalance,
            total_earned_badges: snapshot.earnedBadgeCount,
            total_unearned_badges: snapshot.badges.length - snapshot.earnedBadgeCount,
          },
          achievements: achievements.slice((query.page - 1) * query.limit, query.page * query.limit),
          pagination: { page: query.page, limit: query.limit, total_count: achievements.length, total_pages: Math.ceil(achievements.length / query.limit) },
        } }
      }, 'An unexpected error occurred while retrieving achievements')
    },

    detail(user, achievementUuid) {
      return respond(user, () => {
        const badge = snapshotFor(user).badges.find(item => item.uuid === String(achievementUuid).toLowerCase())
        return badge ? { status: 200, msg: 'success', data: toAchievementResource(badge) }
          : error(404, 'Not Found', 'NOT_FOUND', 'Achievement not found')
      }, 'An unexpected error occurred while retrieving achievement details')
    },
  }
}

export const mockAchievementsApi = createMockAchievementsApi()
