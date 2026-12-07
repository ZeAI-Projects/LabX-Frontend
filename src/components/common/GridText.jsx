import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './GridText.css'
import { useDelayedTooltip } from './useDelayedTooltip.js'

export function GridText({ children, lines = 1 }) {
  const id = useId()
  const text = useRef(null)
  const tooltip = useRef(null)
  const closeTimer = useRef(null)
  const focused = useRef(false)
  const [truncated, setTruncated] = useState(false)
  const [requested, setOpen] = useState(false)
  const open = useDelayedTooltip(requested)
  const [position, setPosition] = useState(null)

  useLayoutEffect(() => {
    const element = text.current
    const measure = () => {
      const clipped = element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1
      setTruncated(clipped)
      if (!clipped) setOpen(false)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [children, lines])

  useEffect(() => () => window.clearTimeout(closeTimer.current), [])
  useEffect(() => {
    const closeOther = event => { if (event.detail !== id) setOpen(false) }
    window.addEventListener('labx-tooltip-open', closeOther)
    return () => window.removeEventListener('labx-tooltip-open', closeOther)
  }, [id])

  useLayoutEffect(() => {
    if (!open) return
    tooltip.current.showPopover()
    const place = () => {
      const anchor = text.current.getBoundingClientRect()
      const bubble = tooltip.current.getBoundingClientRect()
      const viewport = window.visualViewport
      const x = viewport?.offsetLeft || 0
      const y = viewport?.offsetTop || 0
      const width = viewport?.width || window.innerWidth
      const height = viewport?.height || window.innerHeight
      const below = anchor.bottom + 10 + bubble.height <= y + height - 12
      const left = Math.max(x + 12, Math.min(anchor.left, x + width - bubble.width - 12))
      const top = Math.max(y + 12, Math.min(below ? anchor.bottom + 10 : anchor.top - bubble.height - 10, y + height - bubble.height - 12))
      setPosition({ left, top, placement: below ? 'bottom' : 'top', arrow: Math.max(16, Math.min(anchor.left + anchor.width / 2 - left, bubble.width - 16)) })
    }
    const dismiss = () => setOpen(false)
    const onScroll = event => { if (!tooltip.current?.contains(event.target)) dismiss() }
    const onKey = event => { if (event.key === 'Escape') dismiss() }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', onScroll, true)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', onScroll, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, children])

  const show = () => {
    window.clearTimeout(closeTimer.current)
    if (text.current.scrollWidth > text.current.clientWidth + 1 || text.current.scrollHeight > text.current.clientHeight + 1) {
      window.dispatchEvent(new CustomEvent('labx-tooltip-open', { detail: id }))
      if (!open) setPosition(null)
      setOpen(true)
    }
  }
  const hide = () => {
    window.clearTimeout(closeTimer.current)
    if (!open) { setOpen(false); return }
    closeTimer.current = window.setTimeout(() => { if (!focused.current) setOpen(false) }, 120)
  }

  return <>
    <span ref={text} className={`grid-text${lines > 1 ? ' grid-text--wrapped' : ''}`} style={lines > 1 ? { '--text-lines': lines } : undefined} title="" tabIndex={truncated ? 0 : undefined}
      aria-describedby={open ? id : undefined}
      onPointerEnter={show} onPointerLeave={hide} onPointerDown={() => setOpen(false)}
      onFocus={() => { focused.current = true; show() }} onBlur={() => { focused.current = false; hide() }}>
      {children}
    </span>
    {open && createPortal(<span ref={tooltip} id={id} role="tooltip" popover="manual" className="grid-text-tooltip" onClick={event => event.stopPropagation()}
      data-placement={position?.placement}
      style={position ? { left: position.left, top: position.top, '--tooltip-arrow': `${position.arrow}px` } : { visibility: 'hidden', left: 0, top: 0 }}
      onPointerEnter={() => window.clearTimeout(closeTimer.current)} onPointerLeave={hide}>
      <span className="grid-text-tooltip-content">{children}</span>
    </span>, document.body)}
  </>
}
