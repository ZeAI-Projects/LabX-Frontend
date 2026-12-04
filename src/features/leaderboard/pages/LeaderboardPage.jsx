import { PersonLink } from '../../../components/common/PersonLink.jsx'
import { GridText } from '../../../components/common/GridText.jsx'
import { PopupCloseButton } from '../../../components/common/PopupCloseButton.jsx'
import { showFloatingOptions } from '../../../components/common/floating_options.js'
import { EnterSearchInput } from '../../../components/common/EnterSearchInput.jsx'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowDownUp, ArrowRight, ArrowUp, Compass, Crown, Globe2, Info, Medal, Search, Target, Trophy, Users, Zap } from 'lucide-react'
import { useAuth } from '../../../hooks/use_auth.js'
import { useProjects } from '../../projects/hooks/use_projects.js'
import { getLeaderboardSnapshot, LEADERBOARD_DOMAINS } from '../services/mock_leaderboard.js'
import { FilterPopover } from '../../../components/common/FilterPopover.jsx'
import '../components/LeaderboardPage.css'
import '../components/LeaderboardPodium.css'

const points = value => value.toLocaleString('en-US')
const initials = name => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('')
const rankLabel = rank => rank == null ? 'Not ranked' : `#${rank}`
const founderDomainIds = (userId, projects) => LEADERBOARD_DOMAINS.filter(domain =>
  projects.some(project => project?.owner_id === userId
    && project.assessment_completed === true
    && [project.roadmap_snapshot?.domain, project.assessment_result?.domain]
      .some(name => String(name ?? '').trim().toLocaleLowerCase() === domain.name.toLocaleLowerCase())),
).map(domain => domain.id)
const leaderboardProfileQuery = (scope, domainIds, mode) => {
  const params = new URLSearchParams({ scope })
  domainIds.forEach(id => params.append('domain', id))
  if (mode === 'momentum') params.set('mode', mode)
  return `?${params.toString()}`
}

function ProfileLink({ founder, children, avatar = false }) {
 return <PersonLink userId={founder.id} name={founder.full_name} className="lb-profile-link" aria-label={avatar ? 'View profile: ' + founder.full_name : undefined}>{children}</PersonLink>
}

function Avatar({ founder, large = false }) {
  return <span className={`lb-avatar${large ? ' lb-avatar--large' : ''}`} style={{ '--avatar-color': founder.avatarColor || '#7c91ef' }} aria-hidden="true">{initials(founder.full_name)}</span>
}

function Progress({ founder }) {
  return founder.stage
    ? <><strong>{founder.stage}</strong><span>{founder.level ? `Level ${founder.level}` : 'Level not set'}</span></>
    : <><strong>Getting started</strong><span>Assessment ahead</span></>
}

function ThemedSelect({ value, options, onChange, ariaLabel, className = '' }) {
  const root = useRef(null)
  const trigger = useRef(null)
  const [open, setOpen] = useState(false)
  const selectedIndex = Math.max(0, options.findIndex(option => option.value === value))
  const close = () => setOpen(false)
  const selectOption = option => {
    onChange(option.value)
    close()
    trigger.current?.focus()
  }
  const handleKeyDown = event => {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      trigger.current?.focus()
      return
    }
    const direction = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (direction) {
      event.preventDefault()
      if (!open) {
        setOpen(true)
        requestAnimationFrame(() => root.current?.querySelectorAll('[role="option"]')[selectedIndex]?.focus())
      } else {
        const optionsInMenu = [...root.current.querySelectorAll('[role="option"]')]
        const currentIndex = optionsInMenu.indexOf(document.activeElement)
        optionsInMenu[(currentIndex + direction + optionsInMenu.length) % optionsInMenu.length]?.focus()
      }
      return
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      if (!open) setOpen(true)
      requestAnimationFrame(() => {
        const optionsInMenu = root.current?.querySelectorAll('[role="option"]')
        optionsInMenu?.[event.key === 'Home' ? 0 : optionsInMenu.length - 1]?.focus()
      })
    }
  }
  useEffect(() => {
    if (!open) return undefined
    const closeOnOutsideClick = event => {
      if (!root.current?.contains(event.target)) close()
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [open])
  const selected = options[selectedIndex]
  return <div className={`lb-select${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`} ref={root} onKeyDown={handleKeyDown}>
    <button ref={trigger} type="button" className="lb-select-trigger" aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(current => !current)}>
      <span>{selected?.label ?? ''}</span><span className="lb-select-chevron" aria-hidden="true" />
    </button>
    {open && <div className="lb-select-menu" popover="manual" ref={showFloatingOptions} role="listbox" aria-label={ariaLabel} aria-activedescendant={`lb-option-${ariaLabel.replace(/[^a-z0-9]/gi, '-')}-${selected?.value ?? 'empty'}`}>
      {options.map(option => <button key={option.value || 'empty'} id={`lb-option-${ariaLabel.replace(/[^a-z0-9]/gi, '-')}-${option.value || 'empty'}`} type="button" role="option" aria-selected={option.value === value} className="lb-select-option" onClick={() => selectOption(option)}>{option.label}</button>)}
    </div>}
  </div>
}

function ThemedMultiSelect({ selectedValues, options, onChange, onClear, ariaLabel }) {
  const root = useRef(null)
  const trigger = useRef(null)
  const menuId = useId()
  const [open, setOpen] = useState(false)
  const selectedCount = options.filter(option => selectedValues.includes(option.value)).length
  const label = `${selectedCount}/${options.length} domains selected`

  useEffect(() => {
    if (!open) return undefined
    const closeOnOutsideClick = event => {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    const closeOnEscape = event => {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return <div className={`lb-select${open ? ' is-open' : ''}`} ref={root}>
    <button ref={trigger} type="button" className="lb-select-trigger" aria-label={ariaLabel} aria-controls={menuId} aria-expanded={open} onClick={() => setOpen(current => !current)}>
      <span>{label}</span><span className="lb-select-chevron" aria-hidden="true" />
    </button>
    {open && <div id={menuId} className="lb-select-menu" popover="manual" ref={showFloatingOptions} role="group" aria-label={`${ariaLabel} options`}>
      {onClear && <button type="button" className={`lb-select-clear${selectedValues.length ? '' : ' lb-select-clear--hidden'}`} disabled={!selectedValues.length} aria-hidden={!selectedValues.length} onClick={onClear}>Clear selection</button>}
      {options.map(option => <button key={option.value} type="button" className="lb-select-option" aria-pressed={selectedValues.includes(option.value)} onClick={() => onChange(option.value)}>{option.label}</button>)}
    </div>}
  </div>
}

function RankingRow({ founder, scope, mode, effectiveDomainIds, highlightedId, personalPosition = false, filtered = false, onJumpToFounder, rowRef, pinnedHidden = false }) {
  const profileQuery = leaderboardProfileQuery(scope, effectiveDomainIds, mode)
  const rowSuffix = founder.ranking_domain_id ? `-domain-${founder.ranking_domain_id}` : ''
  const rowId = personalPosition ? undefined : `lb-founder-${founder.id}${rowSuffix}`
  const nameId = personalPosition ? undefined : `lb-name-${founder.id}${rowSuffix}`
  const positionLabel = founder.is_current_user || personalPosition
  const clickable = Boolean(founder.is_current_user || personalPosition)
  const handleRowClick = event => {
    if (!clickable || event.target.closest('a, button, input, select')) return
    onJumpToFounder(founder.id)
  }
  const handleRowKeyDown = event => {
    if (!clickable || !['Enter', ' '].includes(event.key) || event.target.closest('a, button, input, select')) return
    event.preventDefault()
    onJumpToFounder(founder.id)
  }
  return <tr ref={rowRef} id={rowId}
    data-founder-id={founder.id}
    className={`${founder.is_current_user || personalPosition ? 'lb-row-you' : ''}${personalPosition ? ` lb-row-you-pinned${pinnedHidden ? ' lb-row-you-pinned--hidden' : ''}` : ''}${clickable ? ' lb-row-jumpable' : ''}${!personalPosition && highlightedId === founder.id ? ' lb-jump-highlight' : ''}`}
    data-personal-position={personalPosition ? 'pinned' : undefined}
    aria-hidden={personalPosition ? pinnedHidden : undefined}
    inert={personalPosition && pinnedHidden ? true : undefined}
    aria-label={clickable ? `Your position, rank ${founder.rank}. Click to jump to your ranked position.` : undefined}
    aria-labelledby={nameId}
    tabIndex={clickable ? 0 : -1}
    onClick={handleRowClick}
    onKeyDown={handleRowKeyDown}>
    <td className="lb-centered-column" data-label={filtered ? 'Filtered Rank' : scope === 'global' ? 'Global Rank' : 'Domain Rank'}><span className={`lb-rank-mark${founder.rank <= 3 ? ` lb-rank-mark--${founder.rank}` : ''}`}>{founder.rank === 1 && <Crown size={13} aria-hidden="true" />}#{founder.rank}</span></td>
    <td data-label="Founder"><div className="lb-row-identity"><ProfileLink founder={founder} avatar profileQuery={profileQuery}><Avatar founder={founder} /></ProfileLink><div><strong id={nameId}><ProfileLink founder={founder} profileQuery={profileQuery}><GridText>{founder.full_name}</GridText></ProfileLink></strong><span><ProfileLink founder={founder} profileQuery={profileQuery}><GridText>{`@${founder.username}`}</GridText></ProfileLink>{founder.is_current_user && <span className="lb-you">YOU</span>}{positionLabel && <span className="lb-position-label">Your position</span>}</span></div></div></td>
    <td className="lb-row-progress" data-label="Progress"><Progress founder={founder} /></td>
    {mode === 'labx' ? <td className="lb-row-points lb-centered-column" data-label="LabX Points">{points(founder.total_points)}</td>
      : <><td data-label="Current Streak">{founder.momentum ? `${founder.momentum.currentStreakDays} days` : 'Unavailable'}</td><td className="lb-centered-column" data-label="Completed Mission">{founder.momentum?.completedMissions ?? 'Unavailable'}</td><td className="lb-row-points lb-centered-column" data-label="LabX Points">{points(founder.total_points)}</td></>}
  </tr>
}

function Dialog({ titleId, closeLabel = 'Close founder details', onClose, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.showModal()
    return () => {
      dialog.close()
      document.body.style.overflow = previousOverflow
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
    }
  }, [])
  return <dialog ref={ref} className="lb-dialog" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); event.stopPropagation() }}
    onKeyDown={event => {
      if (event.key !== 'Tab') return
      const targets = [...event.currentTarget.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter(element => element.getClientRects().length)
      const first = targets[0]
      const last = targets.at(-1)
      if (event.shiftKey && (document.activeElement === first || !targets.includes(document.activeElement))) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !targets.includes(document.activeElement))) {
        event.preventDefault()
        first?.focus()
      }
    }}>
    <PopupCloseButton label={closeLabel} autoFocus onClick={onClose} />
    {children}
  </dialog>
}

function Podium({ founders, domains, showDomain, scope, highlightedId, profileQuery, onJumpToFounder }) {
  return <div className="lb-podium" data-count={founders.length}>
    {founders.map((founder, index) => {
      const domain = domains.find(entry => entry.name === founder.domain)
      const champion = founder.rank === 1
      const clickable = Boolean(founder.is_current_user)
      const podiumId = scope === 'domain' ? `lb-podium-founder-${founder.id}-domain-${founder.ranking_domain_id}` : `lb-founder-${founder.id}`
      const handleClick = event => {
        if (event.target.closest('a, button, input, select')) return
        onJumpToFounder(founder.id, podiumId)
      }
      const handleKeyDown = event => {
        if (!['Enter', ' '].includes(event.key) || event.target.closest('a, button, input, select')) return
        event.preventDefault()
        onJumpToFounder(founder.id, podiumId)
      }
      return <article key={founder.id} id={podiumId} tabIndex={clickable ? 0 : -1}
        data-founder-id={founder.id}
        className={`lb-podium-card lb-podium-card--${index + 1}${champion ? ' is-champion' : ''}${highlightedId === founder.id ? ' lb-jump-highlight' : ''}`}
        aria-label={clickable ? `Your podium position, rank ${founder.rank}. Click to highlight your position.` : `Rank ${founder.rank}: ${founder.full_name}`}
        onClick={clickable ? handleClick : undefined}
        onKeyDown={clickable ? handleKeyDown : undefined}>
        <div className="lb-podium-topline"><span className="lb-podium-place">{champion ? <Crown size={14} aria-hidden="true" /> : <Medal size={14} aria-hidden="true" />}<span>{champion ? 'Top founder' : founder.rank === 2 ? 'Runner-up' : 'Top three'}</span></span><span className="lb-podium-rank" aria-label={`${scope === 'domain' ? 'Domain' : 'Global'} Rank ${founder.rank}`}>#{founder.rank}</span></div>
        <div className="lb-podium-person"><div className="lb-podium-avatar"><span className="lb-podium-orbit" aria-hidden="true" /><ProfileLink founder={founder} avatar profileQuery={profileQuery}><Avatar founder={founder} large /></ProfileLink></div>
          <h3><ProfileLink founder={founder} profileQuery={profileQuery}><GridText>{founder.full_name}</GridText></ProfileLink>{founder.is_current_user && <span className="lb-you">YOU</span>}</h3><p><ProfileLink founder={founder} profileQuery={profileQuery}><GridText>{`@${founder.username}`}</GridText></ProfileLink></p>
        </div>
        {showDomain && <span className="lb-podium-domain" title={founder.domain}>{domain?.name || founder.domain}</span>}
        <div className="lb-podium-points"><strong>{points(founder.total_points)}</strong><span><Zap size={11} aria-hidden="true" />LabX Points</span></div>
        <p className="lb-podium-progress">{founder.stage || 'Getting started'}{founder.level ? ` · Level ${founder.level}` : ''}</p>
        <div className="lb-podium-platform" aria-hidden="true"><span />{String(founder.rank).padStart(2, '0')}</div>
      </article>
    })}
  </div>
}

export function LeaderboardPage() {
  const { user } = useAuth()
  const { projects } = useProjects()
  const [searchParams, setSearchParams] = useSearchParams()
  const scopeParam = searchParams.get('scope')
  const roadmapDomainIds = useMemo(() => founderDomainIds(user?.id, projects), [projects, user?.id])
  const scope = scopeParam === 'domain' ? 'domain' : scopeParam === 'global' ? 'global' : 'global'
  const hasDomainSelection = searchParams.has('domain')
  const selectedDomainIds = useMemo(() => {
    const requestedIds = hasDomainSelection ? searchParams.getAll('domain') : roadmapDomainIds
    const allowedIds = requestedIds.filter(id => roadmapDomainIds.includes(id))
    return [...new Set(allowedIds.length ? allowedIds : roadmapDomainIds)]
  }, [hasDomainSelection, roadmapDomainIds, searchParams])
  const mode = searchParams.get('mode') === 'momentum' ? 'momentum' : 'labx'
  const [searchDraft, setSearchDraft] = useState('')
  const [search, setSearch] = useState('')
  const [filterDomainIds, setFilterDomainIds] = useState([])
  const [stageFilter, setStageFilter] = useState('')
  const [levelFilter, setLevelFilter] = useState('')
  const [sortColumn, setSortColumn] = useState('rank')
  const [sortDirection, setSortDirection] = useState('asc')
  const [highlightedId, setHighlightedId] = useState(null)
  const [showRules, setShowRules] = useState(false)
  const [draftFilters, setDraftFilters] = useState({ domains: [], stage: '', level: '' })
  const tableScroll = useRef(null)
  const tableHeading = useRef(null)
  const ownRow = useRef(null)
  const [pinVisible, setPinVisible] = useState(true)
  const [pinRequired, setPinRequired] = useState(false)
  const snapshot = useMemo(() => getLeaderboardSnapshot({
    user,
    projects,
    scope: scope || 'global',
    domainIds: selectedDomainIds,
    search,
    mode,
    filterDomainIds: scope === 'global' ? filterDomainIds : [],
    stage: stageFilter,
    level: levelFilter,
  }), [user, projects, scope, selectedDomainIds, search, mode, filterDomainIds, stageFilter, levelFilter])
  const { domains, rankings, podium, userStanding, globalUserStanding, requiresDomain, totalFounders, matchedCount, metrics } = snapshot
  const availableDomains = domains.filter(domain => roadmapDomainIds.includes(domain.id))
  const scopeLabel = scope === 'global' ? 'Global' : 'Domain'
  const isFiltering = Boolean(search || filterDomainIds.length || stageFilter || levelFilter)
  const activeFilterCount = Number((scope === 'global' ? filterDomainIds.length : selectedDomainIds.length) > 0)
    + [stageFilter, levelFilter].filter(Boolean).length
  const podiumIds = new Set(podium.map(founder => founder.id))
  const showPodium = !isFiltering
  const displayRankings = isFiltering ? rankings : snapshot.allRankings
  const allFoundersOnPodium = !isFiltering && totalFounders > 0 && podium.length === totalFounders
  const allStages = ['Discover', 'Validate', 'Build', 'Launch', 'Grow']
  const stageOrder = Object.fromEntries(allStages.map((stage, index) => [stage, index + 1]))
  const getSortValue = (founder, column) => {
    switch (column) {
      case 'founder': return founder.full_name.toLowerCase()
      case 'domain': return founder.domain?.toLowerCase() ?? ''
      case 'stage': {
        const stageLevel = stageOrder[founder.stage] ?? 0
        return stageLevel * 100 + (Number(founder.level) || 0)
      }
      case 'streak': return founder.momentum?.currentStreakDays ?? 0
      case 'missions': return founder.momentum?.completedMissions ?? founder.momentum?.approvedMissions ?? 0
      case 'points': return founder.total_points ?? 0
      default: return founder.rank ?? Number.MAX_SAFE_INTEGER
    }
  }

  const compareValues = (left, right) => {
    if (left === right) return 0
    if (left == null) return 1
    if (right == null) return -1
    if (typeof left === 'string' && typeof right === 'string') return left.localeCompare(right)
    return left < right ? -1 : 1
  }

  const sortedRankings = (() => {
    const rows = [...displayRankings].filter(founder => !showPodium || !podiumIds.has(founder.id))
    rows.sort((left, right) => {
      const direction = scope === 'domain' && sortDirection === 'desc' ? -1 : 1
      const result = compareValues(getSortValue(left, sortColumn), getSortValue(right, sortColumn)) * direction
      if (result !== 0) return result
      if (scope === 'domain') {
        const domainResult = compareValues(left.domain, right.domain) * direction
        if (domainResult !== 0) return domainResult
      }
      return compareValues(left.rank ?? Number.MAX_SAFE_INTEGER, right.rank ?? Number.MAX_SAFE_INTEGER) * direction
    })
    return scope === 'global' && sortDirection === 'desc' ? rows.reverse() : rows
  })()

  const scrollToFounder = (id, targetId) => {
    const target = document.getElementById(targetId || 'lb-founder-'+id)
      ?? [...document.querySelectorAll('[data-founder-id]')].find(row => row.dataset.founderId === id)
    if (!target) return
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    setHighlightedId(id)
  }
  const pageRows = useMemo(() => [...sortedRankings], [sortedRankings])
  const pinCandidate = pageRows.findIndex(founder => founder.is_current_user) > 0 && sortColumn === 'rank' && sortDirection === 'asc' ? pageRows.find(founder => founder.is_current_user) : null
  const pinnedFounder = pinRequired ? pinCandidate : null
  useLayoutEffect(() => {
    const region = tableScroll.current
    const original = ownRow.current
    if (!region || !original || !pinCandidate) return
    const measure = () => {
      const header = region.querySelector('thead')
      const body = region.querySelector('tbody')
      const duplicate = region.querySelector('[data-personal-position="pinned"]')
      const naturalOffset = original.getBoundingClientRect().top - body.getBoundingClientRect().top - (duplicate?.getBoundingClientRect().height || 0)
      setPinRequired(naturalOffset + header.getBoundingClientRect().height >= region.clientHeight)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(region)
    return () => observer.disconnect()
  }, [pinCandidate, scope, mode])
  useEffect(() => {
    const region = tableScroll.current
    if (!region || !pinnedFounder) return
    let frame
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const original = ownRow.current
        const header = region.querySelector('thead')
        if (original && header) setPinVisible(original.getBoundingClientRect().top >= region.getBoundingClientRect().bottom - 1)
      })
    }
    update()
    region.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => { cancelAnimationFrame(frame); region.removeEventListener('scroll', update); window.removeEventListener('resize', update) }
  }, [pinnedFounder, scope, mode])

  useLayoutEffect(() => {
    const region = tableScroll.current
    const header = region?.querySelector('thead')
    if (!header) return undefined
    const updateHeaderHeight = () => region.style.setProperty('--lb-header-height', `${header.getBoundingClientRect().height}px`)
    updateHeaderHeight()
    const observer = new ResizeObserver(updateHeaderHeight)
    observer.observe(header)
    return () => observer.disconnect()
  }, [scope, mode, pageRows.length])

  useEffect(() => {
    if (!highlightedId) return
    const timer = window.setTimeout(() => setHighlightedId(null), 2400)
    return () => window.clearTimeout(timer)
  }, [highlightedId])


  const resetRankingSort = () => { setSortColumn('rank'); setSortDirection('asc') }
  const resetFilters = () => { resetRankingSort(); setSearch(''); setSearchDraft(''); setFilterDomainIds([]); setStageFilter(''); setLevelFilter('') }
  const setDomainSelection = ids => {
    resetFilters()
    const params = new URLSearchParams(searchParams)
    params.set('scope', 'domain')
    params.delete('domain')
    if (ids.length) ids.forEach(id => params.append('domain', id))
    else params.set('domain', '')
    setSearchParams(params)
  }
  const switchScope = next => {
    if (next === scope) return
    resetFilters()
    const params = new URLSearchParams(searchParams)
    params.set('scope', next)
    if (next === 'domain' && !params.has('domain')) roadmapDomainIds.forEach(id => params.append('domain', id))
    setSearchParams(params)
  }
  const changeMode = nextMode => {
    if (nextMode === mode) return
    resetRankingSort()
    const params = new URLSearchParams(searchParams)
    params.set('scope', scope)
    if (nextMode === 'momentum') params.set('mode', nextMode)
    else params.delete('mode')
    setSearchParams(params)
  }
  const submitSearch = event => { event.preventDefault(); resetRankingSort(); setSearch(searchDraft.trim()) }
  const changeSort = column => {
    if (sortColumn === column) {
      setSortDirection(current => current === 'asc' ? 'desc' : 'asc')
      return
    }
    setSortColumn(column)
    setSortDirection('asc')
  }
  const getHeaderSortIcon = column => sortColumn !== column
    ? <ArrowDownUp size={14} aria-hidden="true" />
    : sortDirection === 'asc'
      ? <ArrowUp size={14} aria-hidden="true" />
      : <ArrowDown size={14} aria-hidden="true" />
  const headers = mode === 'labx'
    ? [
        { key: 'rank', label: isFiltering ? 'Filtered Rank' : scope === 'global' ? 'Global Rank' : 'Domain Rank' },
        { key: 'founder', label: 'Founder' },
        { key: 'stage', label: 'Stage / Level' },
        { key: 'points', label: 'LabX Points' },
      ]
    : [
        { key: 'rank', label: isFiltering ? 'Filtered Rank' : scope === 'global' ? 'Global Rank' : 'Domain Rank' },
        { key: 'founder', label: 'Founder' },
        { key: 'stage', label: 'Stage / Level' },
        { key: 'streak', label: 'Streak' },
        { key: 'missions', label: 'Completed Mission' },
        { key: 'points', label: 'LabX Points' },
      ]

  return (
    <div className="lb-page">
      <header className="lb-header">
          <div className="lb-header-controls"><div className="lb-scope-toggle" data-active={scope} role="group" aria-label="Leaderboard scope">
            <button type="button" aria-pressed={scope === 'global'} onClick={() => switchScope('global')}><Globe2 size={16} />Global</button>
            <button type="button" aria-pressed={scope === 'domain'} onClick={() => switchScope('domain')}><Compass size={16} />Domain</button>
          </div><button type="button" className="lb-quiet-button lb-header-help" onClick={() => setShowRules(true)}><Info size={15} />How rankings work</button></div>
          <p>Big ideas. Real progress. Every step earns your spot.</p>
      </header>

      <div className="lb-dashboard">
      {!requiresDomain && <section key={`metrics-${scope}-${mode}-${selectedDomainIds.join('-')}`} className="lb-metrics lb-result-enter" aria-label={`${scope === 'global' ? 'Global' : 'Domain'} leaderboard metrics`}>
        <div><span><Users size={15} />Ranked founders</span><strong data-metric="founders">{points(metrics.totalFounders)}</strong><small>{scope === 'global' ? 'Across all domains' : 'Across selected domains'}</small></div>
        <div><span><Medal size={15} />Current Rank</span><strong data-metric="current-rank">{mode === 'momentum' && !userStanding ? '—' : rankLabel(userStanding?.rank)}</strong><small>{scope === 'global' ? 'Global founder ranking' : 'Selected domain ranking'}</small></div>
        <div><span><Crown size={15} />Leading LabX Score</span><strong data-metric="leading">{points(metrics.leadingPoints)}</strong><small>Approved LabX Points</small></div>
        <div><span><Zap size={15} />Your LabX Points</span><strong data-metric="labx-points">{points(globalUserStanding?.total_points ?? 0)}</strong><small>Total points earned</small></div>
      </section>}
      {requiresDomain ? <section className="lb-empty lb-empty--domain">
        <div className="lb-empty-icon"><Compass size={31} /></div><span className="lb-eyebrow">Find your field</span><h2>No domain yet</h2><p>Complete a roadmap assessment to see the leaderboard for your domain.</p>
        <Link className="lb-primary" to="/roadmap">View your roadmaps<ArrowRight size={16} /></Link>
      </section> : <>
        {mode === 'momentum' && <p className="lb-momentum-note"><Info size={14} />Pulse ranks using an equal-weight combination of LabX Points, current streak, and completed missions, normalized within this board. </p>}
        <div className="lb-mode-toggle" data-active={mode} role="group" aria-label="Leaderboard ranking mode">
          <button type="button" aria-pressed={mode === 'labx'} onClick={() => changeMode('labx')}><Zap size={15} />LabX</button>
          <button type="button" aria-pressed={mode === 'momentum'} onClick={() => changeMode('momentum')}><Target size={15} />LabX Pulse</button>
        </div>

        {scope === 'global' && podium.length > 0 && <section key={`hall-${scope}-${mode}-${selectedDomainIds.join('-')}`} className={`lb-hall lb-result-enter${showPodium ? '' : ' lb-hall--reserved'}`} aria-labelledby="lb-hall-title" aria-hidden={!showPodium}>
          <div className="lb-section-heading"><div><span className="lb-eyebrow">{mode === 'labx' ? 'Setting the pace' : 'Consistency in motion'}</span><h2 id="lb-hall-title">Hall of Fame</h2></div><span className="lb-hall-label"><Trophy size={14} aria-hidden="true" />Global leaders</span></div>
          <Podium founders={podium} domains={domains} scope={scope} highlightedId={highlightedId} mode={mode} showDomain={scope === 'global'} onJumpToFounder={scrollToFounder} profileQuery={leaderboardProfileQuery(scope, selectedDomainIds, mode)} />
        </section>}

        {scope === 'domain' && !isFiltering && podium.length > 0 && <section key={`hall-domain-${selectedDomainIds.join('-')}-${mode}`} className="lb-hall lb-hall--domain lb-result-enter" aria-labelledby="lb-domain-hall-title">
          <div className="lb-section-heading"><div><span className="lb-eyebrow">{mode === 'labx' ? 'Leading the field' : 'Consistency in motion'}</span><h2 id="lb-domain-hall-title">Domain leaders</h2></div><span className="lb-hall-label"><Trophy size={14} aria-hidden="true" />{selectedDomainIds.length}/{roadmapDomainIds.length} domains selected</span></div>
          <Podium founders={podium} domains={domains} scope={scope} highlightedId={highlightedId} mode={mode} showDomain onJumpToFounder={scrollToFounder} profileQuery={leaderboardProfileQuery(scope, selectedDomainIds, mode)} />
        </section>}

        <section key={`rankings-${scope}-${mode}`} className="lb-rankings lb-result-enter" aria-labelledby="lb-rankings-title">
          <div className="lb-section-heading lb-ranking-heading">
            <div className="lb-ranking-title-row">
              <h2 ref={tableHeading} tabIndex={-1} id="lb-rankings-title">{mode === 'labx' ? 'LabX Rankings' : 'LabX Pulse Rankings'}<span className="lb-count">{isFiltering ? matchedCount : totalFounders}</span></h2>
              <div className="lb-ranking-tools">
                <form className="lb-compact-search" role="search" onSubmit={submitSearch}><Search size={16} aria-hidden="true" /><EnterSearchInput type="search" aria-label="Search founders" placeholder="Search founders..." value={searchDraft} onChange={event => { setSearchDraft(event.target.value); setSearch(event.target.value.trim()); resetRankingSort() }} maxLength={100} enterKeyHint="search" /></form>
                <FilterPopover label="Toggle ranking filters" count={activeFilterCount}
                  onOpen={() => setDraftFilters({ domains: scope === 'global' ? filterDomainIds : selectedDomainIds, stage: stageFilter, level: levelFilter })}
                  onClear={() => { resetFilters(); if (scope === 'domain') setDomainSelection(roadmapDomainIds); setDraftFilters({ domains: scope === 'domain' ? roadmapDomainIds : [], stage: '', level: '' }) }}
                  onApply={() => {
                    resetRankingSort()
                    if (scope === 'global') setFilterDomainIds(draftFilters.domains)
                    else {
                      const params = new URLSearchParams(searchParams)
                      params.delete('domain')
                      if (draftFilters.domains.length) draftFilters.domains.forEach(id => params.append('domain', id))
                      else params.set('domain', '')
                      setSearchParams(params)
                    }
                    setStageFilter(draftFilters.stage)
                    setLevelFilter(draftFilters.level)
                  }}>
                  <label className="lb-filter-field">Domain<ThemedMultiSelect ariaLabel="Domain filter" placeholder={scope === 'domain' ? 'All your domains' : 'All founders'} selectedValues={draftFilters.domains} onChange={id => setDraftFilters(current => ({ ...current, domains: current.domains.includes(id) ? current.domains.filter(value => value !== id) : [...current.domains, id] }))} onClear={() => setDraftFilters(current => ({ ...current, domains: [] }))} options={availableDomains.map(domain => ({ value: domain.id, label: domain.name }))} /></label>
                  <label className="lb-filter-field">Stage<ThemedSelect ariaLabel="Stage filter" value={draftFilters.stage} onChange={stage => setDraftFilters(current => ({ ...current, stage, level: '' }))} options={[{ value: '', label: 'All stages' }, ...allStages.map(stage => ({ value: stage, label: stage }))]} /></label>
                  <label className="lb-filter-field">Level<ThemedSelect ariaLabel="Level filter" value={draftFilters.level} onChange={level => setDraftFilters(current => ({ ...current, level }))} options={[{ value: '', label: 'All levels' }, ...[...new Set(snapshot.allRankings.filter(founder => !draftFilters.stage || founder.stage === draftFilters.stage).map(founder => founder.level).filter(level => level != null))].sort((a, b) => a - b).map(level => ({ value: String(level), label: 'Level ' + level }))]} /></label>
                </FilterPopover>
              </div>
            </div>
            <div className="lb-ranking-subheading">
              <p>{mode === 'labx' ? `${scopeLabel} · Ranked by approved LabX Points` : 'Ranked by an equal-weight combination of LabX Points, current streak, and completed missions.'}<span className={!isFiltering ? 'lb-filter-note--hidden' : undefined} aria-hidden={!isFiltering}> · Ranks reflect the current filtered results.</span></p>
              <span className="lb-rows-caption"><Users size={14} />A community in motion</span>
            </div>
          </div>
          <p className="lb-sr-only" role="status">{requiresDomain ? 'Choose a domain.' : `${matchedCount} founders shown in ${scopeLabel}${isFiltering ? ' with the current search and filters.' : '.'}`}</p>
          <div className="ui-mobile-sort"><label>Sort rankings<select aria-label="Sort rankings" value={sortColumn} onChange={event => { setSortColumn(event.target.value); setSortDirection('asc') }}>{headers.map(header => <option key={header.key} value={header.key}>{header.label}</option>)}</select></label><button type="button" className="ui-button" onClick={() => setSortDirection(current => current === 'asc' ? 'desc' : 'asc')}>{sortDirection === 'asc' ? 'Ascending' : 'Descending'}</button></div>
          {pageRows.length ? <>
            <div ref={tableScroll} className="lb-table-scroll" role="region" aria-label="Founder rankings table" tabIndex={0}>
              <table aria-label={mode === 'labx' ? 'Founder rankings' : 'LabX Pulse rankings'} data-scope={scope}>
                <colgroup>{headers.map(header => <col key={header.key} className={`lb-col-${header.key}`} />)}</colgroup>
                <thead>
                  <tr>{headers.map((header) => (
                    <th key={header.key} scope="col" aria-sort={sortColumn === header.key ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'} className={['rank', 'missions', 'points'].includes(header.key) ? 'lb-centered-column' : ''}>
                      <button type="button" className="lb-sort-column" onClick={() => changeSort(header.key)} aria-label={`Sort by ${header.label}`}>
                        <span className="grid-sort-label" title={header.label}>{header.label}</span>
                        <span className="lb-sort-indicator">{getHeaderSortIcon(header.key)}</span>
                      </button>
                    </th>
                  ))}</tr>
                </thead>
                <tbody>
                  {pinnedFounder && <RankingRow founder={pinnedFounder} personalPosition pinnedHidden={!pinVisible} scope={scope} mode={mode} domains={domains} effectiveDomainIds={selectedDomainIds} highlightedId={highlightedId} onJumpToFounder={scrollToFounder} />}
                  {pageRows.map(founder => (
                    <RankingRow key={founder.ranking_domain_id ? `${founder.id}-${founder.ranking_domain_id}` : founder.id} founder={founder} rowRef={founder.is_current_user ? ownRow : undefined} filtered={isFiltering} scope={scope} mode={mode} domains={domains} effectiveDomainIds={selectedDomainIds} highlightedId={highlightedId} onJumpToFounder={scrollToFounder} />
                  ))}
                </tbody>
              </table>
            </div>
            <p className="lb-list-count">{pageRows.length} founders {isFiltering ? 'matched' : scope === 'domain' ? 'in selected domains' : 'beyond the podium'}</p>
          </> : <div className="lb-empty"><Search size={30} /><h3>{allFoundersOnPodium ? 'All founders are on the podium' : 'No founders found'}</h3><p>{allFoundersOnPodium ? 'More rankings will appear as founders join this domain.' : 'Try adjusting or resetting the search and filters.'}</p>{isFiltering && <button type="button" className="lb-primary" onClick={resetFilters}>Show all founders<ArrowRight size={16} /></button>}</div>}
        </section>
      </>}
      </div>

      {showRules && <Dialog titleId="lb-rules-title" closeLabel="Close ranking rules" onClose={() => setShowRules(false)}>
        <h2 id="lb-rules-title"><span className="lb-rules-heading-icon"><Trophy size={22} aria-hidden="true" /></span>How rankings work</h2>
        <ul className="lb-rules-list">
          <li><Zap size={18} /><div><strong>Points set the pace</strong><p>Ranks use approved LabX Points. Pending points do not count.</p></div></li>
          <li><Target size={18} /><div><strong>LabX Pulse</strong><p>Pulse balances points, current streak, and completed missions equally.</p></div></li>
          <li><Globe2 size={18} /><div><strong>Global Rank and Domain Rank</strong><p>Global ranks all founders. Domain combines your selected roadmap domains.</p></div></li>
          <li><Medal size={18} /><div><strong>One founder per rank</strong><p>Each founder and their points count once. Ties are ordered by name, then account ID.</p></div></li>
        </ul>
        <p className="lb-detail-note">Multiple projects never multiply your points. Your balance matches Achievements. LabX Points are recognition, with no cash value.</p>
      </Dialog>}
    </div>
  )
}
