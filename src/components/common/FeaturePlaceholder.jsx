import { BackControl } from './BackControl.jsx'
import { Bell, Bot, Sparkles, Trophy, UserRound, Users } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/use_auth.js'
import { getRoleLabel } from '../../utils/roles.js'
import { REVIEW_DEMO_ID } from '../../features/authentication/services/review_demo_config.js'
import { REVIEW_DEMO_PROJECTS } from '../../features/authentication/services/review_demo_catalog.js'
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
  const showGuildDemo = destination.label === 'Guilds' && user.id === REVIEW_DEMO_ID

  return (
    <section className="feature-placeholder glass-card" aria-label={`${destination.label} preview`}>
      <BackControl label="Back to Dashboard" to="/dashboard" />
      <div className="feature-placeholder__icon"><Icon size={34} /></div>
      <span className="feature-placeholder__status"><Sparkles size={14} />{showGuildDemo ? 'Demo preview' : 'Coming soon'}</span>
      <h2>{destination.label}</h2>
      <p>{destination.label === 'Profile' && user.role !== 'founder' ? 'Your full profile will be available here.' : destination.description}</p>
      {showGuildDemo && <div className="demo-guild-grid" aria-label="Sample domain guilds">
        {REVIEW_DEMO_PROJECTS.filter(project => project.domainChoice <= 15).map((project, index) => <article key={project.id}>
          <h3>{project.domain} Guild</h3>
          <p>Sample community for sharing research, reviewing prototypes, and planning pilots in {project.domain.toLowerCase()}.</p>
          <span>{24 + index * 7} demo members · {3 + index % 5} sample discussions</span>
        </article>)}
      </div>}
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
