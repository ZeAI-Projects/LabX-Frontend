import { useId, useState } from 'react';
import { collaborationStore } from '../services/roadmap_collaboration.js';
import { useCollaborationAction } from './collaboration_ui.js';

export function MissionContributorAllocations({ project, mission, userId, onChange, readOnly }) {
  const id = useId();
  const [initial] = useState(() => {
    try {
      const assignments = collaborationStore.listAssignments(project.id, userId, userId).filter(item => item.missionId === mission.id);
      return { members: [...new Map(assignments.map(item => [item.memberId, item])).values()] };
    } catch (error) { return { members: [], error: error.message }; }
  });
  const [values, setValues] = useState(() => Object.fromEntries(initial.members.map(member => [member.memberId, String(Number((member.allocationPercentage || 0).toFixed(2)))])));
  const [saved, setSaved] = useState(false);
  const action = useCollaborationAction();
  if (initial.error) return <p role="alert">{initial.error}</p>;
  if (!initial.members.length) return <p className="mission-pool-summary">Once contributors join, you can set a different percentage for each person here.</p>;
  const total = Object.values(values).reduce((sum, value) => sum + (Number(value) || 0), 0);
  function save(event) {
    event.preventDefault();
    if (Object.values(values).some(value => value.trim() === '')) { action.setError('Enter a percentage for each contributor.'); return; }
    action.run(() => collaborationStore.setContributorAllocations(project.id, mission.id, Object.fromEntries(Object.entries(values).map(([key, value]) => [key, Number(value)])), userId), '', () => { setSaved(true); onChange?.(); });
  }
  return <form onSubmit={save} className="mission-contributor-allocations" noValidate>
    <h3>Contributor allocations</h3>
    <p className="mission-pool-summary">Percentages are of the {mission.labxPoints / 2} point contributor pool. Unallocated points stay with the founder.</p>
    <fieldset disabled={readOnly || action.busy}>
      {initial.members.map((member, index) => <div className="mission-opportunity-field" key={member.memberId}>
        <label htmlFor={`${id}-${index}`}>{member.memberName} (% of pool)</label>
        <input id={`${id}-${index}`} type="number" min="0" max="100" step="0.01" value={values[member.memberId]} onChange={event => { setValues(current => ({ ...current, [member.memberId]: event.target.value })); setSaved(false); }} />
        <small>{Math.floor((mission.labxPoints || 0) * 50 * Math.round((Number(values[member.memberId]) || 0) * 100) / 10000) / 100} LabX points</small>
      </div>)}
      <p className="mission-pool-summary">Allocated: {Number(total.toFixed(2))}% of 100%</p>
      {action.error && <p className="mission-opportunity-error" role="alert">{action.error}</p>}
      {!readOnly && <button className="rm-button" type="submit" disabled={action.busy}>Save allocations</button>}
    </fieldset>
    {saved && <span className="mission-publish-confirmation" role="status">✓ Allocations saved</span>}
  </form>;
}
