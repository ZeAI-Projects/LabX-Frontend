import { useEffect, useMemo, useReducer } from 'react'
import { useAuth } from '../../../hooks/use_auth.js'
import { useProjects } from '../../projects/hooks/use_projects.js'
import { getNotificationsSnapshot, subscribeNotifications } from '../services/notification_store.js'

const sourceEvents = ['storage', 'focus', 'labx:roadmap-change', 'labx:achievements-change', 'labx:events-change', 'labx:passport-change', 'labx:profile-change']

export function useNotifications() {
  const { user } = useAuth()
  const { projects } = useProjects()
  const [revision, refresh] = useReducer((value) => value + 1, 0)

  useEffect(() => {
    const unsubscribe = subscribeNotifications(refresh)
    sourceEvents.forEach((event) => window.addEventListener(event, refresh))
    const timer = window.setInterval(refresh, 60000)
    return () => {
      unsubscribe()
      sourceEvents.forEach((event) => window.removeEventListener(event, refresh))
      window.clearInterval(timer)
    }
  }, [])

  const snapshot = useMemo(() => {
    const now = Date.now()
    return { ...getNotificationsSnapshot({ user, projects, now }), now, revision }
  }, [user, projects, revision])

  useEffect(() => {
    const expirations = snapshot.items.filter((item) => item.expiresAt).map((item) => Date.parse(item.expiresAt))
    if (!expirations.length) return undefined
    const delay = Math.max(0, Math.min(...expirations) - Date.now())
    const expiryTimer = window.setTimeout(refresh, Math.min(delay + 1, 2147483647))
    return () => window.clearTimeout(expiryTimer)
  }, [snapshot])

  return snapshot
}
