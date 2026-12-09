import { GridText } from '../../../components/common/GridText.jsx'
import { PopupCloseButton } from '../../../components/common/PopupCloseButton.jsx'
import { EnterSearchInput } from '../../../components/common/EnterSearchInput.jsx'
import { useEffect, useReducer, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, Award, BookOpen, Bookmark, Calendar, CheckCircle2, Coins, Compass, Flag, FolderPlus, HeartHandshake, Lock, MessageSquare, Mountain, Rocket, Route, Search, Shield, Sparkles, Target, Trophy, UserRound, Users, X, Zap } from 'lucide-react'
import { useAuth } from '../../../hooks/use_auth.js'
import { ACHIEVEMENTS_CHANGE_EVENT, getAchievementPresentation } from '../services/mock_achievements.js'
import { ACHIEVEMENT_CATEGORIES, toAchievementView } from '../services/achievement_contract.js'
import { mockAchievementsApi } from '../services/mock_achievements_api.js'
import '../components/AchievementsPage.css'
import { Medal } from '../../../components/common/Medal.jsx'
import { Pagination } from '../../../components/common/Pagination.jsx'
import { FilterPopover } from '../../../components/common/FilterPopover.jsx'

const PAGE_SIZE = 10
const defaultControls = tab => ({ category: 'all', sort: tab === 'earned' ? 'recently_earned' : 'highest_progress' })
const sortOptions = [['highest_progress', 'Highest progress'], ['name_asc', 'Name A to Z'], ['recently_earned', 'Recently earned'], ['name_desc', 'Name Z to A']]
const badgeView = resource => toAchievementView(resource, getAchievementPresentation(resource.achievement_uuid))
const badgeIcons = { flag: Flag, compass: Compass, mountain: Mountain, route: Route, zap: Zap, trophy: Trophy, users: Users, shield: Shield, rocket: Rocket, calendar: Calendar, profile: UserRound, user: UserRound, folder: FolderPlus, project: FolderPlus, book: BookOpen, target: Target, sparkles: Sparkles, handshake: HeartHandshake, message: MessageSquare, award: Award, bookmark: Bookmark }
const formatDate = (date) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(date))
const progressLabel = (badge) => badge.progressLabel || (badge.metric === 'quests' ? 'approved missions' : 'completed levels')
const progressText = (badge) => badge.metric === 'roadmapProgress' ? `${badge.current}% / ${badge.target}% roadmap progress` : `${badge.current} / ${badge.target} ${progressLabel(badge)}`

function AchievementDialog({ labelledBy, title, onClose, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    dialog.showModal()
    return () => { dialog.close(); queueMicrotask(() => { if (trigger?.isConnected) trigger.focus({ preventScroll: true }) }) }
  }, [])
  return (
    <dialog ref={ref} className="achievements-dialog" aria-labelledby={labelledBy} onCancel={event => { event.preventDefault(); event.stopPropagation() }}>
      <header className="ui-dialog-heading">
        <h2 id={labelledBy}><GridText>{title}</GridText></h2>
        <PopupCloseButton label="Close achievement details" autoFocus onClick={onClose} />
      </header>
      {children}
    </dialog>
  )
}

export function AchievementsPage() {
  const { user } = useAuth()
  const isFounder = user?.role === 'founder'
  const [searchParams, setSearchParams] = useSearchParams()
  const [filter, setFilter] = useState('locked')
  const [tabControls, setTabControls] = useState(() => ({ locked: defaultControls('locked'), earned: defaultControls('earned') }))
  const controls = tabControls[filter]
  const setControls = next => setTabControls(current => ({ ...current, [filter]: next }))
  const [draftControls, setDraftControls] = useState(controls)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const collectionToolbar = useRef(null)
  const searchInput = useRef(null)
  const [, refresh] = useReducer((value) => value + 1, 0)
  useEffect(() => {
    const events = ['storage', 'focus', 'labx:points-change', ACHIEVEMENTS_CHANGE_EVENT, 'labx:events-change', 'labx:profile-change', 'labx:roadmap-change']
    for (const event of events) window.addEventListener(event, refresh)
    return () => { for (const event of events) window.removeEventListener(event, refresh) }
  }, [])
  const search = query.trim()
  const parameters = { status: filter === 'earned' ? 'Earned' : 'Unearned', search, sort: controls.sort, page, limit: PAGE_SIZE,
    ...(controls.category === 'all' ? {} : { category: controls.category }) }
  let response = mockAchievementsApi.list(user, parameters)
  const pageCount = Math.max(1, response.data?.pagination.total_pages || 0)
  const currentPage = Math.min(page, pageCount)
  if (currentPage !== page && response.status === 200) response = mockAchievementsApi.list(user, { ...parameters, page: currentPage })
  const selectedId = searchParams.get('badge')
  // Preserve existing dashboard/profile links while newly opened details use UUIDs.
  const selectedResponse = selectedId ? mockAchievementsApi.detail(user, getAchievementPresentation(selectedId).uuid || selectedId) : null
  const selectedBadge = selectedResponse?.status === 200 ? badgeView(selectedResponse.data) : null
  if (response.status !== 200) return <div className="achievements-page"><div className="achievements-status" role="alert"><Trophy size={32} /><h3>{isFounder ? 'Unable to load achievements' : 'Founder achievements'}</h3><p>{isFounder ? response.error : 'Achievements are available for Founder accounts.'}</p>{isFounder && <button type="button" className="achievements-link-button" onClick={refresh}>Try again</button>}</div></div>
  const { kpi, pagination } = response.data
  const visible = response.data.achievements.map(badgeView)
  const filters = [['earned', 'Earned', kpi.total_earned_badges], ['locked', 'Unearned', kpi.total_unearned_badges]]

  function changeQuery(value) {
    setQuery(value)
    setPage(1)
  }

  function clearSearch() {
    changeQuery('')
    searchInput.current?.focus()
  }

  function changeFilter(value) {
    setFilter(value)
    setDraftControls(tabControls[value])
    setPage(1)
  }

  function changePage(value) {
    setPage(value)
    collectionToolbar.current?.focus({ preventScroll: true })
    collectionToolbar.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }

  function selectBadge(badge) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (badge) next.set('badge', badge.id)
      else next.delete('badge')
      return next
    }, { replace: !badge })
  }

  return (
    <div className="achievements-page">
      <section className="achievements-summary" aria-label="Achievement summary">
        <div><Coins size={20} /><span>LabX Points</span><strong>{kpi.labx_points.toLocaleString()}</strong></div>
        <div><Trophy size={20} /><span>Total earned badges</span><strong>{kpi.total_earned_badges}</strong></div>
        <div><Lock size={20} /><span>Unearned badges</span><strong>{kpi.total_unearned_badges}</strong></div>
      </section>

      <div className="achievements-section-heading achievements-collection-heading" ref={collectionToolbar} tabIndex={-1} role="group" aria-label="Achievement controls">
        <div className="achievements-filters" aria-label="Filter achievements">
          {filters.map(([value, label, count]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => changeFilter(value)}>{label}<span>{count}</span></button>)}
        </div>
        <div className="achievements-toolbar-controls"><div className="achievements-search">
          <Search size={17} aria-hidden="true" />
          <EnterSearchInput ref={searchInput} type="search" aria-label="Search achievements" placeholder="Search achievements" value={query} onChange={(event) => changeQuery(event.target.value)} />
          {query && <button type="button" onClick={clearSearch} aria-label="Clear achievement search"><X size={16} aria-hidden="true" /></button>}
        </div>
        <FilterPopover key={filter} label="Filter achievements" count={Number(controls.category !== 'all')}
          onOpen={() => setDraftControls(controls)}
          onClear={() => { const next = defaultControls(filter); setControls(next); setDraftControls(next); setPage(1) }}
          onApply={() => { setControls(draftControls); setPage(1) }}>
          <label>Category<select aria-label="Achievement category" value={draftControls.category} onChange={event => setDraftControls(current => ({ ...current, category: event.target.value }))}><option value="all">All categories</option>{ACHIEVEMENT_CATEGORIES.map(category => <option key={category}>{category}</option>)}</select></label>
          <label>Sort by<select aria-label="Sort achievements" value={draftControls.sort} onChange={event => setDraftControls(current => ({ ...current, sort: event.target.value }))}>{sortOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </FilterPopover></div>
      </div>
      {visible.length === 0 ? (
        <div className="achievements-status" role="status">
          <Trophy size={32} /><h3>{controls.category !== 'all' ? 'No achievements match this category' : search ? `No ${filter === 'earned' ? 'earned' : 'unearned'} achievements match your search` : filter === 'earned' ? 'Your first achievement is ahead' : 'Your collection is complete'}</h3>
          <p>{search ? 'Try a different achievement name or description.' : controls.category !== 'all' ? 'Choose another category or clear your filters.' : filter === 'earned' ? 'Explore the collection to find your next step on LabX.' : 'You have earned every achievement. Revisit the moments that brought you here.'}</p>
          {search ? <button className="achievements-link-button" type="button" onClick={clearSearch}>Clear search <X size={16} /></button> : <button className="achievements-link-button" type="button" onClick={() => changeFilter(filter === 'earned' ? 'locked' : 'earned')}>{filter === 'earned' ? 'Explore achievements' : 'View earned achievements'} <ArrowRight size={16} /></button>}
        </div>
      ) : (
        <>
          <div className="achievements-grid">
            {visible.map((badge) => (
              <article key={badge.id} className={`achievement-card ${badge.isEarned ? 'is-earned' : 'is-locked'}`} aria-labelledby={`badge-name-${badge.id}`} onClick={event => { if (!event.target.closest('button, a')) { event.currentTarget.querySelector('.achievement-card__open')?.focus({ preventScroll: true }); selectBadge(badge) } }}>
                <div className="achievement-card__top"><span className="achievement-card__state">{badge.isEarned ? <CheckCircle2 size={12} /> : <Lock size={11} />}{badge.isEarned ? 'Earned' : 'Unearned'}</span></div>
                <div className="achievement-card__medal" data-tone={badge.tone || (badge.metric === 'milestones' ? 'gold' : 'violet')} aria-hidden="true"><Medal icon={badgeIcons[badge.icon] || Trophy} earned={badge.isEarned} tone={badge.tone || (badge.metric === 'milestones' ? 'gold' : 'violet')} size={70} /></div>
                <h3 id={`badge-name-${badge.id}`}><GridText>{badge.name}</GridText></h3><div className="achievement-card__description"><span className="achievement-description-label">Description</span><p><GridText>{badge.description}</GridText></p></div>
                <div className="achievement-card__criteria"><span>{badge.isEarned ? 'Achievement completed' : 'How to earn'}</span><p><GridText>{badge.criteria}</GridText></p></div>
                <div className="achievements-progress__track" role="progressbar" aria-label={`${badge.name} progress`} aria-valuenow={badge.current} aria-valuemin={0} aria-valuemax={badge.target}><span style={{ width: `${badge.progress}%` }} /></div>
                <div className="achievement-card__progress"><span><GridText>{progressText(badge)}</GridText></span><strong>{badge.progress}%</strong></div>
                <div className="achievement-card__footer">
                  {badge.earnedAt ? <time dateTime={badge.earnedAt}><GridText>Earned {formatDate(badge.earnedAt)}</GridText></time> : <span className="achievement-card__locked-note"><GridText>{badge.availabilityNote ? 'Coming with Social' : 'Not earned yet'}</GridText></span>}
                  <button type="button" className="achievement-card__open" aria-label={`View ${badge.name} badge`} onClick={() => selectBadge(badge)}>View details<ArrowRight size={13} aria-hidden="true" /></button>
                </div>
              </article>
            ))}
          </div>
          <Pagination page={pagination.page} pageSize={pagination.limit} total={pagination.total_count} itemLabel="achievements" onPageChange={changePage} label="Achievement pages" className="achievements-pagination" />
        </>
      )}

      {selectedResponse && selectedResponse.status !== 200 && <AchievementDialog labelledBy="achievement-error-title" title="Achievement unavailable" onClose={() => selectBadge(null)}><p role="alert">{selectedResponse.error}</p></AchievementDialog>}
      {selectedBadge && <AchievementDialog key={selectedBadge.id} labelledBy="achievement-badge-title" title={selectedBadge.name} onClose={() => selectBadge(null)}>
        <div className="achievement-description"><h3>Description</h3><p>{selectedBadge.description}</p></div>
        <dl className="achievements-badge-facts">{selectedBadge.category && <div><dt>Category</dt><dd>{selectedBadge.category}</dd></div>}<div><dt>Status</dt><dd>{selectedBadge.isEarned ? 'Earned' : 'Unearned'}</dd></div><div><dt>Earned date</dt><dd>{selectedBadge.earnedAt ? formatDate(selectedBadge.earnedAt) : 'Not earned yet'}</dd></div><div><dt>How to earn</dt><dd><GridText>{selectedBadge.criteria}</GridText></dd></div></dl>
        <div className="achievements-progress__track" role="progressbar" aria-label={`${selectedBadge.name} progress`} aria-valuenow={selectedBadge.current} aria-valuemin={0} aria-valuemax={selectedBadge.target}><span style={{ width: `${selectedBadge.progress}%` }} /></div>
        <p>{progressText(selectedBadge)} · {selectedBadge.progress}% complete</p>
        {selectedBadge.availabilityNote && <p className="achievements-availability-note">{selectedBadge.availabilityNote}</p>}
        {!selectedBadge.isEarned && isFounder && selectedBadge.actionPath && !selectedBadge.availabilityNote && <Link className="achievements-dialog__action" to={selectedBadge.actionPath}>{selectedBadge.actionLabel || 'Continue your journey'} <ArrowRight size={17} /></Link>}
      </AchievementDialog>}
    </div>
  )
}
