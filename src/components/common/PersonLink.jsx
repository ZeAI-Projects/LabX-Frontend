import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/use_auth.js'

export function PersonLink({ userId, name, children, className = '', ...props }) {
  const { user } = useAuth()
  const location = useLocation()
  const id = userId || `person-${String(name || 'member').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return <Link {...props} className={`person-link ${className}`.trim()} to={id === user?.id ? '/profile' : `/profile/${encodeURIComponent(id)}`}
    state={{ person: { id, full_name: name }, returnTo: location.pathname + location.search }}
    onClick={event => {
      event.stopPropagation()
    }}>{children || name}</Link>
}
