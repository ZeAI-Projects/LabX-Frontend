import { useEffect } from 'react'

export function InteractionFeedback() {
  useEffect(() => {
    const root = document.documentElement
    root.dataset.inputMethod = 'pointer'
    const pointer = () => { root.dataset.inputMethod = 'pointer' }
    const keyboard = event => {
      if (['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) root.dataset.inputMethod = 'keyboard'
    }
    document.addEventListener('pointerdown', pointer, true)
    document.addEventListener('keydown', keyboard, true)
    return () => {
      document.removeEventListener('pointerdown', pointer, true)
      document.removeEventListener('keydown', keyboard, true)
      delete root.dataset.inputMethod
    }
  }, [])
  return null
}
