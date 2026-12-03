import { REVIEW_DEMO_ID } from './review_demo_config.js'
import { evaluateAssessment } from '../../assessment/services/mock_assessment.js'
import { createEmptyDraft } from '../../assessment/services/assessment_draft.js'
import { projectsKey } from '../../projects/services/project_store.js'
import { createRoadmapSnapshot, roadmapWorkflowKey } from '../../roadmap/services/roadmap_workflow.js'
import { COLLABORATION_KEY } from '../../roadmap/services/roadmap_collaboration.js'
import { createAchievementStore } from '../../achievements/services/mock_achievements.js'
import { profileKey, PROFILE_PRIVACY_DEFAULTS } from '../../profile/services/profile_store.js'
import { createPassportStore, passportKey } from '../../profile/services/passport_store.js'
import { EVENT_STORAGE_KEY, MOCK_EVENTS } from '../../events/services/mock_events.js'
import { freshState, sharpKey } from '../../companion/services/sharp_preview.js'
import { DAILY_SIDE_QUESTS } from '../../dashboard/services/daily_side_quests.js'

export const REVIEW_SEED_KEY = 'labx:review-demo:seed:v1'
const DAY = 86400000

// Runs before the review session opens. Every record is local mock data; this
// never signs up another person, sends invitations, or registers for real events.
export function seedReviewDemo(storage, user, clock = Date.now()) {
  if (user.id !== REVIEW_DEMO_ID || storage.readJSON(REVIEW_SEED_KEY)) return
  const date = (days = 0) => new Date(clock - days * DAY).toISOString()
  const writeNew = (key, value) => {
    if (storage.getItem(key) === null) storage.writeJSON(key, value)
  }
  const answers = { q1: 7, q2: 4, q3: 4, q4: 7, q5: 3, q6: 3, q7: 2, q8: 4 }
  const makeProject = (id, name, domain, owner = user, draft = false) => ({
    id, name, owner_id: owner.id, created_by: owner.full_name,
    created_at: date(60), updated_at: date(1), assessment_completed: !draft,
    assessment_answers: draft ? null : { ...answers, q1: domain },
    assessment_result: draft ? null : evaluateAssessment({ ...answers, q1: domain }),
    draft: draft ? { ...createEmptyDraft(), step: 3, answers: { ...createEmptyDraft().answers, q1: domain, q2: 4 } } : createEmptyDraft(),
  })
  const projects = [
    makeProject('review-greenloop', 'GreenLoop Circular Marketplace', 7),
    makeProject('review-learnbridge', 'LearnBridge Learning Studio', 2),
    makeProject('review-carepath', 'CarePath Patient Companion', 1),
    makeProject('review-farmwise', 'FarmWise Grower Network', 6),
    makeProject('review-flowpay', 'FlowPay Merchant Tools', 3),
    makeProject('review-citylink', 'CityLink Neighbourhood Mobility', 5),
    makeProject('review-ideabook', 'IdeaBook — next experiment', 9, user, true),
  ]
  projects.forEach((project, index) => { project.updated_at = date(index + 1) })
  const projectData = items => ({ version: 1, legacy_completed_migrated: true, legacy_draft_migrated: true, projects: items })
  writeNew(projectsKey(user.id), projectData(projects))
  const achievements = createAchievementStore({ storage })
  function addProgress(project, count) {
    const missions = createRoadmapSnapshot(project).stages.flatMap(stage => stage.levels.flatMap(level => level.milestones))
    const record = { version: 1, ownerId: project.owner_id, projectId: project.id, missionWorkflowsById: {}, submissionsByMilestone: {} }
    missions.slice(0, count).forEach((mission, index) => {
      record.submissionsByMilestone[mission.id] = {
        missionId: mission.id, attempt: 1, status: 'approved', submittedBy: project.owner_id,
        submittedAt: date(count - index), approvedAt: date(count - index),
        payload: { notes: `Demo evidence for ${project.name}: ${mission.name}. We interviewed five potential customers, documented the findings, tested a small prototype, and used their feedback to choose the next experiment.`, url: 'https://example.org/labx-review-evidence' },
      }
    })
    writeNew(roadmapWorkflowKey(project.owner_id, project.id), record)
    if (project.owner_id === user.id) achievements.recordRoadmap(user, project,
      createRoadmapSnapshot(project, storage.readJSON(roadmapWorkflowKey(project.owner_id, project.id))))
  }
  projects.slice(0, 6).forEach((project, index) => addProgress(project, [42, 18, 7, 3, 1, 0][index]))
  writeNew(profileKey(user.id), { version: 1, userId: user.id, details: {
    bio: 'Demo founder building practical climate and education tools. I turn customer conversations into small experiments, useful products, and collaborative teams.',
    city: 'Bengaluru', state: 'Karnataka', country: 'India',
    skills: ['Product strategy', 'Customer research', 'Prototyping', 'UX design', 'Team leadership'],
    interests: ['Climate tech', 'Education', 'Circular economy'], availability: 'open', fundraising_status: 'preparing',
    goals: 'Validate GreenLoop with 20 local businesses, launch our pilot, and find a technical co-founder.',
    professional_background: 'Seven years in product design and customer research. Previously led a small SaaS product team.',
    education: 'BEng, Computer Science — illustrative review profile',
    public_email: user.email, website: 'https://example.org', portfolio: 'https://example.org/portfolio', linkedin: '',
    startup: { name: 'GreenLoop', description: 'A circular marketplace for surplus business materials.',
      problem: 'Small businesses struggle to find reliable buyers for reusable surplus materials.',
      solution: 'Connect local businesses through a searchable marketplace and coordinated collection.',
      product: 'A web prototype with listings, matching, and collection scheduling.', team: 'Three demo team members across product, engineering, and operations.',
      milestones: '20 interviews completed; prototype tested with five businesses; pilot planned.', website: 'https://example.org/greenloop' },
    privacy: { ...PROFILE_PRIVACY_DEFAULTS, startup: true, projects: true, activity: true }, updatedAt: date(1),
  } })

  // Use the existing passport state machine so its history and preview agree.
  if (storage.getItem(passportKey(user.id)) === null) {
    const passports = createPassportStore({ storage, auth: { getUser: () => user }, now: () => clock,
      projects: { listProjects: () => projects } })
    const pdf = demoPdf('LabX review evidence - fictional GreenLoop founder profile.')
    passports.submit(user.id, { legal_name: user.full_name, contact_email: user.email, country: 'India', city: 'Bengaluru',
      project_id: projects[0].id, founder_story: 'This fictional founder is testing a circular marketplace with local businesses. The attached document is sample evidence for reviewing the passport interface.',
      portfolio_url: 'https://example.org/portfolio', evidence: [pdf], consent: true })
    for (const action of ['start_review', 'mark_eligible', 'approve']) passports.simulateReview(user.id, action)
  }

  const eventData = { registrations: {}, savedEvents: {}, outcomes: {}, reports: {} }
  const eventIds = ['prototype-hackathon', 'customer-workshop', 'past-pitch-workshop', 'impact-grant', 'residency-opportunity', 'fundraising-webinar']
  eventIds.forEach((id, index) => {
    const event = MOCK_EVENTS.find(item => item.id === id)
    eventData.savedEvents[id] = { eventId: id, savedAt: date(index + 1) }
    if (index > 3) return
    eventData.registrations[id] = { eventId: id, registeredAt: new Date(Date.parse(event.startsAt) - 3 * DAY).toISOString(), reminder: false, status: 'registered', method: 'internal' }
    if (index < 3 && Date.parse(event.endsAt) < clock) eventData.outcomes[id] = {
      status: 'completed', participation: 'attended', notes: 'Reviewed customer discovery techniques and applied them to our demo venture.',
      feedback: 'Useful practical exercises and thoughtful mentor feedback.', award: index === 0 ? 'Demo prototype showcase' : '', rating: 5,
      certificate: index === 0 ? demoPdf('LabX demo certificate - sample participation only.') : null, updatedAt: event.endsAt,
    }
  })
  writeNew(`${EVENT_STORAGE_KEY}:${user.id}`, eventData)

  const chat = freshState()
  const topics = ['GreenLoop pilot plan', 'Customer interview questions', 'Pitch deck review', 'Pricing experiments', 'Finding a co-founder', 'Prototype feedback', 'Preparing for fundraising', 'CarePath discovery', 'FarmWise research', 'Learning product strategy', 'Weekly progress review', 'Next month priorities']
  chat.settings.setupComplete = true
  chat.sessions = topics.map((title, index) => ({
    id: `review-chat-${index + 1}`, title, projectId: projects[index % 6].id, projectOwnerId: user.id,
    createdAt: date(index + 1), updatedAt: date(index + 1), messages: [
      { id: `review-question-${index}`, role: 'user', content: `Help me plan ${title.toLowerCase()} for ${projects[index % 6].name}.`, time: date(index + 1) },
      { id: `review-answer-${index}`, role: 'assistant', content: `Here is a sample working plan for ${title.toLowerCase()}:\n\n1. Define one measurable outcome.\n2. Gather feedback from five target users.\n3. Test the smallest useful version.\n4. Record what changed and choose the next experiment.\n\nWhich assumption would you test first?`, time: date(index + 1) },
    ],
  }))
  chat.activeId = chat.sessions[0].id
  chat.projectId = projects[0].id
  chat.memories = [{ id: 'review-memory', category: 'Your Venture', title: 'GreenLoop pilot', content: 'Pilot with 20 local businesses in Bengaluru.' }]
  chat.documents = [{ id: 'review-document', name: 'GreenLoop-pilot-notes.txt', size: 140, excerpt: 'Demo pilot: recruit five businesses, list reusable materials, coordinate collections, and measure repeat usage.', addedAt: date(2) }]
  writeNew(sharpKey(user.id), chat)

  const formatDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
  const ledger = Array.from({ length: 7 }, (_, daysAgo) => DAILY_SIDE_QUESTS.slice(0, daysAgo === 0 ? 2 : 3).map(quest => ({
    day: formatDay.format(clock - daysAgo * DAY), questId: quest.id, completedAt: date(daysAgo),
    work: { 'learning-note': 'Demo insight: ask about past customer behaviour before proposing a solution.',
      'customer-question': 'Tell me about the last time you needed to reuse surplus materials. What made it difficult?',
      'small-next-step': 'Interview one local business and record the three most important findings.' }[quest.id],
  }))).flat()
  writeNew(`labx.side-quests.v1.${user.id}`, { version: 1, userId: user.id, ledger })

  // Merge only our deterministic fixture IDs into the shared collaboration store.
  const peer = { id: 'review-peer-priya', full_name: 'Priya Shah' }
  const peerProjects = [makeProject('review-peer-solar', 'SolarShare Community Energy', 7, peer), makeProject('review-peer-skills', 'SkillSpring Mentor Network', 2, peer), makeProject('review-peer-water', 'WaterWatch Sensor Network', 7, peer)]
  writeNew(projectsKey(peer.id), projectData(peerProjects))
  peerProjects.forEach(project => addProgress(project, 4))
  const collaboration = storage.readJSON(COLLABORATION_KEY, { version: 2 })
  const rows = { invitations: [], memberships: [], requests: [], opportunities: [], assignments: [] }
  const opportunity = project => ({ id: `review-opportunity-${project.id}`, ownerId: project.owner_id, projectId: project.id, title: `Build ${project.name} with us`, description: 'A fictional team looking for a collaborator to help test a practical product.', contribution: 'Customer research and prototype testing', skills: 'Research, product design', expectations: 'Five hours per week', status: 'published', createdAt: date(5) })
  rows.opportunities = [projects[0], ...peerProjects].map(opportunity)
  rows.invitations = peerProjects.slice(0, 2).map((project, index) => ({ id: `review-invitation-${index}`, ownerId: peer.id, projectId: project.id,
    recipientId: user.id, recipientName: user.full_name, recipientEmail: user.email, memberRole: 'member', message: 'Join our sample team and help plan the next user research sprint.',
    status: index === 0 ? 'accepted' : 'pending', createdAt: date(4), respondedAt: index === 0 ? date(3) : null }))
  rows.memberships = [{ id: 'review-membership-joined', ownerId: peer.id, projectId: peerProjects[0].id, memberId: user.id, memberName: user.full_name, memberEmail: user.email, memberRole: 'member', status: 'active', joinedAt: date(3), source: 'invitation', sourceId: 'review-invitation-0' },
    { id: 'review-membership-own', ownerId: user.id, projectId: projects[0].id, memberId: peer.id, memberName: peer.full_name, memberEmail: 'priya@example.org', memberRole: 'co-founder', status: 'active', joinedAt: date(8), source: 'invitation', sourceId: 'review-invitation-team' }]
  rows.invitations.push({ id: 'review-invitation-team', ownerId: user.id, projectId: projects[0].id, recipientId: peer.id, recipientName: peer.full_name, recipientEmail: 'priya@example.org', memberRole: 'co-founder', message: 'Help build the GreenLoop demo pilot.', status: 'accepted', createdAt: date(9), respondedAt: date(8) })
  rows.requests = [{ id: 'review-request-sent', ownerId: peer.id, projectId: peerProjects[2].id, opportunityId: rows.opportunities[3].id, applicantId: user.id, applicantName: user.full_name, message: 'I can help with customer interviews and pilot design.', status: 'pending', createdAt: date(2), respondedAt: null },
    { id: 'review-request-incoming', ownerId: user.id, projectId: projects[0].id, opportunityId: rows.opportunities[0].id, applicantId: 'review-peer-jordan', applicantName: 'Jordan Lee', message: 'I would like to contribute frontend prototyping and user testing.', status: 'pending', createdAt: date(1), respondedAt: null }]
  rows.assignments = [{ id: 'review-assignment', ownerId: peer.id, projectId: peerProjects[0].id, memberId: user.id, missionId: 'discover-l2-m2', instructions: 'Prepare five customer interview questions for the demo pilot.', status: 'assigned', assignedAt: date(2) }]
  for (const [key, additions] of Object.entries(rows)) {
    const existing = Array.isArray(collaboration[key]) ? collaboration[key] : []
    collaboration[key] = [...existing, ...additions.filter(row => !existing.some(item => item.id === row.id))]
  }
  // Preserve v1 so its existing accepted invitations still migrate on read.
  storage.writeJSON(COLLABORATION_KEY, collaboration)
  storage.writeJSON(REVIEW_SEED_KEY, { version: 1, userId: user.id, createdAt: date() })
}

// A small, valid one-page PDF, suitable for opening the evidence/certificate.
function demoPdf(text) {
  const stream = `BT /F1 12 Tf 40 740 Td (${text}) Tj ET`
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`]
  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  objects.forEach((object, index) => { offsets.push(pdf.length); pdf += `${index + 1} 0 obj\n${object}\nendobj\n` })
  const xref = pdf.length
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return { name: 'LabX-demo-evidence.pdf', type: 'application/pdf', size: pdf.length, dataUrl: `data:application/pdf;base64,${btoa(pdf)}` }
}
