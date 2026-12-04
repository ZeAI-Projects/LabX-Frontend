import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { PersonProfileContext } from './personProfileContext.js'
import { PopupCloseButton } from './PopupCloseButton.jsx'
import './PersonProfile.css'

const PublicProfile = lazy(() => import('../../features/profile/pages/ProfilePage.jsx').then(module => ({ default: module.PublicProfileContent })))

function ProfileDialog({ person, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.showModal()
    return () => {
      dialog.close()
      document.body.style.overflow = overflow
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  return createPortal(<dialog ref={ref} className="person-profile-dialog" aria-label={`${person.full_name}'s profile`} onCancel={event => { event.preventDefault(); onClose() }}>
    <header className="person-profile-dialog__header"><span>Founder profile</span><PopupCloseButton autoFocus label="Close profile" onClick={onClose} /></header>
    <Suspense fallback={<p role="status">Loading profile…</p>}><PublicProfile userId={person.id} person={person} embedded /></Suspense>
  </dialog>, document.body)
}

export function PersonProfileProvider({ children }) {
  const [person, setPerson] = useState(null)
  return <PersonProfileContext.Provider value={setPerson}>
    {children}
    {person && <ProfileDialog key={person.id} person={person} onClose={() => setPerson(null)} />}
  </PersonProfileContext.Provider>
}
