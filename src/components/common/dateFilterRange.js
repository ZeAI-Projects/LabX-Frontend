export function localDateValue(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function dateFilterRange(start = '', end = '') {
  const today = localDateValue()
  const error = start > today || end > today
    ? 'Dates cannot be in the future.'
    : start && end && start > end ? 'End date must be on or after start date.' : ''
  return { today, startMax: end && end < today ? end : today, endMin: start || undefined, error }
}
