import { PopupCloseButton } from '../../../components/common/PopupCloseButton.jsx'
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import './LeaveMissionConfirmation.css';

export function LeaveMissionConfirmation({ missionName, busy, error, onBack, onConfirm }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); if (trigger?.isConnected) trigger.focus(); };
  }, []);
  return createPortal(<dialog ref={dialogRef} className="roadmap-team-dialog roadmap-leave-confirmation" aria-labelledby={titleId} onCancel={event => { event.preventDefault(); if (!busy) onBack(); }}>
    <PopupCloseButton label="Close leave confirmation" autoFocus disabled={busy} onClick={onBack} />
    <h2 id={titleId}>Leave this mission?</h2>
    <p>Are you sure you want to leave <strong>{missionName}</strong>? It will be marked as Left and you will no longer be able to work on it.</p>
    {error && <p className="roadmap-team-error" role="alert">{error}</p>}
    <div className="roadmap-leave-confirmation-actions">

      <button type="button" className="roadmap-team-button roadmap-team-button--primary" disabled={busy} onClick={onConfirm}>{busy ? 'Leaving…' : 'Yes, leave'}</button>
    </div>
  </dialog>, document.body);
}
