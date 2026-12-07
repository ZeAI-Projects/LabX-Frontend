import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Trash2 } from 'lucide-react'
import './ConfirmationDialog.css'

export function ConfirmationDialog({ title, children, confirmLabel = 'Delete', busy, onCancel, onConfirm }) {
  const ref = useRef(null)
  const id = useId()
  useEffect(() => {
    const trigger = document.activeElement
    const dialog = ref.current
    dialog.showModal()
    return () => { dialog.close(); if (trigger?.isConnected) trigger.focus({ preventScroll: true }) }
  }, [])
  return createPortal(<dialog ref={ref} className="ui-confirm-dialog" aria-labelledby={id} onCancel={event => { event.preventDefault(); if (!busy) onCancel() }}>
    <span className="ui-confirm-dialog__icon"><Trash2 size={22} aria-hidden="true" /></span>
    <h2 id={id}>{title}</h2><p>{children}</p>
    <div className="ui-confirm-dialog__actions"><button type="button" autoFocus disabled={busy} onClick={onCancel}>Cancel</button><button type="button" className="is-danger" disabled={busy} onClick={onConfirm}>{confirmLabel}</button></div>
  </dialog>, document.body)
}
