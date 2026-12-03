import { X } from 'lucide-react'
import './BackControl.css'

export function PopupCloseButton({ label, ...props }) {
  return (
    <button {...props} type="button" className="ui-popup-close" aria-label={label} title={label}>
      <X size={20} aria-hidden="true" />
    </button>
  )
}
