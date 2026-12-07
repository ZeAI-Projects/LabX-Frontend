import { PopupCloseButton } from '../../../components/common/PopupCloseButton.jsx'
import { PercentageAllocated } from './PercentageAllocated.jsx';
import { createPortal } from 'react-dom';
import { OPPORTUNITY_ROLES, validPoolPercentage } from '../services/opportunity_rewards.js';
import { useEffect, useRef, useId, useState } from 'react';
import { collaborationStore } from '../services/roadmap_collaboration.js';
import { Check } from 'lucide-react';
import { mockAuth } from '../../authentication/services/mock_auth.js';

export function MissionEmailInvite({ project, mission, userId, onCancel }) {
  const id = useId();
  const dialogRef = useRef(null);
  const titleRef = useRef(null);
  const emailRef = useRef(null);
  const roleRef = useRef(null);
  const [role, setRole] = useState('');
  const [percentage, setPercentage] = useState('');
  const allocationRef = useRef(null);
  let available = 100;
  try { available = collaborationStore.getRemainingPool(project.id, mission.id, userId); } catch { /* Sending reports session errors. */ }
  const remaining = Number((available - (validPoolPercentage(Number(percentage)) ? Number(percentage) : 0)).toFixed(2));
  const [email, setEmail] = useState('');
  const [suggesting, setSuggesting] = useState(false);
  const [activeEmail, setActiveEmail] = useState(-1);
  let suggestions = [];
  try { suggestions = role ? mockAuth.listRegisteredFounderEmails(email, userId, role) : []; } catch { /* Submission reports a changed session. */ }
  const showSuggestions = suggesting && suggestions.length > 0;
  const chooseEmail = value => { setEmail(value); setSuggesting(false); setActiveEmail(-1); setFields(current => ({ ...current, email: '' })); setError(''); };
  const [sent, setSent] = useState(false);
  const [fields, setFields] = useState({});
  const [error, setError] = useState('');
  useEffect(() => {
    const dialog = dialogRef.current;
    const trigger = document.activeElement;
    dialog.showModal();
    titleRef.current?.focus({ preventScroll: true });
    return () => { dialog.close(); if (trigger?.isConnected) trigger.focus({ preventScroll: true }); };
  }, []);
  function submit(event) {
    event.preventDefault();
    if (sent) return;
    setError('');
    const address = email.trim().toLowerCase();
    const next = {};
    if (!address) next.email = 'Enter the member\'s email address.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || address.length > 254) next.email = 'Enter a valid email address.';
    if (!OPPORTUNITY_ROLES.includes(role)) next.role = 'Choose a role for this mission.';
    if (!percentage.trim() || !validPoolPercentage(Number(percentage))) next.percentage = 'Enter a percentage from 0 to 100.';
    setFields(next);
    if (Object.keys(next).length) { (next.role ? roleRef : next.percentage ? allocationRef : emailRef).current?.focus(); return; }
    try {
      if (project.visualDemo) collaborationStore.registerDemoProject(project.id, userId);
      collaborationStore.inviteMissionByEmail(project.id, address, {
        missionId: mission.id, missionRole: role, poolAllocationPercentage: Number(percentage),
        message: `Join ${mission.name} as ${role} with an allocation from the contributor pool.`,
      }, userId);
      setSent(true);
    } catch (err) { setError(err.message || 'Unable to send the invitation. Please try again.'); }
  }
  const change = (key, setter) => event => { setter(event.target.value); setFields(current => ({ ...current, [key]: '' })); setError(''); };
  return createPortal(<dialog ref={dialogRef} className="roadmap-team-dialog mission-email-invite" aria-labelledby={id + '-title'} onCancel={event => { event.preventDefault(); onCancel(); }}>
    <header className="roadmap-team-heading">
      <h2 ref={titleRef} tabIndex={-1} id={id + '-title'}>Invite Member</h2>
      <PopupCloseButton label="Close invitation form" onClick={onCancel} />
    </header>
    <p>Invite a member to <strong>{mission.name}</strong>. They will receive an in-app notification and can respond in Invitations.</p>
    {sent ? <div className="mission-invite-success" role="status"><Check size={22} aria-hidden="true" /><h3>Invitation sent</h3><p>{email.trim()} has been invited as {role} with an allocation from the contributor pool.</p></div> : <form onSubmit={submit} noValidate>
      <label htmlFor={id + '-role'}>Role</label>
      <select ref={roleRef} id={id + '-role'} value={role} aria-invalid={Boolean(fields.role)} aria-describedby={fields.role ? id + '-role-error' : undefined} onChange={event => { change('role', setRole)(event); setEmail(''); setActiveEmail(-1); setSuggesting(false); }}><option value="">Select a role</option>{OPPORTUNITY_ROLES.map(item => <option key={item}>{item}</option>)}</select>
      {fields.role && <p className="mission-invite-error" id={id + '-role-error'} role="alert">{fields.role}</p>}
      <div className="mission-allocation-label"><label htmlFor={id + '-percentage'}>Allocation(%)</label><PercentageAllocated iconOnly missionPoints={mission.labxPoints ?? 100} percentage={percentage.trim() && validPoolPercentage(Number(percentage)) ? Number(percentage) : undefined} /></div>
      <input ref={allocationRef} id={id + '-percentage'} type="number" min="0" max="100" step="0.01" required value={percentage} onChange={change('percentage', setPercentage)} aria-invalid={Boolean(fields.percentage)} />
      <p className="mission-pool-summary" aria-live="polite">{remaining}% remaining</p>
      {fields.percentage && <p className="mission-invite-error" role="alert">{fields.percentage}</p>}
      <label htmlFor={id + '-email'}>Member email</label>
      <div className="mission-email-combobox">
      <input ref={emailRef} id={id + '-email'} type="email" role="combobox" aria-autocomplete="list" aria-expanded={showSuggestions} aria-controls={id + '-emails'} aria-activedescendant={showSuggestions && activeEmail >= 0 ? `${id}-email-${activeEmail}` : undefined} autoComplete="off" maxLength={254} disabled={!role} value={email} placeholder={role ? 'Search ' + role.toLowerCase() + ' emails' : 'Choose a role first'} aria-invalid={Boolean(fields.email)} aria-describedby={fields.email ? id + '-email-error' : undefined} onFocus={() => setSuggesting(true)} onBlur={() => setSuggesting(false)} onChange={event => { change('email', setEmail)(event); setSuggesting(true); setActiveEmail(-1); }} onKeyDown={event => {
        if (event.key === 'Escape' && suggesting) { event.preventDefault(); event.stopPropagation(); setSuggesting(false); }
        if (!suggestions.length) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setSuggesting(true); setActiveEmail(current => current < 0 ? event.key === 'ArrowDown' ? 0 : suggestions.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length); }
        if (event.key === 'Enter' && showSuggestions && activeEmail >= 0) { event.preventDefault(); chooseEmail(suggestions[activeEmail]); }
      }} />
      {showSuggestions && <ul id={id + '-emails'} role="listbox" aria-label="Email suggestions">{suggestions.map((address, index) => <li id={`${id}-email-${index}`} key={address} role="option" aria-selected={index === activeEmail} onMouseDown={event => event.preventDefault()} onClick={() => chooseEmail(address)}>{address}</li>)}</ul>}
      </div>
      {role && email.trim() && !suggestions.length && <p className="mission-invite-search-note">No matching members with public {role.toLowerCase()} skills. You can enter a registered member's email directly.</p>}
      {fields.email && <p className="mission-invite-error" id={id + '-email-error'} role="alert">{fields.email}</p>}
      {error && <p className="mission-invite-error" role="alert">{error}</p>}
      <div><button className="rm-button" type="submit">Send invitation</button><button className="rm-button" type="button" onClick={onCancel}>Cancel</button></div>
    </form>}
  </dialog>, document.body);
}
