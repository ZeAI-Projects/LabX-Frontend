import { useEffect, useState } from 'react'

export const TOOLTIP_DELAY = 1000

// Cancel pending and visible hints as soon as the user scrolls or clicks.
export function useDelayedTooltip(requested) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!requested) return
    const timer = window.setTimeout(() => setVisible(true), TOOLTIP_DELAY)
    const dismiss = event => {
      if (event.type === 'keydown' && event.key !== 'Escape') return
      if (event.target instanceof Element && event.target.closest('[role="tooltip"]')) return
      window.clearTimeout(timer)
      setVisible(false)
    }
    window.addEventListener('scroll', dismiss, true)
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', dismiss)
    return () => {
      window.clearTimeout(timer)
      setVisible(false)
      window.removeEventListener('scroll', dismiss, true)
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', dismiss)
    }
  }, [requested])
  return requested && visible
}
