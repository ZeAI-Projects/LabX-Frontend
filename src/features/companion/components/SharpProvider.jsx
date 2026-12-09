import { startTransition, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../hooks/use_auth.js'
import { useProjects } from '../../projects/hooks/use_projects.js'
import { localStore } from '../../../services/storage/local_storage.js'
import { getDashboardSnapshot } from '../../dashboard/services/dashboard_snapshot.js'
import { collaborationStore } from '../../roadmap/services/roadmap_collaboration.js'
import { roadmapStore } from '../../roadmap/services/roadmap_store.js'
import { SharpContext } from '../context/sharp_context.js'
import { getCompanionProjectContext } from '../services/companion_context.js'
import { getCompanionUrl } from '../services/companion_navigation.js'
import { appendConversationMessage, createDraftState, persistConversationState } from '../services/companion_history.js'
import { newId, normalizeState, sampleReply, sharpKey } from '../services/sharp_preview.js'
import { chatUuid, conversationRequest, summaryToView } from '../services/chat_contract.js'
import { createMockChatsApi } from '../services/mock_chats_api.js'
import '../components/Sharp.css'

export function SharpProvider({ children }) {
  const { user } = useAuth()
  const { projects } = useProjects()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const [state, setState] = useState(() => normalizeState(user ? localStore.readJSON(sharpKey(user.id)) : null))
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [storageNotice, setStorageNotice] = useState('')
  const pending = useRef(false)
  const timer = useRef(null)
  const accountId = user?.id || null
  const [ownerId, setOwnerId] = useState(accountId)
  // Reset account data before rendering children without remounting auth forms:
  // their delayed post-login navigation must remain alive.
  if (ownerId !== accountId) {
    setOwnerId(accountId)
    setState(normalizeState(user ? localStore.readJSON(sharpKey(user.id)) : null))
    setOpen(false)
    setBusy(false)
    setNotice('')
    setStorageNotice('')
  }
  const sessionRef = useRef(state.activeId)
  sessionRef.current = state.activeId
  const accountRef = useRef(accountId)
  accountRef.current = accountId
  useEffect(() => {
    if (!accountId) return
    const saved = persistConversationState(localStore, sharpKey(accountId), state)
    // This result comes from the external browser store, after attempting persistence.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStorageNotice(saved ? '' : 'Your browser could not save these chats. Recent changes are available in this session only; free browser storage before refreshing.')
  }, [state, accountId])
  useEffect(() => {
    pending.current = false
    return () => { clearTimeout(timer.current); pending.current = false }
  }, [accountId])
  const inChats = /^\/chats\/?$/.test(pathname)
  const routeParams = new URLSearchParams(search)
  const requestedId = inChats ? routeParams.get('chat') : null
  const requestedSession = requestedId ? state.sessions.find(item => !item.deletedAt && (item.id === requestedId || chatUuid(item.id) === requestedId)) : null
  const session = state.sessions.find(s => !s.deletedAt && s.id === state.activeId) || state.sessions.find(s => !s.deletedAt)
  const routeReady = !inChats || Boolean(requestedSession && requestedSession.id === session.id)
  const summaries = getDashboardSnapshot({ user, projects }).projects
  const { project, projects: contextProjects, projectLocked } = getCompanionProjectContext({
    pathname, search, summaries, selectedProjectId: state.projectId, selectedSession: requestedSession, user,
    getAccess: (...args) => collaborationStore.getAccess(...args),
    readRoadmap: (...args) => roadmapStore.read(...args),
  })
  const context = { project, role: user?.role || 'guest', screen: pathname, firstName: (user?.full_name || 'there').split(/\s+/)[0], memories: [] }
  const contextProjectId = project?.id || ''
  const contextOwnerId = project?.isJoined ? project.ownerId : ''
  useEffect(() => {
    if (!inChats || !accountId) return
    const params = new URLSearchParams(search)
    const requested = params.get('chat')
    const saved = requested ? state.sessions.find(item => !item.deletedAt && (item.id === requested || chatUuid(item.id) === requested)) : null
    let next = state
    if (saved) {
      if (state.activeId !== saved.id || state.projectId !== saved.projectId) next = { ...state, activeId: saved.id, projectId: saved.projectId || '' }
    } else if (requested || params.has('project') || params.has('owner')) {
      next = createDraftState(state, requested ? '' : params.get('project') || '', requested ? '' : params.get('owner') || '')
      if (requested) {
        // Recover stale links with an empty draft in the current account.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setNotice('')
        params.delete('prompt')
      }
    } else if (!session.messages.length && !session.projectId && contextProjectId) {
      next = createDraftState(state, contextProjectId, contextOwnerId)
    }
    params.set('chat', next.activeId)
    params.delete('project')
    params.delete('owner')
    params.delete('companion')
    params.delete('tab')
    startTransition(() => {
      if (next !== state) setState(next)
      if (params.toString() !== search.replace(/^\?/, '')) navigate({ pathname: '/chats', search: params.toString() }, { replace: true })
    })
  }, [accountId, inChats, search, state, session.messages.length, session.projectId, contextProjectId, contextOwnerId, navigate])
  const chatApi = createMockChatsApi({ state, user, onChange: setState })
  const suggestions = user?.role === 'founder' ? chatApi.suggestions().data?.suggestions || [] : []

  function listChats(query) {
    const response = chatApi.list(query)
    return { ...response, sessions: response.data?.chats.map(summaryToView) || [] }
  }

  function send(prompt, suggestion) {
    const input = prompt.trim().slice(0, 2000)
    if (!input || pending.current || !routeReady) return false
    const projectId = inChats ? session.projectId || '' : project?.id || ''
    const projectOwnerId = inChats ? session.projectOwnerId || '' : contextOwnerId
    const base = session.projectId === projectId && (session.projectOwnerId || '') === projectOwnerId ? state : createDraftState(state, projectId, projectOwnerId)
    const sessionId = base.activeId
    pending.current = true; setBusy(true); setNotice('')
    const message = { id: newId(), role: 'user', content: input, time: new Date().toISOString() }
    const reply = sampleReply(input, context, state.settings, state.documents.at(-1))
    if (/^\/(companion|chats)(\?|$)/.test(reply.action?.href || '')) {
      reply.action = { ...reply.action, href: getCompanionUrl({ pathname, search, chatId: sessionId, tab: new URLSearchParams(reply.action.href.split('?')[1]).get('tab') }) }
    }
    if (user?.role === 'founder') {
      const selected = base.sessions.find(item => item.id === sessionId)
      const messages = [...selected.messages, message]
      const response = createMockChatsApi({ state: base, user, onChange: setState }).save(conversationRequest(selected, messages, suggestion), { draftId: sessionId, presentationMessages: messages })
      if (response.status >= 400) { pending.current = false; setBusy(false); setNotice(response.error); return false }
    } else setState(appendConversationMessage(base, sessionId, message))
    timer.current = setTimeout(() => {
      if (accountRef.current !== accountId) return
      const responseMessage = { id: newId(), role: 'assistant', ...reply, time: new Date().toISOString() }
      setState(prev => {
        if (user?.role !== 'founder') return appendConversationMessage(prev, sessionId, responseMessage)
        const selected = prev.sessions.find(item => item.id === sessionId && !item.deletedAt)
        if (!selected) return prev
        const messages = [...selected.messages, responseMessage]
        let next = prev
        createMockChatsApi({ state: prev, user, onChange: updated => { next = updated } }).save(conversationRequest(selected, messages), { presentationMessages: messages })
        return next
      })
      pending.current = false; setBusy(false)
    }, 550)
    return true
  }
  function showSession(id, { replace = false, chatTab = false, preserveView = false } = {}) {
    const params = new URLSearchParams(inChats ? search : '')
    for (const key of ['project', 'owner', 'prompt', 'companion']) params.delete(key)
    if (!preserveView) params.delete('view')
    params.set('chat', id)
    if (chatTab) params.delete('tab')
    navigate({ pathname: '/chats', search: params.toString() }, { replace })
  }
  function newChat(projectId = project?.id || '', projectOwnerId = contextOwnerId) {
    if (pending.current) return
    const next = createDraftState(state, projectId, projectOwnerId)
    // The router transitions its URL updates; commit the selected chat with them.
    startTransition(() => {
      setState(next)
      setNotice('')
      if (inChats) showSession(next.activeId, { chatTab: true })
    })
  }
  function selectProject(id) {
    if (projectLocked || pending.current || (project?.id || '') === id || (id && !summaries.some(p => p.id === id))) return
    const next = createDraftState(state, id)
    startTransition(() => {
      setState(next)
      setNotice('')
      if (inChats) showSession(next.activeId)
    })
  }
  function openSession(id) {
    if (pending.current) return
    const response = chatApi.get(chatUuid(id))
    if (response.status >= 400) { setNotice(response.error); return }
    const selected = state.sessions.find(item => chatUuid(item.id) === response.data.chats.chat_uuid)
    startTransition(() => {
      setState(prev => ({ ...prev, activeId: selected.id, projectId: selected.projectId || '' }))
      setNotice('')
      showSession(selected.id, { chatTab: true })
    })
  }
  function renameSession(id, title) {
    if (pending.current) return false
    const response = chatApi.rename(chatUuid(id), { chat_name: title.trim() })
    if (response.status >= 400) { setNotice(response.error); return false }
    setNotice('')
    return true
  }
  function deleteSession(id) {
    if (pending.current) return
    let next = state
    const response = createMockChatsApi({ state, user, onChange: updated => { next = updated } }).remove(chatUuid(id))
    if (response.status >= 400) { setNotice(response.error); return false }
    setNotice('')
    if (inChats && next.activeId !== state.activeId) {
      startTransition(() => {
        setState(next)
        showSession(next.activeId, { replace: true, preserveView: true })
      })
    } else setState(next)
    return true
  }
  function saveMemory(memory) {
    if (!memory.title.trim() || !memory.content.trim()) return false
    setState(prev => ({ ...prev, memories: memory.id ? prev.memories.map(m => m.id === memory.id ? { ...memory } : m) : [...prev.memories, { ...memory, id: newId() }].slice(-100) }))
    return true
  }
  async function addDocument(file) {
    if (!file) return
    if (file.size > 5 * 1024 * 1024) { setNotice('Choose a file up to 5 MB.'); return }
    if (!/\.(txt|md|pdf|docx|png|jpe?g|webp)$/i.test(file.name)) { setNotice('Use TXT, Markdown, PDF, DOCX, PNG, JPG or WebP.'); return }
    if (state.documents.length >= 10) { setNotice('Remove a document before adding another. You can keep up to 10 documents.'); return }
    let excerpt = ''
    try { excerpt = /\.(txt|md)$/i.test(file.name) ? (await file.text()).slice(0, 10000) : '' }
    catch { setNotice('This file could not be read. Please choose it again.'); return }
    // Ignore an upload that finishes after the user has switched conversations.
    if (accountRef.current !== accountId || sessionRef.current !== session.id) return
    setState(prev => ({ ...prev, documents: [...prev.documents, { id: newId(), name: file.name.slice(0, 150), size: file.size, excerpt, addedAt: new Date().toISOString() }] }))
    setNotice(`${file.name} added. ${excerpt ? 'A local text excerpt is available.' : 'File details only; analysis needs an AI connection.'}`)
  }
  const value = {
    state, context, projects: contextProjects, projectLocked, session, busy, notice, storageNotice, routeReady, suggestions, listChats, open, setOpen, send, newChat, selectProject, openSession, renameSession, deleteSession, saveMemory, addDocument,
    setNotice, updateSettings: updates => setState(prev => ({ ...prev, settings: { ...prev.settings, ...updates } })),
    removeMemory: id => setState(prev => ({ ...prev, memories: prev.memories.filter(m => m.id !== id) })),
    removeDocument: id => setState(prev => ({ ...prev, documents: prev.documents.filter(d => d.id !== id) })),
  }
  return <SharpContext.Provider value={value}>{children}</SharpContext.Provider>
}
