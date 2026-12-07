import { PopupCloseButton } from '../../../components/common/PopupCloseButton.jsx'
import { cloneElement, useEffect, useId, useRef, useState } from 'react'
import { Info } from 'lucide-react'
import { useDelayedTooltip } from '../../../components/common/useDelayedTooltip.js'

export function ProfileDialog({ title, onClose, children, wide = false, eyebrow = 'Your LabX profile', showClose = true }) {
  const dialogRef = useRef(null)
  const headingRef = useRef(null)
  useEffect(() => {
    const dialog = dialogRef.current
    const opener = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.showModal()
    headingRef.current?.focus()
    return () => {
      dialog.close()
      document.body.style.overflow = previousOverflow
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  function trapFocus(event) {
    if (event.key !== 'Tab') return
    const controls = [...dialogRef.current.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]')]
      .filter((node) => node.getClientRects().length > 0)
    const first = controls[0]
    const last = controls.at(-1)
    if (event.shiftKey && (document.activeElement === first || document.activeElement === headingRef.current)) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }
  return <dialog ref={dialogRef} className={`pf-dialog${wide ? ' pf-dialog--wide' : ''}`} aria-labelledby="pf-dialog-title" onKeyDown={trapFocus} onCancel={event => { event.preventDefault(); event.stopPropagation() }}>
    <header className="pf-dialog-heading">
      <div><span className="pf-eyebrow">{eyebrow}</span><h2 id="pf-dialog-title" ref={headingRef} tabIndex={-1}>{title}</h2></div>
      {showClose && <PopupCloseButton label={`Close ${title.toLowerCase()}`} onClick={onClose} />}
    </header>
    {children}
  </dialog>
}

export function ProfileInfoButton({ label, children, showOnHover = false }) {
  const [requested, setOpen] = useState(false)
  const open = useDelayedTooltip(requested)
  const rootRef = useRef(null)
  const tooltipId = useId()
  useEffect(() => {
    if (!open) return undefined
    function handlePointerDown(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])
  return <span className="pf-info-control" ref={rootRef} onPointerEnter={showOnHover ? () => setOpen(true) : undefined} onPointerLeave={showOnHover ? () => setOpen(false) : undefined}>
    <button className="pf-info-button" type="button" aria-label={`More information about ${label}`} aria-expanded={open} aria-describedby={open ? tooltipId : undefined} onKeyDown={(event) => {
      if (event.key === 'Escape' && open) {
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
      }
    }} onFocus={showOnHover ? () => setOpen(true) : undefined} onBlur={showOnHover ? () => setOpen(false) : undefined} onClick={() => setOpen((value) => showOnHover || !value)}><Info size={14} aria-hidden="true" /></button>
    {open && <span className="pf-info-tooltip" id={tooltipId} role="tooltip">{children}</span>}
  </span>
}

export function ProfileField({ label, required = false, children, hint, info, infoOnHover = false, error }) {
  const errorId = useId()
  return <div className="pf-field">
    <span className="pf-field__heading"><span>{label}{required && <span className="pf-required" aria-hidden="true">*</span>}</span>{info && <ProfileInfoButton label={label} showOnHover={infoOnHover}>{info}</ProfileInfoButton>}</span>
    {error ? cloneElement(children, { 'aria-invalid': true, 'aria-describedby': [children.props['aria-describedby'], errorId].filter(Boolean).join(' ') }) : children}
    {error && <p id={errorId} className="pf-field-error" role="alert">{error}</p>}
    {hint && <small>{hint}</small>}
  </div>
}

export function ProfileAvatar({ profile, small = false }) {
  const initials = (profile.full_name || 'LabX').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  return <span className={`pf-avatar${small ? ' pf-avatar--small' : ''}`}>{profile.avatar?.dataUrl ? <img src={profile.avatar.dataUrl} alt={`${profile.full_name}'s profile`} /> : <span aria-hidden="true">{initials}</span>}</span>
}
