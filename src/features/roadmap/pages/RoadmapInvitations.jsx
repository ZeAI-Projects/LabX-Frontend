import { compareCollectionValues } from '../services/collection_sort.js';
import { formatOfferedPercentage } from '../services/opportunity_rewards.js';
import { PercentageAllocated } from '../components/PercentageAllocated.jsx';
import { MissionDialogHeader } from '../components/MissionDialogHeader.jsx';
import { CollectionToolbar } from '../components/CollectionToolbar.jsx';
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, X } from 'lucide-react';
import { useAuth } from '../../../hooks/use_auth.js';
import { ProjectsPagination, SortColumn } from '../../projects/components/ProjectsCollectionControls.jsx';
import { PROJECTS_PER_PAGE, matchesFilter } from '../../projects/services/project_list.js';
import { collaborationStore } from '../services/roadmap_collaboration.js';
import { CollaborationFeedback } from '../components/CollaborationPortal.jsx';
import { collaborationDate, useCollaborationAction, useCollaborationVersion } from '../components/collaboration_ui.js';
import { MissionOpportunityDetails, RequestStatus } from './AvailableRoadmaps.jsx';
import './RoadmapOpportunities.css';

const missionName = (request) => request.mission?.name || request.opportunity?.missionName || request.opportunity?.title || 'Team opportunity';
const requestedRole = (request) => request.requestedRole || request.opportunity?.contribution || 'Member';
const isInvitation = request => request.kind === 'invitation';
const respondToRequest = (request, response, userId) => isInvitation(request)
  ? collaborationStore.respondInvitation(request.id, response, userId)
  : collaborationStore.respondJoinRequest(request.id, response, userId);
const receivedInvitation = invitation => ({
  ...invitation, kind: 'invitation', applicantName: invitation.inviter?.full_name || invitation.project.created_by,
  requestedRole: invitation.missionRole || invitation.memberRole,
  opportunity: { ...invitation, missionCompleted: invitation.missionCompleted, missionId: invitation.missionId, missionName: invitation.missionName || invitation.mission?.name || 'Team invitation', title: invitation.missionName || 'Team invitation', roles: [invitation.missionRole || invitation.memberRole], allocationPercentage: invitation.allocationPercentage, ownerId: invitation.ownerId },
});
function RequestReview({ request, user, onClose, received }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const action = useCollaborationAction();
  useEffect(() => {
    const dialog = dialogRef.current;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);
  const opportunity = {
    ...request.opportunity,
    project: request.project,
    mission: request.mission || request.opportunity?.mission,
    roles: [requestedRole(request)],
  };
  const respond = (response) => action.run(() => respondToRequest(request, response, user.id), '');
  return createPortal(<dialog ref={dialogRef} className="roadmap-team-dialog mission-opportunity-preview mission-reference-dialog" aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <MissionDialogHeader hideClose allocation={opportunity} mission={{ ...opportunity.mission, name: missionName(request) }} titleId={titleId} requestStatus={request.status} onClose={onClose} closeLabel={received ? 'Close request review' : 'Close sent request'} />
    <div className="rm-dialog-content">
    <p className="mission-preview-request"><span>{request.applicantName} · {requestedRole(request)}</span></p>
    <MissionOpportunityDetails opportunity={opportunity} />
    <section className="mission-preview-section"><h3>{isInvitation(request) ? 'Invitation message' : 'Applicant message'}</h3><p>{request.message || 'No additional message.'}</p></section>
    <p className="mission-request-note">Requested {collaborationDate(request.createdAt)}{request.respondedAt && ` · Reviewed ${collaborationDate(request.respondedAt)}`}</p>
    {received && opportunity.missionCompleted && request.status === 'pending' && <p className="roadmap-team-note">This mission is completed. New participants can no longer be accepted.</p>}
    <CollaborationFeedback action={action} />
    <footer className="mission-preview-actions"><button type="button" className="roadmap-team-button" onClick={onClose}>Close</button>
      {received && request.status === 'pending' && <><button type="button" className="roadmap-team-button" disabled={action.busy} onClick={() => respond('declined')}>Decline</button><button type="button" className="roadmap-team-button roadmap-team-button--primary" disabled={action.busy || request.opportunity?.missionCompleted} onClick={() => respond('accepted')}><Check size={14} aria-hidden="true" />{action.busy ? 'Saving…' : 'Accept'}</button></>}
    </footer>
    </div>
  </dialog>, document.body);
}

function RequestRow({ request, received, user, onReview }) {
  const action = useCollaborationAction();
  const respond = (response) => action.run(() => respondToRequest(request, response, user.id), '');
  return <Fragment>
    <tr className="project-row mission-clickable-row" tabIndex={0} onClick={event => { if (!event.target.closest('button,a')) onReview(request.id); }} onKeyDown={event => { if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); onReview(request.id); } }} aria-label={`${received ? request.applicantName : request.project.name}: ${missionName(request)}, ${requestedRole(request)}`}>
      {received && <td data-label="Applicant"><div className="mission-request-cell"><strong>{request.applicantName}</strong><small>{isInvitation(request) ? 'Mission invitation' : 'Join request'} - {collaborationDate(request.createdAt)}</small></div></td>}
      <td data-label="Project / roadmap"><div className="mission-request-cell"><strong>{request.project.name}</strong><small>{request.opportunity?.roadmapName || `${request.project.name} Roadmap`}</small></div></td>
      <th scope="row" data-label="Mission"><div className="mission-request-cell"><button type="button" className="project-row__title-link" onClick={event => { event.stopPropagation(); onReview(request.id); }}>{missionName(request)}</button></div></th>
      {!received && <td data-label="Owner"><span className="project-row__creator">{request.project.created_by || 'Roadmap owner'}</span></td>}
      <td data-label="Requested role"><div className="mission-request-cell">{requestedRole(request)}</div></td>
      <td data-label="Percentage allocated"><span className="mission-reward">{formatOfferedPercentage(request.opportunity?.allocationPercentage)}</span></td>
      <td data-label="Status"><RequestStatus status={request.status} acceptedLabel="Accepted" /></td>
      {received && <td data-label="Response"><div className="mission-request-row-actions">
        {request.status === 'pending' && <><button type="button" className="roadmap-team-button roadmap-team-button--primary mission-response-icon" aria-label={isInvitation(request) ? 'Accept invitation' : 'Accept request'} title={isInvitation(request) ? 'Accept invitation' : 'Accept request'} disabled={action.busy || request.opportunity?.missionCompleted} onClick={() => respond('accepted')}><Check size={18} aria-hidden="true" /></button><button type="button" className="roadmap-team-button mission-response-icon" aria-label="Decline request" title="Decline request" disabled={action.busy} onClick={() => respond('declined')}><X size={18} aria-hidden="true" /></button></>}
      </div></td>}
    </tr>
    {(action.error || action.notice) && <tr><td colSpan={received ? 7 : 6} className="mission-request-list-feedback"><CollaborationFeedback action={action} /></td></tr>}
  </Fragment>;
}

export function RoadmapInvitations({ sent = false }) {
  const { user } = useAuth();
  const revision = useCollaborationVersion();
  const [params, setParams] = useSearchParams();
  const [reviewId, setReviewId] = useState(null);
  const [filters, setFilters] = useState({ project: '', role: '', status: '' });
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('date-desc');
  const view = sent ? 'sent' : 'received';
  const snapshot = useMemo(() => {
    try { return { received: [...collaborationStore.listReceivedJoinRequests(user.id), ...collaborationStore.listInvitations(user.id).map(receivedInvitation)], sent: collaborationStore.listMyJoinRequests(user.id), error: '', revision }; }
    catch (error) { return { received: [], sent: [], error: error.message, revision }; }
  }, [user.id, revision]);
  const projects = [...new Map(snapshot[view].map(item => [item.projectId, item.project.name])).entries()];
  const roles = [...new Set(snapshot[view].map(requestedRole))].sort().map(role => [role, role]);
  const needle = search.trim().toLocaleLowerCase();
  const items = snapshot[view].filter(item => matchesFilter(filters.project, item.projectId)
    && matchesFilter(filters.role, requestedRole(item))
    && matchesFilter(filters.status, ['accepted', 'approved', 'resolved'].includes(item.status) ? 'accepted' : item.status)
    && (!needle || [item.applicantName, item.project.name, missionName(item), requestedRole(item)].join(' ').toLocaleLowerCase().includes(needle))).sort((a, b) => {
      const value = item => ({ project: item.project.name, mission: missionName(item), from: item.applicantName, owner: item.project.created_by || 'Roadmap owner', role: requestedRole(item), allocation: item.opportunity?.allocationPercentage, status: ['approved', 'accepted', 'resolved'].includes(item.status) ? 'accepted' : item.status, date: Date.parse(item.createdAt) || null })[sort.split('-')[0]];
      return compareCollectionValues(value(a), value(b), sort.endsWith('desc')) || a.id.localeCompare(b.id);
    });
  const pages = Math.max(1, Math.ceil(items.length / PROJECTS_PER_PAGE));
  const requestedPage = Number(params.get('page') || 1);
  const page = Math.min(pages, Math.max(1, Number.isSafeInteger(requestedPage) ? requestedPage : 1));
  const from = items.length ? (page - 1) * PROJECTS_PER_PAGE + 1 : 0;
  const to = Math.min(items.length, page * PROJECTS_PER_PAGE);
  const reviewRequest = snapshot[view].find((request) => request.id === reviewId);
  const updatePage = (nextPage) => setParams((current) => {
    const next = new URLSearchParams(current);
    if (nextPage > 1) next.set('page', String(nextPage)); else next.delete('page');
    return next;
  }, { replace: true });
  return <section className="roadmap-invitations" aria-label={sent ? 'Sent Requests' : 'Invitations'}>
    <div className="mission-collection-heading">
      <h2>{sent ? 'Sent Requests' : 'Invitations'}</h2>
      <CollectionToolbar description={sent ? "Track your requests to join missions." : "Review invitations and mission requests."} label={sent ? 'sent requests' : 'invitations'} search={search} onSearch={value => { setSearch(value); updatePage(1); }} values={filters} fields={[
        { key: 'project', label: 'Project', options: [['', 'All projects'], ...projects] },
        { key: 'role', label: 'Role', options: [['', 'All roles'], ...roles] },
        { key: 'status', label: 'Status', options: [['', 'All statuses'], ['pending', 'Pending'], ['accepted', 'Accepted'], ['declined', 'Declined']] },
      ]} onApply={next => { setFilters(next); updatePage(1); }} />
    </div>
    <div className="mission-request-results">
      {snapshot.error && <p className="roadmap-team-error" role="alert">{snapshot.error}</p>}
      {items.length ? <><div className="projects-list"><table className={`projects-table mission-requests-table${sent ? ' mission-requests-table--sent' : ''}`}><caption className="projects-sr-only">{view === 'received' ? 'Received Requests' : 'Sent Requests'}</caption>
        {sent && <colgroup>{['project', 'mission', 'owner', 'role', 'allocation', 'status'].map(field => <col key={field} className={`requests-column--${field}`} />)}</colgroup>}
        <thead><tr>
        {[...(sent ? [] : [['from', 'From']]), ['project', 'Project / roadmap'], ['mission', 'Mission'], ...(sent ? [['owner', 'Owner']] : []), ['role', 'Requested role'], ['allocation', 'Percentage allocated'], ['status', 'Status']].map(([field, label]) => <SortColumn key={field} field={field} label={label} accessory={field === 'allocation' ? <PercentageAllocated iconOnly /> : undefined} sort={sort} onSort={value => { setSort(value); updatePage(1); }} />)}
        {!sent && <th scope="col"><span className="projects-sr-only">Response</span></th>}
      </tr></thead><tbody>{items.slice(from - 1, to).map((request) => <RequestRow key={`${user.id}:${request.id}`} request={request} user={user} received={view === 'received'} onReview={setReviewId} />)}</tbody></table></div>
        <ProjectsPagination total={items.length} from={from} to={to} page={page} pages={pages} onPageChange={updatePage} />
      </> : !snapshot.error && <div className="roadmap-collaboration-empty">{needle || Object.values(filters).some(Boolean) ? 'No requests match your search or filters.' : view === 'received' ? 'No received requests yet. Publish a mission opportunity to invite applicants to your roadmap.' : <>No sent requests yet. <Link to="/roadmap?view=available">Browse Opportunities<ArrowRight size={14} aria-hidden="true" /></Link></>}</div>}
    </div>
    {reviewRequest && <RequestReview key={`${view}:${reviewRequest.id}`} request={reviewRequest} user={user} received={view === 'received'} onClose={() => setReviewId(null)} />}
  </section>;
}
