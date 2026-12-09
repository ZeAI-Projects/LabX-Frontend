import { Bell } from 'lucide-react'
import { useEffect, useReducer } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { mockPointsStore, POINTS_CHANGE_EVENT } from '../../features/achievements/services/mock_points.js'
import { getSideQuestCoinTotal, SIDE_QUEST_CHANGE_EVENT } from '../../features/dashboard/services/daily_side_quests.js'
import { FloatingXp } from './FloatingXp.jsx'
import { useNotifications } from '../../features/notifications/hooks/use_notifications.js'
import { notificationPopupLocation } from '../../features/notifications/services/notification_navigation.js'

export function Header({ user, title }) {
  const location = useLocation()
  const navigate = useNavigate()
  const notificationsOpen = new URLSearchParams(location.search).get('notifications') === '1'
  const { unreadCount } = useNotifications()
  const [, refresh] = useReducer(value => value + 1, 0)
  useEffect(() => {
    const events = ['storage', 'focus', SIDE_QUEST_CHANGE_EVENT, POINTS_CHANGE_EVENT]
    for (const event of events) window.addEventListener(event, refresh)
    return () => { for (const event of events) window.removeEventListener(event, refresh) }
  }, [])
  const total = mockPointsStore.read(user).balance + getSideQuestCoinTotal(user)

  return (
    <div className="labx-header">
      <div className="labx-navbar-title">
        <h1 className="labx-page-title">{title}</h1>
      </div>
      <div className="labx-navbar-actions">
        <FloatingXp points={total} />
        <button type="button" className="labx-notification-btn" aria-label="Notifications" aria-haspopup="dialog" aria-expanded={notificationsOpen} aria-controls="notifications-popup" onClick={() => navigate(notificationPopupLocation(location, true), { replace: true, preventScrollReset: true })} title={unreadCount ? `${unreadCount} unread notifications` : 'Notifications — all caught up'}>
          <Bell size={18} aria-hidden="true" />
          {unreadCount > 0 && <span className="labx-notification-count" aria-hidden="true">{unreadCount > 99 ? '99+' : unreadCount}</span>}
        </button>
      </div>
    </div>
  )
}
