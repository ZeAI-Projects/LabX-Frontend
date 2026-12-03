import { PopupCloseButton } from '../../../components/common/PopupCloseButton.jsx';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { MissionOpportunityEditor } from './MissionOpportunityEditor.jsx';
import { useCollaborationAction } from './collaboration_ui.js';
import { missionIsComplete } from '../services/mission_brief.js';

export function MissionOpportunityPanel({ project, mission, roadmap, userId, onBack, onChange }) {
  const action = useCollaborationAction();
  const id = useId();
  const dialogRef = useRef(null);
  const titleRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    titleRef.current?.focus({ preventScroll: true });
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  const close = () => {
    if (action.busy) return;
    onBack();
    requestAnimationFrame(() => document.querySelector('dialog[open] .mission-publish-pill[aria-label="Publish Opportunities"]')?.focus());
  };
  return createPortal(<dialog ref={dialogRef} className="roadmap-team-dialog mission-email-invite mission-publish-dialog" aria-labelledby={`${id}-title`} onCancel={event => { event.preventDefault(); close(); }}>
    <header className="roadmap-team-heading">
      <h2 ref={titleRef} tabIndex={-1} id={`${id}-title`}>Publish Opportunities</h2>
      <PopupCloseButton label="Close publish opportunities" onClick={close} disabled={action.busy} />
    </header>
    <MissionOpportunityEditor key={mission.id} action={action} project={project} mission={mission} userId={userId} onChange={onChange} readOnly={missionIsComplete(mission, roadmap, project)} dialogLayout onCancel={close} />
  </dialog>, document.body);
}
