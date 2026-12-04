import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/use_auth.js'
import { useContext } from 'react'
import { PersonProfileContext } from './personProfileContext.js'

export function PersonLink({ userId, name, children, className = '', ...props }) {
  const { user } = useAuth()
  const location = useLocation()
  const openProfile = useContext(PersonProfileContext)
  const id = userId || `person-${String(name || 'member').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return <Link {...props} className={`person-link ${className}`.trim()} to={id === user?.id ? '/profile' : `/profile/${encodeURIComponent(id)}`}
    state={{ person: { id, full_name: name }, returnTo: location.pathname + location.search }}
    onClick={event => {
      event.stopPropagation()
      if (openProfile && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        event.preventDefault()
        openProfile({ id, full_name: name || user?.full_name || 'Founder' })
      }
    }}>{children || name}</Link>
}
