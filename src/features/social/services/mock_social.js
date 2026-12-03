import { REVIEW_DEMO_ID } from '../../authentication/services/review_demo_config.js'
import { REVIEW_DEMO_PROJECTS } from '../../authentication/services/review_demo_catalog.js'

export const mockFollowers = [
  { id: 'ava-chen', full_name: 'Ava Chen', username: 'ava.builds' },
  { id: 'marcus-reed', full_name: 'Marcus Reed', username: 'marcus.reed' },
  { id: 'priya-shah', full_name: 'Priya Shah', username: 'priya.designs' },
  { id: 'noah-williams', full_name: 'Noah Williams', username: 'noah.williams' },
  { id: 'sana-khan', full_name: 'Sana Khan', username: 'sana.creates' },
  { id: 'leo-martin', full_name: 'Leo Martin', username: 'leo.martin' },
  { id: 'maya-patel', full_name: 'Maya Patel', username: 'maya.patel' },
  { id: 'ethan-brooks', full_name: 'Ethan Brooks', username: 'ethan.brooks' },
]

export const mockFollowing = [
  { id: 'isabel-torres', full_name: 'Isabel Torres', username: 'isabel.torres' },
  { id: 'daniel-kim', full_name: 'Daniel Kim', username: 'daniel.kim' },
  { id: 'zara-ali', full_name: 'Zara Ali', username: 'zara.ali' },
  { id: 'oliver-jones', full_name: 'Oliver Jones', username: 'oliver.jones' },
  { id: 'nina-rossi', full_name: 'Nina Rossi', username: 'nina.rossi' },
]

export const mockPosts = [
  {
    id: 'founder-post-1',
    content: 'This week we turned our first round of founder interviews into a clearer product direction. The best progress came from listening carefully and keeping the next experiment small.',
    time: '2 hours ago',
    likes: 24,
    comments: 6,
  },
  {
    id: 'founder-post-2',
    content: 'A useful reminder for anyone building early: a thoughtful conversation can teach you more than another week of guessing.',
    time: '3 days ago',
    likes: 38,
    comments: 9,
  },
  {
    id: 'founder-post-3',
    content: 'We have a new prototype ready for feedback. Grateful to the community members who keep sharing honest, practical ideas.',
    time: '1 week ago',
    likes: 17,
    comments: 4,
  },
]
const reviewPosts = REVIEW_DEMO_PROJECTS.map((project, index) => ({
  id: `review-post-${project.slug}`,
  content: `${project.name}: our latest ${project.domain.toLowerCase()} experiment started with five customer conversations. We are testing a smaller prototype, recording what people find useful, and choosing one measurable outcome for the next pilot.`,
  time: `${index + 1} ${index === 0 ? 'day' : 'days'} ago`, likes: 12 + index * 3, comments: 2 + index % 7,
}))

export function getSocialPosts(user) {
  return user?.id === REVIEW_DEMO_ID ? [...mockPosts, ...reviewPosts] : mockPosts
}
