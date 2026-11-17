import { useEffect, useId, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, Coins, History, Lightbulb, MessageCircle, Target, X } from 'lucide-react'
import { dailySideQuestStore, DAILY_SIDE_QUESTS, SIDE_QUEST_CHANGE_EVENT } from '../services/daily_side_quests.js'
import './DailySideQuests.css'

const questIcons = { 'learning-note': Lightbulb, 'customer-question': MessageCircle, 'small-next-step': Target }
const historyDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })
const historyTime = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true })
const historyCalendarDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })

function groupQuestHistory(history) {
  const days = new Map()
  history.forEach((entry) => {
    const entries = days.get(entry.completionDate) || []
    entries.push(entry)
    days.set(entry.completionDate, entries)
  })
  return [...days].map(([day, entries]) => ({ day, entries }))
}

function historyDayLabel(day, today) {
  const yesterday = historyCalendarDay.format(Date.parse(`${today}T00:00:00+05:30`) - 86_400_000)
  if (day === today) return 'Today'
  if (day === yesterday) return 'Yesterday'
  const daysAgo = Math.round((Date.parse(`${today}T12:00:00+05:30`) - Date.parse(`${day}T12:00:00+05:30`)) / 86_400_000)
  return `${daysAgo} days ago`
}

function QuestHistoryDialog({ user, onBack, onClose }) {
  const dialogRef = useRef(null)
  const closeTimer = useRef(null)
  const [history, setHistory] = useState(() => dailySideQuestStore.readHistory(user))
  const [today, setToday] = useState(() => historyCalendarDay.format(Date.now()))
  const [closing, setClosing] = useState(false)
  const prefix = useId()
  const sampleCount = history.filter((entry) => entry.isSample).length
  const savedCount = history.length - sampleCount
  const hasSampleHistory = sampleCount > 0
  const historyDays = groupQuestHistory(history)
  if (history.length > 0 && !historyDays.some((entry) => entry.day === today)) historyDays.unshift({ day: today, entries: [] })

  useEffect(() => {
    const trigger = document.activeElement
    const dialog = dialogRef.current
    const previousOverflow = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = previousOverflow
      if (closeTimer.current) window.clearTimeout(closeTimer.current)
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    const refresh = () => {
      setHistory(dailySideQuestStore.readHistory(user))
      setToday(historyCalendarDay.format(Date.now()))
    }
    window.addEventListener(SIDE_QUEST_CHANGE_EVENT, refresh)
    window.addEventListener('storage', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener(SIDE_QUEST_CHANGE_EVENT, refresh)
      window.removeEventListener('storage', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [user])

  function trapFocus(event) {
    if (event.key !== 'Tab') return
    const controls = [...dialogRef.current.querySelectorAll('button:not([disabled]), [tabindex="0"]')]
    const first = controls[0]
    const last = controls.at(-1)
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }

  function dismiss(action) {
    if (closing) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      action()
      return
    }
    setClosing(true)
    closeTimer.current = window.setTimeout(action, 120)
  }

  return <dialog ref={dialogRef} className={`sq-dialog sq-history-dialog${closing ? ' is-closing' : ''}`} aria-labelledby={`${prefix}-title`} onKeyDown={trapFocus} onCancel={(event) => { event.preventDefault(); dismiss(onClose) }}>
    <header className="sq-dialog-header">
      <div>
        <span className="sq-eyebrow">Your daily milestones</span>
        <h2 id={`${prefix}-title`}><History size={23} aria-hidden="true" />Quest History</h2>
        <p className="sq-history-total">{hasSampleHistory ? `${savedCount} saved · ${sampleCount} sample` : `${savedCount} completed`}</p>
      </div>
      <div className="sq-dialog-actions">
        <button type="button" className="sq-close" aria-label="Back to daily quests" title="Back to daily quests" onClick={() => dismiss(onBack)} disabled={closing}><ArrowLeft size={20} aria-hidden="true" /></button>
        <button type="button" className="sq-close" aria-label="Close quest history" title="Close and return to dashboard" onClick={() => dismiss(onClose)} disabled={closing}><X size={21} aria-hidden="true" /></button>
      </div>
    </header>
    {hasSampleHistory && <p className="sq-history-preview">Sample dates are previews; they do not change saved completions or your coin balance.</p>}
    {historyDays.length ? <div className="sq-history-days" aria-label="Quest history by date">
      {historyDays.map(({ day, entries }) => {
        const label = historyDayLabel(day, today)
        const date = historyDate.format(new Date(`${day}T12:00:00+05:30`))
        const isRelative = label !== 'Today' && label !== 'Yesterday'
        return <section key={day} className="sq-history-day">
        <header className="sq-history-day-header">
          <div>
            <h3>{isRelative ? date : label}</h3>
            {isRelative ? <span className="sq-history-relative-date">{label}</span> : <time dateTime={day}>{date}</time>}
          </div>
          <div className="sq-history-day-meta">
            {entries.length > 0 && entries.every((entry) => entry.isSample) && <span className="sq-history-day-tag">Sample</span>}
            <div className="sq-history-progress">
              <span className="sq-history-progress-count"><strong>{entries.length}</strong><span>of {DAILY_SIDE_QUESTS.length}</span></span>
              <span className="sq-history-progress-label">completed</span>
              <progress value={entries.length} max={DAILY_SIDE_QUESTS.length} aria-label={`${entries.length} of ${DAILY_SIDE_QUESTS.length} quests completed`} />
            </div>
          </div>
        </header>
        <ol className="sq-history-quests">
          {DAILY_SIDE_QUESTS.map((quest) => {
            const completion = entries.find((entry) => entry.questId === quest.id)
            return <li key={quest.id} className="sq-history-quest">
              <div className="sq-history-quest-copy">
                <strong>{quest.title}</strong>
                {completion && <span><time dateTime={completion.completedAt}>{historyTime.format(new Date(completion.completedAt))} IST</time> · +{completion.coinsEarned} coins</span>}
              </div>
              <span className={`sq-history-status${completion ? ' is-complete' : ' is-incomplete'}`}>{completion ? 'Completed' : 'Not Completed'}</span>
            </li>
          })}
        </ol>
      </section>
      })}
    </div> : <div className="sq-history-empty">
      <History size={26} aria-hidden="true" />
      <strong>No completed quests yet</strong>
      <p>Complete your daily quests to see your history here.</p>
    </div>}
  </dialog>
}

function DailyQuestDialog({ user, snapshot, onSnapshot, onClose, onOpenHistory, drafts, setDrafts }) {
  const dialogRef = useRef(null)
  const workRef = useRef(null)
  const completionRef = useRef(null)
  const busyRef = useRef(false)
  const mounted = useRef(true)
  const [selected, setSelected] = useState(() => snapshot.quests.find((quest) => quest.status === 'available')?.id || snapshot.quests[0].id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fieldError, setFieldError] = useState(false)
  const [notice, setNotice] = useState('')
  const prefix = useId()
  const quest = snapshot.quests.find((item) => item.id === selected)
  const completed = quest.status === 'completed'

  useEffect(() => {
    mounted.current = true
    const trigger = document.activeElement
    const dialog = dialogRef.current
    const previousOverflow = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      mounted.current = false
      dialog.close()
      document.body.style.overflow = previousOverflow
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])

  function trapFocus(event) {
    if (event.key !== 'Tab') return
    const controls = [...dialogRef.current.querySelectorAll('button:not([disabled]), textarea:not([disabled]), [tabindex="0"]')]
    const first = controls[0]
    const last = controls.at(-1)
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }

  async function complete(event) {
    event.preventDefault()
    if (busyRef.current || completed) return
    setError('')
    setFieldError(false)
    setNotice('')
    busyRef.current = true
    setBusy(true)
    // Let the disabled controls and saving announcement paint before the local write.
    await new Promise((resolve) => requestAnimationFrame(resolve))
    if (!mounted.current) return
    try {
      const next = dailySideQuestStore.complete(user, quest.id, drafts[quest.id] || '', snapshot.day)
      onSnapshot(next)
      setNotice(next.claimed ? `Quest complete. ${quest.reward} sample LabX coins added to your balance.` : 'This quest is already complete. Its coins have already been added.')
      requestAnimationFrame(() => completionRef.current?.focus({ preventScroll: true }))
    } catch (failure) {
      setError(failure.message || 'Unable to save this quest. Your response is preserved. Please try again.')
      setFieldError(failure.field === 'work')
      onSnapshot(dailySideQuestStore.read(user))
      if (failure.field === 'work') requestAnimationFrame(() => workRef.current?.focus())
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return <dialog ref={dialogRef} className="sq-dialog" aria-labelledby={`${prefix}-title`} aria-describedby={`${prefix}-description`} onKeyDown={trapFocus} onCancel={(event) => { event.preventDefault(); if (!busyRef.current) onClose() }}>
    <header className="sq-dialog-header">
      <div><span className="sq-eyebrow">A little extra, every day</span><h2 id={`${prefix}-title`}><Target size={24} aria-hidden="true" />Daily Quests</h2></div>
      <div className="sq-dialog-actions">
        <button type="button" className="sq-close" aria-label="Quest History" title="Quest History" onClick={onOpenHistory} disabled={busy}><History size={20} aria-hidden="true" /></button>
        <button type="button" className="sq-close" aria-label="Close daily quests" onClick={onClose} disabled={busy}><X size={21} aria-hidden="true" /></button>
      </div>
    </header>
    <p id={`${prefix}-description`} className="sq-intro">Small side quests for extra LabX coins. Choose a mission and complete it here.</p>
    <div className="sq-summary"><span>{snapshot.completedCount} / {snapshot.totalCount} completed today</span><strong><Coins size={16} aria-hidden="true" />{snapshot.todayCoins} coins earned today</strong></div>
    <div className="sq-workspace" aria-busy={busy}>
      <div className="sq-missions" aria-label="Choose a daily quest">
        {snapshot.quests.map((item) => {
          const Icon = questIcons[item.id]
          return <button key={item.id} type="button" className={`sq-mission${selected === item.id ? ' is-selected' : ''}${item.status === 'completed' ? ' is-complete' : ''}`} aria-pressed={selected === item.id} disabled={busy} onClick={() => { setSelected(item.id); setError(''); setFieldError(false); setNotice('') }}>
            <span className="sq-mission-icon"><Icon size={19} aria-hidden="true" /></span>
            <span className="sq-mission-copy"><strong>{item.title}</strong><span>{item.duration} · {item.status === 'completed' ? 'Completed' : `+${item.reward} coins`}</span></span>
            {item.status === 'completed' && <CheckCircle2 size={18} aria-hidden="true" />}
          </button>
        })}
      </div>
      <form className="sq-quest-work" onSubmit={complete} noValidate>
        <div className="sq-work-heading"><h3>{quest.title}</h3><span className="sq-reward"><Coins size={15} aria-hidden="true" />+{quest.reward} coins</span></div>
        <p>{quest.description}</p>
        {completed ? <div className="sq-completion"><span ref={completionRef} tabIndex={-1}><CheckCircle2 size={18} aria-hidden="true" />Completed · reward claimed</span><p className="sq-saved-work" tabIndex={0}>{quest.work}</p></div> : <>
          <label htmlFor={`${prefix}-response`}>Your quest response</label>
          <p id={`${prefix}-prompt`} className="sq-field-help">{quest.prompt}</p>
          <textarea ref={workRef} id={`${prefix}-response`} value={drafts[quest.id] || ''} onChange={(event) => { setDrafts((current) => ({ ...current, [quest.id]: event.target.value })); if (fieldError) { setFieldError(false); setError('') } }} placeholder={quest.placeholder} rows={5} required disabled={busy} aria-invalid={fieldError || undefined} aria-describedby={`${prefix}-prompt${fieldError ? ` ${prefix}-error` : ''}`} />
          <button className="sq-primary" type="submit" disabled={busy}>{busy ? 'Saving quest…' : `Complete & earn ${quest.reward} coins`}<ArrowRight size={16} aria-hidden="true" /></button>
        </>}
        {error && <p id={`${prefix}-error`} className="sq-error" role="alert">{error}</p>}
        <p className="sq-notice" role="status" aria-live="polite">{busy ? 'Saving your response and coin reward…' : notice}</p>
      </form>
    </div>
    <footer className="sq-dialog-footer"><span>Sample quests and rewards · saved in this browser.</span><span>Quests reset at midnight IST. Earned coins stay.</span></footer>
  </dialog>
}

function DailySideQuestSession({ user, variant }) {
  const [snapshot, setSnapshot] = useState(() => dailySideQuestStore.read(user))
  const [open, setOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [drafts, setDrafts] = useState({})
  const titleId = useId()

  useEffect(() => {
    const refresh = () => setSnapshot(dailySideQuestStore.read(user))
    window.addEventListener(SIDE_QUEST_CHANGE_EVENT, refresh)
    window.addEventListener('storage', refresh)
    window.addEventListener('focus', refresh)
    const interval = window.setInterval(refresh, 30_000)
    return () => {
      window.removeEventListener(SIDE_QUEST_CHANGE_EVENT, refresh)
      window.removeEventListener('storage', refresh)
      window.removeEventListener('focus', refresh)
      window.clearInterval(interval)
    }
  }, [user])

  function openQuests() {
    setSnapshot(dailySideQuestStore.read(user))
    setOpen(true)
  }

  return <>
    {variant === 'coin-stat' ? <div className="db-stat db-tone-gold db-coin-stat">
      <span className="db-stat-icon"><Target size={19} aria-hidden="true" /></span>
      <span className="db-daily-quest-copy"><span>LabX Coins</span><strong data-dashboard-stat="LabX Coins">{snapshot.earnedCoins.toLocaleString('en-IN')}</strong><small>Lifetime Daily Quest rewards</small></span>
    </div> : variant === 'stat' ? <button className="db-stat db-tone-gold db-daily-quest" type="button" aria-label="Open daily quests" aria-haspopup="dialog" onClick={openQuests}>
      <span className="db-stat-icon"><Target size={19} aria-hidden="true" /></span>
      <span className="db-daily-quest-copy"><span>Daily Quests</span><strong data-dashboard-stat="Daily Quests">{snapshot.completedCount} / {snapshot.totalCount}</strong><small>Completed today · {snapshot.availableCoins} coins left</small></span>
      <span className="db-daily-quest-link">Open quests<ArrowRight size={15} aria-hidden="true" /></span>
    </button> : <section className="sq-card" aria-labelledby={titleId}>
      <div className="sq-card-heading"><h2 id={titleId}><Target size={19} aria-hidden="true" />Daily Quests</h2><span className="sq-sample">Sample quests</span></div>
      <p>Small side quests. Extra LabX coins.</p>
      <div className="sq-card-stats"><span><strong>{snapshot.completedCount}<small> / {snapshot.totalCount}</small></strong>completed today</span><span><strong>{snapshot.availableCoins}<Coins size={16} aria-hidden="true" /></strong>coins still available</span></div>
      <button className="sq-primary" type="button" onClick={openQuests}>Open daily quests<ArrowRight size={16} aria-hidden="true" /></button>
    </section>}
    {open && <DailyQuestDialog user={user} snapshot={snapshot} onSnapshot={setSnapshot} onClose={() => setOpen(false)} onOpenHistory={() => setHistoryOpen(true)} drafts={drafts} setDrafts={setDrafts} />}
    {historyOpen && <QuestHistoryDialog
      user={user}
      onBack={() => setHistoryOpen(false)}
      onClose={() => { setHistoryOpen(false); setOpen(false) }}
    />}
  </>
}

export function DailySideQuestCard({ user, variant = 'card' }) {
  return user?.id ? <DailySideQuestSession key={user.id} user={user} variant={variant} /> : null
}
