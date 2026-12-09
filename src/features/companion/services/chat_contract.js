import { getCompanionRoadmapRoute } from './companion_navigation.js'

export const CHAT_PAGE_SIZE = 10
export const CHAT_SORT_FIELDS = ['chat_name', 'description', 'created_at']
export const isUuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)

// Stable, local migration IDs keep old bookmarks and saved history usable.
// These IDs identify mock records; they are never authentication tokens.
export function chatUuid(value) {
  if (isUuid(value)) return value
  const source = String(value)
  const words = [2166136261, 2246822519, 3266489917, 668265263].map(seed => {
    let hash = seed
    for (let index = 0; index < source.length; index++) hash = Math.imul(hash ^ source.charCodeAt(index), 16777619)
    return (hash >>> 0).toString(16).padStart(8, '0')
  }).join('')
  return `${words.slice(0, 8)}-${words.slice(8, 12)}-4${words.slice(13, 16)}-a${words.slice(17, 20)}-${words.slice(20)}`
}

export function messageToContract(message, index, sessionId) {
  const result = {
    chat_conversation_uuid: chatUuid(isUuid(message.id) ? message.id : `${sessionId}:${message.id}`),
    order: index + 1, role: message.role === 'assistant' ? 'bot' : 'user',
    chat_message: message.content, timestamp: message.time || '1970-01-01T00:00:00.000Z',
  }
  if (Array.isArray(message.actions)) result.actions = message.actions.map(action => ({ ...action }))
  else if (message.action?.href) {
    const [pathname, search] = message.action.href.split('?')
    const route = getCompanionRoadmapRoute(pathname)
    const mission = new URLSearchParams(search).get('milestone')
    if (route?.projectId && mission) result.actions = [{ type: 'open_current_mission', label: message.action.label, roadmap_uuid: route.projectId, mission_uuid: mission }]
  }
  return result
}

export function chatSummary(session) {
  return { chat_uuid: chatUuid(session.id), chat_name: session.title, description: session.description ?? null, roadmap_uuid: session.projectId || '', created_at: session.createdAt }
}

export function chatDetail(session) {
  return { ...chatSummary(session), chat_conversation: session.messages.map((message, index) => messageToContract(message, index, session.id)) }
}

export function summaryToView(chat) {
  return { id: chat.chat_uuid, title: chat.chat_name, description: chat.description, projectId: chat.roadmap_uuid, createdAt: chat.created_at }
}

export function missionActionToView(mission, projectOwnerId = '') {
  const route = projectOwnerId ? `/roadmap/joined/${encodeURIComponent(projectOwnerId)}/` : '/roadmap/'
  return { label: mission.label, href: `${route}${encodeURIComponent(mission.roadmap_uuid)}?milestone=${encodeURIComponent(mission.mission_uuid)}` }
}

export function messageFromContract(message, projectOwnerId = '', presentation) {
  const mission = message.actions?.[0]
  return {
    id: message.chat_conversation_uuid, role: message.role === 'bot' ? 'assistant' : 'user', content: message.chat_message, time: message.timestamp,
    ...(message.actions ? { actions: message.actions.map(action => ({ ...action })) } : {}),
    action: mission ? presentation?.action || missionActionToView(mission, projectOwnerId) : message.actions ? null : presentation?.action || null,
  }
}

export function conversationRequest(session, messages, suggestion) {
  const existing = session.messages.length > 0
  return {
    chat_type: existing ? 'existing' : suggestion ? 'suggested_chat' : 'new_chat',
    ...(existing ? { chat_uuid: chatUuid(session.id), chat_name: session.title } : {
      ...(session.projectId ? { roadmap_uuid: session.projectId } : {}),
      ...(suggestion ? { chat_name: suggestion.chat_name } : {}),
    }),
    chat_conversation: messages.map((message, index) => {
      const dto = messageToContract(message, index, session.id)
      if (!session.messages.some(saved => saved.id === message.id)) delete dto.chat_conversation_uuid
      return dto
    }),
  }
}
