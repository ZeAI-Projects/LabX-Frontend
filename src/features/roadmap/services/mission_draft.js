export function hasMissionDraftContent(payload) {
  const notes = String(payload?.notes || '').trim()
  if (notes.length >= 3 && /[\p{L}\p{N}]/u.test(notes)) return true
  const attachments = Array.isArray(payload?.attachments) ? payload.attachments : []
  if ([payload?.file, ...attachments].some(file => typeof file?.name === 'string' && file.name.trim() && Number(file.size) > 0)) return true
  try {
    const url = new URL(String(payload?.url || '').trim())
    return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password
  } catch { return false }
}

export function requireMissionDraftContent(payload) {
  if (!hasMissionDraftContent(payload)) throw new Error('Add some work notes, a valid evidence link, or an attachment before saving a draft.')
}
