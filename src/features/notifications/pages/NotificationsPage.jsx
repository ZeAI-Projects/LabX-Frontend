import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowDownUp, ArrowLeft, ArrowRight, Award, Bell, CalendarDays, CheckCheck, CheckCircle2, CircleAlert, Clock3, Inbox, Mail, Route, Search, UserRound, UsersRound, X } from 'lucide-react'
import { FilterPopover } from '../../../components/common/FilterPopover.jsx'
import { Pagination } from '../../../components/common/Pagination.jsx'
import { useAuth } from '../../../hooks/use_auth.js'
import { useNotifications } from '../hooks/use_notifications.js'
import { notificationStore } from '../services/notification_store.js'
import { notificationPopupLocation } from '../services/notification_navigation.js'
import './NotificationsPage.css'

const PAGE_SIZE = 10
const DOUBLE_TAP_MS = 350
const categories = {
  roadmap: { label: 'Roadmap', Icon: Route },
  collaboration: { label: 'Collaboration', Icon: UsersRound },
  achievements: { label: 'Achievements', Icon: Award },
  events: { label: 'Events', Icon: CalendarDays },
  account: { label: 'Account', Icon: UserRound },
}
const defaultFilters = { category: 'all', period: 'all', priority: 'all' }
const sortLabels = { latest: 'Latest to oldest', oldest: 'Oldest to latest', priority: 'Action needed first' }

function relativeDate(value, now) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Date unavailable'
  const elapsed = Math.max(0, now - date.getTime())
  if (elapsed < 60000) return 'Just now'
  if (elapsed < 3600000) return `${Math.floor(elapsed / 60000)}m ago`
  if (elapsed < 86400000) return `${Math.floor(elapsed / 3600000)}h ago`
  if (elapsed < 604800000) return `${Math.floor(elapsed / 86400000)}d ago`
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(date.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) })
}

function expiryLabel(item, now) {
  const remaining = Date.parse(item.expiresAt) - now
  if (remaining <= 0) return 'Expired'
  if (remaining > 86400000) return `Expires in ${Math.ceil(remaining / 86400000)} days`
  if (remaining > 3600000) return `Expires in ${Math.ceil(remaining / 3600000)} hours`
  return remaining > 60000 ? `Expires in ${Math.ceil(remaining / 60000)} minutes` : 'Expires in less than a minute'
}

function keepFocusInside(event) {
  if (event.key !== 'Tab' || event.target.closest('dialog') !== event.currentTarget) return
  const controls = [...event.currentTarget.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), [tabindex="0"]')]
    .filter((element) => element.getClientRects().length > 0)
  const first = controls[0]
  const last = controls.at(-1)
  if (event.shiftKey && (document.activeElement === first || !controls.includes(document.activeElement))) { event.preventDefault(); last?.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
}

function NotificationDropdown({ label, Icon, count = 0, children, compact = false }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const trigger = useRef(null)
  const panelId = useId()
  const close = () => { setOpen(false); trigger.current?.focus() }
  useEffect(() => {
    if (!open) return undefined
    root.current?.querySelector('select')?.focus()

  }, [open])

  return <div className="notifications-dropdown" ref={root}>
    <button className="notifications-icon-button" type="button" ref={trigger} aria-label={label} title={label} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(true)}>
      <Icon size={18} aria-hidden="true" />{count > 0 && <span className="notifications-filter-count" aria-hidden="true">{count}</span>}
    </button>
    {open && <section id={panelId} className={`notifications-popover${compact ? ' notifications-popover--sort' : ''}`} aria-label={label}>
      <header><h3>{label}</h3><button className="notifications-icon-button ui-popup-back" type="button" title={`Back from ${label.toLowerCase()}`} aria-label={`Back from ${label.toLowerCase()}`} onClick={close}><ArrowLeft size={18} aria-hidden="true" /></button></header>
      {children}
    </section>}
  </div>
}

function NotificationCard({ item, onOpen, onReadChange, now }) {
  const { label, Icon } = categories[item.category] || categories.account
  const pendingTap = useRef(null)
  const readAction = item.read ? 'Mark as unread' : 'Mark as read'
  useEffect(() => () => window.clearTimeout(pendingTap.current), [])

  function activate(event) {
    if (event.detail === 0) {
      window.clearTimeout(pendingTap.current)
      pendingTap.current = null
      onOpen(item.id)
    } else if (pendingTap.current !== null) {
      window.clearTimeout(pendingTap.current)
      pendingTap.current = null
      if (item.read) onOpen(item.id)
      else onReadChange([item.id], true)
    } else {
      pendingTap.current = window.setTimeout(() => { pendingTap.current = null; onOpen(item.id) }, DOUBLE_TAP_MS)
    }
  }

  return <article className={`notification-card${item.read ? ' is-read' : ''}`} data-category={item.category} data-created-at={item.createdAt} data-priority={item.priority} data-sample={item.isSample ? 'true' : 'false'}>
    <button type="button" className="notification-preview-trigger" aria-label={`Open notification: ${item.title}`} aria-haspopup="dialog" onClick={activate}>
      <span className="notification-category-icon" aria-hidden="true"><Icon size={20} /></span>
      <span className="notification-content">
        <span className="notification-meta"><span className="notification-category">{label}</span>{item.isSample && <span className="notification-sample">Sample</span>}{item.priority === 'high' && <span className="notification-priority"><CircleAlert size={11} aria-hidden="true" />Action needed</span>}<time dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString('en-IN')}>{relativeDate(item.createdAt, now)}</time></span>
        <span className="notification-title">{item.title}{!item.read && <span className="notification-unread-dot" aria-hidden="true" />}</span>
        <span className="notification-description">{item.description}</span>
        {item.read && item.expiresAt && <span className="notification-expiry" title={`Expires ${new Date(item.expiresAt).toLocaleString('en-IN')}`}><Clock3 size={11} aria-hidden="true" />{expiryLabel(item, now)}</span>}
      </span>
    </button>
    <div className="notification-actions"><button type="button" className="notifications-icon-button" aria-label={`${readAction}: ${item.title}`} title={readAction} onClick={() => { window.clearTimeout(pendingTap.current); pendingTap.current = null; onReadChange([item.id], !item.read) }}>{item.read ? <Mail size={17} aria-hidden="true" /> : <CheckCheck size={17} aria-hidden="true" />}</button></div>
  </article>
}

function NotificationDetail({ item, onClose, onReadChange, now, fallbackRef }) {
  const dialogRef = useRef(null)
  const headingRef = useRef(null)
  const { label, Icon } = categories[item?.category] || categories.account
  useEffect(() => {
    const dialog = dialogRef.current
    const opener = document.activeElement
    dialog.showModal()
    headingRef.current?.focus({ preventScroll: true })
    return () => {
      dialog.close()
      queueMicrotask(() => {
        if (!fallbackRef.current?.isConnected) return
        if (opener?.isConnected && opener.getClientRects().length) opener.focus({ preventScroll: true })
        else fallbackRef.current?.focus({ preventScroll: true })
      })
    }
  }, [fallbackRef])

  return <dialog className="notification-detail" data-category={item?.category} ref={dialogRef} aria-label="Notification details" onKeyDown={keepFocusInside} onCancel={event => { event.preventDefault(); event.stopPropagation() }}>
    <header className="notification-detail__heading"><span className="notification-category-icon" aria-hidden="true"><Icon size={21} /></span><span>{item ? label : 'Notification'}</span><button type="button" className="notifications-icon-button ui-popup-back" title="Back from notification details" aria-label="Back from notification details" onClick={onClose}><ArrowLeft size={18} aria-hidden="true" /></button></header>
    <div className="notification-detail__body">
      {item && <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time>}
      {item?.isSample && <span className="notification-sample">Sample notification</span>}
      <h2 ref={headingRef} tabIndex={-1}>{item?.title || 'This notification is no longer available'}</h2>
      {item?.priority === 'high' && <span className="notification-priority"><CircleAlert size={12} aria-hidden="true" />Action needed</span>}
      <p>{item?.description || 'It may have expired or its activity may have changed. Your other updates are still in your inbox.'}</p>
      {item?.read && item.expiresAt && <p className="notification-expiry"><Clock3 size={14} aria-hidden="true" />{expiryLabel(item, now)} · {new Date(item.expiresAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</p>}
    </div>
    <footer className="notification-detail__actions">
      <button type="button" className="notifications-secondary-button ui-popup-back" aria-label="Back to inbox" title="Back to inbox" onClick={onClose}><ArrowLeft size={18} aria-hidden="true" /></button>
      {item && <button type="button" className="notifications-secondary-button" onClick={() => { onReadChange([item.id], !item.read); onClose() }}>{item.read ? <Mail size={16} aria-hidden="true" /> : <CheckCheck size={16} aria-hidden="true" />}{item.read ? 'Mark as unread' : 'Mark as read'}</button>}
      {item?.href && <Link className="notifications-mark-button" to={item.href}>{item.actionLabel || 'View update'}<ArrowRight size={15} aria-hidden="true" /></Link>}
    </footer>
  </dialog>
}

export function NotificationsPopup() {
  const { user } = useAuth()
  const { items, unreadCount, readCount, now } = useNotifications()
  const location = useLocation()
  const navigate = useNavigate()
  const dialogRef = useRef(null)
  const closeRef = useRef(null)
  const listStart = useRef(null)
  const pageHeading = useRef(null)
  const [view, setView] = useState('inbox')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('latest')
  const [filters, setFilters] = useState(defaultFilters)
  const [draftFilters, setDraftFilters] = useState(defaultFilters)
  const [page, setPage] = useState(1)
  const [feedback, setFeedback] = useState(null)
  const [previewId, setPreviewId] = useState(null)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    const opener = document.activeElement
    const previousOverflow = document.body.style.overflow
    const anchor = document.querySelector('.labx-notification-btn')
    const viewport = window.visualViewport
    function positionPopup() {
      const rect = anchor?.getBoundingClientRect()
      const viewportLeft = viewport?.offsetLeft || 0
      const viewportTop = viewport?.offsetTop || 0
      const viewportWidth = viewport?.width || window.innerWidth
      const viewportHeight = viewport?.height || window.innerHeight
      const width = Math.min(620, viewportWidth - 24)
      const left = Math.max(viewportLeft + 12, Math.min((rect?.right || viewportLeft + viewportWidth - 12) - width, viewportLeft + viewportWidth - width - 12))
      const top = Math.max(viewportTop + 12, Math.min((rect?.bottom || viewportTop + 60) + 10, viewportTop + viewportHeight - 132))
      dialog.style.left = `${left}px`
      dialog.style.top = `${top}px`
      dialog.style.width = `${width}px`
      dialog.style.maxHeight = `${Math.min(680, viewportTop + viewportHeight - top - 12)}px`
      dialog.style.setProperty('--notification-anchor-x', `${Math.max(18, Math.min((rect ? rect.left + rect.width / 2 : left + width - 24) - left, width - 18))}px`)
    }
    const repositionOnScroll = (event) => { if (!dialog.contains(event.target)) positionPopup() }
    document.body.style.overflow = 'hidden'
    dialog.showModal()
    positionPopup()
    closeRef.current?.focus({ preventScroll: true })
    window.addEventListener('resize', positionPopup)
    window.addEventListener('scroll', repositionOnScroll, true)
    viewport?.addEventListener('resize', positionPopup)
    viewport?.addEventListener('scroll', positionPopup)
    const anchorObserver = new ResizeObserver(positionPopup)
    if (anchor) anchorObserver.observe(anchor)
    if (anchor?.closest('.labx-navbar')) anchorObserver.observe(anchor.closest('.labx-navbar'))
    return () => {
      window.removeEventListener('resize', positionPopup)
      window.removeEventListener('scroll', repositionOnScroll, true)
      viewport?.removeEventListener('resize', positionPopup)
      viewport?.removeEventListener('scroll', positionPopup)
      anchorObserver.disconnect()
      dialog.close()
      queueMicrotask(() => {
        if (document.querySelector('dialog[open]')) return
        document.body.style.overflow = previousOverflow === 'hidden' ? '' : previousOverflow
        const target = opener?.isConnected && opener.getClientRects().length ? opener : document.querySelector('.labx-notification-btn')
        target?.focus({ preventScroll: true })
      })
    }
  }, [])

  const filterCount = Object.values(filters).filter((value) => value !== 'all').length
  const query = search.trim().toLocaleLowerCase()
  const periodStart = filters.period === 'week' ? now - 7 * 86400000 : filters.period === 'month' ? now - 30 * 86400000 : 0
  const matches = items.filter((item) => item.read === (view === 'read')
    && (filters.category === 'all' || item.category === filters.category)
    && (filters.priority === 'all' || item.priority === filters.priority)
    && (!periodStart || Date.parse(item.createdAt) >= periodStart)
    && (!query || `${item.title} ${item.description} ${categories[item.category]?.label || ''}`.toLocaleLowerCase().includes(query)))
    .sort((left, right) => (sort === 'priority' ? Number(right.priority === 'high') - Number(left.priority === 'high') : 0)
      || (sort === 'oldest' ? 1 : -1) * (Date.parse(left.createdAt) - Date.parse(right.createdAt)) || left.id.localeCompare(right.id))
  const currentPage = Math.min(page, Math.max(1, Math.ceil(matches.length / PAGE_SIZE)))
  const visible = matches.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const narrowed = Boolean(query || filterCount)

  function close() { navigate(notificationPopupLocation(location, false), { replace: true, preventScrollReset: true }) }
  function updateFilter(key, value) { setDraftFilters(previous => ({ ...previous, [key]: value })) }
  function clearFilters() { setSearch(''); setFilters(defaultFilters); setPage(1) }
  function changeView(next) { setView(next); clearFilters(); setFeedback(null) }
  function changePage(next) { setPage(next); listStart.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' }); pageHeading.current?.focus({ preventScroll: true }) }
  function changeRead(ids, read) {
    const changed = items.filter((item) => ids.includes(item.id) && item.read !== read).map((item) => item.id)
    if (!changed.length) return
    try {
      notificationStore[read ? 'markRead' : 'markUnread'](user, changed)
      setFeedback({ ids: changed, read, message: `${changed.length} notification${changed.length === 1 ? '' : 's'} ${read ? 'marked as read. Expires in 3 days.' : 'moved to your inbox.'}` })
      setPage(Math.min(currentPage, Math.max(1, Math.ceil((matches.length - changed.length) / PAGE_SIZE))))
      if (!previewId) pageHeading.current?.focus({ preventScroll: true })
    } catch (error) { setFeedback({ error: true, message: error.message || 'Unable to update notifications. Please try again.' }) }
  }
  function undo() {
    const activeIds = feedback.ids.filter((id) => items.some((item) => item.id === id))
    try {
      if (activeIds.length) notificationStore[feedback.read ? 'markUnread' : 'markRead'](user, activeIds)
      setFeedback({ message: activeIds.length ? 'Change undone.' : 'These read notifications have expired.' })
    } catch (error) { setFeedback({ error: true, message: error.message || 'Unable to undo. Please try again.' }) }
  }

  return <dialog id="notifications-popup" className="notifications-dialog" ref={dialogRef} aria-label="Notifications" onKeyDown={keepFocusInside} onCancel={event => { event.preventDefault(); event.stopPropagation() }}>
    <header className="notifications-dialog-heading">
      <div className="notifications-dialog-title"><span><Bell size={21} aria-hidden="true" /></span><div><h2>Notifications</h2><p>Your latest updates, in one place.</p></div></div>
      <div className="notifications-dialog-heading-actions"><button type="button" className="notifications-icon-button ui-popup-back" title="Back from notifications" aria-label="Back from notifications" ref={closeRef} onClick={close}><ArrowLeft size={18} aria-hidden="true" /></button></div>
    </header>
    <div className="notifications-page">
      {feedback && <div className={`notifications-feedback${feedback.error ? ' is-error' : ''}`} role={feedback.error ? 'alert' : 'status'}><CheckCircle2 size={17} aria-hidden="true" /><p>{feedback.message}</p>{feedback.ids && <button type="button" onClick={undo}>Undo</button>}<button type="button" className="notifications-icon-button" title="Dismiss notification message" aria-label="Dismiss notification message" onClick={() => setFeedback(null)}><X size={15} aria-hidden="true" /></button></div>}
      <section className="notifications-panel" aria-label="Your notifications">
        <div className="notifications-toolbar">
          <nav className="notifications-views" aria-label="Notification views">
            <button type="button" className={view === 'inbox' ? 'is-active' : ''} aria-pressed={view === 'inbox'} aria-label={`Inbox (${unreadCount})`} onClick={() => changeView('inbox')}><Inbox size={16} aria-hidden="true" /><span>Inbox</span><b>{unreadCount}</b></button>
            <button type="button" className="notifications-read-toggle" aria-label={`Read notifications (${readCount})`} title={`Read notifications (${readCount})`} aria-pressed={view === 'read'} onClick={() => changeView(view === 'read' ? 'inbox' : 'read')}><CheckCheck size={20} aria-hidden="true" />{readCount > 0 && <b aria-hidden="true">{readCount}</b>}</button>
          </nav>
          <div className="notifications-tools">
            <label className="notifications-search"><Search size={16} aria-hidden="true" /><input type="search" aria-label="Search notifications" placeholder="Search updates…" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} /></label>
            <FilterPopover label="Filter notifications" count={filterCount} onOpen={() => setDraftFilters(filters)} onClear={() => { clearFilters(); setDraftFilters(defaultFilters) }} onApply={() => { setFilters(draftFilters); setPage(1) }}>
              <label>Notification category<select aria-label="Notification category" value={draftFilters.category} onChange={(event) => updateFilter('category', event.target.value)}><option value="all">All categories</option>{Object.entries(categories).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label>Time range<select aria-label="Time range" value={draftFilters.period} onChange={(event) => updateFilter('period', event.target.value)}><option value="all">All time</option><option value="week">Last 7 days</option><option value="month">Last 30 days</option></select></label>
              <label>Priority<select aria-label="Priority" value={draftFilters.priority} onChange={(event) => updateFilter('priority', event.target.value)}><option value="all">All updates</option><option value="high">Action needed</option></select></label>
            </FilterPopover>
            <NotificationDropdown label="Sort notifications" Icon={ArrowDownUp} compact><label>Sort order<select aria-label="Sort order" value={sort} onChange={(event) => { setSort(event.target.value); setPage(1) }}>{Object.entries(sortLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></NotificationDropdown>
            <button type="button" className="notifications-mark-button" aria-label={view === 'inbox' ? 'Mark all as read' : 'Mark all as unread'} disabled={!matches.length} title={`${matches.length} matching notifications across all pages`} onClick={() => changeRead(matches.map((item) => item.id), view === 'inbox')}>
              {view === 'inbox' ? <CheckCheck size={17} aria-hidden="true" /> : <Mail size={17} aria-hidden="true" />}<span>{view === 'inbox' ? 'Mark all as read' : 'Mark all as unread'}</span>
            </button>
          </div>
        </div>
        {narrowed && <div className="notifications-active-filters">{query && <span className="notifications-filter-chip">Search: “{search.trim()}”</span>}{filters.category !== 'all' && <span className="notifications-filter-chip">{categories[filters.category].label}</span>}{filters.period !== 'all' && <span className="notifications-filter-chip">{filters.period === 'week' ? 'Last 7 days' : 'Last 30 days'}</span>}{filters.priority !== 'all' && <span className="notifications-filter-chip">Action needed</span>}<button type="button" className="notifications-clear" onClick={clearFilters}>Clear all</button></div>}
        <div className="notifications-list-heading" ref={listStart}><span ref={pageHeading} tabIndex={-1}>{view === 'read' ? 'Read messages · expire after 3 days' : `${sortLabels[sort]} · ${matches.length} update${matches.length === 1 ? '' : 's'}`}</span><span>{view === 'inbox' ? 'Double tap to mark as read' : 'Tap to open'}</span></div>
        {visible.length ? <ul className="notifications-list" key={`${view}-${currentPage}-${sort}-${filters.category}-${filters.period}-${filters.priority}-${query}`}>{visible.map((item, index) => <li key={item.id} style={{ '--notification-index': index }}><NotificationCard item={item} now={now} onOpen={setPreviewId} onReadChange={changeRead} /></li>)}</ul> : <div className="notifications-empty">
          <span className="notifications-empty__icon">{narrowed ? <Search size={28} aria-hidden="true" /> : view === 'read' ? <CheckCheck size={28} aria-hidden="true" /> : <Bell size={28} aria-hidden="true" />}</span><h3>{narrowed ? 'No matching notifications' : view === 'read' ? 'No read messages' : 'You’re all caught up!'}</h3><p>{narrowed ? 'Try another search or clear your filters.' : view === 'read' ? 'Notifications you mark as read appear here for three days.' : 'New activity will appear here when there’s an update.'}</p>{narrowed && <button type="button" className="notifications-secondary-button" onClick={clearFilters}>Clear search and filters</button>}
        </div>}
        <Pagination page={currentPage} pageSize={PAGE_SIZE} total={matches.length} itemLabel="notifications" onPageChange={changePage} label="Notification pages" />
      </section>
      <p className="notifications-footnote">{view === 'inbox' ? 'Single tap to open · Double tap to mark as read' : 'Read messages are automatically removed 3 days after you read them.'}</p>
    </div>
    {previewId && <NotificationDetail item={items.find((item) => item.id === previewId)} onClose={() => setPreviewId(null)} onReadChange={changeRead} now={now} fallbackRef={closeRef} />}
  </dialog>
}
