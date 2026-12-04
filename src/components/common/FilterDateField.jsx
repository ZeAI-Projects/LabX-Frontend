import { useId, useLayoutEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { localDateValue } from './dateFilterRange.js'
import './FilterDateField.css'

const parseDate = value => new Date(`${value}T12:00:00`)

export function FilterDateField({ label, value = '', onChange, min, max }) {
  const id = useId()
  const trigger = useRef(null)
  const panel = useRef(null)
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() => parseDate(value || localDateValue()))
  const [activeDay, setActiveDay] = useState(value || localDateValue())
  const inRange = date => (!min || date >= min) && (!max || date <= max)
  const clamp = date => min && date < min ? min : max && date > max ? max : date
  const close = (restoreFocus = true) => {
    setOpen(false)
    if (restoreFocus) trigger.current?.focus({ preventScroll: true })
  }
  const toggle = () => {
    if (open) { close(); return }
    const initial = clamp(value || localDateValue())
    setMonth(parseDate(initial))
    setActiveDay(initial)
    setOpen(true)
  }

  useLayoutEffect(() => {
    if (!open) return
    const element = panel.current
    element.showPopover()
    const position = () => {
      const anchor = trigger.current.getBoundingClientRect()
      const bubble = element.getBoundingClientRect()
      element.style.left = `${Math.max(12, Math.min(anchor.right - bubble.width, innerWidth - bubble.width - 12))}px`
      element.style.top = `${Math.max(12, Math.min(anchor.bottom + 6 + bubble.height <= innerHeight - 12 ? anchor.bottom + 6 : anchor.top - bubble.height - 6, innerHeight - bubble.height - 12))}px`
    }
    const outside = event => {
      if (!element.contains(event.target) && !trigger.current.contains(event.target)) setOpen(false)
    }
    const escape = event => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
        trigger.current.focus({ preventScroll: true })
      }
    }
    position()
    element.querySelector('[data-active="true"]')?.focus({ preventScroll: true })
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
      if (element.matches(':popover-open')) element.hidePopover()
    }
  }, [open])

  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  const days = new Date(year, monthIndex + 1, 0).getDate()
  const offset = new Date(year, monthIndex, 1).getDay()
  const changeMonth = direction => {
    const next = new Date(year, monthIndex + direction, 1, 12)
    setMonth(next)
    setActiveDay(clamp(localDateValue(next)))
  }
  const navigateDay = (event, date) => {
    const shifts = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -date.getDay(), End: 6 - date.getDay() }
    if (!(event.key in shifts)) return
    event.preventDefault()
    const next = new Date(date)
    next.setDate(next.getDate() + shifts[event.key])
    const key = clamp(localDateValue(next))
    setActiveDay(key)
    setMonth(parseDate(key))
    requestAnimationFrame(() => panel.current?.querySelector(`[data-date="${key}"]`)?.focus())
  }

  return <div className="filter-date-field">
    <label htmlFor={id}>{label}</label>
    <div className="filter-date-input">
      <input id={id} type="date" value={value} min={min} max={max} onChange={event => onChange(event.target.value)} onKeyDown={event => {
        if (event.altKey && event.key === 'ArrowDown') { event.preventDefault(); toggle() }
      }} />
      <button ref={trigger} type="button" className="filter-date-toggle" aria-label={`${label} calendar`} aria-expanded={open} aria-controls={`${id}-calendar`} onClick={toggle}><CalendarDays size={16} aria-hidden="true" /></button>
    </div>
    {open && <div ref={panel} id={`${id}-calendar`} popover="manual" role="dialog" aria-label={`${label} calendar`} className="filter-calendar" onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== trigger.current) close(false)
    }}>
      <div className="filter-calendar-header">
        <button type="button" aria-label="Previous month" disabled={Boolean(min && localDateValue(new Date(year, monthIndex, 0, 12)) < min)} onClick={() => changeMonth(-1)}><ChevronLeft size={16} /></button>
        <span aria-live="polite">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
        <button type="button" aria-label="Next month" disabled={Boolean(max && localDateValue(new Date(year, monthIndex + 1, 1, 12)) > max)} onClick={() => changeMonth(1)}><ChevronRight size={16} /></button>
      </div>
      <div className="filter-calendar-days">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => <span key={day} aria-hidden="true">{day}</span>)}
        {Array.from({ length: offset }, (_, index) => <span key={`empty-${index}`} />)}
        {Array.from({ length: days }, (_, index) => {
          const date = new Date(year, monthIndex, index + 1, 12)
          const key = localDateValue(date)
          return <button key={key} type="button" data-date={key} data-active={key === activeDay} tabIndex={key === activeDay ? 0 : -1} aria-label={date.toLocaleDateString(undefined, { dateStyle: 'full' })} aria-pressed={value === key} aria-current={key === localDateValue() ? 'date' : undefined} disabled={!inRange(key)} onKeyDown={event => navigateDay(event, date)} onClick={() => { onChange(key); close() }}>{index + 1}</button>
        })}
      </div>
      <button type="button" className="filter-calendar-clear" onClick={() => { onChange(''); close() }}>Clear date</button>
    </div>}
  </div>
}
