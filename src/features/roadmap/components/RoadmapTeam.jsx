import { PersonLink } from '../../../components/common/PersonLink.jsx'
import { PopupCloseButton } from '../../../components/common/PopupCloseButton.jsx';
import { useEffect, useRef, useState } from 'react';
import { Check, ClipboardCheck, Crown, Plus, Users } from 'lucide-react';
import { useAuth } from '../../../hooks/use_auth.js';
import { collaborationStore } from '../services/roadmap_collaboration.js';
import { createMockRoadmap } from '../services/mock_roadmap.js';
import { CollaborationFeedback } from './CollaborationPortal.jsx';
import { collaborationDate, useCollaborationAction, useCollaborationRefresh } from './collaboration_ui.js';
import './RoadmapTeam.css';

const roleLabel = (role) => role === 'owner' ? 'Owner' : role === 'co-founder' ? 'Co-founder' : 'Member';
const missionStatus = (state) => ({ active: 'Available', available: 'Available', optional: 'Optional', submitted: 'Pending approval', locked: 'Locked', completed: 'Completed', credited: 'Placement credit', skipped: 'Skipped' })[state];

function MemberAssignments({ member, project, missionCatalog, assignments, user, isOwner, onChange }) {
  const [missionId, setMissionId] = useState('');
  const [instructions, setInstructions] = useState('');
  const [assignmentRole, setAssignmentRole] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const action = useCollaborationAction();
  const mission = missionCatalog.find((item) => item.id === missionId);
  const memberAssignments = assignments.filter((item) => item.memberId === member.id);
  const existing = assignments.find((item) => item.missionId === missionId && (item.role || '').toLocaleLowerCase() === assignmentRole.trim().toLocaleLowerCase());
  function confirm() {
    action.run(() => collaborationStore.assignMission(project.id, member.id, missionId, user.id, { instructions, role: assignmentRole }), 'Mission assigned.', () => { setReviewing(false); setAssigning(false); setMissionId(''); setInstructions(''); setAssignmentRole(''); onChange?.(); });
  }
  return <article className="roadmap-team-member" aria-label={`Member: ${member.full_name}`}>
    <div className="roadmap-team-member-heading"><div><strong><PersonLink userId={member.id} name={member.full_name} />{member.id === user.id && ' (you)'}</strong><span>{memberAssignments.length} assigned {memberAssignments.length === 1 ? 'mission' : 'missions'}</span></div><small>{roleLabel(member.memberRole)}</small>{isOwner && <button type="button" className="roadmap-team-button" aria-expanded={assigning} aria-controls={`team-assignment-${member.id}`} disabled={action.busy} onClick={() => { setAssigning(!assigning); setReviewing(false); action.setError(''); action.setNotice(''); }}><Plus size={15} />{assigning ? 'Cancel assignment' : 'Assign mission'}</button>}</div>
    {isOwner && assigning && <div id={`team-assignment-${member.id}`}>
    {!reviewing && <form className="roadmap-team-assignment" onSubmit={(event) => { event.preventDefault(); if (missionId && assignmentRole.trim()) setReviewing(true); else action.setError('Choose a mission and enter the relevant role.'); }} noValidate aria-busy={action.busy}>
      <label htmlFor={`team-mission-${member.id}`}>Mission for {member.full_name}<span className="required-mark" aria-hidden="true" /></label>
      <select id={`team-mission-${member.id}`} value={missionId} disabled={action.busy} onChange={(event) => { setMissionId(event.target.value); action.setError(''); action.setNotice(''); }} required><option value="">Choose a mission</option>{missionCatalog.filter((item) => !['completed', 'credited'].includes(item.state)).map((item) => <option key={item.id} value={item.id}>{item.stageName} · Level {item.level} · {item.name}{item.state === 'locked' ? ' (locked)' : ''}</option>)}</select>
      <div className="collab-field roadmap-assignment-instructions"><label htmlFor={`assignment-role-${member.id}`}>Assignment role<span className="required-mark" aria-hidden="true" /></label><input id={`assignment-role-${member.id}`} value={assignmentRole} maxLength={80} required disabled={action.busy} placeholder="e.g. Researcher or Product designer" onChange={(event) => setAssignmentRole(event.target.value)} /></div>
      <details className="roadmap-team-optional"><summary>Founder instructions (optional)</summary><label className="projects-sr-only" htmlFor={`assignment-instructions-${member.id}`}>Founder instructions</label><textarea id={`assignment-instructions-${member.id}`} rows={2} value={instructions} disabled={action.busy} onChange={(event) => setInstructions(event.target.value)} /></details>
      <button type="submit" className="roadmap-team-button" disabled={action.busy || !missionId || !assignmentRole.trim()} aria-label={`Review assignment for ${member.full_name}`}><ClipboardCheck size={15} />Review assignment</button>
    </form>}
    {reviewing && mission && <section className="roadmap-assignment-review" aria-label={`Review assignment for ${member.full_name}`}><h4><ClipboardCheck size={16} />Review mission assignment</h4><dl><div><dt>Startup / project</dt><dd>{project.name}</dd></div><div><dt>Mission</dt><dd>{mission.stageName} · Level {mission.level} · {mission.name}</dd></div><div><dt>Assigned member</dt><dd><PersonLink userId={member.id} name={member.full_name} /></dd></div><div><dt>Role</dt><dd>{assignmentRole}</dd></div><div><dt>Description</dt><dd>{mission.description}</dd></div><div><dt>Expected deliverables</dt><dd>{mission.expectedDeliverable || 'Share a summary of the work and any supporting artifact link.'}</dd></div>{instructions.trim() && <div><dt>Founder instructions</dt><dd>{instructions}</dd></div>}</dl>{mission.state === 'locked' && <p>This mission is locked. You can assign it now; the member can begin after its prerequisites are completed.</p>}{existing && existing.memberId !== member.id && <p>This replaces the current assignment for this role. Contributors in other roles remain assigned.</p>}<div className="collab-actions"><button type="button" className="roadmap-team-button" onClick={() => setReviewing(false)} disabled={action.busy}>Edit assignment</button><button type="button" className="roadmap-team-button roadmap-team-button--primary" onClick={confirm} disabled={action.busy}><Check size={15} />{action.busy ? 'Assigning…' : 'Confirm assignment'}</button></div></section>}
    </div>}
    <CollaborationFeedback action={action} />
    {memberAssignments.length > 0 ? <ul className="roadmap-team-assigned">{memberAssignments.map((detail) => {
      const assigned = missionCatalog.find((item) => item.id === detail.missionId);
      return <li key={detail.id}><details className="roadmap-team-assigned-mission"><summary><strong>{assigned?.name || 'Mission unavailable'}</strong><span>{assigned && `${assigned.stageName} · Level ${assigned.level} · `}{detail.role || 'Member'} · {missionStatus(assigned?.state) || 'Waiting to start'}</span></summary>
        {detail.assignedAt && <p className="roadmap-team-assigned-detail">Assigned {collaborationDate(detail.assignedAt)}</p>}
        {assigned?.description && <p className="roadmap-team-assigned-detail">{assigned.description}</p>}
        <p className="roadmap-team-assigned-detail">Founder instructions: {detail.instructions || 'None added.'}</p>
      </details>{isOwner && <button type="button" className="roadmap-team-remove" disabled={action.busy} onClick={() => action.run(() => collaborationStore.removeAssignment(project.id, member.id, detail.missionId, user.id, detail.role), 'Mission role assignment removed.', onChange)} aria-label={`Remove assignment: ${detail.role || 'Member'} for ${assigned?.name || 'mission'} from ${member.full_name}`}>Remove assignment</button>}</li>;
    })}</ul> : <p className="roadmap-team-empty">No missions assigned yet.</p>}
  </article>;
}

function TeamDialog({ project, roadmap, user, onClose, onChange }) {
  const dialogRef = useRef(null);
  const refresh = useCollaborationRefresh();
  let team = { members: [], invitations: [], leaveRequests: [] }; let assignments = []; let isOwner = false; let readError = '';
  try {
    team = collaborationStore.getTeamOverview(project.id, project.owner_id, user.id);
    isOwner = team.role === 'owner';
    if (isOwner) team = { ...team, ...collaborationStore.getTeam(project.id, user.id) };
    assignments = collaborationStore.listAssignments(project.id, project.owner_id, user.id);
  } catch (err) { readError = project.visualDemo
    ? 'Team management is unavailable for this local interactive prototype.'
    : err.message; }
  const missionCatalog = (roadmap?.stages || createMockRoadmap(project.assessment_result).stages).flatMap((stage) => stage.levels.flatMap((level) => level.milestones));
  useEffect(() => { const trigger = document.activeElement; const dialog = dialogRef.current; dialog.showModal(); return () => { dialog.close(); if (trigger?.isConnected) trigger.focus({ preventScroll: true }); }; }, []);
  function changed() { refresh(); onChange?.(); }
  return <dialog ref={dialogRef} className="roadmap-team-dialog roadmap-team-panel" aria-labelledby="roadmap-team-title" onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <header className="roadmap-team-heading">
      <div><h2 id="roadmap-team-title">Roadmap team</h2><p>{project.name}</p></div>
      <PopupCloseButton label="Close roadmap team" onClick={onClose} />
    </header>
    <div className="roadmap-team-content">
    <p className="roadmap-team-note">{isOwner ? 'Manage members and assign missions.' : 'View your team and assigned missions.'}</p>
    {readError && <p className="roadmap-team-error" role="alert">{readError}</p>}
    {!readError && <>
      <article className="roadmap-team-member roadmap-team-owner" aria-label={`Owner: ${team.owner.full_name}`}><div className="roadmap-team-member-heading"><div><strong><PersonLink userId={team.owner.id} name={team.owner.full_name} />{isOwner && ' (you)'}</strong></div><small><Crown size={12} aria-hidden="true" />Owner</small></div></article>
      <section className="roadmap-team-members" aria-labelledby="roadmap-team-members-title"><h3 id="roadmap-team-members-title">Members <span>{team.members.length}</span></h3>{team.members.length === 0 ? <p className="roadmap-team-empty">No members yet.</p> : team.members.map((member) => <MemberAssignments key={member.id} member={member} project={project} missionCatalog={missionCatalog} assignments={assignments} user={user} isOwner={isOwner} onChange={changed} />)}</section>
      {isOwner && <details className="roadmap-team-pending roadmap-team-history"><summary>Invitation history</summary>{team.invitations.length ? <ul>{team.invitations.map((invitation) => <li key={invitation.id}><div><strong>{invitation.recipientName}</strong><span>{roleLabel(invitation.memberRole)}</span>{invitation.message && <span>{invitation.message}</span>}<span>{collaborationDate(invitation.createdAt)}</span></div><span className={`collab-status collab-status--${invitation.status}`}>{({ pending: 'Pending', accepted: 'Accepted', resolved: 'Accepted', declined: 'Declined' })[invitation.status] || invitation.status}</span></li>)}</ul> : <p className="roadmap-team-empty">No invitations yet.</p>}</details>}
    </>}
    </div>
  </dialog>;
}

export function RoadmapTeam({ project, roadmap, onChange, showForPrototype = false }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [openError, setOpenError] = useState('');
  if (!user || user.role !== 'founder') return null;
  try { collaborationStore.getAccess(project.id, project.owner_id, user.id); } catch {
    if (!showForPrototype || !project.visualDemo) return null;
  }
  function openTeam() {
    try {
      if (project.visualDemo) collaborationStore.registerDemoProject(project.id, user.id);
      setOpenError(''); setOpen(true);
    } catch (error) { setOpenError(error.message); }
  }
  const teamProject = project.visualDemo ? { ...project, owner_id: user.id, created_by: user.full_name } : project;
  return <><button type="button" className="roadmap-team-button rmj-manage-team-icon" aria-label="Manage team" title="Manage team" onClick={openTeam}><Users size={17} /></button>{openError && <span className="roadmap-team-error" role="alert">{openError}</span>}{open && <TeamDialog project={teamProject} roadmap={roadmap} user={user} onChange={onChange} onClose={() => setOpen(false)} />}</>;
}
