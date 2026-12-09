import assert from 'node:assert/strict'
import test from 'node:test'
import { createMockChatsApi } from '../src/features/companion/services/mock_chats_api.js'
import { chatDetail, chatUuid, conversationRequest, isUuid, messageFromContract } from '../src/features/companion/services/chat_contract.js'
import { freshState, normalizeState } from '../src/features/companion/services/sharp_preview.js'

const founder = { id: 'founder-one', role: 'founder' }
const stamp = '2026-12-08T06:00:00.000Z'
const message = (text = 'Hello', order = 1, role = 'user') => ({ order, role, chat_message: text, timestamp: stamp })
function setup(state = freshState(), user = founder) {
  let snapshot = state
  const api = createMockChatsApi({ state, user, now: () => stamp, onChange: next => { snapshot = next } })
  return { api, read: () => snapshot }
}
const create = (api, overrides = {}) => api.save({ chat_type: 'new_chat', chat_conversation: [message()], ...overrides })
function metadata(response, status) {
  assert.equal(response.status, status)
  assert.ok(isUuid(response.request_id))
  assert.equal(response.timestamp, stamp)
  assert.equal(typeof response.message, 'string')
}

test('all six operations require an authenticated Founder and return contract errors', () => {
  for (const [user, status] of [[null, 401], [{ id: 'mentor', role: 'mentor' }, 403], [{ id: 'investor', role: 'investor' }, 403]]) {
    const { api } = setup(freshState(), user)
    for (const response of [api.suggestions(), api.list(), create(api), api.get(chatUuid('missing')), api.rename(chatUuid('missing'), { chat_name: 'Name' }), api.remove(chatUuid('missing'))]) {
      metadata(response, status)
      assert.equal(typeof response.error, 'string')
      assert.equal('data' in response, false)
      assert.equal('error_code' in response, false)
    }
  }
})

test('suggestions and creation use the documented names, UUIDs and singular data.chats', () => {
  const { api } = setup()
  const suggestions = api.suggestions()
  metadata(suggestions, 200)
  assert.deepEqual(suggestions.data.suggestions.map(item => item.chat_name), ['Business Idea Validation', 'Marketing Strategy', 'Quest Help', 'Investor Readiness'])
  assert.ok(suggestions.data.suggestions.every(item => isUuid(item.suggestion_uuid)))
  const response = create(api, { chat_type: 'suggested_chat', chat_name: suggestions.data.suggestions[0].chat_name, description: 'Research keywords', roadmap_uuid: 'roadmap_001' })
  metadata(response, 201)
  const chat = response.data.chats
  assert.equal(Array.isArray(chat), false)
  assert.ok(isUuid(chat.chat_uuid))
  assert.equal(chat.chat_name, 'Business Idea Validation')
  assert.equal(chat.description, 'Research keywords')
  assert.equal(chat.roadmap_uuid, 'roadmap_001')
  assert.ok(isUuid(chat.chat_conversation[0].chat_conversation_uuid))
  assert.deepEqual(api.get(chat.chat_uuid).data.chats, chat)
})

test('new chats take the full first user message as their name and keep it after reload', () => {
  const { api, read } = setup()
  const name = 'A detailed founder question '.repeat(12)
  const chat = create(api, { chat_conversation: [message(name)] }).data.chats
  assert.equal(chat.chat_name, name)
  assert.equal(chat.description, null)
  assert.equal(chat.roadmap_uuid, '')
  const reload = setup(normalizeState(read())).api
  assert.equal(reload.get(chat.chat_uuid).data.chats.chat_name, name)
  assert.equal(reload.get(chat.chat_uuid).data.chats.chat_conversation[0].chat_message, name)
})

test('updates preserve message UUIDs, saved description and roadmap, and require the whole conversation', () => {
  const { api } = setup()
  const chat = create(api, { roadmap_uuid: 'roadmap_001', description: 'Independent description' }).data.chats
  const body = { chat_type: 'existing', chat_uuid: chat.chat_uuid, chat_name: chat.chat_name, chat_conversation: [...chat.chat_conversation, message('A reply', 2, 'bot')] }
  const response = api.save(body)
  metadata(response, 200)
  assert.equal(response.data.chats.chat_conversation[0].chat_conversation_uuid, chat.chat_conversation[0].chat_conversation_uuid)
  assert.ok(isUuid(response.data.chats.chat_conversation[1].chat_conversation_uuid))
  assert.equal(response.data.chats.roadmap_uuid, 'roadmap_001')
  assert.equal(response.data.chats.description, 'Independent description')
  assert.equal(api.save({ ...body, chat_conversation: [message('Latest only')] }).status, 422)
  assert.equal(api.save({ ...body, roadmap_uuid: 'roadmap_002' }).status, 422)
  assert.equal(api.save({ ...body, description: 'Changed' }).status, 422)
  assert.equal(api.get(chat.chat_uuid).data.chats.chat_conversation.length, 2)
})

test('unified history searches name, description and every message across roadmaps and paginates', () => {
  const { api } = setup()
  for (let index = 1; index <= 12; index++) create(api, { chat_name: `Chat ${index}`, description: index === 3 ? 'Customer discovery' : null, roadmap_uuid: `roadmap_${index}`, chat_conversation: [message(index === 8 ? 'Earlier hidden message' : 'Hello'), message('Latest response', 2, 'bot')] })
  const result = api.list({ sort_by: 'chat_name', sort_order: 'asc' })
  assert.equal(result.data.chats.length, 10)
  assert.deepEqual(result.data.pagination, { page: 1, limit: 10, total_count: 12, total_pages: 2 })
  assert.equal(result.data.chats[0].chat_name, 'Chat 1')
  assert.equal(result.data.chats[0].chat_conversation, undefined)
  assert.equal(api.list({ page: 2 }).data.chats.length, 2)
  assert.equal(api.list({ search: 'CUSTOMER' }).data.chats[0].chat_name, 'Chat 3')
  assert.equal(api.list({ search: 'earlier hidden' }).data.chats[0].chat_name, 'Chat 8')
  assert.equal(api.list({ search: 'Chat 12' }).data.chats[0].roadmap_uuid, 'roadmap_12')
  assert.equal(api.list({ search: 'missing' }).data.pagination.total_pages, 0)
  assert.equal(api.list({ page: 100 }).data.chats.length, 0)
})

test('default ordering uses creation time even when an older chat has a newer reply', () => {
  const state = normalizeState({ sessions: [
    { id: 'older', title: 'Older', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-12-08T00:00:00Z', messages: [{ id: 'one', role: 'user', content: 'Hi', time: stamp }] },
    { id: 'newer', title: 'Newer', createdAt: '2026-12-01T00:00:00Z', messages: [{ id: 'two', role: 'user', content: 'Hi', time: stamp }] },
  ] })
  const { api } = setup(state)
  assert.deepEqual(api.list().data.chats.map(chat => chat.chat_name), ['Newer', 'Older'])
  assert.deepEqual(api.list({ sort_by: 'created_at', sort_order: 'asc' }).data.chats.map(chat => chat.chat_name), ['Older', 'Newer'])
})

test('PATCH changes only the name and DELETE retains messages but hides the chat after reload', () => {
  const { api, read } = setup()
  const chat = create(api, { description: 'Keywords', roadmap_uuid: 'roadmap_001' }).data.chats
  const renamed = api.rename(chat.chat_uuid, { chat_name: 'Renamed', description: 'Ignored', chat_conversation: [] })
  metadata(renamed, 200)
  assert.equal(renamed.data.chats.chat_conversation, undefined)
  assert.deepEqual(api.get(chat.chat_uuid).data.chats, { ...chat, chat_name: 'Renamed' })
  const deleted = api.remove(chat.chat_uuid)
  metadata(deleted, 200)
  assert.deepEqual(deleted.data, { chat_uuid: chat.chat_uuid, deleted: true })
  assert.equal(api.get(chat.chat_uuid).status, 404)
  assert.equal(api.rename(chat.chat_uuid, { chat_name: 'Restore' }).status, 404)
  assert.equal(api.remove(chat.chat_uuid).status, 404)
  assert.equal(api.list().data.pagination.total_count, 0)
  const archived = read().sessions.find(item => chatUuid(item.id) === chat.chat_uuid)
  assert.equal(archived.deletedAt, stamp)
  assert.equal(archived.messages.length, 1)
  const reloaded = setup(normalizeState(read()))
  assert.equal(reloaded.api.get(chat.chat_uuid).status, 404)
  assert.ok(reloaded.read().sessions.some(item => item.id === reloaded.read().activeId && !item.deletedAt))
})

test('validation rejects malformed messages, unsupported roles and queries without writing', () => {
  const { api, read } = setup()
  const original = read()
  for (const overrides of [
    { chat_type: 'suggested_chat' }, { chat_uuid: chatUuid('new') }, { chat_conversation: [] },
    { chat_name: '' }, { chat_conversation: [message('Hello', 0)] }, { chat_conversation: [message('Hello', 1, 'assistant')] },
    { chat_conversation: [{ ...message(), timestamp: 'today' }] }, { chat_conversation: [message('')] },
    { chat_conversation: [{ ...message(), actions: [{ type: 'navigate', href: '/profile' }] }] },
  ]) assert.equal(create(api, overrides).status, 422)
  for (const query of [{ page: 0 }, { limit: 0 }, { page: 1.5 }, { sort_by: 'updated_at' }, { sort_order: 'newest' }, { search: 1 }]) assert.equal(api.list(query).status, 422)
  assert.equal(read(), original)
})

test('legacy history keeps stable UUIDs, complete messages and joined mission actions', () => {
  const state = normalizeState({ sessions: [{ id: 'legacy-chat', title: 'Legacy', projectId: 'roadmap_001', projectOwnerId: 'owner', messages: [
    { id: 'legacy-user', role: 'user', content: 'Help', time: stamp },
    { id: 'legacy-bot', role: 'assistant', content: 'Open the mission', time: stamp, action: { label: 'Open current mission', href: '/roadmap/joined/owner/roadmap_001?stage=Discover&milestone=mission_1' } },
  ] }] })
  const { api, read } = setup(state)
  const original = state.sessions[0], detail = chatDetail(original)
  assert.ok(isUuid(detail.chat_uuid))
  assert.ok(detail.chat_conversation.every(item => isUuid(item.chat_conversation_uuid)))
  const action = { type: 'open_current_mission', label: 'Open current mission', roadmap_uuid: 'roadmap_001', mission_uuid: 'mission_1' }
  assert.deepEqual(detail.chat_conversation[1].actions, [action])
  const pending = [...original.messages, { id: 'pending-user', role: 'user', content: 'Continue', time: stamp }]
  const request = conversationRequest(original, pending)
  assert.equal(request.chat_conversation[2].chat_conversation_uuid, undefined)
  metadata(api.save(request, { presentationMessages: pending }), 200)
  const updated = read().sessions.find(item => item.id === original.id)
  assert.equal(updated.projectOwnerId, 'owner')
  assert.deepEqual(chatDetail(updated).chat_conversation.slice(0, 2), detail.chat_conversation)
  assert.match(updated.messages[1].action.href, /stage=Discover/)
  assert.match(messageFromContract(detail.chat_conversation[1], 'owner').action.href, /^\/roadmap\/joined\/owner\/roadmap_001\?milestone=mission_1$/)
  assert.deepEqual(chatDetail(normalizeState(read()).sessions.find(item => item.id === original.id)), chatDetail(updated))
  const cleared = api.get(detail.chat_uuid).data.chats
  cleared.chat_conversation[1].actions = []
  const response = api.save({ chat_type: 'existing', chat_uuid: cleared.chat_uuid, chat_name: cleared.chat_name, chat_conversation: cleared.chat_conversation })
  assert.deepEqual(response.data.chats.chat_conversation[1].actions, [])
  assert.equal(read().sessions.find(item => item.id === original.id).messages[1].action, null)
})

test('foreign message IDs and chats cannot cross account stores', () => {
  const first = setup(), second = setup(freshState(), { id: 'second-founder', role: 'founder' })
  const chat = create(first.api).data.chats
  assert.equal(second.api.get(chat.chat_uuid).status, 404)
  assert.equal(second.api.remove(chat.chat_uuid).status, 404)
  assert.equal(second.api.list().data.pagination.total_count, 0)
  assert.equal(create(first.api, { chat_conversation: chat.chat_conversation }).status, 422)
})
