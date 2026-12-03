import { useState } from 'react'
export function EnterSearchInput({ value = '', onChange, onKeyDown, ...props }) {
  const [draft, setDraft] = useState(value)
  const [previous, setPrevious] = useState(value)
  if (previous !== value) { setPrevious(value); setDraft(value) }
  return <input {...props} value={draft} enterKeyHint="search" onChange={event => setDraft(event.target.value)} onKeyDown={event => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); onChange?.(event) }
    else onKeyDown?.(event)
  }} />
}
