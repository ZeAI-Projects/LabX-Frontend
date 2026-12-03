// A top-layer menu overlays the content below its field without resizing the filter.
export function showFloatingOptions(element) {
  if (!element) return
  const trigger = element.parentElement.querySelector('button[aria-expanded]')
  if (!trigger) return
  element.showPopover()
  const position = () => {
    const anchor = trigger.getBoundingClientRect()
    const viewport = window.visualViewport
    const leftEdge = viewport?.offsetLeft || 0
    const topEdge = viewport?.offsetTop || 0
    const viewportWidth = viewport?.width || innerWidth
    const viewportHeight = viewport?.height || innerHeight
    const width = Math.min(anchor.width, viewportWidth - 24)
    const top = anchor.bottom + 4
    Object.assign(element.style, {
      minWidth: '0', position: 'fixed', inset: 'auto', margin: '0', width: width + 'px', maxWidth: width + 'px',
      maxHeight: Math.max(0, Math.min(240, topEdge + viewportHeight - top - 12)) + 'px',
      left: Math.max(leftEdge + 12, Math.min(anchor.left, leftEdge + viewportWidth - width - 12)) + 'px',
      top: top + 'px',
    })
  }
  position()
  const onScroll = event => { if (!element.contains(event.target)) position() }
  window.addEventListener('resize', position)
  window.addEventListener('scroll', onScroll, true)
  window.visualViewport?.addEventListener('resize', position)
  return () => {
    window.removeEventListener('resize', position)
    window.removeEventListener('scroll', onScroll, true)
    window.visualViewport?.removeEventListener('resize', position)
  }
}
