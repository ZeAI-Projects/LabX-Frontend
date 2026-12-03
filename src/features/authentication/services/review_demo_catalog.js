import { DOMAIN_OPTIONS } from '../../assessment/services/mock_assessment.js'

// Stable fixture IDs let existing review accounts receive new examples without
// replacing edited projects, completed work, or earlier event dates.
export const REVIEW_DEMO_PROJECTS = Object.freeze([
  ['greenloop', 'GreenLoop Circular Marketplace', 7, 42],
  ['learnbridge', 'LearnBridge Learning Studio', 2, 18],
  ['carepath', 'CarePath Patient Companion', 1, 7],
  ['farmwise', 'FarmWise Grower Network', 6, 3],
  ['flowpay', 'FlowPay Merchant Tools', 3, 1],
  ['citylink', 'CityLink Neighbourhood Mobility', 5, 0],
  ['securehaven', 'SecureHaven Security Workspace', 4, 12],
  ['civicgrid', 'CivicGrid Infrastructure Monitor', 8, 26],
  ['safecircle', 'SafeCircle Community Support', 9, 5],
  ['creatornest', 'CreatorNest Studio Tools', 10, 34],
  ['resiliencelab', 'ResilienceLab Equipment Readiness', 11, 51],
  ['legalbridge', 'LegalBridge Document Workspace', 12, 9],
  ['everydaykit', 'EverydayKit Reusable Essentials', 13, 21],
  ['forgesense', 'ForgeSense Factory Insights', 14, 64],
  ['shoplocal', 'ShopLocal Merchant Network', 15, 15],
  ['openlab', 'OpenLab New Venture Experiments', 16, 2],
  ['firstspark', 'FirstSpark Problem Discovery', 17, 0],
].map(([slug, name, domainChoice, completedMissions]) => Object.freeze({
  id: `review-${slug}`, slug, name, domainChoice,
  domain: DOMAIN_OPTIONS[domainChoice - 1], completedMissions,
})))

// One published role per mission, with its share of the contributor pool.
export const REVIEW_MISSION_OFFERS = [
  ['review-peer-solar', 'discover-l3-m1', 'Business analyst', 30, 'Compare the costs and coverage of three community solar programs.'],
  ['review-peer-solar', 'validate-l2-m1', 'Researcher', 40, 'Write an interview guide for residents considering shared solar.'],
  ['review-peer-solar', 'build-l2-m1', 'Product designer', 25, 'Map the steps a resident takes to compare and join a solar project.'],
  ['review-peer-skills', 'discover-l2-m3', 'Community researcher', 35, 'Summarize interviews with mentors about their first month of volunteering.'],
  ['review-peer-skills', 'validate-l1-m3', 'Researcher', 20, 'Define who to recruit for a trial of mentor matching.'],
  ['review-peer-skills', 'build-l2-m2', 'Designer', 45, 'Prototype the booking flow for a first mentoring session.'],
  ['review-peer-water', 'discover-l2-m2', 'Community researcher', 30, 'Identify what field teams need from a water sensor alert.'],
  ['review-peer-water', 'validate-l3-m2', 'Data analyst', 50, 'Design a field trial to measure how often sensor alerts need follow-up.'],
  ['review-peer-water', 'build-l3-m1', 'Developer', 40, 'Set up a prototype dashboard with sample water sensor readings.'],
  ['review-greenloop', 'build-l5-m2', 'Tester', 25, 'Test the reusable packaging return flow and document fixes.'],
  ['review-learnbridge', 'validate-l2-m2', 'Data analyst', 35, 'Group learner interview findings by the reasons people miss practice sessions.'],
  ['review-carepath', 'discover-l4-m1', 'Content writer', 20, 'Draft a plain-language description of the appointment reminder service.'],
].map(([projectId, missionId, role, percentage, description]) => ({ projectId, missionId, role, percentage, description }))

export const REVIEW_SENT_REQUESTS = [
  ['review-peer-solar', 'discover-l3-m1', 'Business analyst', 'approved', 18, 'I can compare the tariffs and eligibility rules for three community solar programs.'],
  ['review-peer-skills', 'discover-l2-m3', 'Community researcher', 'pending', 6, 'I can interview first-time mentors and summarize which onboarding steps confused them.'],
  ['review-peer-water', 'validate-l3-m2', 'Data analyst', 'pending', 2, 'I can design a sampling plan for the field trial and measure false alerts.'],
  ['review-peer-solar', 'build-l2-m1', 'Product designer', 'declined', 15, 'I would like to map how residents compare solar programs before signing up.'],
  ['review-peer-water', 'build-l3-m1', 'Developer', 'declined', 10, 'I can build a dashboard that lets the field team compare readings from several sensors.'],
].map(([projectId, missionId, role, status, hoursAgo, message]) => ({ projectId, missionId, role, status, hoursAgo, message }))

// Fixed dates: these fictional sessions become Past when they end, just like
// the rest of the event catalog. No registration is sent to an external service.
export const REVIEW_DEMO_EVENT_DETAILS = Object.freeze(REVIEW_DEMO_PROJECTS.map((project, index) => {
  const start = Date.parse('2026-12-05T10:00:00+05:30') + index * 2 * 86400000
  return Object.freeze({
    id: `review-event-${project.slug}`,
    category: ['Workshop', 'Webinar', 'Mentoring', 'Community event'][index % 4],
    title: `${project.domain} Founder Lab`,
    description: `A fictional working session for ${project.domain.toLowerCase()} founders. Explore the ${project.name} case study, compare customer research, and plan a small pilot.`,
    schedule: '10:00: case study. 10:30: practical exercise. 11:15: peer feedback and next steps.',
    startsAt: new Date(start).toISOString(), endsAt: new Date(start + 2 * 3600000).toISOString(),
    deadline: new Date(start - 86400000).toISOString(),
    roles: ['founder'], eligibility: 'Demo founder accounts',
    format: index % 3 === 0 ? 'Hybrid' : 'Online',
    location: index % 3 === 0 ? 'Demo Learning Studio, Bengaluru / online' : 'Online demo workshop room',
    city: index % 3 === 0 ? 'Bengaluru' : null,
    available: 12 + index, capacity: 60,
  })
}))
