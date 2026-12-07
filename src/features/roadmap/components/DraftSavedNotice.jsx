import { useEffect, useRef } from 'react'
import { CheckCircle2 } from 'lucide-react'
import './DraftSavedNotice.css'

export function DraftSavedNotice({ savedAt }) {
  const ref = useRef(null)
  useEffect(() => {
    if (!savedAt) return
    const toast = ref.current
    const dialog = toast.closest('dialog')
    const position = () => {
      const bounds = dialog?.getBoundingClientRect()
      toast.style.top = `${Math.max(12, (bounds?.top || 0) + 16)}px`
      toast.style.left = `${bounds ? bounds.left + bounds.width / 2 : window.innerWidth / 2}px`
    }
    position()
    toast.showPopover()
    const observer = new ResizeObserver(position)
    if (dialog) observer.observe(dialog)
    window.addEventListener('resize', position)
    const timer = setTimeout(() => toast.hidePopover(), 3200)
    return () => { clearTimeout(timer); observer.disconnect(); window.removeEventListener('resize', position); toast.hidePopover() }
  }, [savedAt])
  return <div ref={ref} popover="manual" role="status" className="mission-draft-toast"><CheckCircle2 size={18} aria-hidden="true" />Draft saved</div>
}
