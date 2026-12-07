import { PersonLink } from '../../../components/common/PersonLink.jsx'
import { GridText } from '../../../components/common/GridText.jsx'
import { BackControl } from '../../../components/common/BackControl.jsx'
import { CollectionToolbar } from '../components/CollectionToolbar.jsx';
import { LeaveMissionConfirmation } from '../components/LeaveMissionConfirmation.jsx';
import { useId, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, LogOut, Search, X } from 'lucide-react';
import { useAuth } from '../../../hooks/use_auth.js';
import { ProjectsPagination, SortHeading } from '../../projects/components/ProjectsCollectionControls.jsx';
import { formatRoadmapDate, PROJECTS_PER_PAGE, UNSET_DOMAIN, filterValues, matchesFilter, matchesDateRange } from '../../projects/services/project_list.js';
import { collaborationStore } from '../services/roadmap_collaboration.js';
import { CollaborationBadge, CollaborationFeedback } from '../components/CollaborationPortal.jsx';
import { collaborationDate, useCollaborationAction, useCollaborationRefresh, useCollaborationVersion } from '../components/collaboration_ui.js';
import { createMockRoadmap } from '../services/mock_roadmap.js';
import { readDemoMissionExit, requestDemoMissionExit } from '../services/roadmap_member_actions.js';
import { roadmapStore } from '../services/roadmap_store.js';
import { formatOfferedPercentage } from '../services/opportunity_rewards.js';
import { RoadmapPage } from './RoadmapPage.jsx';
import '../components/RoadmapTeam.css';
import '../components/RoadmapControls.css';

const roleLabel = (role) => role === 'co-founder' ? 'Co-founder' : 'Member';
const assignmentStatuses = [['assigned', 'Assigned'], ['yet-to-complete', 'Inprogress'], ['completed', 'Completed'], ['left', 'Left']];
const assignmentStatus = (assignment) => assignment.status === 'left' ? 'left' : assignment.workStatus === 'completed' || assignment.roadmapComplete || assignment.project?.status === 'completed' ? 'completed'
    : assignment.workStatus === 'assigned' ? 'assigned' : 'yet-to-complete';
const assignmentStatusLabel = (status) => assignmentStatuses.find(([value]) => value === status)?.[1] || 'Inprogress';
const assignmentColumns = [
  ['mission', 'Mission'], ['project', 'Project'], ['founder', 'Founder'],
  ['joined', 'Joined at'], ['expires', 'Expire Date'], ['allocation', 'Allocation(%)'], ['status', 'Status'],
];
const assignmentSortValue = (assignment, field) => ({
  mission: assignment.mission.name,
  project: assignment.project.name,
  founder: assignment.project.created_by || 'Founder',
  joined: Date.parse(assignment.joinedAt) || null,
  expires: Date.parse(assignment.expiresAt) || null,
  allocation: assignment.allocationPercentage,
  status: assignmentStatusLabel(assignmentStatus(assignment)),
})[field];

function demoAssignmentsFrom(projects, leaveRequests) {
  return projects.map((project) => {
    const level = Number.isInteger(project.level) ? project.level : 1;
    const roadmap = createMockRoadmap({ domain: project.domain, stage: project.stage, level });
    const stage = roadmap.stages.find((item) => item.name === project.stage) || roadmap.stages[0];
    const selectedLevel = stage.levels.find((item) => item.number === level) || stage.levels[0];
    const mission = selectedLevel.milestones.find((item) => item.name === project.currentMission) || selectedLevel.milestones[0];
    return {
      id: `demo-assignment:${project.id}`,
      ownerId: '',
      projectId: project.id,
      missionId: mission.id,
      allocationPercentage: project.allocationPercentage ?? null,
      assignedAt: project.updated_at || '',
      joinedAt: project.joinedAt || null,
      expiresAt: project.expiresAt || null,
      status: leaveRequests.has(project.id) ? 'left' : 'assigned',
      workStatus: leaveRequests.has(project.id) ? 'idle' : project.assignmentWorkStatus || 'assigned',
      leaveRequest: leaveRequests.has(project.id) ? { status: 'pending', visualDemo: true } : null,
      project: { ...project, owner_id: '' },
      mission,
      visualDemo: true,
    };
  });
}

function selectAssignmentRows(rows, { query, status, domain, sort, project, founder, startDate, endDate }) {
  const needle = query.trim().toLocaleLowerCase();
  const filtered = rows.filter((assignment) => {
    const projectDomain = assignment.project.assessment_result?.domain || assignment.project.domain || '';
    const description = `${assignment.project.name} ${assignment.project.created_by || ''} ${projectDomain} ${assignment.mission.name} ${assignment.role || ''} ${assignment.mission.stageName} level ${assignment.mission.level}`.toLocaleLowerCase();
    return (!needle || description.includes(needle))
      && matchesFilter(status, assignmentStatus(assignment))
      && matchesFilter(domain, projectDomain || UNSET_DOMAIN)
      && matchesFilter(project, assignment.projectId)
      && matchesFilter(founder, assignment.project.created_by || 'Founder')
      && matchesDateRange(assignment.joinedAt, startDate, endDate);
  });
  const [field, direction] = sort.split('-');
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  filtered.sort((a, b) => {
    const left = assignmentSortValue(a, field);
    const right = assignmentSortValue(b, field);
    // Missing dates and allocations stay last in either direction.
    if (left == null || right == null) return left == null && right == null ? a.id.localeCompare(b.id) : left == null ? 1 : -1;
    const comparison = typeof left === 'number' ? left - right : collator.compare(left, right);
    return comparison * (direction === 'desc' ? -1 : 1) || a.id.localeCompare(b.id);
  });
  return filtered;
}

function AssignmentTitle({ assignment, to }) {
  const content = <><GridText>{assignment.mission.name}</GridText><small><GridText>{`${assignment.mission.stageName} · Level ${assignment.mission.level}`}</GridText></small>{assignment.role && <small><GridText>{`Role: ${assignment.role}`}</GridText></small>}</>;
  return to ? <Link className="projects-assignment-mission" to={to}>{content}</Link> : <span className="projects-assignment-mission">{content}</span>;
}

function AssignmentExitAction({ assignment, userId, onChange, onDemoRequest }) {
  const action = useCollaborationAction();
  const [confirming, setConfirming] = useState(false);
  const leave = () => action.run(() => assignment.visualDemo
    ? onDemoRequest(assignment.projectId, assignment.missionId)
    : collaborationStore.leaveAssignment(assignment.projectId, assignment.ownerId, assignment.missionId, userId, assignment.role), '', () => { setConfirming(false); onChange(); });
  return <div className="projects-assignment-exit">
    <button type="button" className="project-row__action project-row__action--danger" aria-label={`Leave ${assignment.mission.name}`} title={assignmentStatus(assignment) === 'completed' ? 'Mission completed' : 'Leave mission'} disabled={action.busy || ['left', 'completed'].includes(assignmentStatus(assignment))} onClick={() => setConfirming(true)}><LogOut size={16} aria-hidden="true" /></button>
    {confirming && <LeaveMissionConfirmation missionName={assignment.mission.name} busy={action.busy} error={action.error} onBack={() => setConfirming(false)} onConfirm={leave} />}
  </div>;
}

export function JoinedRoadmaps({ demoProjects = [], compact = false }) {
  const titleId = useId();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [demoLeaveRequests, setDemoLeaveRequests] = useState(() => new Set(
    demoAssignmentsFrom(demoProjects, new Set())
      .filter((assignment) => readDemoMissionExit(user.id, assignment.projectId, assignment.missionId))
      .map((assignment) => assignment.projectId),
  ));
  const collaborationRevision = useCollaborationVersion();
  const joinedSnapshot = useMemo(() => {
    try {
      return user?.role === 'founder'
        ? {
          joined: collaborationStore.listJoinedProjects(user.id),
          assignments: [...collaborationStore.listMyAssignments(user.id), ...collaborationStore.listLeftAssignments(user.id)].map((assignment) => {
            const roadmap = assignment.status === 'left' ? null : roadmapStore.read(assignment.projectId, assignment.ownerId, user.id, assignment.id);
            return { ...assignment, roadmapComplete: roadmap?.isComplete === true,
              workStatus: assignment.status === 'left' ? 'idle' : roadmap?.missionWorkflowsById?.[assignment.missionId]?.status || 'assigned' };
          }),
          error: '',
          revision: collaborationRevision,
        }
        : { joined: [], assignments: [], error: '', revision: collaborationRevision };
    } catch (err) { return { joined: [], assignments: [], error: err.message, revision: collaborationRevision }; }
  }, [user, collaborationRevision]);
  const { joined, assignments = [], error } = joinedSnapshot;
  const allJoined = useMemo(() => [...joined, ...demoProjects], [joined, demoProjects]);
  const assignmentRows = useMemo(() => [...assignments, ...demoAssignmentsFrom(demoProjects, demoLeaveRequests)], [assignments, demoProjects, demoLeaveRequests]);
  const query = searchParams.get('q') || '';
  const status = filterValues(searchParams.get('status')).filter(value => assignmentStatuses.some(([key]) => key === value)).join('|');
  const domain = searchParams.get('domain') || '';
  const project = searchParams.get('project') || '';
  const founder = searchParams.get('founder') || '';
  const startDate = searchParams.get('startDate') || '';
  const endDate = searchParams.get('endDate') || '';
  const requestedSort = searchParams.get('sort');
  const sort = assignmentColumns.some(([field]) => requestedSort === `${field}-asc` || requestedSort === `${field}-desc`) ? requestedSort : 'joined-desc';
  const domains = useMemo(() => [...new Set(assignmentRows.map((row) => row.project.assessment_result?.domain || row.project.domain || UNSET_DOMAIN))]
    .sort((a, b) => a === UNSET_DOMAIN ? 1 : b === UNSET_DOMAIN ? -1 : a.localeCompare(b)), [assignmentRows]);
  const filteredAssignments = useMemo(() => selectAssignmentRows(assignmentRows, { query, status, domain, sort, project, founder, startDate, endDate }), [assignmentRows, query, status, domain, sort, project, founder, startDate, endDate]);
  const pageParam = searchParams.get('page') || '1';
  const pages = Math.max(1, Math.ceil(filteredAssignments.length / PROJECTS_PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number.isSafeInteger(Number(pageParam)) ? Number(pageParam) : 1));
  const from = filteredAssignments.length ? (page - 1) * PROJECTS_PER_PAGE + 1 : 0;
  const to = Math.min(page * PROJECTS_PER_PAGE, filteredAssignments.length);
  const visibleAssignments = filteredAssignments.slice(from - 1, to);
  const hasFilters = Boolean(query || status || domain || project || founder || startDate || endDate);

  const updateControl = (key, value) => {
    setSearchParams(() => {
      const next = new URLSearchParams(window.location.search);
      if (value && !(key === 'sort' && value === 'joined-desc')) next.set(key, value);
      else next.delete(key);
      next.delete('page');
      return next;
    }, { replace: true });
  };
  const clearFilters = () => {
    setSearchParams(() => {
      const next = new URLSearchParams(window.location.search);
      ['q', 'status', 'domain', 'project', 'founder', 'startDate', 'endDate', 'page'].forEach((key) => next.delete(key));
      return next;
    }, { replace: true });

  };
  const updatePage = (nextPage) => {
    setSearchParams(() => {
      const next = new URLSearchParams(window.location.search);
      if (nextPage > 1) next.set('page', String(nextPage));
      else next.delete('page');
      return next;
    }, { replace: true });
  };
  const refresh = useCollaborationRefresh();
  const requestDemoExit = (projectId, missionId) => {
    requestDemoMissionExit(user.id, projectId, missionId);
    setDemoLeaveRequests((previous) => new Set(previous).add(projectId));
  };

  if (!user || user.role !== 'founder') return null;
  if (compact) return <section className="projects-listing projects-listing--joined" aria-label="Joined as Member assignments">
    {error && <p className="roadmap-team-error" role="alert">{error}</p>}
    <CollectionToolbar description="Your assigned missions and contributions." label="assigned missions" search={query} onSearch={value => updateControl('q', value)} values={{ status, domain, project, founder, startDate, endDate }} fields={[
      { key: 'project', label: 'Project', options: [['', 'All projects'], ...new Map(assignmentRows.map(row => [row.projectId, row.project.name])).entries()] },
      { key: 'founder', label: 'Founder', options: [['', 'All founders'], ...[...new Set(assignmentRows.map(row => row.project.created_by || 'Founder'))].sort().map(name => [name, name])] },
      { key: 'startDate', label: 'Start date', type: 'date' },
      { key: 'endDate', label: 'End date', type: 'date' },
      { key: 'status', label: 'Status', options: [['', 'All statuses'], ...assignmentStatuses] },
      { key: 'domain', label: 'Domain', options: [['', 'All domains'], ...domains.map(value => [value, value === UNSET_DOMAIN ? 'Domain not set yet' : value])] },
    ]} onApply={values => setSearchParams(current => { const next = new URLSearchParams(current); for (const [key, value] of Object.entries(values)) { if (value) next.set(key, value); else next.delete(key); } next.delete('page'); return next; }, { replace: true })} />
    {filteredAssignments.length ? <>
      <div className="projects-list" role="region" aria-label="Assigned missions table" tabIndex={0}>
        <table className="projects-table projects-table--assignments">
          <caption className="projects-sr-only">Missions assigned to you, their roadmaps and founders, dates, status, and leave action</caption>
          <colgroup><col className="projects-table__mission" /><col className="projects-table__project" /><col className="projects-table__creator" /><col className="projects-table__date" /><col className="projects-table__date" /><col className="projects-table__allocation" /><col className="projects-table__status" /><col className="projects-table__actions" /></colgroup>
          <thead><tr>
            {assignmentColumns.map(([field, label]) => <th scope="col" key={field} aria-sort={sort === `${field}-asc` ? 'ascending' : sort === `${field}-desc` ? 'descending' : 'none'}><SortHeading label={label} ascending={`${field}-asc`} descending={`${field}-desc`} sort={sort} onSort={value => updateControl('sort', value)} /></th>)}
            <th scope="col">Action</th>
          </tr></thead>
          <tbody>{visibleAssignments.map((assignment) => {
            const projectDomain = assignment.project.assessment_result?.domain || assignment.project.domain || 'Domain not set yet';
            const statusValue = assignmentStatus(assignment);
            const disabled = statusValue === 'left' || statusValue === 'completed';
            const route = assignment.visualDemo
              ? `/roadmap/demo/${encodeURIComponent(assignment.projectId)}`
              : `/roadmap/joined/${encodeURIComponent(assignment.ownerId)}/${encodeURIComponent(assignment.projectId)}`;
            const missionUrl = `${route}?milestone=${encodeURIComponent(assignment.missionId)}&assignment=${encodeURIComponent(assignment.id)}`;
            return <tr className={`project-row${disabled ? ` is-${statusValue}` : ' mission-clickable-row'}`} aria-disabled={disabled || undefined} key={assignment.id} tabIndex={disabled ? undefined : 0} onClick={event => { if (!disabled && !event.target.closest('a,button')) navigate(missionUrl); }} onKeyDown={event => { if (!disabled && event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); navigate(missionUrl); } }}>
              <th scope="row" data-label="Mission"><AssignmentTitle assignment={assignment} to={disabled ? null : missionUrl} /></th>
              <td data-label="Project"><div className="project-row__identity"><div><h2 title={assignment.project.name}>{disabled ? <span className="project-row__title-link"><GridText>{assignment.project.name}</GridText></span> : <Link className="project-row__title-link" to={route}><GridText>{assignment.project.name}</GridText></Link>}</h2><span className="project-row__domain"><GridText>{projectDomain}</GridText></span></div></div></td>
              <td data-label="Founder"><span className="project-row__creator"><PersonLink userId={assignment.ownerId || assignment.project.owner_id} name={assignment.project.created_by || 'Founder'}><GridText>{assignment.project.created_by || 'Founder'}</GridText></PersonLink></span></td>
              <td data-label="Joined at" className="project-row__date" title={formatRoadmapDate(assignment.joinedAt)}>{formatRoadmapDate(assignment.joinedAt)}</td>
              <td data-label="Expire Date" className="project-row__date" title={assignment.expiresAt ? formatRoadmapDate(assignment.expiresAt) : 'No expiry date is set'}>{formatRoadmapDate(assignment.expiresAt)}</td>
              <td data-label="Allocation(%)"><span className="mission-reward">{formatOfferedPercentage(assignment.allocationPercentage)}</span></td>
              <td data-label="Status"><span className={`project-status project-status--${statusValue}`}>{statusValue === 'completed' && <Check size={14} aria-hidden="true" />}{assignmentStatusLabel(statusValue)}</span></td>
              <td className="project-row__actions-cell" data-label="Action"><div className="project-row__actions"><AssignmentExitAction assignment={assignment} userId={user.id} onChange={refresh} onDemoRequest={requestDemoExit} /></div></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <ProjectsPagination itemLabel="missions" total={filteredAssignments.length} from={from} to={to} page={page} pages={pages} onPageChange={updatePage} />
    </> : hasFilters ? <section className="projects-no-results" aria-labelledby="joined-missions-no-results-title"><Search size={28} aria-hidden="true" /><h3 id="joined-missions-no-results-title">No missions match your filters</h3><p>Try another mission, roadmap, founder, status, or domain.</p><button type="button" className="projects-button" onClick={clearFilters}>Clear search and filters</button></section> : !error && <div className="roadmap-collaboration-empty">No missions have been assigned to you yet. Accepted roadmap assignments will appear here.</div>}
  </section>;
  return <section className="roadmap-collaboration-list" aria-labelledby={titleId}>
    <h2 id={titleId}>Joined as Member</h2>
    <p>Teams you joined through an accepted request or invitation. Your assigned missions become actionable when they unlock.</p>
    {error && <p className="roadmap-team-error" role="alert">{error}</p>}
    {allJoined.length ? <ul>
      {joined.map((project) => <li key={`${project.owner_id}:${project.id}`}>
        <div><h3>{project.name}</h3><CollaborationBadge item={{ status: 'accepted' }} /><p>Owned by <PersonLink userId={project.owner_id || project.ownerId} name={project.created_by} /> · {roleLabel(project.memberRole)}</p><p>{project.assessment_result?.domain || 'Domain not set'} · {project.assignedMissionIds.length} assigned mission{project.assignedMissionIds.length === 1 ? '' : 's'}</p></div>
        <Link className="roadmap-team-button" to={`/roadmap/joined/${encodeURIComponent(project.owner_id)}/${encodeURIComponent(project.id)}`} aria-label={`Open joined roadmap: ${project.name}`}>Open roadmap<ArrowRight size={15} /></Link>
      </li>)}
      {demoProjects.map((project) => <li key={`demo:${project.id}`}>
        <div><h3>{project.name}</h3><CollaborationBadge item={{ status: 'accepted' }} /><p>Owned by {project.created_by} · {roleLabel(project.memberRole || 'member')}</p><p>{project.domain} · {project.stage} · Level {project.level}</p></div>
        <Link className="roadmap-team-button" to={`/roadmap/demo/${encodeURIComponent(project.id)}`} aria-label={`Open joined roadmap: ${project.name}`}>Open roadmap<ArrowRight size={15} /></Link>
      </li>)}
    </ul> : !error && <div className="roadmap-collaboration-empty">No joined roadmaps yet. Accept an invitation or have a join request accepted to find your team here.</div>}
  </section>;
}

function InvitationRow({ invitation, user, onChange, onDemoRespond }) {
  const action = useCollaborationAction();
  function respond(response) {
    if (invitation.visualDemo) {
      onDemoRespond(invitation.id, response);
      return;
    }
    action.run(() => collaborationStore.respondInvitation(invitation.id, response, user.id), response === 'accepted' ? 'Member Joins Startup Team. Your team is now in Joined roadmaps.' : 'Declined by Member. No team membership was created.', onChange);
  }
  return <li aria-label={`Invitation: ${invitation.project.name}`}>
    <div><h3>{invitation.project.name}</h3><p><PersonLink userId={invitation.inviter?.id || invitation.project.owner_id} name={invitation.inviter?.full_name || invitation.project.created_by} /> invited you as a {roleLabel(invitation.memberRole).toLowerCase()}.</p>{invitation.message && <p className="collab-request-message">{invitation.message}</p>}<p>Invited {collaborationDate(invitation.createdAt)}{invitation.respondedAt && ` · Responded ${collaborationDate(invitation.respondedAt)}`}</p><p>{invitation.project.assessment_result?.domain || 'Domain not set'} · {invitation.project.assessment_completed ? 'Roadmap ready' : 'Assessment pending'}</p><CollaborationBadge item={invitation} /><CollaborationFeedback action={action} /></div>
    {invitation.status === 'pending' ? <div className="roadmap-invitation-actions" aria-busy={action.busy}><button type="button" className="roadmap-team-button" disabled={action.busy} onClick={() => respond('declined')}><X size={15} />Decline invitation</button><button type="button" className="roadmap-team-button roadmap-team-button--primary" disabled={action.busy} onClick={() => respond('accepted')}><Check size={15} />{action.busy ? 'Saving response…' : 'Accept invitation'}</button></div> : invitation.visualDemo ? <span className="roadmap-invitation-status">{invitation.status === 'accepted' ? 'Accepted — added to Joined roadmaps' : 'Invitation declined'}</span> : ['accepted', 'resolved'].includes(invitation.status) && <Link className="roadmap-team-button" to={`/roadmap/joined/${encodeURIComponent(invitation.ownerId)}/${encodeURIComponent(invitation.projectId)}`}>Open team & missions<ArrowRight size={15} /></Link>}
  </li>;
}

export function RoadmapInvitations({ pendingOnly = false, demoInvitations = [], onDemoRespond = () => {} }) {
  const titleId = useId();
  const { user } = useAuth();
  const refresh = useCollaborationRefresh();
  if (!user || user.role !== 'founder') return null;
  let invitations = []; let error = '';
  try { invitations = collaborationStore.listInvitations(user.id); } catch (err) { error = err.message; }
  invitations = [...invitations, ...demoInvitations].filter((invitation) => !pendingOnly || invitation.status === 'pending');
  return <section className="roadmap-collaboration-list" aria-labelledby={titleId}><h2 id={titleId}>{pendingOnly ? 'Pending invitations' : 'Roadmap invitations'} <span className="roadmap-count">{invitations.length}</span></h2><p>Review the founder’s invitation. Membership begins after you accept; completed responses stay in your history.</p>{error && <p className="roadmap-team-error" role="alert">{error}</p>}{invitations.length ? <ul>{invitations.map((invitation) => <InvitationRow key={`${user.id}:${invitation.id}`} invitation={invitation} user={user} onChange={refresh} onDemoRespond={onDemoRespond} />)}</ul> : !error && <div className="roadmap-collaboration-empty">{pendingOnly ? 'No pending invitations. Share your Member ID with a founder to receive an invitation.' : 'No roadmap invitations yet. Share your Member ID with a founder.'}</div>}</section>;
}

export function JoinedRoadmapRoute() {
  const { user } = useAuth();
  const { ownerId, projectId } = useParams();
  useCollaborationRefresh();
  if (!user || user.role !== 'founder') return <Navigate to="/dashboard" replace />;
  let access;
  try { access = collaborationStore.getAccess(projectId, ownerId, user.id); } catch { /* Same unavailable state for missing and unauthorized projects. */ }
  if (!access) return <section className="roadmap-collaboration-list"><BackControl label="Available Roadmaps" to="/roadmap?view=available" /><h1>Roadmap unavailable</h1><p>This project is no longer available or you have not joined its team.</p></section>;
  if (access.role === 'owner') return <Navigate to={`/roadmap/${encodeURIComponent(projectId)}`} replace />;
  if (!access.project.assessment_completed) return <section className="roadmap-collaboration-list"><BackControl label="Back to joined roadmaps" to="/roadmap?view=joined" /><h1>{access.project.name}</h1><p>The owner needs to complete this project’s assessment before its roadmap is ready.</p></section>;
  return <RoadmapPage key={`${ownerId}:${projectId}`} project={{
    ...access.project,
    founderName: access.project.created_by || access.project.owner_name || 'Founder',
    memberView: true,
  }} ownerId={ownerId} />;
}
