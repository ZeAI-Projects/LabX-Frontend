import { BackControl } from '../../../components/common/BackControl.jsx';
import { PopupCloseButton } from '../../../components/common/PopupCloseButton.jsx'
import { MissionPoints } from './MissionPoints.jsx';
import { useEffect, useId, useRef, useState } from 'react';
import { MissionEmailInvite } from './MissionEmailInvite.jsx';
import { Mail, Send, Sparkles } from 'lucide-react';
import './MissionReferenceDialog.css';
import { useDelayedTooltip } from '../../../components/common/useDelayedTooltip.js';

function MissionIconAction({ label, children, className, disabled, hidden, onClick, expanded, to }) {
  const tooltipId = useId();
  const [requested, setVisible] = useState(false);
  const visible = useDelayedTooltip(requested);
  const keyboardFocus = useRef(false);
  useEffect(() => {
    const keyboard = event => { if (event.key === 'Tab') keyboardFocus.current = true; };
    const pointer = () => { keyboardFocus.current = false; };
    document.addEventListener('keydown', keyboard, true);
    document.addEventListener('pointerdown', pointer, true);
    return () => { document.removeEventListener('keydown', keyboard, true); document.removeEventListener('pointerdown', pointer, true); };
  }, []);
  const attributes = {
    className,
    'aria-label': label,
    'aria-expanded': expanded,
    'aria-describedby': visible ? tooltipId : undefined,
    onFocus: () => !disabled && keyboardFocus.current && setVisible(true),
    onBlur: () => setVisible(false),
    onKeyDown: event => { if (event.key === 'Escape' && visible) { event.preventDefault(); event.stopPropagation(); setVisible(false); } },
    onClick: event => { if (disabled) { event.preventDefault(); return; } setVisible(false); onClick?.(); },
  };
  return <span className="mission-icon-action" hidden={hidden}
    onMouseEnter={() => !disabled && setVisible(true)} onMouseLeave={() => setVisible(false)}>
    {to ? <BackControl {...attributes} label={label} to={to} aria-disabled={disabled || undefined} />
      : <button {...attributes} type="button" disabled={disabled}>{children}</button>}
    {visible && <span id={tooltipId} className="mission-action-tooltip" role="tooltip">{label}</span>}
  </span>;
}

export function MissionDialogHeader({ project, userId, mission, allocation, titleId, completed, submitted, requestStatus, canPublish, publishing, onPublish, onClose, saving, memberNavigation = false, closeLabel = 'Close mission' }) {
  const [inviting, setInviting] = useState(false);
  const requestLabel = requestStatus && (({ pending: 'PENDING', accepted: 'ACCEPTED', approved: 'ACCEPTED', resolved: 'ACCEPTED', declined: 'DECLINED' })[requestStatus] || requestStatus.toUpperCase());
  return <header className="rm-dialog-head mission-reference-head">
    <div className="mission-dialog-navigation">
      {memberNavigation && <MissionIconAction label="Back to Joined as Member" to="/roadmap?view=joined" disabled={saving} />}
      <PopupCloseButton label={memberNavigation ? 'Exit to roadmap' : closeLabel} onClick={onClose} disabled={saving} />
    </div>
    <div className="mission-pills">
      <span className="mission-pill-core">CORE MISSION</span>
      <MissionPoints mission={mission} project={project} allocation={allocation} showMissionTotal />
      <span className={`mission-pill-state${requestLabel ? requestLabel === 'ACCEPTED' ? ' is-complete' : '' : completed ? ' is-complete' : ''}`}><Sparkles size={13} />{requestLabel || (completed ? 'COMPLETED' : submitted ? 'IN REVIEW' : 'AVAILABLE')}</span>
    </div>
    <div className="mission-dialog-title-row">
      <h2 id={titleId}>{mission.name}</h2>
      <div className="mission-dialog-actions">
        {canPublish && !completed && <MissionIconAction className="mission-publish-pill" label="Publish Opportunities" hidden={publishing} disabled={saving} onClick={() => { setInviting(false); onPublish(); }}><Send size={15} aria-hidden="true" /></MissionIconAction>}
        {canPublish && !completed && project && <MissionIconAction className="mission-publish-pill" label="Invite Member" disabled={saving} expanded={inviting} onClick={() => setInviting(!inviting)}><Mail size={15} aria-hidden="true" /></MissionIconAction>}
      </div>
    </div>
    {inviting && canPublish && !completed && <MissionEmailInvite project={project} mission={mission} userId={userId} onCancel={() => setInviting(false)} />}
  </header>;
}
