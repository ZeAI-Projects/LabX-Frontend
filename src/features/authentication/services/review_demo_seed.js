import { REVIEW_DEMO_ID } from './review_demo_config.js'
import { REVIEW_DEMO_PROJECTS, REVIEW_DEMO_EVENT_DETAILS, REVIEW_MISSION_OFFERS, REVIEW_SENT_REQUESTS } from './review_demo_catalog.js'
import { evaluateAssessment } from '../../assessment/services/mock_assessment.js'
import { createEmptyDraft } from '../../assessment/services/assessment_draft.js'
import { projectsKey } from '../../projects/services/project_store.js'
import { createRoadmapSnapshot, roadmapWorkflowKey } from '../../roadmap/services/roadmap_workflow.js'
import { createMockRoadmap } from '../../roadmap/services/mock_roadmap.js'
import { COLLABORATION_KEY } from '../../roadmap/services/roadmap_collaboration.js'
import { createAchievementStore } from '../../achievements/services/mock_achievements.js'
import { profileKey, PROFILE_PRIVACY_DEFAULTS } from '../../profile/services/profile_store.js'
import { createPassportStore, passportKey } from '../../profile/services/passport_store.js'
import { EVENT_STORAGE_KEY, MOCK_EVENTS, getEventCatalogForUser } from '../../events/services/mock_events.js'
import { freshState, sharpKey } from '../../companion/services/sharp_preview.js'
import { DAILY_SIDE_QUESTS } from '../../dashboard/services/daily_side_quests.js'

export const REVIEW_SEED_KEY = 'labx:review-demo:seed:v1'
const DAY = 86400000
const PEER_ID = 'review-peer-priya'

function addBrowseOpportunities(storage, collaboration, createdAt) {
  const projects = [PEER_ID, REVIEW_DEMO_ID].flatMap(ownerId =>
    storage.readJSON(projectsKey(ownerId))?.projects || [])
  const missions = createMockRoadmap().stages.flatMap(stage => stage.levels.flatMap(level => level.milestones))
  const opportunities = collaboration.opportunities ??= []
  for (const { projectId, missionId, role, percentage, description } of REVIEW_MISSION_OFFERS) {
    const project = projects.find(item => item.id === projectId)
    if (!project?.assessment_completed || project.status === 'completed') continue
    const ownerId = project.owner_id
    const id = `review-offer-${projectId}-${missionId}`
    const sameMission = record => record.ownerId === ownerId && record.projectId === projectId && record.missionId === missionId
    const workflow = storage.readJSON(roadmapWorkflowKey(ownerId, projectId))
    // On upgrade, leave missions with existing terms or completed work alone.
    if (opportunities.some(record => record.id === id || sameMission(record))
      || collaboration.invitations?.some(sameMission) || collaboration.assignments?.some(sameMission)
      || workflow?.submissionsByMilestone?.[missionId]?.status === 'approved') continue
    const mission = missions.find(item => item.id === missionId)
    opportunities.push({
      id, ownerId, projectId, missionId, title: mission.name, roles: [role], description,
      contribution: role, skills: role, expectations: description, roleAllocationPercentage: percentage,
      rewardPoints: Math.floor(mission.labxPoints * percentage / 2) / 100,
      status: 'published', createdAt,
    })
  }
}

function addSentRequests(storage, collaboration, user, clock) {
  const projects = storage.readJSON(projectsKey(PEER_ID))?.projects || []
  const requests = collaboration.requests ??= []
  for (const { projectId, missionId, role, status, hoursAgo, message } of REVIEW_SENT_REQUESTS) {
    const project = projects.find(item => item.id === projectId)
    const opportunityId = `review-offer-${projectId}-${missionId}`
    const offer = collaboration.opportunities?.find(item => item.id === opportunityId && item.ownerId === PEER_ID
      && item.projectId === projectId && item.missionId === missionId && item.roles?.includes(role) && item.status === 'published')
    if (!offer || !project || project.status === 'completed') continue
    const workflow = storage.readJSON(roadmapWorkflowKey(PEER_ID, projectId))
    if (workflow?.submissionsByMilestone?.[missionId]?.status === 'approved') continue
    const matchesMission = item => item.ownerId === PEER_ID && item.projectId === projectId && item.missionId === missionId
    if (requests.some(item => item.applicantId === user.id && (item.opportunityId === opportunityId
      || (matchesMission(item) && item.requestedRole === role)))) continue
    if (collaboration.assignments?.some(item => matchesMission(item) && item.role === role)) continue

    const sentAt = Math.max(Date.parse(offer.createdAt), clock - hoursAgo * 3_600_000)
    const createdAt = new Date(sentAt).toISOString()
    const respondedAt = status === 'pending' ? null : new Date(Math.min(clock, sentAt + 3_600_000)).toISOString()
    const id = `review-sent-${projectId}-${missionId}`
    if (status === 'approved') {
      // Use the existing SolarShare membership and respect a reviewer who has left that team.
      if (!collaboration.memberships?.some(item => item.ownerId === PEER_ID && item.projectId === projectId
        && item.memberId === user.id && item.status === 'active')) continue
      const assignments = collaboration.assignments ??= []
      assignments.push({ id: `${id}-assignment`, ownerId: PEER_ID, projectId, memberId: user.id,
        missionId, role, opportunityId, instructions: offer.expectations, status: 'assigned', assignedAt: respondedAt })
    }
    requests.push({ id, ownerId: PEER_ID, projectId, missionId, opportunityId, applicantId: user.id,
      applicantName: user.full_name, requestedRole: role, message, status, createdAt, respondedAt })
  }
}

// The pending SkillSpring demo invitation offers a share of the mission's contributor pool.
function addDemoInvitationTerms(collaboration) {
  const invitation = collaboration?.invitations?.find(item =>
    item.id === 'review-invitation-1' && item.ownerId === 'review-peer-priya'
    && item.projectId === 'review-peer-skills' && item.recipientId === REVIEW_DEMO_ID
    && item.status === 'pending' && !item.missionId)
  if (!invitation) return false
  Object.assign(invitation, {
    missionId: 'discover-l2-m2', missionRole: 'Researcher',
    allocationPercentage: 0, poolAllocationPercentage: 25,
  })
  return true
}

// Runs before the review session opens. Every record is local mock data; this
// never signs up another person, sends invitations, or registers for real events.
export function seedReviewDemo(storage, user, clock = Date.now()) {
  if (user.id !== REVIEW_DEMO_ID) return
  const previousSeed = storage.readJSON(REVIEW_SEED_KEY)
  if (previousSeed?.version >= 5) return
  if (previousSeed?.version >= 2) {
    const collaboration = storage.readJSON(COLLABORATION_KEY, { version: 2 })
    if (previousSeed.version === 2) addDemoInvitationTerms(collaboration)
    const updatedAt = new Date(clock).toISOString()
    if (previousSeed.version < 4) addBrowseOpportunities(storage, collaboration, updatedAt)
    addSentRequests(storage, collaboration, user, clock)
    storage.writeJSON(COLLABORATION_KEY, collaboration)
    storage.writeJSON(REVIEW_SEED_KEY, { ...previousSeed, version: 5, updatedAt })
    return
  }
  const date = (days = 0) => new Date(clock - days * DAY).toISOString()
  const writeNew = (key, value) => {
    if (storage.getItem(key) === null) storage.writeJSON(key, value)
  }
  const answers = { q1: 7, q2: 4, q3: 4, q4: 7, q5: 3, q6: 3, q7: 2, q8: 4 }
  const makeProject = (id, name, domain, owner = user, draft = false) => ({
    id, name, owner_id: owner.id, created_by: owner.full_name,
    created_at: date(90), updated_at: date(1), assessment_completed: !draft,
    assessment_answers: draft ? null : { ...answers, q1: domain },
    assessment_result: draft ? null : evaluateAssessment({ ...answers, q1: domain }),
    draft: draft ? { ...createEmptyDraft(), step: 3, answers: { ...createEmptyDraft().answers, q1: domain, q2: 4 } } : createEmptyDraft(),
  })
  const projectFixtures = [
    ...REVIEW_DEMO_PROJECTS.map(item => makeProject(item.id, item.name, item.domainChoice)),
    makeProject('review-ideabook', 'IdeaBook — next experiment', 9, user, true),
  ]
  projectFixtures.forEach((project, index) => { project.updated_at = date(index + 1) })
  const projectData = items => ({ version: 1, legacy_completed_migrated: true, legacy_draft_migrated: true, projects: items })
  const addedProjectIds = new Set(REVIEW_DEMO_PROJECTS.slice(6).map(project => project.id))
  if (previousSeed) {
    const existing = storage.readJSON(projectsKey(user.id), projectData([]))
    existing.projects = [...existing.projects, ...projectFixtures.filter(project => addedProjectIds.has(project.id)
      && !existing.projects.some(item => item.id === project.id))]
    storage.writeJSON(projectsKey(user.id), existing)
  } else {
    writeNew(projectsKey(user.id), projectData(projectFixtures))
  }
  const projects = storage.readJSON(projectsKey(user.id)).projects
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
  for (const fixture of REVIEW_DEMO_PROJECTS) {
    const project = projects.find(item => item.id === fixture.id)
    if (project && (!previousSeed || addedProjectIds.has(project.id))) addProgress(project, fixture.completedMissions)
  }
  if (!previousSeed) writeNew(profileKey(user.id), { version: 1, userId: user.id, details: {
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
  if (!previousSeed && storage.getItem(passportKey(user.id)) === null) {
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
  const catalog = getEventCatalogForUser(user)
  const futureEvents = catalog.filter(event => REVIEW_DEMO_EVENT_DETAILS.some(item => item.id === event.id)
    && Date.parse(event.deadline) > clock).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
  futureEvents.forEach((event, index) => {
    eventData.savedEvents[event.id] = { eventId: event.id, savedAt: date() }
    if (index < 6) eventData.registrations[event.id] = {
      eventId: event.id, registeredAt: date(), reminder: index < 3, status: 'registered', method: 'internal',
    }
  })
  const eventKey = `${EVENT_STORAGE_KEY}:${user.id}`
  if (previousSeed) {
    const existing = storage.readJSON(eventKey, { registrations: {}, savedEvents: {}, outcomes: {}, reports: {} })
    for (const key of ['registrations', 'savedEvents']) {
      const additions = Object.fromEntries(Object.entries(eventData[key]).filter(([id]) => id.startsWith('review-event-')))
      existing[key] = { ...additions, ...existing[key] }
    }
    storage.writeJSON(eventKey, existing)
  } else writeNew(eventKey, eventData)

  const chat = freshState()
  const topics = ['GreenLoop pilot plan', 'Customer interview questions', 'Pitch deck review', 'Pricing experiments', 'Finding a co-founder', 'Prototype feedback', 'Preparing for fundraising', 'CarePath discovery', 'FarmWise research', 'Learning product strategy', 'Weekly progress review', 'Next month priorities']
  chat.settings.setupComplete = true
  chat.sessions = topics.map((title, index) => ({
    id: `review-chat-${index + 1}`, title, description: `Planning and experiments: ${title.toLowerCase()}.`, projectId: projects[index % 6].id, projectOwnerId: user.id,
    createdAt: date(index + 1), updatedAt: date(index + 1), messages: [
      { id: `review-question-${index}`, role: 'user', content: `Help me plan ${title.toLowerCase()} for ${projects[index % 6].name}.`, time: date(index + 1) },
      { id: `review-answer-${index}`, role: 'assistant', content: `Here is a sample working plan for ${title.toLowerCase()}:\n\n1. Define one measurable outcome.\n2. Gather feedback from five target users.\n3. Test the smallest useful version.\n4. Record what changed and choose the next experiment.\n\nWhich assumption would you test first?`, time: date(index + 1) },
    ],
  }))
  const domainSessions = projects.filter(project => addedProjectIds.has(project.id)).map((project, index) => ({
    id: `review-chat-domain-${project.id}`, title: `${project.name.split(' ')[0]} research plan`, description: `Customer discovery and prototype research for ${project.assessment_result.domain}.`,
    projectId: project.id, projectOwnerId: user.id, createdAt: date(index + 1), updatedAt: date(index + 1),
    messages: [
      { id: `${project.id}-question`, role: 'user', content: `Help me plan the next experiment for ${project.name} in ${project.assessment_result.domain}.`, time: date(index + 1) },
      { id: `${project.id}-answer`, role: 'assistant', content: `For this sample ${project.assessment_result.domain.toLowerCase()} venture, start with five customer interviews. Record the current workflow, choose one recurring problem, and test a small prototype. Measure whether it saves time or improves the customer experience before expanding the pilot.`, time: date(index + 1) },
    ],
  }))
  chat.sessions.push(...domainSessions)
  chat.activeId = chat.sessions[0].id
  chat.projectId = projects[0].id
  chat.memories = [{ id: 'review-memory', category: 'Your Venture', title: 'GreenLoop pilot', content: 'Pilot with 20 local businesses in Bengaluru.' }]
  chat.documents = [{ id: 'review-document', name: 'GreenLoop-pilot-notes.txt', size: 140, excerpt: 'Demo pilot: recruit five businesses, list reusable materials, coordinate collections, and measure repeat usage.', addedAt: date(2) }]
  if (previousSeed && storage.getItem(sharpKey(user.id)) !== null) {
    const existing = storage.readJSON(sharpKey(user.id))
    const descriptions = new Map(chat.sessions.map(session => [session.id, session.description]))
    existing.sessions = existing.sessions.map(session => session.description === undefined && descriptions.has(session.id) ? { ...session, description: descriptions.get(session.id) } : session)
    existing.sessions = [...existing.sessions, ...domainSessions.filter(session => !existing.sessions.some(item => item.id === session.id))]
    storage.writeJSON(sharpKey(user.id), existing)
  } else if (!previousSeed) writeNew(sharpKey(user.id), chat)

  const formatDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
  const ledger = Array.from({ length: 7 }, (_, daysAgo) => DAILY_SIDE_QUESTS.slice(0, daysAgo === 0 ? 2 : 3).map(quest => ({
    day: formatDay.format(clock - daysAgo * DAY), questId: quest.id, completedAt: date(daysAgo),
    work: { 'learning-note': 'Demo insight: ask about past customer behaviour before proposing a solution.',
      'customer-question': 'Tell me about the last time you needed to reuse surplus materials. What made it difficult?',
      'small-next-step': 'Interview one local business and record the three most important findings.' }[quest.id],
  }))).flat()
  if (!previousSeed) writeNew(`labx.side-quests.v1.${user.id}`, { version: 1, userId: user.id, ledger })

  // Merge only our deterministic fixture IDs into the shared collaboration store.
  const peer = { id: PEER_ID, full_name: 'Priya Shah' }
  const peerProjects = [makeProject('review-peer-solar', 'SolarShare Community Energy', 7, peer), makeProject('review-peer-skills', 'SkillSpring Mentor Network', 2, peer), makeProject('review-peer-water', 'WaterWatch Sensor Network', 7, peer)]
  if (!previousSeed) writeNew(projectsKey(peer.id), projectData(peerProjects))
  if (!previousSeed) peerProjects.forEach(project => addProgress(project, 4))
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
  const domainOpportunities = projects.filter(project => project.assessment_completed && project.id !== 'review-greenloop').map(opportunity)
  rows.opportunities.push(...domainOpportunities)
  for (const [key, additions] of Object.entries(rows)) {
    const existing = Array.isArray(collaboration[key]) ? collaboration[key] : []
    const candidates = previousSeed ? key === 'opportunities' ? domainOpportunities : [] : additions
    collaboration[key] = [...existing, ...candidates.filter(row => !existing.some(item => item.id === row.id))]
  }
  addDemoInvitationTerms(collaboration)
  addBrowseOpportunities(storage, collaboration, date(1))
  addSentRequests(storage, collaboration, user, clock)
  // Preserve v1 so its existing accepted invitations still migrate on read.
  storage.writeJSON(COLLABORATION_KEY, collaboration)
  storage.writeJSON(REVIEW_SEED_KEY, { version: 5, userId: user.id, createdAt: previousSeed?.createdAt ?? date(), updatedAt: date() })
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
