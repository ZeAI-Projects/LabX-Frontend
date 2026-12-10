import { createSafeStorage, localStore } from '../../../services/storage/local_storage.js'
import { OPPORTUNITY_PREVIEWS } from './opportunity_previews.js'
import { REVIEW_DEMO_ID } from '../../authentication/services/review_demo_config.js'
import { REVIEW_DEMO_EVENT_DETAILS } from '../../authentication/services/review_demo_catalog.js'

export const EVENT_CATEGORIES = ['Hackathon', 'Workshop', 'Webinar', 'Training', 'Incubator', 'Accelerator', 'Residency', 'Mentoring', 'Job', 'Internship', 'Grant', 'Funding opportunity', 'Pitch event', 'Sponsored challenge', 'Community event', 'Guild event', 'Opportunity']
export const EVENT_STORAGE_KEY = 'labx.demo.events.v1'
export const EVENT_CHANGE_EVENT = 'labx:events-change'
export const MAX_CERTIFICATE_BYTES = 1024 * 1024
export const REPORT_REASONS = ['Incorrect or outdated information', 'Misleading listing', 'Inappropriate content', 'Other']

const defaults = {
  type: 'event', organizer: 'LabX Community', contact: 'Organizer contact is not available.',
  timezone: 'Asia/Kolkata', format: 'Online', location: 'Online · meeting room available at the event', city: null,
  roles: ['founder', 'mentor'], eligibility: 'LabX founders and mentors', fee: 'Free', prize: null,
  sponsored: false, capacity: 100, available: 24,
  registrationMethod: 'internal', registrationUrl: null, paymentUrl: null, feeAmount: 0,
}

// Fixed sample dates are intentional: expired listings move to Past instead of silently shifting.
export const MOCK_EVENTS = [
  {
    id: 'prototype-hackathon', category: 'Hackathon', title: 'Build for Impact Hackathon',
    description: 'Turn a meaningful problem into a working prototype with a weekend of building, mentor feedback, and a community showcase.',
    schedule: 'Day 1: team formation and problem framing. Day 2: prototype builds, mentor clinics, and a final showcase.',
    startsAt: '2026-10-20T09:00:00+05:30', endsAt: '2026-10-21T18:00:00+05:30', deadline: '2026-10-19T18:00:00+05:30',
    format: 'Hybrid', location: 'Innovation Hub, Bengaluru / online', city: 'Bengaluru', capacity: 120, available: 38,
    prize: 'Prototype feedback and a showcase slot · benefits', sponsored: true, sponsor: 'LabX Innovation Partners',
  },
  {
    id: 'customer-workshop', category: 'Workshop', title: 'Customer Discovery Masterclass',
    description: 'Practice interview techniques, test your assumptions, and leave with a focused plan for your next five customer conversations.',
    schedule: '10:00: discovery principles. 10:45: interview practice. 11:30: questions and next steps.',
    startsAt: '2026-10-18T10:00:00+05:30', endsAt: '2026-10-18T12:00:00+05:30', deadline: '2026-10-17T18:00:00+05:30',
    organizer: 'LabX Learning Studio',
  },
  {
    id: 'mentor-circle', category: 'Mentoring', title: 'Mentor Exchange Circle',
    description: 'A peer circle for mentors to share useful frameworks, discuss founder support, and exchange lessons from their practice.',
    schedule: '16:00: introductions. 16:20: case discussion. 17:00: peer exchange.',
    startsAt: '2026-10-24T16:00:00+05:30', endsAt: '2026-10-24T17:30:00+05:30', deadline: '2026-10-23T18:00:00+05:30',
    roles: ['mentor'], eligibility: 'Mentor accounts only', capacity: 20, available: 7,
  },
  {
    id: 'impact-grant', category: 'Grant', title: 'Early Impact Grant Opportunity',
    description: 'Explore a grant for founders testing solutions with social impact. Prepare a problem statement, prototype summary, and proposed validation plan.',
    schedule: 'Application window ends 22 October. review briefing takes place 28 October.',
    startsAt: '2026-10-28T11:00:00+05:30', endsAt: '2026-10-28T12:00:00+05:30', deadline: '2026-10-22T18:00:00+05:30',
    roles: ['founder'], eligibility: 'Founder accounts with an early-stage impact idea', capacity: null, available: null,
    prize: 'Illustrative prototype support grant; funding is not awarded through this listing',
  },
  {
    id: 'residency-opportunity', category: 'Residency', title: 'Founder Residency Open House',
    description: 'Meet a venture studio team, explore the residency program, and learn how structured founder support could fit your next stage.',
    schedule: '14:00: studio introduction. 14:30: program walkthrough. 15:00: open questions.',
    startsAt: '2026-11-02T14:00:00+05:30', endsAt: '2026-11-02T16:00:00+05:30', deadline: '2026-10-30T18:00:00+05:30',
    format: 'In person', location: 'Venture Studio, Bengaluru', city: 'Bengaluru', roles: ['founder'], eligibility: 'Founder accounts',
  },
  {
    id: 'climate-sprint', category: 'Hackathon', title: 'Climate Sprint: Cohort Full',
    description: 'A focused prototype sprint for climate solutions. This cohort has reached capacity; registration is unavailable.',
    schedule: '09:00: challenge briefing. 11:00: build sessions. 17:00: showcase.',
    startsAt: '2026-10-25T09:00:00+05:30', endsAt: '2026-10-25T18:00:00+05:30', deadline: '2026-10-24T18:00:00+05:30',
    capacity: 40, available: 0,
  },
  {
    id: 'showcase-closed', category: 'Opportunity', title: 'Founder Showcase: Applications Closed',
    description: 'A pitch showcase for early-stage founders. The application window has closed, and the event is still upcoming.',
    schedule: '17:00: pitches. 18:00: panel feedback and networking.',
    startsAt: '2026-10-23T17:00:00+05:30', endsAt: '2026-10-23T19:00:00+05:30', deadline: '2026-10-12T18:00:00+05:30',
    roles: ['founder'], eligibility: 'Founder accounts',
  },
  {
    id: 'past-pitch-workshop', category: 'Workshop', title: 'Pitch Practice: October Edition',
    description: 'A past community workshop exploring story structure, clear problem statements, and concise founder pitches.',
    schedule: '15:00: pitch structure. 15:30: practice rounds. 16:30: feedback.',
    startsAt: '2026-10-07T15:00:00+05:30', endsAt: '2026-10-07T17:00:00+05:30', deadline: '2026-10-06T18:00:00+05:30',
  },
  {
    id: 'founder-research-briefing', category: 'Internship', title: 'Founder Research Fellowship Briefing',
    description: 'Preview a research fellowship and explore how customer interviews can shape an early venture.',
    schedule: '15:00: fellowship overview. 15:30: research exercise. 16:00: questions.',
    startsAt: '2026-11-27T15:00:00+05:30', endsAt: '2026-11-27T16:30:00+05:30', deadline: '2026-11-26T18:00:00+05:30',
  },
  {
    id: 'founder-demo-night', category: 'Pitch event', title: 'Founder Demo Night',
    description: 'A showcase where founders can practice a short product demo and receive peer feedback.',
    schedule: '17:00: introductions. 17:20: product demos. 18:30: peer feedback.',
    startsAt: '2026-12-04T17:00:00+05:30', endsAt: '2026-12-04T19:00:00+05:30', deadline: '2026-12-03T18:00:00+05:30',
  },
  {
    id: 'venture-residency-briefing', category: 'Residency', title: 'Venture Residency Preview',
    description: 'Explore a founder residency, its working sessions, and the kinds of support an early team may need.',
    schedule: '11:00: program overview. 11:30: founder roundtable. 12:00: next steps.',
    startsAt: '2026-12-12T11:00:00+05:30', endsAt: '2026-12-12T12:30:00+05:30', deadline: '2026-12-11T18:00:00+05:30',
  },
  {
    id: 'winter-build-week', category: 'Hackathon', title: 'Winter Build Week',
    description: 'Join a week of focused prototyping with daily mentor check-ins, peer reviews, and a closing product showcase.',
    schedule: '8 December: kickoff and team formation. 9–11 December: build sessions and mentor clinics. 12 December: final demos.',
    startsAt: '2026-12-08T09:00:00+05:30', endsAt: '2026-12-12T18:00:00+05:30', deadline: '2026-12-07T18:00:00+05:30',
    format: 'Hybrid', location: 'Innovation Hub, Bengaluru / online', city: 'Bengaluru', capacity: 80, available: 12,
    sponsored: true, sponsor: 'LabX Innovation Partners', prize: 'Mentor feedback and a community showcase slot',
  },
  {
    id: 'ai-guild-open-studio', category: 'Guild event', title: 'AI Guild Open Studio',
    description: 'Work alongside fellow builders on small AI experiments, share progress, and get feedback during open studio hours.',
    schedule: '9–11 December: studio open daily from 10:00 to 18:00, with a group review at 16:00.',
    startsAt: '2026-12-09T10:00:00+05:30', endsAt: '2026-12-11T18:00:00+05:30', deadline: '2026-12-08T18:00:00+05:30',
    organizer: 'LabX AI Guild', capacity: 60, available: 18,
  },
  {
    id: 'mvp-validation-workshop', category: 'Workshop', title: 'MVP Validation Workshop',
    description: 'Turn your riskiest product assumptions into practical experiments and leave with a one-week validation plan.',
    schedule: '10:00: assumption mapping. 10:45: experiment design. 11:30: peer review and next steps.',
    startsAt: '2026-12-13T10:00:00+05:30', endsAt: '2026-12-13T12:00:00+05:30', deadline: '2026-12-12T18:00:00+05:30',
    organizer: 'LabX Learning Studio', capacity: 50, available: 16,
  },
  {
    id: 'ai-product-webinar', category: 'Webinar', title: 'Building Your First AI Product',
    description: 'Explore how to scope a useful AI feature, evaluate its output, and plan a small pilot with early users.',
    schedule: '16:00: product walkthrough. 16:30: evaluation examples. 17:00: live questions.',
    startsAt: '2026-12-16T16:00:00+05:30', endsAt: '2026-12-16T17:30:00+05:30', deadline: '2026-12-15T18:00:00+05:30',
    organizer: 'LabX AI Guild', capacity: 200, available: 84,
  },
  {
    id: 'go-to-market-office-hours', category: 'Mentoring', title: 'Go-to-Market Office Hours',
    description: 'Bring your positioning, launch, or distribution questions to a small-group session with experienced startup mentors.',
    schedule: '14:00: introductions. 14:15: focused mentoring rounds. 15:15: action plans.',
    startsAt: '2026-12-18T14:00:00+05:30', endsAt: '2026-12-18T15:30:00+05:30', deadline: '2026-12-17T18:00:00+05:30',
    organizer: 'LabX Mentor Network', capacity: 20, available: 6,
  },
  {
    id: 'december-builders-mixer', category: 'Community event', title: 'December Builders Mixer',
    description: 'Meet founders, mentors, and investors, share what you are building, and find collaborators for your next experiment.',
    schedule: '17:00: welcome. 17:30: founder introductions. 18:00: small-group conversations.',
    startsAt: '2026-12-20T17:00:00+05:30', endsAt: '2026-12-20T19:00:00+05:30', deadline: '2026-12-19T18:00:00+05:30',
    format: 'In person', location: 'Community Hub, Bengaluru', city: 'Bengaluru', capacity: 80, available: 32,
    roles: ['founder', 'mentor', 'investor'], eligibility: 'Founder, mentor and investor accounts',
  },
  {
    id: 'pitch-deck-clinic', category: 'Pitch event', title: 'Pitch Deck Feedback Clinic',
    description: 'Present a short venture story and receive practical feedback on your problem, product, traction, and next milestone.',
    schedule: '15:00: pitch tips. 15:30: five-minute presentations. 16:30: panel feedback.',
    startsAt: '2026-12-22T15:00:00+05:30', endsAt: '2026-12-22T17:00:00+05:30', deadline: '2026-12-21T18:00:00+05:30',
    format: 'Hybrid', location: 'Community Studio, Chennai / online', city: 'Chennai', capacity: 40, available: 14,
    roles: ['founder', 'mentor', 'investor'], eligibility: 'Founder, mentor and investor accounts', prize: 'Individual pitch feedback from the panel',
  },
  {
    id: 'product-metrics-bootcamp', category: 'Training', title: 'Product Metrics Bootcamp',
    description: 'Practice choosing useful product metrics, sketching a simple funnel, and turning early usage signals into decisions.',
    schedule: '10:00: metric selection. 11:00: funnel exercise. 12:00: dashboard review.',
    startsAt: '2026-12-27T10:00:00+05:30', endsAt: '2026-12-27T13:00:00+05:30', deadline: '2026-12-26T18:00:00+05:30',
    organizer: 'LabX Learning Studio', capacity: 40, available: 0,
  },
  {
    id: 'new-year-prototype-sprint', category: 'Hackathon', title: 'New Year Prototype Sprint',
    description: 'Start the year by turning one focused problem into a working demo with a weekend of building and mentor support.',
    schedule: '5 January: challenge briefing and prototype builds. 6 January: user feedback, refinements, and demos.',
    startsAt: '2027-01-05T09:00:00+05:30', endsAt: '2027-01-06T18:00:00+05:30', deadline: '2027-01-04T18:00:00+05:30',
    format: 'Hybrid', location: 'Innovation Hub, Bengaluru / online', city: 'Bengaluru', capacity: 120, available: 76,
    sponsored: true, sponsor: 'LabX Innovation Partners', prize: 'Prototype reviews and a showcase slot',
  },
  {
    id: 'seed-funding-roundtable', category: 'Funding opportunity', title: 'Seed Funding Readiness Roundtable',
    description: 'Discuss funding readiness, investor conversations, and the materials an early team can prepare. This mock session does not offer funding.',
    schedule: '16:00: readiness checklist. 16:30: founder and investor discussion. 17:15: questions.',
    startsAt: '2027-01-08T16:00:00+05:30', endsAt: '2027-01-08T17:30:00+05:30', deadline: '2027-01-07T18:00:00+05:30',
    roles: ['founder', 'mentor', 'investor'], eligibility: 'Founder, mentor and investor accounts', capacity: 60, available: 35,
  },
  {
    id: 'spring-incubator-open-house', category: 'Incubator', title: 'Spring Incubator Open House',
    description: 'Meet the program team and explore a sample incubator journey, from problem validation to a first pilot.',
    schedule: '11:00: program introduction. 11:30: milestone walkthrough. 12:00: founder questions.',
    startsAt: '2027-01-12T11:00:00+05:30', endsAt: '2027-01-12T12:30:00+05:30', deadline: '2027-01-11T18:00:00+05:30',
    organizer: 'LabX Venture Studio', format: 'In person', location: 'Community Studio, Chennai', city: 'Chennai',
    roles: ['founder'], eligibility: 'Founder accounts exploring an early-stage venture', capacity: 50, available: 28,
  },
  {
    id: 'accessible-products-challenge', category: 'Sponsored challenge', title: 'Accessible Products Design Challenge',
    description: 'Design a more accessible everyday product experience with guided exercises, team critique, and a community showcase.',
    schedule: '09:00: challenge briefing. 10:00: design sprint. 14:00: accessibility review. 16:00: presentations.',
    startsAt: '2027-01-16T09:00:00+05:30', endsAt: '2027-01-16T17:00:00+05:30', deadline: '2027-01-15T18:00:00+05:30',
    sponsored: true, sponsor: 'LabX Innovation Partners', capacity: 100, available: 64,
    prize: 'Design feedback and a community showcase mention',
  },
  ...OPPORTUNITY_PREVIEWS,
].map((event) => Object.freeze({ ...defaults, ...event }))

const DEMO_PAGINATION_EVENTS = [
  {
    id: 'demo-interview-lab', category: 'Workshop', title: 'Founders Lab: Customer Interviews',
    description: 'A hands-on session for practicing concise customer interviews and organizing useful founder notes.',
    schedule: '10:00: interview prompts. 10:45: paired practice. 11:30: reflection.',
    startsAt: '2026-11-18T10:00:00+05:30', endsAt: '2026-11-18T12:00:00+05:30', deadline: '2026-11-17T18:00:00+05:30',
  },
  {
    id: 'demo-prototype-qa', category: 'Webinar', title: 'Prototype Validation Q&A',
    description: 'A webinar covering lightweight ways to gather feedback on an early product prototype.',
    schedule: '14:00: validation basics. 14:30: feedback review. 15:00: questions.',
    startsAt: '2026-11-20T14:00:00+05:30', endsAt: '2026-11-20T15:00:00+05:30', deadline: '2026-11-19T18:00:00+05:30',
  },
  {
    id: 'demo-founder-story', category: 'Training', title: 'Founder Storytelling Practice',
    description: 'Practice explaining a customer problem, your approach, and the next step in a clear short story.',
    schedule: '11:00: story structure. 11:45: short practice rounds. 12:30: peer feedback.',
    startsAt: '2026-11-22T11:00:00+05:30', endsAt: '2026-11-22T13:00:00+05:30', deadline: '2026-11-21T18:00:00+05:30',
  },
  {
    id: 'demo-demo-day-prep', category: 'Pitch event', title: 'Demo Day Preparation Circle',
    description: 'A founder meetup to rehearse product demos and exchange practical presentation feedback.',
    schedule: '16:00: demo setup. 16:30: practice presentations. 17:30: group feedback.',
    startsAt: '2026-11-24T16:00:00+05:30', endsAt: '2026-11-24T18:00:00+05:30', deadline: '2026-11-23T18:00:00+05:30',
  },
  {
    id: 'demo-mentor-office-hours', category: 'Mentoring', title: 'Mentor Office Hours: Go-to-Market',
    description: 'A mentoring session for discussing early customer segments and go-to-market experiments.',
    schedule: '12:00: introductions. 12:15: small-group discussions. 13:15: next steps.',
    startsAt: '2026-11-26T12:00:00+05:30', endsAt: '2026-11-26T13:30:00+05:30', deadline: '2026-11-25T18:00:00+05:30',
  },
  {
    id: 'demo-incubator-walkthrough', category: 'Incubator', title: 'Impact Incubator Walkthrough',
    description: 'Explore a incubator journey and the milestones an early impact venture may consider.',
    schedule: '17:00: program overview. 17:30: founder questions. 18:00: closing notes.',
    startsAt: '2026-11-29T17:00:00+05:30', endsAt: '2026-11-29T18:30:00+05:30', deadline: '2026-11-28T18:00:00+05:30',
  },
  {
    id: 'demo-product-meetup', category: 'Community event', title: 'Product Builders Meetup',
    description: 'A community meetup for sharing product questions and learning from other early-stage teams.',
    schedule: '10:00: introductions. 10:30: peer problem-solving. 11:45: closing round.',
    startsAt: '2026-12-02T10:00:00+05:30', endsAt: '2026-12-02T12:00:00+05:30', deadline: '2026-12-01T18:00:00+05:30',
  },
  {
    id: 'demo-funding-readiness', category: 'Funding opportunity', title: 'Startup Funding Readiness Session',
    description: 'A information session about organizing a clear funding-readiness story; no funding is offered.',
    schedule: '15:00: readiness overview. 15:45: materials. 16:15: questions.',
    startsAt: '2026-12-06T15:00:00+05:30', endsAt: '2026-12-06T16:30:00+05:30', deadline: '2026-12-05T18:00:00+05:30',
  },
  {
    id: 'demo-accelerator-clinic', category: 'Accelerator', title: 'Prototype to Pilot Clinic',
    description: 'A clinic to map a small prototype into a focused pilot plan and measurable learning goals.',
    schedule: '14:00: pilot planning. 14:45: group review. 15:30: next steps.',
    startsAt: '2026-12-10T14:00:00+05:30', endsAt: '2026-12-10T16:00:00+05:30', deadline: '2026-12-09T18:00:00+05:30',
  },
  {
    id: 'demo-year-end-showcase', category: 'Pitch event', title: 'Year-End Founder Showcase',
    description: 'A showcase for founders to share a recent lesson, a small product milestone, and what comes next.',
    schedule: '11:00: founder demos. 12:00: community discussion. 12:45: closing.',
    startsAt: '2026-12-15T11:00:00+05:30', endsAt: '2026-12-15T13:00:00+05:30', deadline: '2026-12-14T18:00:00+05:30',
  },
].map((event) => Object.freeze({ ...defaults, roles: ['founder'], eligibility: 'Founder accounts', ...event }))
export const DEMO_FOUNDER_EVENTS = Object.freeze([...MOCK_EVENTS, ...DEMO_PAGINATION_EVENTS])
export const REVIEW_DEMO_EVENTS = Object.freeze([
  ...DEMO_FOUNDER_EVENTS,
  ...REVIEW_DEMO_EVENT_DETAILS.map(event => Object.freeze({ ...defaults, ...event })),
])

export const EVENT_CITIES = Object.freeze([...new Set(MOCK_EVENTS.map((event) => event.city).filter(Boolean))].sort((a, b) => a.localeCompare(b)))

const DEMO_EVENT_ACTIVITY = Object.freeze({
  registrations: {
    'customer-workshop': { eventId: 'customer-workshop', status: 'registered', registeredAt: '2026-10-17T10:00:00+05:30', reminder: false, method: 'internal' },
    'prototype-hackathon': { eventId: 'prototype-hackathon', status: 'registered', registeredAt: '2026-10-19T10:00:00+05:30', reminder: false, method: 'internal' },
    'founder-demo-night': { eventId: 'founder-demo-night', status: 'registered', registeredAt: '2026-10-23T10:00:00+05:30', reminder: true, method: 'internal' },
  },
  outcomes: {
    'customer-workshop': {
      status: 'completed', participation: 'attended', notes: 'Practiced customer interview questions with other founders.',
      award: '', feedback: 'The interview exercise gave me a clear next step.', rating: 5, certificate: null,
      updatedAt: '2026-10-18T07:00:00.000Z',
    },
    'prototype-hackathon': {
      status: 'completed', participation: 'completed', notes: 'Built and shared a sample prototype with the community.',
      award: 'Sample showcase mention', feedback: 'Mentor feedback helped us simplify the prototype.',
      rating: 5, certificate: { name: 'sample-hackathon-certificate.pdf', size: 14, type: 'application/pdf', dataUrl: 'data:application/pdf;base64,JVBERi0xLjQKJSVFT0Y=' },
      updatedAt: '2026-10-21T12:45:00.000Z',
    },
  },
  savedEvents: {
    'impact-grant': { eventId: 'impact-grant', savedAt: '2026-10-12T10:00:00+05:30' },
    'founder-research-briefing': { eventId: 'founder-research-briefing', savedAt: '2026-10-25T10:00:00+05:30' },
  },
})

export function eventPhase(event, now = Date.now()) {
  if (Date.parse(event.endsAt) <= now) return 'past'
  return Date.parse(event.startsAt) <= now ? 'ongoing' : 'upcoming'
}

export function getSafeEventLink(value) {
  if (typeof value !== 'string' || value.length > 2048) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

export function getTrackingStatus(event, registration, outcome, now = Date.now()) {
  if (!registration) return 'Not registered'
  if (registration.status === 'external_pending') return 'Registration pending'
  if (outcome?.status === 'completed') return 'Completed'
  return { upcoming: 'Upcoming', ongoing: 'Ongoing', past: 'Past' }[eventPhase(event, now)]
}

export function getRegistrationAvailability(event, user, registration, now = Date.now()) {
  if (!event) return { allowed: false, label: 'Listing unavailable' }
  if (registration?.status === 'registered') return { allowed: false, label: 'Registered' }
  if (event.type === 'announcement') return { allowed: false, label: 'Information only' }
  if (!user?.id || !event.roles?.includes(user.role)) return { allowed: false, label: 'Not eligible' }
  if (eventPhase(event, now) === 'past') return { allowed: false, label: 'Event ended' }
  if (!Number.isFinite(Date.parse(event.deadline)) || Date.parse(event.deadline) <= now || Date.parse(event.startsAt) <= now) {
    return { allowed: false, label: 'Registration closed' }
  }
  if (event.available !== null && event.available <= 0) return { allowed: false, label: 'Fully booked' }
  if (event.registrationMethod === 'external') {
    if (!getSafeEventLink(event.registrationUrl)) return { allowed: false, label: 'Registration unavailable' }
    return { allowed: true, label: registration?.status === 'external_pending' ? 'Continue registration' : 'Register externally' }
  }
  return { allowed: true, label: 'Register' }
}

export function selectEvents(events, {
  query = '', category = 'all', format = 'all', view = 'upcoming', broadcast = 'all', sort = 'soonest', myPeriod = 'all', savedPeriod = 'all',
  dateFrom = '', dateTo = '', location = '', eligibility = 'all', fee = 'all', prizes = 'all', sponsored = 'all',
} = {}, registrations = {}, now = Date.now(), user = null, outcomes = {}, savedEvents = {}) {
  const search = query.trim().toLowerCase()
  return events.filter((event) => {
    const phase = eventPhase(event, now)
    const completed = registrations[event.id]?.status === 'registered' && outcomes[event.id]?.status === 'completed'
    // Announcements stay in the discovery feed throughout their publication window.
    const discoveryPhase = event.type === 'announcement' && phase === 'ongoing' ? 'upcoming' : phase
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: event.timezone || 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(event.startsAt))
    const visible = view === 'saved' ? Boolean(savedEvents[event.id]) && (savedPeriod === 'all' || phase === savedPeriod) : view === 'my'
      ? Boolean(registrations[event.id]) && (myPeriod === 'all' || (myPeriod === 'past' ? phase === 'past' : myPeriod === 'completed' ? completed : !completed && phase === myPeriod))
      : view === 'completed' ? completed : discoveryPhase === view
    return (!search || `${event.title} ${event.organizer} ${event.description} ${event.category} ${event.location}`.toLowerCase().includes(search))
      && (category === 'all' || event.category === category)
      && (format === 'all' || event.format === format)
      && (broadcast === 'all' || event.type === broadcast)
      && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo)
      && (!location.trim() || event.city?.toLowerCase() === location.trim().toLowerCase())
      && (eligibility !== 'eligible' || Boolean(user?.id && event.roles?.includes(user.role)))
      && (fee === 'all' || (fee === 'paid' ? event.feeAmount > 0 : event.feeAmount === 0))
      && (prizes !== 'with-prizes' || Boolean(event.prize))
      && (sponsored === 'all' || (sponsored === 'sponsored' ? event.sponsored : !event.sponsored))
      && visible
  }).sort((a, b) => (Date.parse(a.startsAt) - Date.parse(b.startsAt)) * (sort === 'latest' ? -1 : 1))
}

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const entries = (value) => isRecord(value) ? Object.entries(value) : []
const isDemoFounder = (user) => user?.id === 'demo-founder' && user?.role === 'founder'
const isIsoDate = (value) => typeof value === 'string'
  && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
  && Number.isFinite(Date.parse(value))

function certificateFor(value) {
  if (value === null || value === undefined) return null
  const types = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
  if (!isRecord(value) || !types.includes(value.type) || typeof value.name !== 'string'
    // eslint-disable-next-line no-control-regex -- Reject control characters in uploaded filenames.
    || !value.name.trim() || value.name.length > 180 || /[\\/\u0000-\u001f]/.test(value.name)
    || !Number.isSafeInteger(value.size) || value.size < 1 || value.size > MAX_CERTIFICATE_BYTES
    || typeof value.dataUrl !== 'string' || value.dataUrl.length > Math.ceil(MAX_CERTIFICATE_BYTES / 3) * 4 + 80) {
    throw new Error('Use a PDF, JPG, PNG or WebP certificate up to 1 MB.')
  }
  const prefix = `data:${value.type};base64,`
  const encoded = value.dataUrl.slice(prefix.length)
  if (!value.dataUrl.startsWith(prefix) || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) {
    throw new Error('This certificate could not be read. Choose the file again.')
  }
  const binary = atob(encoded)
  const signatureValid = value.type === 'application/pdf' ? binary.startsWith('%PDF-')
    : value.type === 'image/png' ? binary.startsWith('\x89PNG\r\n\x1a\n')
      : value.type === 'image/jpeg' ? binary.startsWith('\xff\xd8\xff')
        : binary.startsWith('RIFF') && binary.slice(8, 12) === 'WEBP'
  if (binary.length !== value.size || !signatureValid) throw new Error('The certificate contents do not match its file type.')
  return { name: value.name.trim(), size: value.size, type: value.type, dataUrl: value.dataUrl }
}

function outcomeFor(value) {
  if (!isRecord(value) || !['attended', 'completed'].includes(value.participation)) throw new Error('Select your participation status.')
  const result = { participation: value.participation }
  for (const [key, max] of [['notes', 2000], ['award', 200], ['feedback', 2000]]) {
    const text = value[key] ?? ''
    if (typeof text !== 'string' || text.length > max) throw new Error(`Keep ${key} to ${max} characters.`)
    result[key] = text.trim()
  }
  if (value.rating !== null && value.rating !== undefined && (!Number.isInteger(value.rating) || value.rating < 1 || value.rating > 5)) {
    throw new Error('Choose a rating from 1 to 5.')
  }
  return { ...result, rating: value.rating ?? null, certificate: certificateFor(value.certificate) }
}

export function createEventStore({ storage = localStore, now = Date.now, events } = {}) {
  const store = storage?.readJSON ? storage : createSafeStorage(storage)
  const keyFor = (user) => {
    if (!user?.id) throw new Error('Log in to save an event.')
    return `${EVENT_STORAGE_KEY}:${encodeURIComponent(user.id)}`
  }
  function read(user) {
    const catalog = events ?? getEventCatalogForUser(user)
    const stored = store.readJSON(keyFor(user), null)
    const demoPreview = isDemoFounder(user) && stored?.demoPreview !== false
    const data = demoPreview
      ? stored?.demoPreview === true ? stored : {
        ...DEMO_EVENT_ACTIVITY,
        ...(isRecord(stored) ? stored : {}),
        registrations: { ...DEMO_EVENT_ACTIVITY.registrations, ...Object.fromEntries(entries(stored?.registrations)) },
        outcomes: { ...DEMO_EVENT_ACTIVITY.outcomes, ...Object.fromEntries(entries(stored?.outcomes)) },
        savedEvents: { ...DEMO_EVENT_ACTIVITY.savedEvents, ...Object.fromEntries(entries(stored?.savedEvents)) },
        demoPreview: true,
      }
      : stored ?? {}
    // Read only valid records from this account's known listings. A corrupt date
    // must not reach the details formatter, and unknown IDs must not inflate counts.
    const registrations = Object.fromEntries(entries(data?.registrations).flatMap(([id, record]) => {
      const event = catalog.find((item) => item.id === id && item.type === 'event')
      const method = record?.method ?? 'internal'
      if (!event || !isRecord(record) || record.eventId !== id
        || !['registered', 'external_pending'].includes(record.status)
        || !isIsoDate(record.registeredAt) || typeof record.reminder !== 'boolean'
        || method !== (event.registrationMethod ?? 'internal')
        || record.status === 'external_pending' && (method !== 'external' || record.reminder)
        || method === 'external' && record.status === 'registered' && (typeof record.confirmationReference !== 'string'
          || !record.confirmationReference.trim() || record.confirmationReference.length > 120)) return []
      return [[id, {
        eventId: id, status: record.status, registeredAt: record.registeredAt, reminder: record.reminder, method,
        ...(method === 'external' && record.status === 'registered' ? { confirmationReference: record.confirmationReference.trim() } : {}),
      }]]
    }))
    const reports = entries(data?.reports).filter(([id, record]) =>
      catalog.some((event) => event.id === id) && isRecord(record)
      && REPORT_REASONS.includes(record.reason) && typeof record.notes === 'string'
      && record.notes.length <= 500 && isIsoDate(record.reportedAt))
    const outcomes = Object.fromEntries(entries(data?.outcomes).flatMap(([id, record]) => {
      const event = catalog.find((item) => item.id === id)
      if (registrations[id]?.status !== 'registered' || record?.status !== 'completed' || !isIsoDate(record.updatedAt)
        || Date.parse(record.updatedAt) < Date.parse(event.startsAt)
        || Date.parse(record.updatedAt) < Date.parse(registrations[id].registeredAt)) return []
      try {
        return [[id, { ...outcomeFor(record), status: 'completed', updatedAt: record.updatedAt }]]
      } catch {
        return []
      }
    }))
    const savedEvents = Object.fromEntries(entries(data?.savedEvents).flatMap(([id, record]) => {
      if (!catalog.some((event) => event.id === id && event.type === 'event') || !isRecord(record)
        || record.eventId !== id || !isIsoDate(record.savedAt)) return []
      return [[id, { eventId: id, savedAt: record.savedAt }]]
    }))
    return {
      registrations,
      reports: Object.fromEntries(reports.map(([id, record]) => [id, {
        reason: record.reason, notes: record.notes, reportedAt: record.reportedAt,
      }])),
      outcomes,
      savedEvents,
      ...(demoPreview ? { demoPreview: true } : {}),
    }
  }
  function findEvent(id, user) {
    const event = (events ?? getEventCatalogForUser(user)).find((item) => item.id === id)
    if (!event) throw new Error('This listing is unavailable.')
    return event
  }
  function write(user, data, strict = false) {
    if (strict) store.writeJSONStrict(keyFor(user), data)
    else store.writeJSON(keyFor(user), data)
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENT_CHANGE_EVENT, { detail: { userId: user.id } }))
  }
  function requireAvailable(event, user, registration) {
    const availability = getRegistrationAvailability(event, user, registration, now())
    if (!availability.allowed) throw new Error(availability.label)
  }
  return {
    read,
    setSaved(user, eventId, saved) {
      const event = findEvent(eventId, user)
      const data = read(user)
      if (event.type !== 'event') throw new Error('This listing is unavailable.')
      if (typeof saved !== 'boolean') throw new Error('Choose whether to save this event.')
      if (Boolean(data.savedEvents[eventId]) === saved) return data.savedEvents[eventId] ?? null
      if (saved) data.savedEvents[eventId] = { eventId, savedAt: new Date(now()).toISOString() }
      else delete data.savedEvents[eventId]
      write(user, data, true)
      return data.savedEvents[eventId] ?? null
    },
    register(user, eventId) {
      const event = findEvent(eventId, user)
      const data = read(user)
      if (data.registrations[eventId]?.status === 'registered') return data.registrations[eventId]
      requireAvailable(event, user, null)
      if (event.registrationMethod === 'external') throw new Error('Continue registration on the organizer preview, then save your confirmation.')
      const registration = { eventId, registeredAt: new Date(now()).toISOString(), reminder: false, status: 'registered', method: 'internal' }
      data.registrations[eventId] = registration
      write(user, data)
      return registration
    },
    beginExternal(user, eventId) {
      const event = findEvent(eventId, user)
      const data = read(user)
      if (data.registrations[eventId]?.status === 'registered') return data.registrations[eventId]
      requireAvailable(event, user, data.registrations[eventId])
      if (event.registrationMethod !== 'external') throw new Error('Register for this event on LabX.')
      if (data.registrations[eventId]) return data.registrations[eventId]
      const registration = { eventId, registeredAt: new Date(now()).toISOString(), reminder: false, status: 'external_pending', method: 'external' }
      data.registrations[eventId] = registration
      write(user, data)
      return registration
    },
    confirmExternal(user, eventId, reference) {
      const event = findEvent(eventId, user)
      const data = read(user)
      if (event.registrationMethod !== 'external') throw new Error('Register for this event on LabX.')
      if (data.registrations[eventId]?.status === 'registered') return data.registrations[eventId]
      if (data.registrations[eventId]?.status !== 'external_pending') throw new Error('Start the external registration first.')
      requireAvailable(event, user, data.registrations[eventId])
      if (typeof reference !== 'string' || !reference.trim() || reference.length > 120) throw new Error('Enter a confirmation reference of 1 to 120 characters.')
      const registration = { ...data.registrations[eventId], status: 'registered', confirmationReference: reference.trim() }
      data.registrations[eventId] = registration
      write(user, data)
      return registration
    },
    setReminder(user, eventId, enabled) {
      const event = findEvent(eventId, user)
      const data = read(user)
      if (data.registrations[eventId]?.status !== 'registered') throw new Error('Register before saving a reminder.')
      if (enabled && eventPhase(event, now()) === 'past') throw new Error('This event has ended.')
      data.registrations[eventId] = { ...data.registrations[eventId], reminder: Boolean(enabled) }
      write(user, data)
      return data.registrations[eventId]
    },
    saveOutcome(user, eventId, value) {
      const event = findEvent(eventId, user)
      const data = read(user)
      if (data.registrations[eventId]?.status !== 'registered') throw new Error('Confirm registration before recording participation.')
      if (!event.roles.includes(user.role)) throw new Error('Not eligible')
      if (Date.parse(event.startsAt) > now()) throw new Error('Record participation after the event starts.')
      const outcome = { ...outcomeFor(value), status: 'completed', updatedAt: new Date(now()).toISOString() }
      data.outcomes[eventId] = outcome
      write(user, data)
      return outcome
    },
    report(user, eventId, reason, notes = '') {
      findEvent(eventId, user)
      if (!REPORT_REASONS.includes(reason)) throw new Error('Select a reason for this report.')
      if (String(notes).length > 500) throw new Error('Keep report details to 500 characters.')
      const data = read(user)
      data.reports[eventId] = { reason, notes: String(notes).trim(), reportedAt: new Date(now()).toISOString() }
      write(user, data)
      return data.reports[eventId]
    },
  }
}

export const eventStore = createEventStore()
const demoFounderEventStore = createEventStore({ events: DEMO_FOUNDER_EVENTS })

export function getEventCatalogForUser(user) {
  if (user?.id === REVIEW_DEMO_ID && user.role === 'founder') return REVIEW_DEMO_EVENTS
  return isDemoFounder(user) ? DEMO_FOUNDER_EVENTS : MOCK_EVENTS
}

export function getEventStoreForUser(user) {
  return isDemoFounder(user) ? demoFounderEventStore : eventStore
}
