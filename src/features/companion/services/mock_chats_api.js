import { CHAT_PAGE_SIZE, CHAT_SORT_FIELDS, chatDetail, chatSummary, chatUuid, isUuid, messageFromContract, messageToContract } from './chat_contract.js'
import { createDraftState } from './companion_history.js'
import { newId } from './sharp_preview.js'

const SUGGESTIONS = [
  { suggestion_uuid: '7d9e7a30-2b20-4c3a-9f10-123456789001', chat_name: 'Business Idea Validation' },
  { suggestion_uuid: '7d9e7a30-2b20-4c3a-9f10-123456789002', chat_name: 'Marketing Strategy' },
  { suggestion_uuid: '7d9e7a30-2b20-4c3a-9f10-123456789003', chat_name: 'Quest Help' },
  { suggestion_uuid: '7d9e7a30-2b20-4c3a-9f10-123456789004', chat_name: 'Investor Readiness' },
]
const nonempty = value => typeof value === 'string' && value.trim().length > 0
const dateTime = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT.+(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value))

// Browser-local implementation of docs/api/Chat.yaml. State belongs to the
// authenticated account; callers supply its snapshot and persist onChange.
export function createMockChatsApi({ state, user, onChange = () => {}, now = () => new Date().toISOString() }) {
  let current = state
  const envelope = (status, message, data) => ({ status, message, data, request_id: chatUuid(newId()), timestamp: now() })
  const error = (status, message, detail) => ({ status, message, error: detail, request_id: chatUuid(newId()), timestamp: now() })
  const access = () => !user?.id ? error(401, 'Unauthorized', 'Authentication is required.') : user.role !== 'founder' ? error(403, 'Forbidden', 'Chats are available to Founders only.') : null
  const invalid = detail => error(422, 'Validation error', detail)
  const available = () => current.sessions.filter(session => !session.deletedAt && session.messages.length)
  const find = id => available().find(session => chatUuid(session.id) === id)
  const missing = () => error(404, 'Chat not found', 'The requested Chat does not exist or has been deleted.')
  const commit = next => { current = next; onChange(next) }

  return {
    suggestions() {
      return access() || envelope(200, 'Suggestions retrieved successfully', { suggestions: SUGGESTIONS.map(item => ({ ...item })) })
    },
    list({ search = '', page = 1, limit = CHAT_PAGE_SIZE, sort_by = 'created_at', sort_order = 'desc' } = {}) {
      const denied = access()
      if (denied) return denied
      if (typeof search !== 'string' || !Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || !CHAT_SORT_FIELDS.includes(sort_by) || !['asc', 'desc'].includes(sort_order)) return invalid('Invalid search, pagination or sort parameters.')
      const needle = search.trim().toLocaleLowerCase()
      const chats = available().filter(session => !needle || [session.title, session.description || '', ...session.messages.map(message => message.content)].some(value => value.toLocaleLowerCase().includes(needle))).map(chatSummary)
      chats.sort((a, b) => {
        const left = a[sort_by] ?? '', right = b[sort_by] ?? ''
        const order = sort_by === 'created_at' ? Date.parse(left) - Date.parse(right) : left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' })
        return (sort_order === 'asc' ? order : -order) || a.chat_uuid.localeCompare(b.chat_uuid)
      })
      return envelope(200, 'Chats retrieved successfully', { chats: chats.slice((page - 1) * limit, page * limit), pagination: { page, limit, total_count: chats.length, total_pages: Math.ceil(chats.length / limit) } })
    },
    get(id) {
      const denied = access()
      if (denied) return denied
      const session = find(id)
      return session ? envelope(200, 'Chat retrieved successfully', { chats: chatDetail(session) }) : missing()
    },
    save(body, { draftId, projectOwnerId = '', presentationMessages = [] } = {}) {
      const denied = access()
      if (denied) return denied
      if (!body || !['suggested_chat', 'new_chat', 'existing'].includes(body.chat_type)) return invalid('A valid chat_type is required.')
      const existing = body.chat_type === 'existing'
      if ((existing && !isUuid(body.chat_uuid)) || (!existing && body.chat_uuid !== undefined)) return invalid('Only existing Chats accept chat_uuid; it must be a UUID.')
      if ((body.chat_type !== 'new_chat' || body.chat_name !== undefined) && !nonempty(body.chat_name)) return invalid('chat_name must be a non-empty string.')
      if (!existing && ((body.description !== undefined && body.description !== null && typeof body.description !== 'string') || (body.roadmap_uuid !== undefined && typeof body.roadmap_uuid !== 'string'))) return invalid('Invalid description or roadmap_uuid.')
      const saved = existing ? find(body.chat_uuid) : null
      if (existing && !saved) return missing()
      if (existing && (body.roadmap_uuid !== undefined || body.description !== undefined)) return invalid('Existing Chat updates cannot change roadmap_uuid or description.')
      if (!Array.isArray(body.chat_conversation) || !body.chat_conversation.length) return invalid('chat_conversation must contain the complete conversation.')
      const messages = [...body.chat_conversation].sort((a, b) => (a?.order || 0) - (b?.order || 0))
      const ids = new Set()
      for (const [index, message] of messages.entries()) {
        if (!message || message.order !== index + 1 || !['user', 'bot'].includes(message.role) || !nonempty(message.chat_message) || !dateTime(message.timestamp)) return invalid('Messages require sequential order, user/bot role, chat_message and a timestamp.')
        const id = message.chat_conversation_uuid
        if (id !== undefined && (!isUuid(id) || ids.has(id))) return invalid('Message UUIDs must be valid and unique.')
        if (id) ids.add(id)
        if (message.actions !== undefined && (!Array.isArray(message.actions) || message.actions.some(action => !action || action.type !== 'open_current_mission' || !['label', 'roadmap_uuid', 'mission_uuid'].every(key => typeof action[key] === 'string')))) return invalid('Invalid mission action.')
      }
      const previous = saved ? chatDetail(saved).chat_conversation : []
      if (previous.some(message => !ids.has(message.chat_conversation_uuid))) return invalid('Include every saved message and its chat_conversation_uuid.')
      const otherIds = new Set(current.sessions.filter(session => session !== saved).flatMap(session => session.messages.map((message, index) => messageToContract(message, index, session.id).chat_conversation_uuid)))
      if ([...ids].some(id => otherIds.has(id))) return invalid('A message UUID belongs to another Chat.')
      const firstUser = messages.find(message => message.role === 'user')
      if (!existing && body.chat_name === undefined && !firstUser) return invalid('A new Chat without chat_name needs a user message.')
      const draft = !existing && current.sessions.find(session => session.id === draftId && !session.deletedAt && !session.messages.length)
      const owner = saved?.projectOwnerId || draft?.projectOwnerId || projectOwnerId
      const session = {
        ...(saved || draft), id: saved?.id || draft?.id || chatUuid(newId()),
        title: body.chat_name ?? firstUser.chat_message,
        description: saved ? saved.description ?? null : body.description ?? null,
        projectId: saved ? saved.projectId : body.roadmap_uuid || '', projectOwnerId: owner,
        createdAt: saved?.createdAt || now(), updatedAt: now(),
        messages: messages.map((message, index) => {
          const dto = { ...message, chat_conversation_uuid: message.chat_conversation_uuid || chatUuid(newId()) }
          const presentation = presentationMessages.find(item => messageToContract(item, index, saved?.id || draft?.id || '').chat_conversation_uuid === dto.chat_conversation_uuid) || (!message.chat_conversation_uuid ? presentationMessages[index] : null)
          const old = saved?.messages.find(item => messageToContract(item, index, saved.id).chat_conversation_uuid === dto.chat_conversation_uuid)
          return messageFromContract(dto, owner, presentation || old)
        }),
      }
      commit({ ...current, sessions: [...current.sessions.filter(item => item.id !== session.id), session], activeId: existing ? current.activeId : session.id, projectId: existing ? current.projectId : session.projectId })
      return envelope(existing ? 200 : 201, existing ? 'Chat updated successfully' : 'Chat created successfully', { chats: chatDetail(session) })
    },
    rename(id, body) {
      const denied = access()
      if (denied) return denied
      if (!nonempty(body?.chat_name)) return invalid('chat_name must be a non-empty string.')
      const saved = find(id)
      if (!saved) return missing()
      const renamed = { ...saved, title: body.chat_name }
      commit({ ...current, sessions: current.sessions.map(item => item === saved ? renamed : item) })
      return envelope(200, 'Chat renamed successfully', { chats: chatSummary(renamed) })
    },
    remove(id) {
      const denied = access()
      if (denied) return denied
      const saved = find(id)
      if (!saved) return missing()
      let next = { ...current, sessions: current.sessions.map(item => item === saved ? { ...item, deletedAt: now() } : item) }
      if (next.activeId === saved.id) {
        const latest = available().filter(item => item !== saved).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0]
        next = latest ? { ...next, activeId: latest.id, projectId: latest.projectId } : createDraftState(next)
      }
      commit(next)
      return envelope(200, 'Chat deleted successfully', { chat_uuid: id, deleted: true })
    },
  }
}
