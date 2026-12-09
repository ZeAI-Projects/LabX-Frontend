export const ACHIEVEMENT_CATEGORIES = Object.freeze(['Consistency', 'Events', 'General', 'Missions', 'Roadmap', 'Social Interaction'])
export const ACHIEVEMENT_SORTS = Object.freeze(['highest_progress', 'name_asc', 'recently_earned', 'name_desc'])

// Explicit fixture identifiers remain stable when the catalog is reordered.
// Event Explorer uses the UUID from the Swagger list example; detail uses the same UUID.
const identifiers = {
  'first-quest': 1, 'mission-master': 2, 'event-attendance-explorer': 3, 'event-champion': 4,
  'roadmap-builder': 5, 'roadmap-champion': 6, 'consistency-champion': 7, 'community-connect': 8,
  'conversation-starter': 9, 'community-contributor': 10, 'quest-builder': 11, 'quest-specialist': 12,
  'quest-master': 13, 'quest-legend': 14, 'level-climber': 15, 'level-trailblazer': 16,
  'level-summit': 17, 'profile-story': 18, 'profile-skills': 19, 'profile-goals': 20,
  'startup-story': 21, 'event-first': 22, 'event-explorer': 23, 'event-participation': 24,
  'event-feedback': 25, 'event-certificate': 26, 'event-saved': 27, 'collaboration-post': 28,
  'roadmap-teammate': 29, 'profile-link': 30,
}

export const ACHIEVEMENT_UUIDS = Object.freeze(Object.fromEntries(Object.entries(identifiers)
  .map(([id, number]) => [id, `550e8400-e29b-41d4-a716-446655440${String(number).padStart(3, '0')}`])))

export function toAchievementResource(badge) {
  return {
    achievement_uuid: badge.uuid,
    achievement_name: badge.name,
    description: badge.description,
    status: badge.isEarned ? 'Earned' : 'Unearned',
    achievement_requirement: badge.criteria,
    current_progress: badge.current,
    target_progress: badge.target,
    progress_percentage: badge.progress,
    progress_unit: badge.progressLabel,
    earned_at: badge.earnedAt,
    category: badge.category,
  }
}

// Presentation hints are local UI metadata, not extra fields in an API response.
export function toAchievementView(resource, presentation = {}) {
  return {
    ...presentation,
    id: resource.achievement_uuid,
    name: resource.achievement_name,
    description: resource.description,
    criteria: resource.achievement_requirement,
    category: resource.category || 'General',
    isEarned: resource.status === 'Earned',
    current: resource.current_progress,
    target: resource.target_progress,
    progress: resource.progress_percentage,
    progressLabel: resource.progress_unit,
    earnedAt: resource.earned_at,
  }
}
