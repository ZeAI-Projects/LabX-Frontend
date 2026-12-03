export function notificationPopupLocation(location, open) {
  const params = new URLSearchParams(location.search)
  if (open) params.set('notifications', '1')
  else params.delete('notifications')
  const search = params.toString()
  return { pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash }
}
