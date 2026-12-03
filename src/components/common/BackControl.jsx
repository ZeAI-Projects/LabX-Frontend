import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import './BackControl.css'

export function BackControl({ label, to, ...props }) {
  const attributes = { ...props, className: 'ui-back-control', 'aria-label': label, title: label }
  const arrow = <ArrowLeft size={24} strokeWidth={3} aria-hidden="true" />
  return to
    ? <Link {...attributes} to={to}>{arrow}</Link>
    : <button {...attributes} type="button">{arrow}</button>
}
