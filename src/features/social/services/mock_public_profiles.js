import { mockFollowers, mockFollowing } from './mock_social.js'
import { getLeaderboardSnapshot } from '../../leaderboard/services/mock_leaderboard.js'

const publicDirectory = new Map([...mockFollowers, ...mockFollowing].map((person) => [person.id, person]))

export function readMockPublicProfile(userId, suppliedPerson) {
  const person = publicDirectory.get(userId) || getLeaderboardSnapshot().allRankings.find(founder => founder.id === userId) || (suppliedPerson?.full_name ? suppliedPerson : null)
  if (!person) return null

  return {
    id: person.id,
    full_name: person.full_name,
    username: person.username || person.full_name.toLowerCase().replace(/[^a-z0-9]/g, ''),
    role: 'founder',
    avatar: null,
    city: 'Bengaluru',
    state: '',
    country: 'India',
    availability: 'open',
    skills: ['Product strategy', 'Customer research', 'Team leadership'],
    interests: [person.domain || 'Entrepreneurship', 'Community collaboration'],
    goals: 'Build useful products with people who care about solving real customer problems.',
    professional_background: person.bio || 'Founder with experience in product development, research, and early-stage ventures.',
    education: 'Bachelor of Engineering',
    website: '',
    portfolio: '',
    linkedin: '',
    publicProjects: [{ id: `${person.id}-venture`, name: `${person.full_name.split(' ')[0]}'s venture`, domain: person.domain || 'Community innovation', stage: person.stage || 'Build', level: person.level || 2, createdAt: '2026-10-01T09:00:00Z', roadmap: { completedCount: 12, progressPercent: 40 } }],
    publicAchievements: { badges: [
      { id: `${person.id}-first-step`, name: 'First milestone', icon: 'flag', isEarned: true, earnedAt: '2026-10-10T09:00:00Z', metric: 'milestones' },
      { id: `${person.id}-builder`, name: 'Consistent builder', icon: 'trophy', isEarned: true, earnedAt: '2026-11-01T09:00:00Z', metric: 'quests' },
    ] },
  }
}
