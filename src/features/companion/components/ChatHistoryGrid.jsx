import { GridText } from '../../../components/common/GridText.jsx'
import { ConfirmationDialog } from '../../../components/common/ConfirmationDialog.jsx'
import { BackControl } from '../../../components/common/BackControl.jsx'
import { EnterSearchInput } from '../../../components/common/EnterSearchInput.jsx'
import { FilterPopover } from '../../../components/common/FilterPopover.jsx'
import { FilterDateField } from '../../../components/common/FilterDateField.jsx'
import { dateFilterRange } from '../../../components/common/dateFilterRange.js'
import { ProjectsPagination } from '../../projects/components/ProjectsCollectionControls.jsx'
import { PROJECTS_PER_PAGE as PAGE_SIZE } from '../../projects/services/project_list.js'
import '../../projects/components/Projects.css'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp, ArrowUpDown, MessageCircle, Pencil, Search, Trash2 } from 'lucide-react'

const EMPTY_DATES = { start: '', end: '' }
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

function descriptionFor(session) {
  const content = session.messages.findLast(message => message.role === 'user')?.content
  if (!content) return 'No message description available.'
  return content
}

function createdLabel(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' })
}

function timestamp(value) {
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

function ChatDateFilter({ dates, onApply }) {
  const [draft, setDraft] = useState(dates)
  const { today, startMax, endMin, error } = dateFilterRange(draft.start, draft.end)
  const invalid = Boolean(error)

  return <FilterPopover label="Toggle chat filters" count={Number(Boolean(dates.start)) + Number(Boolean(dates.end))}
    onOpen={() => setDraft(dates)} onApply={() => { if (!invalid) onApply(draft) }} applyDisabled={invalid}
    note={error}
    onClear={() => { setDraft(EMPTY_DATES); onApply(EMPTY_DATES) }}>
    <FilterDateField label="Start date" value={draft.start} max={startMax} onChange={start => setDraft({ ...draft, start })} />
    <FilterDateField label="End date" value={draft.end} min={endMin} max={today} onChange={end => setDraft({ ...draft, end })} />
  </FilterPopover>
}

function SortableHeader({ field, sort, direction, onSort, children }) {
  const ariaSort = sort === field ? direction === 'asc' ? 'ascending' : 'descending' : 'none'
  const SortIcon = sort === field ? direction === 'asc' ? ArrowUp : ArrowDown : ArrowUpDown
  return <th scope="col" aria-sort={ariaSort}><button className="chats-table-sort" type="button" aria-pressed={sort === field} onClick={() => onSort(field)}><span className="grid-sort-label" title={String(children)}>{children}</span><SortIcon size={14} aria-hidden="true"/></button></th>
}

function RenameChatDialog({ title, setTitle, busy, onSave, onCancel }) {
  const ref = useRef(null)
  const id = useId()
  useEffect(() => {
    const trigger = document.activeElement
    const dialog = ref.current
    dialog.showModal()
    const input = dialog.querySelector('input')
    input.focus()
    input.setSelectionRange(input.value.length, input.value.length)
    return () => { dialog.close(); if (trigger?.isConnected) trigger.focus({ preventScroll: true }) }
  }, [])
  return createPortal(<dialog ref={ref} className="projects-dialog chat-rename-dialog" aria-labelledby={`${id}-title`} onCancel={event => { event.preventDefault(); if (!busy) onCancel() }}>
    <div className="projects-dialog__body">
      <h2 id={`${id}-title`}><Pencil size={16} aria-hidden="true" />Rename chat</h2>
      <form onSubmit={onSave}>
        <div className="projects-field"><label htmlFor={`${id}-name`}>Chat name</label><input id={`${id}-name`} value={title} maxLength={70} onChange={event => setTitle(event.target.value)} disabled={busy} autoComplete="off" required /></div>
        <div className="projects-dialog__actions"><button type="button" className="projects-button" disabled={busy} onClick={onCancel}>Cancel</button><button type="submit" className="projects-button projects-button--primary" disabled={busy || !title.trim()}>Rename chat</button></div>
      </form>
    </div>
  </dialog>, document.body)
}

function ChatRow({ session, busy, onOpen, onRename, onDelete }) {
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [title, setTitle] = useState(session.title)
  const description = descriptionFor(session)

  function saveTitle(event) {
    event.preventDefault()
    if (!title.trim() || busy) return
    const nextTitle = title.trim()
    if (nextTitle === session.title || onRename(session.id, nextTitle)) setEditing(false)
  }

  function confirmDelete() {
    if (busy) return
    onDelete(session.id)
    setDeleting(false)
  }

  const canOpen = !busy && !editing && !deleting
  return <tr
    data-clickable={canOpen || undefined} onClick={event => {
      if (canOpen && !event.target.closest('button, input, form')) onOpen(session.id)
    }}>
    <th scope="row" data-label="Chat" className="chats-table__name">
      <button type="button" className="chats-table__title" disabled={!canOpen} onClick={() => onOpen(session.id)}><GridText>{session.title}</GridText></button>
    </th>
    <td className="chats-table__description" data-label="Description" title={description}><GridText>{description}</GridText></td>
    <td className="chats-table__date" data-label="Created at"><time dateTime={session.createdAt} title={createdLabel(session.createdAt)}>{createdLabel(session.createdAt)}</time></td>
    <td className="chats-table__actions" data-label="Actions">
      {deleting && <ConfirmationDialog title="Delete this chat?" confirmLabel="Delete chat" busy={busy} onCancel={() => setDeleting(false)} onConfirm={confirmDelete}>This will permanently delete “{session.title}” and its messages.</ConfirmationDialog>}
      {editing && <RenameChatDialog title={title} setTitle={setTitle} busy={busy} onSave={saveTitle} onCancel={() => setEditing(false)} />}
      <div className="chats-table__action-group">
          <button type="button" className="sharp-icon-button" title="Edit chat" aria-label={`Edit chat: ${session.title}`} onClick={event => { event.preventDefault(); event.stopPropagation(); setTitle(session.title); setEditing(true) }} disabled={busy}><Pencil size={15}/></button>
          <button type="button" className="sharp-icon-button chats-table__delete" title="Delete chat" aria-label={`Delete chat: ${session.title}`} onClick={() => setDeleting(true)} disabled={busy}><Trash2 size={15}/></button>
        </div>
    </td>
  </tr>
}

export function ChatHistoryGrid({ sessions, busy, onBack, onOpen, onRename, onDelete }) {
  const [query, setQuery] = useState('')
  const [dates, setDates] = useState(EMPTY_DATES)
  const [sort, setSort] = useState('createdAt')
  const [direction, setDirection] = useState('desc')
  const [page, setPage] = useState(1)
  const filteredSessions = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    // Use local midnights so the range matches the displayed creation date, including DST changes.
    const start = dates.start ? new Date(dates.start + 'T00:00:00').getTime() : -Infinity
    const end = new Date(dates.end + 'T00:00:00')
    const endExclusive = dates.end ? end.setDate(end.getDate() + 1) : Infinity
    const filtered = sessions.filter(session => {
      if (dates.start || dates.end) {
        const created = Date.parse(session.createdAt)
        if (!(created >= start && created < endExclusive)) return false
      }
      const description = descriptionFor(session)
      return !needle || `${session.title} ${description} ${createdLabel(session.createdAt)}`.toLocaleLowerCase().includes(needle)
    })
    filtered.sort((a, b) => {
      const left = sort === 'createdAt' ? timestamp(a.createdAt) : sort === 'description' ? descriptionFor(a) : a.title
      const right = sort === 'createdAt' ? timestamp(b.createdAt) : sort === 'description' ? descriptionFor(b) : b.title
      const comparison = typeof left === 'number' && typeof right === 'number' ? left - right : collator.compare(String(left), String(right))
      return (direction === 'asc' ? comparison : -comparison) || collator.compare(a.id, b.id)
    })
    return filtered
  }, [sessions, query, dates, sort, direction])
  const pages = Math.max(1, Math.ceil(filteredSessions.length / PAGE_SIZE))
  const currentPage = Math.min(page, pages)
  const from = filteredSessions.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0
  const to = Math.min(currentPage * PAGE_SIZE, filteredSessions.length)
  const visibleSessions = filteredSessions.slice(from - 1, to)

  function changeSort(field) {
    if (sort === field) setDirection(value => value === 'asc' ? 'desc' : 'asc')
    else { setSort(field); setDirection(field === 'createdAt' ? 'desc' : 'asc') }
    setPage(1)
  }

  return <section className="chats-all" aria-labelledby="chats-all-title">
    <header className="chats-all__header">
      <div className="chats-all__heading">
        <BackControl label="Back to chat" onClick={onBack} />
        <h2 id="chats-all-title">All chats</h2>
      </div>
      <div className="chats-all__header-actions">
        <label className="chats-grid-search"><Search size={17}/><span className="chats-sr-only">Search all chats</span><EnterSearchInput type="search" aria-label="Search all chats" placeholder="Search" value={query} onChange={event => { setQuery(event.target.value); setPage(1) }}/></label>
        <ChatDateFilter dates={dates} onApply={next => { setDates(next); setPage(1) }} />
      </div>
    </header>
    <div className="ui-mobile-sort"><label>Sort chats<select aria-label="Sort chats" value={sort} onChange={event => changeSort(event.target.value)}><option value="title">Chat name</option><option value="description">Description</option><option value="createdAt">Created at</option></select></label><button type="button" className="ui-button" onClick={() => { setDirection(current => current === 'asc' ? 'desc' : 'asc'); setPage(1) }}>{direction === 'asc' ? 'Ascending' : 'Descending'}</button></div>
    {filteredSessions.length
      ? <>
        <div className="chats-table-scroll" role="region" aria-label="All chats table" tabIndex={0}>
          <table className="chats-table">
            <caption className="chats-sr-only">Saved chats, descriptions, creation dates, and actions</caption>
            <colgroup><col className="chats-table__name-column"/><col className="chats-table__description-column"/><col className="chats-table__date-column"/><col className="chats-table__actions-column"/></colgroup>
            <thead><tr>
              <SortableHeader field="title" sort={sort} direction={direction} onSort={changeSort}>Chat name</SortableHeader>
              <SortableHeader field="description" sort={sort} direction={direction} onSort={changeSort}>Description</SortableHeader>
              <SortableHeader field="createdAt" sort={sort} direction={direction} onSort={changeSort}>Created at</SortableHeader>
              <th scope="col">Actions</th>
            </tr></thead>
            <tbody>{visibleSessions.map(session => <ChatRow key={session.id} session={session} busy={busy} onOpen={onOpen} onRename={onRename} onDelete={onDelete}/>)}</tbody>
          </table>
        </div>
        <ProjectsPagination total={filteredSessions.length} from={from} to={to} page={currentPage} pages={pages}
          onPageChange={setPage} itemLabel="chats" label="Chat history pagination" />
      </>
      : <div className="chats-history-empty"><MessageCircle size={23}/><strong>{query.trim() || dates.start || dates.end ? 'No chats match your search or filters' : 'No saved chats yet'}</strong><p>{query.trim() || dates.start || dates.end ? 'Try another search or date range.' : 'Start a conversation and it will appear here.'}</p></div>}
  </section>
}
