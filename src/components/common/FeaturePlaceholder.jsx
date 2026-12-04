import { BackControl } from './BackControl.jsx'
import { Bell, Bot, Sparkles, Trophy, UserRound, Users } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/use_auth.js'
import { getRoleLabel } from '../../utils/roles.js'
import './FeaturePlaceholder.css'

const destinations = {
  '/leaderboard': { icon: Trophy, label: 'Leaderboard', description: 'Discover the founders making progress across LabX.' },
  '/guild': { icon: Bot, label: 'Guilds', description: 'Connect with the community working in your domain.' },
  '/social': { icon: Users, label: 'Social', description: 'Share what you are building and learn from other members.' },
  '/profile': { icon: UserRound, label: 'Profile', description: 'Your full profile and founder passport will be available here.' },
  '/notifications': { icon: Bell, label: 'Notifications', description: 'Your activity updates and event reminders will appear here.' },
}

export function FeaturePlaceholder() {
  const { pathname } = useLocation()
  const { user } = useAuth()
  const destination = destinations[pathname.replace(/\/+$/, '')] || destinations['/profile']
  const Icon = destination.icon
  if (['Guilds', 'Social'].includes(destination.label)) return <div className="feature-coming-soon">
    <section className="feature-coming-soon__box" aria-label={`${destination.label} coming soon`}>
      <div className="feature-placeholder__icon"><Icon size={32} aria-hidden="true" /></div>
      <span className="feature-placeholder__status">Under development</span>
      <h2>Coming soon</h2>
      <p>We’re working on {destination.label}. Check back for updates.</p>
    </section>
  </div>

  return (
    <section className="feature-placeholder glass-card" aria-label={`${destination.label} preview`}>
      <BackControl label="Back to Dashboard" to="/dashboard" />
      <div className="feature-placeholder__icon"><Icon size={34} /></div>
      <span className="feature-placeholder__status"><Sparkles size={14} />Coming soon</span>
      <h2>{destination.label}</h2>
      <p>{destination.label === 'Profile' && user.role !== 'founder' ? 'Your full profile will be available here.' : destination.description}</p>
      {destination.label === 'Profile' && (
        <dl>
          <div><dt>Full name</dt><dd>{user.full_name}</dd></div>
          <div><dt>Username</dt><dd>@{user.username || user.email.split('@')[0]}</dd></div>
          <div><dt>Email</dt><dd>{user.email}</dd></div>
          <div><dt>Role</dt><dd>{getRoleLabel(user.role)}</dd></div>
        </dl>
      )}

    </section>
  )
}
