import { ProjectFilterSelect } from '../../features/projects/components/ProjectsCollectionControls.jsx'
import { cloneElement, isValidElement, Children, useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Filter } from 'lucide-react'
import { PopupCloseButton } from './PopupCloseButton.jsx'

function inlineFields(children) {
  return Children.map(children, child => {
    if (!isValidElement(child)) return child
    const parts = Children.toArray(child.props.children)
    const select = parts.find(part => isValidElement(part) && part.type === 'select')
    if (child.type === 'label' && select) {
      const label = select.props['aria-label'] || parts.filter(part => typeof part === 'string').join('').trim()
      const options = Children.toArray(select.props.children).filter(isValidElement).map(option => [String(option.props.value ?? option.props.children), option.props.children])
      return <div className={child.props.className}><ProjectFilterSelect label={label} value={select.props.value} options={options} onChange={value => select.props.onChange?.({ target: { value }, currentTarget: { value } })} /></div>
    }
    return child.props.children ? cloneElement(child, {}, inlineFields(child.props.children)) : child
  })
}

// The native top layer keeps filters inside dialogs and clear of scrolling lists.
export function FilterPopover({ label = 'Filters', count = 0, onOpen, onClear, onApply, applyDisabled = false, children, note }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef(null)
  const panel = useRef(null)
  const fields = useRef(null)
  const [scroll, setScroll] = useState({ left: false, right: false })
  const columns = Math.ceil(Children.count(children) / 2)
  const updateScroll = () => {
    const element = fields.current
    if (element) setScroll({ left: element.scrollLeft > 1, right: element.scrollLeft + element.clientWidth < element.scrollWidth - 1 })
  }
  const id = useId()
  const close = () => { setOpen(false); trigger.current?.focus({ preventScroll: true }) }
  useLayoutEffect(() => {
    if (!open) return undefined
    const element = panel.current
    element.showPopover()
    const position = () => {
      const anchor = trigger.current.getBoundingClientRect()
      const viewport = window.visualViewport
      const leftEdge = viewport?.offsetLeft || 0
      const topEdge = viewport?.offsetTop || 0
      const width = viewport?.width || innerWidth
      const height = viewport?.height || innerHeight
      const panelWidth = Math.min(420, width - 24)
      const visibleColumns = Math.min(columns, Math.max(1, Math.floor((panelWidth - 16) / 202)))
      element.style.width = `${panelWidth}px`
      element.style.setProperty('--filter-column-width', `${(panelWidth - 26 - (visibleColumns - 1) * 10) / visibleColumns}px`)
      element.style.maxHeight = `${height - 24}px`
      const panelHeight = element.getBoundingClientRect().height
      const below = topEdge + height - anchor.bottom - 20
      const above = anchor.top - topEdge - 20
      const top = below >= panelHeight || below >= above ? anchor.bottom + 8 : anchor.top - panelHeight - 8
      element.style.left = `${Math.max(leftEdge + 12, Math.min(anchor.right - panelWidth, leftEdge + width - panelWidth - 12))}px`
      element.style.top = `${Math.max(topEdge + 12, Math.min(top, topEdge + height - panelHeight - 12))}px`
      updateScroll()
    }
    position()
    const observer = new ResizeObserver(position)
    observer.observe(element)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    window.visualViewport?.addEventListener('resize', position)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
      window.visualViewport?.removeEventListener('resize', position)
      if (element.matches(':popover-open')) element.hidePopover()
    }
  }, [open, columns])
  return <div className="ui-filter">
    <button ref={trigger} type="button" className="ui-filter-trigger" aria-label={label} title={label} aria-expanded={open} aria-controls={id} onClick={() => {
      if (open) close(); else { onOpen?.(); setOpen(true) }
    }}><Filter size={18} aria-hidden="true" />{count > 0 && <span aria-label={`${count} active filter categories`}>{count}</span>}</button>
    {open && <section ref={panel} id={id} popover="manual" className="ui-filter-panel" aria-label={label}>
      <header>
        <h3>Filter</h3>
        <PopupCloseButton label="Close filter" onClick={close} />
      </header>
      <div ref={fields} className="ui-filter-fields" onScroll={updateScroll} style={{ '--filter-columns': columns }}>{inlineFields(children)}</div>
      {note && <p className="ui-filter-note">{note}</p>}
      <footer>
        {(scroll.left || scroll.right) && <nav className="ui-filter-navigation" aria-label="More filters"><button type="button" className="ui-button" aria-label="Previous filters" title="Previous filters" disabled={!scroll.left} onClick={() => fields.current.scrollBy({ left: -fields.current.clientWidth, behavior: 'smooth' })}><ChevronLeft size={16} aria-hidden="true" /></button><button type="button" className="ui-button" aria-label="Next filters" title="Next filters" disabled={!scroll.right} onClick={() => fields.current.scrollBy({ left: fields.current.clientWidth, behavior: 'smooth' })}><ChevronRight size={16} aria-hidden="true" /></button></nav>}
        <button type="button" className="filter-action-box" onClick={onClear}>Clear</button><button type="button" className="filter-action-box filter-action-box--primary" disabled={applyDisabled} onClick={onApply}>Apply</button>
      </footer>
    </section>}
  </div>
}
