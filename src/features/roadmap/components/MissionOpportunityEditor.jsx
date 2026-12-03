import { PercentageAllocated } from './PercentageAllocated.jsx';
import { OPPORTUNITY_ROLES, validPoolPercentage } from '../services/opportunity_rewards.js';
import { useId, useState } from 'react';
import { Check, Send } from 'lucide-react';
import { collaborationStore } from '../services/roadmap_collaboration.js';
import { assertMissionEditable, readMissionBrief } from '../services/mission_brief.js';
import { useCollaborationAction } from './collaboration_ui.js';
import './MissionOpportunityEditor.css';

export function MissionOpportunityEditor({ project, mission, userId, onChange, readOnly = false, dialogLayout = false, onCancel }) {
  const id = useId();
  const [initial] = useState(() => {
    try {
      return { opportunity: collaborationStore.listOpportunities(userId).find((item) => item.ownerId === userId && item.projectId === project.id && item.missionId === mission.id), error: '' };
    } catch (error) { return { opportunity: null, error: error.message }; }
  });
  const [role, setRole] = useState('');
  const [percentage, setPercentage] = useState('');
  const [brief] = useState(() => readMissionBrief(project, userId, mission));
  const roleOptions = [...new Set([...OPPORTUNITY_ROLES, ...(initial.opportunity?.roles || [])])];
  const requirements = initial.opportunity?.skills || brief.expectedDeliverable;
  const [offers, setOffers] = useState(() => { try { return collaborationStore.listOpportunities(userId).filter(item => item.ownerId === userId && item.projectId === project.id && item.missionId === mission.id); } catch { return []; } });
  const published = offers.some(item => item.roles.includes(role));
  const action = useCollaborationAction();
  const amount = Number(percentage);
  let available = 100;
  try { available = collaborationStore.getRemainingPool(project.id, mission.id, userId, role); } catch { /* Publishing reports unavailable projects. */ }
  const valid = percentage.trim() !== '' && validPoolPercentage(amount) && amount > 0;
  const remaining = Number((available - (valid ? amount : 0)).toFixed(2));
  const showPublished = dialogLayout && published && valid && offers.find(item => item.roles.includes(role))?.roleAllocationPercentage === amount && !action.busy;

  function publish(event) {
    event.preventDefault();
    if (readOnly) return;
    const nextRoles = role ? [role] : [];
    if (!role) { action.setError('Choose one role for this mission.'); return; }
    if (!valid) { action.setError('Enter a percentage from 0 to 100 with up to two decimal places.'); return; }
    action.run(() => {
      assertMissionEditable(project, mission.id, userId);
      if (project.visualDemo) collaborationStore.registerDemoProject(project.id, userId);
      return collaborationStore.publishOpportunity(project.id, {
        missionId: mission.id, title: mission.name, roles: nextRoles,
        rewardModel: 'equal-share', roleAllocationPercentage: amount, requireAllocation: true,
        description: initial.opportunity?.description || brief.objective, skills: requirements, contribution: nextRoles.join(', '),
      }, userId);
    }, '', () => {
      setOffers(collaborationStore.listOpportunities(userId).filter(item => item.ownerId === userId && item.projectId === project.id && item.missionId === mission.id)); onChange?.();
    });
  }

  return <section className={`mission-opportunity${dialogLayout ? ' mission-opportunity--dialog' : ''}`} aria-labelledby={dialogLayout ? undefined : `${id}-title`}>
    {!dialogLayout && <div className="mission-opportunity-heading"><span className="mission-opportunity-icon"><Send size={18} aria-hidden="true" /></span><div><h3 id={`${id}-title`}>{readOnly ? 'Completed - View only' : 'Opportunity details'}</h3><p>Assign contributor percentages within half of the mission points.</p></div>{published && <span className="mission-opportunity-published"><Check size={13} aria-hidden="true" />Published</span>}</div>}
    <form onSubmit={publish} noValidate aria-busy={action.busy}>
      <fieldset disabled={action.busy || readOnly}>
        <div className="mission-opportunity-field"><label htmlFor={`${id}-roles`}>Available role</label><select id={`${id}-roles`} value={role} onChange={event => { const value = event.target.value; setRole(value); setPercentage(String(offers.find(item => item.roles.includes(value))?.roleAllocationPercentage ?? '')); action.setNotice(''); }}><option value="">Select a role</option>{roleOptions.map(item => <option key={item} value={item}>{item}</option>)}</select></div>
        <div className="mission-opportunity-field"><div className="mission-allocation-label"><label htmlFor={id + '-percentage'}>Percentage allocation (%)</label><PercentageAllocated iconOnly missionPoints={mission.labxPoints ?? 100} percentage={percentage.trim() && validPoolPercentage(Number(percentage)) ? Number(percentage) : undefined} /></div><input id={id + '-percentage'} type="number" min="0.01" max="100" step="0.01" required value={percentage} onChange={event => setPercentage(event.target.value)} /></div>
        <p className="mission-pool-summary" aria-live="polite">{remaining}% remaining</p>
        {(action.error || initial.error) && <p className="mission-opportunity-error" role="alert">{action.error || initial.error}</p>}
        {!dialogLayout && !readOnly && <div className="mission-opportunity-actions"><button className="roadmap-team-button roadmap-team-button--primary" type="submit"><Send size={16} aria-hidden="true" />{action.busy ? 'Publishing…' : published ? 'Update opportunity' : 'Publish'}</button></div>}
      </fieldset>
      {showPublished && <span className="mission-publish-confirmation" role="status"><Check size={15} aria-hidden="true" />Published</span>}
      {dialogLayout && <div className="mission-publish-dialog-actions">{!readOnly && <button className="rm-button" type="submit" disabled={action.busy}>{action.busy ? 'Publishing…' : published ? 'Update opportunity' : 'Publish'}</button>}<button className="rm-button" type="button" disabled={action.busy} onClick={onCancel}>Cancel</button></div>}
    </form>
  </section>;
}
