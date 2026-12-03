import { useId, useRef, useState } from 'react';
import { readMissionBrief, saveMissionBrief } from '../services/mission_brief.js';
import './MissionOpportunityEditor.css';

const fields = [['objective', 'Mission objective'], ['deploymentInstructions', 'Deployment instructions'], ['expectedDeliverable', 'Expected deliverables']];

export function MissionBrief({ project, mission, ownerId, userId, editable = false }) {
  const id = useId();
  const [brief, setBrief] = useState(() => readMissionBrief(project, ownerId || userId, mission));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(brief);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const inputs = useRef({});
  function save(event) {
    event.preventDefault();
    const nextErrors = {};
    for (const [key, label] of fields) {
      if (!draft[key].trim()) nextErrors[key] = `Enter ${label.toLowerCase()}.`;
      else if (draft[key].trim().length > 2000) nextErrors[key] = 'Use up to 2,000 characters.';
    }
    setFieldErrors(nextErrors);
    setError('');
    const firstInvalid = fields.find(([key]) => nextErrors[key]);
    if (firstInvalid) { inputs.current[firstInvalid[0]]?.focus(); return; }
    try { setBrief(saveMissionBrief(project, mission.id, userId, draft)); setEditing(false); setError(''); }
    catch (err) { setError(err.message); }
  }
  return <section className="mission-brief-details" aria-label="Mission details">
    {editing && editable ? <form onSubmit={save} noValidate>
      {fields.map(([key, label]) => <div className="mission-opportunity-field" key={key}><label htmlFor={`${id}-${key}`}>{label}</label><textarea ref={node => { inputs.current[key] = node; }} id={`${id}-${key}`} required maxLength={2000} rows={3} value={draft[key]} aria-invalid={Boolean(fieldErrors[key])} aria-describedby={fieldErrors[key] ? `${id}-${key}-error` : undefined} onChange={event => { setDraft(current => ({ ...current, [key]: event.target.value })); setFieldErrors(current => ({ ...current, [key]: '' })); setError(''); }} />{fieldErrors[key] && <div id={`${id}-${key}-error`} role="alert" className="mission-opportunity-error">{fieldErrors[key]}</div>}</div>)}
      {error && <div role="alert" className="mission-opportunity-error">{error}</div>}
      <div className="mission-opportunity-actions"><button type="button" className="roadmap-team-button" onClick={() => setEditing(false)}>Cancel</button><button type="submit" className="roadmap-team-button roadmap-team-button--primary">Save mission details</button></div>
    </form> : <><div className="rmj-mission-deliverables">{fields.map(([key, label]) => <section key={key}><h3>{label}</h3><p>{brief[key]}</p></section>)}</div>{editable && <button className="mission-edit-brief" type="button" onClick={() => { setDraft(brief); setFieldErrors({}); setError(''); setEditing(true); }}>Edit mission details</button>}</>}
  </section>;
}
