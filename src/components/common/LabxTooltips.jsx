import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './GridText.css'
import { TOOLTIP_DELAY } from './useDelayedTooltip.js'

// Adapt native title hints at the app boundary so old and new screens share one style.
export function LabxTooltips() {
  const [active, setActive] = useState(null)
  const bubble = useRef(null)
  const timer = useRef(null)
  const id = useId()
  useEffect(() => {
    const convert = node => {
      if (!(node instanceof Element)) return
      const elements = [...(node.hasAttribute('title') ? [node] : []), ...node.querySelectorAll('[title]')]
      elements.forEach(element => {
        if (element instanceof SVGElement) return
        const title = element.getAttribute('title')
        if (title) element.dataset.labxTooltip = title
        else delete element.dataset.labxTooltip
        element.removeAttribute('title')
      })
    }
    convert(document.body)
    const observer = new MutationObserver(records => records.forEach(record => {
      if (record.type === 'attributes') convert(record.target)
      else record.addedNodes.forEach(convert)
    }))
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] })
    const show = event => {
      clearTimeout(timer.current)
      if (bubble.current?.contains(event.target)) return
      const target = event.target instanceof Element ? event.target.closest('[data-labx-tooltip]') : null
      // GridText owns its overflow hint. Other text only needs a hint when clipped;
      // explicit help and icon-only controls can still explain their purpose.
      const clipped = target && (target.scrollWidth > target.clientWidth + 1 || target.scrollHeight > target.clientHeight + 1)
      const helpful = target?.dataset.tooltipPurpose === 'help' || (target?.matches('button, a') && !target.textContent.trim() && target.querySelector('svg'))
      if (!target || target.querySelector('.grid-text') || event.target.closest('.grid-text') || (!clipped && !helpful)) { setActive(null); return }
      timer.current = setTimeout(() => {
        window.dispatchEvent(new CustomEvent('labx-tooltip-open', { detail: id }))
        setActive({ target, text: target.dataset.labxTooltip })
      }, TOOLTIP_DELAY)
    }
    const hide = event => {
      if (event?.relatedTarget instanceof Element && event.relatedTarget.closest('.grid-text-tooltip')) return
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setActive(null), 120)
    }
    const dismiss = event => {
      if (event.type === 'keydown' && event.key !== 'Escape') return
      if (bubble.current?.contains(event.target)) return
      clearTimeout(timer.current)
      setActive(null)
    }
    const closeOther = event => { if (event.detail !== id) dismiss(event) }
    document.addEventListener('pointerover', show)
    document.addEventListener('pointerout', hide)
    document.addEventListener('focusin', show)
    document.addEventListener('focusout', hide)
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', dismiss)
    window.addEventListener('scroll', dismiss, true)
    window.addEventListener('labx-tooltip-open', closeOther)
    return () => {
      clearTimeout(timer.current)
      observer.disconnect()
      document.removeEventListener('pointerover', show)
      document.removeEventListener('pointerout', hide)
      document.removeEventListener('focusin', show)
      document.removeEventListener('focusout', hide)
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', dismiss)
      window.removeEventListener('scroll', dismiss, true)
      window.removeEventListener('labx-tooltip-open', closeOther)
    }
  }, [id])
  useLayoutEffect(() => {
    if (!active) return
    const element = bubble.current
    element.showPopover()
    const place = () => {
      const anchor = active.target.getBoundingClientRect()
      const rect = element.getBoundingClientRect()
      const below = anchor.bottom + rect.height + 20 < innerHeight
      element.style.left = `${Math.max(12, Math.min(anchor.left, innerWidth - rect.width - 12))}px`
      element.style.top = `${Math.max(12, below ? anchor.bottom + 9 : anchor.top - rect.height - 9)}px`
      element.dataset.placement = below ? 'bottom' : 'top'
    }
    const previous = active.target.getAttribute('aria-describedby')
    active.target.setAttribute('aria-describedby', [previous, id].filter(Boolean).join(' '))
    place()
    window.addEventListener('resize', place)
    return () => {
      if (previous) active.target.setAttribute('aria-describedby', previous)
      else active.target.removeAttribute('aria-describedby')
      window.removeEventListener('resize', place)
    }
  }, [active, id])
  return active && createPortal(<span ref={bubble} id={id} role="tooltip" popover="manual" className="grid-text-tooltip"
    onPointerEnter={() => clearTimeout(timer.current)}
    onPointerLeave={() => setActive(null)}><span className="grid-text-tooltip-content">{active.text}</span></span>, document.body)
}
