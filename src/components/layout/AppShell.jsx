import { lazy, Suspense, useLayoutEffect, useRef } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { joinRoadmapSearch } from '../../features/roadmap/services/join_roadmap_navigation.js'
import { useAuth } from '../../hooks/use_auth.js'
import { Sidebar } from './Sidebar.jsx'
import { Navbar } from './Navbar.jsx'
import { Footer } from './Footer.jsx'
import { MobileNavigation } from './MobileNavigation.jsx'
import { ProgressCelebration } from '../common/ProgressCelebration.jsx'
import { useProjects } from '../../features/projects/hooks/use_projects.js'
import './FounderWorlds.css'
import './labxshell.css'

const NotificationsPopup = lazy(() => import('../../features/notifications/pages/NotificationsPage.jsx').then(module => ({ default: module.NotificationsPopup })))

const pageTitles = {
  dashboard: 'Dashboard',
  chats: 'Chats',
  roadmap: 'Roadmap',
  leaderboard: 'LabX Leaderboard',
  guild: 'Guilds',
  social: 'Social',
  events: 'Events & Opportunities',
  achievements: 'Achievements',
  profile: 'Profile',
  notifications: 'Notifications',
}

export function AppShell({ children }) {
  const { user, logout } = useAuth()
  const { projects } = useProjects()
  const { pathname, search } = useLocation()
  const pageRef = useRef(null)
  useLayoutEffect(() => {
    pageRef.current?.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [pathname])
  const navigate = useNavigate()
  const section = pathname.split('/')[1] || 'dashboard'
  const projectId = pathname.match(/^\/roadmap\/([^/]+)\/?$/)?.[1]
  const project = projectId && projects.find(entry => entry.id === projectId)
  const title = pathname === '/roadmap/new'
    ? 'New Project'
    : pathname.startsWith('/roadmap/joined/')
      ? 'Joined Roadmap'
      : project?.name || pageTitles[section] || 'LabX'

  function signOut() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className={`app-layout app-shell${['dashboard', 'chats', 'leaderboard', 'events', 'achievements', 'profile', 'notifications'].includes(section) ? ' app-shell--standard-ui' : ''}`}>
      <a className="labx-skip-link" href="#app-page-content">Skip to page content</a>
      <Sidebar user={user} onSignOut={signOut} />
      <MobileNavigation user={user} onSignOut={signOut} />
      <main className={`main-content founder-world founder-world--${section}`} tabIndex={pathname === '/roadmap' ? 0 : undefined}>
        <div className="founder-world__backdrop" aria-hidden="true" />
        <Navbar
          user={user}
          title={title}
          onSignOut={signOut}
        />
        <div ref={pageRef} id="app-page-content" className="app-shell__page" tabIndex={-1}>{children}</div>
        <Footer />
      </main>
      <ProgressCelebration key={user.id}/>
      {user.role === 'founder' && section === 'roadmap' && new URLSearchParams(search).get('join') === '1' && <Navigate to={`/roadmap?${joinRoadmapSearch(search, { view: new URLSearchParams(search).get('joinView') })}`} replace />}
      {new URLSearchParams(search).get('notifications') === '1' && <Suspense fallback={null}><NotificationsPopup key={user.id} /></Suspense>}
    </div>
  )
}
