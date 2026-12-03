import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { MissionOpportunityEditor } from './MissionOpportunityEditor.jsx';
import { missionIsComplete } from '../services/mission_brief.js';

export function MissionOpportunityPanel({ project, mission, roadmap, userId, onBack, onChange }) {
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
    onBack();
    requestAnimationFrame(() => document.querySelector('dialog[open] .mission-publish-pill[aria-label="Publish Opportunities"]')?.focus());
  };
  return createPortal(<dialog ref={dialogRef} className="roadmap-team-dialog mission-email-invite mission-publish-dialog" aria-labelledby={`${id}-title`} onCancel={event => { event.preventDefault(); close(); }}>
    <header className="roadmap-team-heading"><h2 ref={titleRef} tabIndex={-1} id={`${id}-title`}>Publish Opportunities</h2></header>
    <MissionOpportunityEditor key={mission.id} project={project} mission={mission} userId={userId} onChange={onChange} readOnly={missionIsComplete(mission, roadmap, project)} dialogLayout onCancel={close} />
  </dialog>, document.body);
}
