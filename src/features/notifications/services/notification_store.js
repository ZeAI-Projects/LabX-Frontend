import { createSafeStorage, localStore } from '../../../services/storage/local_storage.js'
import { mockAuth } from '../../authentication/services/mock_auth.js'
import { projectStore } from '../../projects/services/project_store.js'
import { collaborationStore } from '../../roadmap/services/roadmap_collaboration.js'
import { roadmapStore } from '../../roadmap/services/roadmap_store.js'
import { getAchievementsSnapshot } from '../../achievements/services/mock_achievements.js'
import { eventStore, getEventCatalogForUser } from '../../events/services/mock_events.js'
import { passportStore } from '../../profile/services/passport_store.js'
import { MISSION_WORKFLOW_LABELS } from '../../roadmap/services/mission_review.js'
import { NOTIFICATION_SAMPLES } from './notification_samples.js'

export const NOTIFICATIONS_CHANGE_EVENT = 'labx:notifications-change'
export const READ_NOTIFICATION_TTL_MS = 3 * 24 * 60 * 60 * 1000
export const notificationsKey = (userId) => `labx:notifications:v1:${encodeURIComponent(userId)}`
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value) => typeof value === 'string' ? value.trim() : ''
const date = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value))
const validId = (value) => text(value).length > 0 && value.length <= 2000
const read = (operation, fallback) => { try { return operation() ?? fallback } catch { return fallback } }
const list = (value) => Array.isArray(value) ? value : []
const entries = (value) => object(value) ? Object.entries(value) : []
const identity = (...parts) => JSON.stringify(parts)
const route = (project, user) => project.owner_id === user.id
  ? `/roadmap/${encodeURIComponent(project.id)}`
  : `/roadmap/joined/${encodeURIComponent(project.owner_id)}/${encodeURIComponent(project.id)}`
const collaborationRoute = (view, projectId) => `/roadmap?join=1&joinView=${view}${projectId ? `&joinProject=${encodeURIComponent(projectId)}` : ''}`
const empty = () => ({ items: [], unreadCount: 0, readCount: 0 })

// Only this feature's read state, expiry tombstones and first-observed dates are written here.
// Source APIs retain their existing account/access checks and evidence redaction.
export function createNotificationStore({
  storage = localStore, auth = mockAuth, projects: projectSource = projectStore,
  collaboration = collaborationStore, roadmaps = roadmapStore, achievements = getAchievementsSnapshot,
  events = eventStore, eventCatalog, passports = passportStore, now = Date.now, sampleNotifications = [],
  notify = () => globalThis.window?.dispatchEvent(new Event(NOTIFICATIONS_CHANGE_EVENT)),
} = {}) {
  const local = storage?.readJSON ? storage : createSafeStorage(storage)
  function actor(user) {
    const current = auth.getUser()
    return current && validId(current.id) && current.id === user?.id && current.role === user.role
      && ['founder', 'mentor', 'investor'].includes(current.role) ? current : null
  }
  function savedFor(user, clock) {
    const raw = local.readJSON(notificationsKey(user.id))
    const saved = object(raw) && [1, 2].includes(raw.version) && raw.userId === user.id ? raw : {}
    const migratedAt = new Date(clock).toISOString()
    const readAtById = Object.fromEntries(entries(saved.readAtById).filter(([id]) => validId(id)).map(([id, value]) => [
      id, date(value) && Date.parse(value) <= clock ? new Date(value).toISOString() : migratedAt,
    ]))
    // Earlier versions knew only whether a notification had been read. Give those
    // items one complete retention window and save that migration timestamp once.
    for (const id of list(saved.readIds).filter(validId)) {
      if (!Object.hasOwn(readAtById, id)) readAtById[id] = migratedAt
    }
    const expiredIds = new Set(list(saved.expiredIds).filter(validId))
    for (const [id, readAt] of entries(readAtById)) {
      if (clock >= Date.parse(readAt) + READ_NOTIFICATION_TTL_MS) expiredIds.add(id)
    }
    const state = {
      version: 2, userId: user.id, firstSeenAt: date(saved.firstSeenAt) ? saved.firstSeenAt : null,
      readAtById, expiredIds: [...expiredIds],
      dates: Object.fromEntries(entries(saved.dates).filter(([id, value]) => validId(id) && date(value))),
    }
    return { state, changed: JSON.stringify(raw) !== JSON.stringify(state) }
  }
  function getSnapshot({ user, now: snapshotNow = now() } = {}) {
    user = actor(user)
    if (!user) return empty()
    const clock = Number.isFinite(snapshotNow) ? snapshotNow : now()
    const { state: saved, changed } = savedFor(user, clock)
    const before = JSON.stringify(saved)
    saved.firstSeenAt ||= date(user.created_at) ? user.created_at : new Date(clock).toISOString()
    const expiredIds = new Set(saved.expiredIds)
    const records = new Map()
    function add({ id, category, title, description, createdAt, href, actionLabel, priority = 'normal', isSample = false }) {
      if (!validId(id) || !date(createdAt)) return
      saved.dates[id] ||= createdAt
      if (expiredIds.has(id)) return
      const readAt = Object.hasOwn(saved.readAtById, id) ? saved.readAtById[id] : null
      const expiresAt = readAt ? new Date(Date.parse(readAt) + READ_NOTIFICATION_TTL_MS).toISOString() : null
      records.set(id, { id, category, title, description, createdAt: saved.dates[id], href, actionLabel, priority, isSample, read: Boolean(readAt), readAt, expiresAt })
    }
    add({ id: 'account:welcome', category: 'account', title: 'Welcome to your notification hub',
      description: 'Keep track of your LabX journey. Open an update to read it, or double-tap it to move it to Read. Read notifications expire after three days.',
      createdAt: saved.firstSeenAt, href: '/dashboard', actionLabel: 'Go to dashboard' })

    for (const sample of list(sampleNotifications)) {
      if (!sample?.roles?.includes(user.role) || !Number.isFinite(sample.minutesAgo) || sample.minutesAgo < 0) continue
      // add() freezes this first-observed date and uses the same account-scoped
      // read/expiry state as real updates. Expired examples never regenerate.
      add({ ...sample, isSample: true, createdAt: new Date(clock - sample.minutesAgo * 60000).toISOString() })
    }

    if (user.role === 'founder') {
      // Read authoritative current projects, so deleted or foreign records passed
      // by a stale view cannot expose notifications or resurrect removed work.
      const owned = list(read(() => projectSource.listProjects(user.id), []))
        .filter((project) => project?.owner_id === user.id && validId(project.id) && text(project.name) && date(project.created_at))
      for (const project of owned) {
        const base = route(project, user)
        add({ id: identity('project', project.id), category: 'roadmap',
          title: project.assessment_completed ? `Project created: ${project.name}` : `Your next step: ${project.name}`,
          description: project.assessment_completed ? 'Your project has a home in LabX. Follow its progress from your roadmap.' : 'Your assessment is ready to continue. Complete it to unlock your project roadmap.',
          createdAt: project.created_at, href: project.assessment_completed ? base : `${base}/assessment`,
          actionLabel: project.assessment_completed ? 'Open roadmap' : 'Continue assessment' })
        if (project.assessment_completed) {
          add({ id: identity('assessment', project.id), category: 'roadmap', title: `Roadmap unlocked: ${project.name}`,
            description: 'Your assessment is complete. Explore your missions and take the next step toward your goals.',
            createdAt: date(project.updated_at) ? project.updated_at : project.created_at, href: base, actionLabel: 'Explore roadmap' })
          addRoadmap(project)
        }
        const team = read(() => collaboration.getTeam(project.id, user.id), {})
        for (const invitation of list(team.invitations)) {
          if (!['accepted', 'declined'].includes(invitation.status)) continue
          add({ id: identity('invitation-response', invitation.id, invitation.status), category: 'collaboration',
            title: `Invitation ${invitation.status}`,
            description: `${text(invitation.recipientName) || 'A collaborator'} ${invitation.status} your invitation to ${project.name}.`,
            createdAt: invitation.respondedAt, href: collaborationRoute('founder', project.id), actionLabel: 'View team' })
        }
        for (const request of list(team.joinRequests)) {
          if (request.status !== 'pending') continue
          add({ id: identity('join-request', request.id), category: 'collaboration', title: 'A collaborator wants to join',
            description: `${text(request.applicantName) || 'A founder'} requested to join ${project.name}. Review their interest in your founder workspace.`,
            createdAt: request.createdAt, href: collaborationRoute('founder', project.id), actionLabel: 'Review request', priority: 'high' })
        }
      }
      for (const invitation of list(read(() => collaboration.listInvitations(user.id), []))) {
        if (invitation.status !== 'pending' || invitation.recipientId !== user.id) continue
        add({ id: identity('invitation', invitation.id), category: 'collaboration', title: 'You have a roadmap invitation',
          description: `${text(invitation.inviter?.full_name) || 'A founder'} invited you to ${text(invitation.project?.name) || 'their project'} as a ${invitation.memberRole}.`,
          createdAt: invitation.createdAt, href: collaborationRoute('activity'), actionLabel: 'View invitation', priority: 'high' })
      }
      for (const request of list(read(() => collaboration.listMyJoinRequests(user.id), []))) {
        if (!['accepted', 'declined'].includes(request.status) || request.applicantId !== user.id) continue
        add({ id: identity('join-response', request.id, request.status), category: 'collaboration', title: `Your join request was ${request.status}`,
          description: `Your request to join ${text(request.project?.name) || 'a startup team'} has been ${request.status}.`,
          createdAt: request.respondedAt, href: collaborationRoute('activity'), actionLabel: 'View my activity' })
      }
      for (const project of list(read(() => collaboration.listJoinedProjects(user.id), []))) {
        const roadmap = read(() => roadmaps.read(project.id, project.owner_id, user.id), null)
        const missions = list(roadmap?.stages).flatMap((stage) => list(stage.levels).flatMap((level) => list(level.milestones)))
        const assignments = list(read(() => collaboration.listAssignments(project.id, project.owner_id, user.id), []))
        for (const assignment of assignments) {
          if (assignment.memberId !== user.id) continue
          const mission = missions.find((item) => item.id === assignment.missionId)
          const work = roadmap?.missionWorkflowsById?.[assignment.missionId]
          const actionable = mission?.state === 'active' && ['assigned', 'in_progress', 'changes_requested', 'revision_in_progress'].includes(work?.status || 'assigned')
          const description = mission?.state === 'completed'
            ? `Your assigned mission in ${project.name} is complete. Revisit the roadmap to see the recorded progress.`
            : ['submitted', 'resubmitted', 'under_review'].includes(work?.status)
              ? `Your mission in ${project.name} has been submitted and is awaiting founder review.`
              : actionable
                ? `Your assigned mission in ${project.name} is ready to work on. Open the roadmap to see the brief and next steps.`
                : !mission || mission.state === 'locked'
                  ? `You have an assignment in ${project.name}. Its prerequisites must be completed before you can start.`
                  : `Your assignment in ${project.name} has progressed to ${MISSION_WORKFLOW_LABELS[work?.status] || 'the next workflow step'}. Open the roadmap for its current status.`
          add({ id: identity('assignment', assignment.id, assignment.assignedAt), category: 'collaboration', title: 'A mission is assigned to you',
            description,
            createdAt: assignment.assignedAt, href: `${route(project, user)}?milestone=${encodeURIComponent(assignment.missionId)}`,
            actionLabel: 'View assignment', priority: actionable ? 'high' : 'normal' })
        }
        if (roadmap) addRoadmap(project, roadmap)
      }
      for (const badge of list(read(() => achievements(user), {}).badges)) {
        if (!badge.isEarned) continue
        add({ id: identity('badge', badge.id), category: 'achievements', title: `Achievement unlocked: ${badge.name}`,
          description: badge.description, createdAt: badge.earnedAt, href: '/achievements', actionLabel: 'View achievement' })
      }
      const passport = read(() => passports.read(user.id), {})
      for (const entry of list(passport.history)) {
        if (['draft', 'not_applied'].includes(entry.status)) continue
        add({ id: identity('passport', entry.status, entry.date), category: 'account', title: `Founder Passport: ${entry.label}`,
          description: entry.reason || 'Your demo Passport application has an update. Open your profile to review its status.',
          createdAt: entry.date, href: '/profile', actionLabel: 'View Passport', priority: ['more_info', 'renewal_due'].includes(entry.status) ? 'high' : 'normal' })
      }
    }

    function addRoadmap(project, roadmap = read(() => roadmaps.read(project.id, project.owner_id, user.id), null)) {
      if (!roadmap) return
      const missions = list(roadmap.stages).flatMap((stage) => list(stage.levels).flatMap((level) => list(level.milestones)))
      const href = route(project, user)
      for (const [missionId, submission] of entries(roadmap.submissionsByMilestone)) {
        if (submission.status !== 'approved') continue
        const name = missions.find((mission) => mission.id === missionId)?.title || 'Mission'
        add({ id: identity('mission', project.owner_id, project.id, missionId), category: 'roadmap', title: `Mission complete: ${name}`,
          description: `Approved work moved ${project.name} forward. Your progress is saved in the roadmap.`,
          createdAt: submission.approvedAt || submission.submittedAt, href: `${href}?milestone=${encodeURIComponent(missionId)}`, actionLabel: 'View progress' })
      }
      for (const [missionId, work] of entries(roadmap.missionWorkflowsById)) {
        const isOwner = project.owner_id === user.id
        const relevant = isOwner ? ['submitted', 'resubmitted', 'under_review', 'awaiting_upload', 'failed']
          : ['changes_requested', 'founder_approved', 'awaiting_upload', 'completed', 'failed']
        if (!relevant.includes(work.status) || !isOwner && work.memberId !== user.id) continue
        const latest = list(work.history).at(-1)
        const title = isOwner && ['submitted', 'resubmitted', 'under_review'].includes(work.status)
          ? 'A mission is ready for your review' : `Mission update: ${MISSION_WORKFLOW_LABELS[work.status]}`
        add({ id: identity('mission-review', project.owner_id, project.id, missionId, work.status, latest?.at), category: 'collaboration',
          title, description: `${project.name} has a mission update. Open the roadmap to review the work and next steps.`,
          createdAt: latest?.at, href: `${href}?milestone=${encodeURIComponent(missionId)}`, actionLabel: 'View mission',
          priority: ['submitted', 'resubmitted', 'under_review', 'changes_requested', 'awaiting_upload', 'failed'].includes(work.status) ? 'high' : 'normal' })
      }
    }

    const eventData = read(() => events.read(user), {})
    for (const [eventId, registration] of entries(eventData.registrations)) {
      const event = (eventCatalog ?? getEventCatalogForUser(user)).find((item) => item.id === eventId && item.roles?.includes(user.role))
      if (!event) continue
      const href = `/events?event=${encodeURIComponent(eventId)}`
      const confirmed = registration.status === 'registered'
      add({ id: identity('event-registration', eventId, registration.status, registration.registeredAt), category: 'events',
        title: confirmed ? `You're registered: ${event.title}` : `Finish your registration: ${event.title}`,
        description: confirmed ? 'Your registration is saved. Open the event for its schedule, details, and participation options.' : 'Your external registration still needs confirmation. Return to the event to finish the process.',
        createdAt: registration.registeredAt, href, actionLabel: confirmed ? 'View event' : 'Continue registration', priority: confirmed ? 'normal' : 'high' })
      const reminderAt = Math.max(Date.parse(event.startsAt) - 24 * 60 * 60 * 1000, Date.parse(registration.registeredAt))
      if (confirmed && registration.reminder && clock >= reminderAt && clock < Date.parse(event.endsAt)) {
        add({ id: identity('event-reminder', eventId, event.startsAt), category: 'events', title: `Coming up: ${event.title}`,
          description: 'Your event is starting within 24 hours or is already underway. Check the schedule and joining details.',
          createdAt: new Date(reminderAt).toISOString(), href, actionLabel: 'View event', priority: 'high' })
      }
      const outcome = eventData.outcomes?.[eventId]
      if (confirmed && outcome?.status === 'completed') {
        add({ id: identity('event-completed', eventId), category: 'events', title: `Participation recorded: ${event.title}`,
          description: 'Your event participation is saved. You can review your feedback and certificate from the event.',
          createdAt: outcome.updatedAt, href, actionLabel: 'View participation' })
      }
    }
    // Recheck after source reads; a switched account cannot persist old state.
    if (!actor(user)) return empty()
    if (changed || JSON.stringify(saved) !== before) local.writeJSON(notificationsKey(user.id), saved)
    const items = [...records.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id))
    const readCount = items.filter((item) => item.read).length
    return { items, unreadCount: items.length - readCount, readCount }
  }
  function setRead(user, ids, value) {
    const current = actor(user)
    if (!current) throw new Error('Your signed-in account changed. Reopen notifications before continuing.')
    const clock = now()
    const { state: saved } = savedFor(current, clock)
    const expiredIds = new Set(saved.expiredIds)
    for (const id of list(ids).filter(validId)) {
      // A stale popup or Undo action cannot bring back an expired source item.
      if (expiredIds.has(id)) continue
      if (value) {
        if (!Object.hasOwn(saved.readAtById, id)) saved.readAtById[id] = new Date(clock).toISOString()
      } else delete saved.readAtById[id]
    }
    local.writeJSON(notificationsKey(current.id), saved)
    notify()
  }
  return { getSnapshot, markRead: (user, ids) => setRead(user, ids, true), markUnread: (user, ids) => setRead(user, ids, false) }
}

export const notificationStore = createNotificationStore({ sampleNotifications: NOTIFICATION_SAMPLES })
export const getNotificationsSnapshot = (options) => notificationStore.getSnapshot(options)
export function subscribeNotifications(listener) {
  globalThis.window?.addEventListener(NOTIFICATIONS_CHANGE_EVENT, listener)
  return () => globalThis.window?.removeEventListener(NOTIFICATIONS_CHANGE_EVENT, listener)
}
