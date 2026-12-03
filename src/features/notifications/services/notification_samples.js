// Fictional examples for the notification preview. These never create the
// projects, registrations, conversations or rewards described in their copy.
const shared = ['founder', 'mentor', 'investor']
const founders = ['founder']

export const NOTIFICATION_SAMPLES = Object.freeze([
  {
    id: 'weekly-roundup', category: 'events', roles: shared, minutesAgo: 5,
    title: 'Your community roundup is here',
    description: 'A fresh mix of workshops, founder conversations, and opportunities is ready to explore. Find something that fits your next step.',
    href: '/events', actionLabel: 'Explore events',
  },
  {
    id: 'profile-spotlight', category: 'account', roles: shared, minutesAgo: 18,
    title: 'Put your latest work in the spotlight',
    description: 'Your profile is a good place to share what you are working on this week. Add a short update to your bio or refresh your interests.',
    href: '/profile', actionLabel: 'Open profile',
  },
  {
    id: 'community-demo-day', category: 'events', roles: shared, minutesAgo: 45,
    title: 'Demo day: ideas worth a closer look',
    description: 'This sample community showcase brings together climate tools, accessible learning ideas, and better patient experiences. Take a look through Events.',
    href: '/events', actionLabel: 'Browse opportunities',
  },
  {
    id: 'weekly-checkpoint', category: 'account', roles: shared, minutesAgo: 120,
    title: 'A quick check-in with Zenith',
    description: 'What went well, what surprised you, and what comes next? Use a chat to turn your weekly notes into a focused plan.',
    href: '/chats', actionLabel: 'Open Chats',
  },
  {
    id: 'research-workshop', category: 'events', roles: shared, minutesAgo: 240,
    title: 'A better question can change an interview',
    description: 'The sample learning digest explores open questions, listening for patterns, and turning customer conversations into useful evidence.',
    href: '/events', actionLabel: 'Find a workshop',
  },
  {
    id: 'achievement-inspiration', category: 'achievements', roles: shared, minutesAgo: 540,
    title: 'Small steps deserve a moment',
    description: 'A finished task, a helpful conversation, or a new lesson can be worth celebrating. Explore the achievement collection for inspiration.',
    href: '/achievements', actionLabel: 'Explore achievements',
  },
  {
    id: 'peer-learning', category: 'events', roles: shared, minutesAgo: 1080,
    title: 'Make room for a new perspective',
    description: 'A sample peer-learning session pairs a short project introduction with practical questions from the community. Browse the event collection for more.',
    href: '/events', actionLabel: 'Browse events',
  },
  {
    id: 'journey-digest', category: 'account', roles: shared, minutesAgo: 1500,
    title: 'Your next chapter starts with one decision',
    description: 'Choose one thing to learn, one person to meet, or one task to finish. Your dashboard is ready when you are.',
    href: '/dashboard', actionLabel: 'Open dashboard',
  },
  {
    id: 'mentor-roundtable', category: 'events', roles: shared, minutesAgo: 2100,
    title: 'From early questions to clearer direction',
    description: 'This sample roundtable focuses on testing assumptions and choosing useful next steps. Explore sessions and mentoring opportunities in Events.',
    href: '/events', actionLabel: 'Explore sessions',
  },
  {
    id: 'profile-links', category: 'account', roles: shared, minutesAgo: 3000,
    title: 'Help people discover your work', priority: 'high',
    description: 'Add a portfolio, website, or professional link to your profile so a good introduction has somewhere to go next.',
    href: '/profile', actionLabel: 'Review profile links',
  },
  {
    id: 'learning-takeaway', category: 'events', roles: shared, minutesAgo: 8000,
    title: 'What was your biggest takeaway?',
    description: 'A sample session recap asks you to keep one useful lesson and one follow-up idea. Your event collection is a place to revisit the experience.',
    href: '/events', actionLabel: 'Visit Events',
  },
  {
    id: 'progress-perspective', category: 'achievements', roles: shared, minutesAgo: 18000,
    title: 'Progress comes in more than one form',
    description: 'Learning, collaboration, and consistent effort all tell part of your story. Browse the collection to see the kinds of progress LabX recognizes.',
    href: '/achievements', actionLabel: 'View collection',
  },
  {
    id: 'teammate-feedback', category: 'collaboration', roles: founders, minutesAgo: 12,
    title: 'Ava shared a fresh perspective', priority: 'high',
    description: '“Try asking about the last time the problem happened.” This sample teammate note suggests a more concrete starting point for customer interviews.',
    href: '/roadmap?join=1&joinView=activity', actionLabel: 'Explore collaboration',
  },
  {
    id: 'mission-next-step', category: 'roadmap', roles: founders, minutesAgo: 75,
    title: 'One clear problem. One useful next step.',
    description: 'Your sample mission brief: describe who experiences the problem, when it happens, and what they do today. A focused observation can move an idea forward.',
    href: '/roadmap', actionLabel: 'Open roadmaps',
  },
  {
    id: 'team-invitation', category: 'collaboration', roles: founders, minutesAgo: 360,
    title: 'Build something better together',
    description: 'A sample team is looking for a curious builder to help explore a climate-tech idea. Visit the collaboration board to discover available opportunities.',
    href: '/roadmap?join=1&joinView=browse', actionLabel: 'Browse teams',
  },
  {
    id: 'evidence-checklist', category: 'roadmap', roles: founders, minutesAgo: 1900,
    title: 'Give your next submission a final look', priority: 'high',
    description: 'A clear work summary and a useful evidence link make a strong pair. This sample reminder is a chance to review your next roadmap step.',
    href: '/roadmap', actionLabel: 'Review roadmap',
  },
  {
    id: 'team-checkin', category: 'collaboration', roles: founders, minutesAgo: 5000,
    title: 'A small team check-in can go a long way',
    description: 'This sample collaboration update invites each teammate to share one completed task, one blocker, and one next step before planning more work.',
    href: '/roadmap?join=1&joinView=founder', actionLabel: 'Open founder workspace',
  },
  {
    id: 'milestone-reflection', category: 'roadmap', roles: founders, minutesAgo: 12000,
    title: 'Pause, reflect, and plan the next milestone',
    description: 'A sample milestone review asks what you learned and which assumption needs testing next. Keep that learning close as your roadmap takes shape.',
    href: '/roadmap', actionLabel: 'Visit roadmaps',
  },
].map((entry) => Object.freeze({ ...entry, id: `sample:v1:${entry.id}`, roles: Object.freeze([...entry.roles]), isSample: true })))
