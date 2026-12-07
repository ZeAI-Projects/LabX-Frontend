import { PersonLink } from '../../../components/common/PersonLink.jsx'
import { GridText } from '../../../components/common/GridText.jsx'
import { compareCollectionValues } from '../services/collection_sort.js';
import { formatOfferedPercentage } from '../services/opportunity_rewards.js';
import { PercentageAllocated } from '../components/PercentageAllocated.jsx';
import { MissionDialogHeader } from '../components/MissionDialogHeader.jsx';
import { MissionBrief } from '../components/MissionBrief.jsx';
import { CollectionToolbar } from '../components/CollectionToolbar.jsx';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, Clock3, Coins, X } from 'lucide-react';
import { useAuth } from '../../../hooks/use_auth.js';
import { ProjectsPagination, SortColumn } from '../../projects/components/ProjectsCollectionControls.jsx';
import { PROJECTS_PER_PAGE, matchesFilter, filterValues } from '../../projects/services/project_list.js';
import { collaborationStore } from '../services/roadmap_collaboration.js';
import { CollaborationFeedback } from '../components/CollaborationPortal.jsx';
import { useCollaborationAction, useCollaborationVersion } from '../components/collaboration_ui.js';
import '../components/RoadmapTeam.css';
import './RoadmapOpportunities.css';

const missionName = (opportunity) => opportunity.mission?.name || opportunity.missionName || opportunity.title;
const ownerName = (opportunity) => opportunity.founder?.full_name || opportunity.project?.created_by || 'Roadmap owner';
const roadmapName = (opportunity) => opportunity.roadmapName || `${opportunity.project?.name || 'Project'} Roadmap`;
const requestStatusLabel = (status) => ({ pending: 'Pending', approved: 'Accepted', accepted: 'Accepted', resolved: 'Accepted', declined: 'Declined' })[status] || status;

export function RequestStatus({ status, acceptedLabel = 'Accepted' }) {
  const label = ['accepted', 'approved', 'resolved'].includes(status) ? acceptedLabel : requestStatusLabel(status);
  const Icon = label === 'Pending' ? Clock3 : label === 'Declined' ? X : Check;
  return <span className={`mission-request-status mission-request-status--${label.toLowerCase()}`}><Icon size={13} aria-hidden="true" />{label}</span>;
}

export function MissionOpportunityDetails({ opportunity }) {
  return <div className="mission-preview-details">
    <MissionBrief project={opportunity.project} mission={opportunity.mission || { id: opportunity.missionId, name: missionName(opportunity), description: opportunity.description }} ownerId={opportunity.ownerId || opportunity.project?.owner_id} />
    <dl className="mission-preview-context">
      <div><dt>Project</dt><dd>{opportunity.project?.name}</dd></div>
      <div><dt>Roadmap</dt><dd>{roadmapName(opportunity)}</dd></div>
      <div><dt>Founder / owner</dt><dd><PersonLink userId={opportunity.ownerId} name={ownerName(opportunity)} /></dd></div>
      <div><dt><PercentageAllocated label="Allocation(%)" percentage={opportunity.allocationPercentage} missionPoints={opportunity.actualMissionPoints ?? opportunity.mission?.labxPoints ?? 100} /></dt><dd className="mission-reward"><Coins size={16} aria-hidden="true" />{formatOfferedPercentage(opportunity.allocationPercentage)}</dd></div>
      {opportunity.rewardModel === 'equal-share' && opportunity.contributorCount > 0 && Number.isFinite(opportunity.rewardPoints) && <div><dt>Contributor points</dt><dd>{opportunity.rewardPoints} LabX points</dd></div>}
      {opportunity.contributorCapacity && <div><dt>Contributor places</dt><dd>{opportunity.filledPlaces || 0} / {opportunity.contributorCapacity}</dd></div>}
      <div><dt>Role</dt><dd>{opportunity.roles[0]}{opportunity.availableRoles && !opportunity.availableRoles.includes(opportunity.roles[0]) ? ' · Filled' : ''}</dd></div>
    </dl>
  </div>;
}

export function MissionOpportunityPreview({ opportunity, user, onClose, onChange }) {
  const titleId = useId();
  const messageId = useId();
  const dialogRef = useRef(null);
  const action = useCollaborationAction();
  const [message, setMessage] = useState('');
  const selectedRole = opportunity.roles[0] || '';
  const requests = (opportunity.ownRequests || (opportunity.ownRequest ? [opportunity.ownRequest] : []))
    .filter((request) => request.requestedRole === selectedRole);
  const ownRequest = requests.find((request) => request.status === 'pending')
    || requests.find((request) => ['approved', 'accepted', 'resolved'].includes(request.status)) || requests.at(-1);
  const pending = ownRequest?.status === 'pending';
  const approved = ['approved', 'accepted', 'resolved'].includes(ownRequest?.status);
  const owner = opportunity.ownerId === user.id;
  const completed = Boolean(opportunity.missionCompleted);
  const filled = opportunity.availableRoles && !opportunity.availableRoles.includes(selectedRole);
  const disabled = completed || action.busy || owner || pending || approved || filled || !selectedRole || opportunity.status !== 'published';

  useEffect(() => {
    const dialog = dialogRef.current;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  const join = (event) => {
    event.preventDefault();
    if (disabled) return;
    action.run(() => collaborationStore.requestToJoin(opportunity.id, {
      requestedRole: selectedRole,
      message: message.trim() || `I would like to join this mission as ${selectedRole}.`,
    }, user.id), 'Request Sent. Your request is Pending owner approval.', onChange);
  };

  return createPortal(<dialog ref={dialogRef} className="roadmap-team-dialog mission-opportunity-preview mission-reference-dialog" aria-labelledby={titleId}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <MissionDialogHeader allocation={opportunity} mission={{ ...opportunity.mission, name: missionName(opportunity) }} titleId={titleId} completed={completed} onClose={onClose} closeLabel="Close mission preview" />
    <div className="rm-dialog-content">
    <MissionOpportunityDetails opportunity={opportunity} />
    <form onSubmit={join}>
      {!owner && !pending && !approved && !filled && <div className="mission-preview-field"><label htmlFor={messageId}>Message to owner <span>(optional)</span></label><textarea id={messageId} value={message} maxLength={1500} rows={3} onChange={(event) => setMessage(event.target.value)} placeholder="Tell the owner how you can contribute." /></div>}
      {completed && <p className="roadmap-team-note">This mission is completed and no longer accepts new requests.</p>}
      {owner && <p className="roadmap-team-note">You own this roadmap. Review applications in Invitations.</p>}
      {ownRequest && <p className="mission-preview-request"><RequestStatus status={ownRequest.status} /><span>{pending ? 'The owner will review your request.' : approved ? 'Your membership and mission assignment are confirmed.' : 'You can send a new request for this role.'}</span></p>}
      <CollaborationFeedback action={action} />
      <footer className="mission-preview-actions">
        {approved && <Link className="roadmap-team-button" to="/roadmap?view=joined" onClick={onClose}>Joined as Member<ArrowRight size={14} aria-hidden="true" /></Link>}
        <button type="submit" className="roadmap-team-button roadmap-team-button--primary" disabled={disabled} aria-busy={action.busy}>{completed ? 'Completed' : action.busy ? 'Sending…' : pending ? 'Request Sent' : approved ? 'Accepted' : filled && !owner ? 'Role filled' : 'Join'}</button>
      </footer>
    </form>
    </div>
  </dialog>, document.body);
}

export function AvailableRoadmaps() {
  const { user } = useAuth();
  const revision = useCollaborationVersion();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState(null);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ project: '', role: '', founder: '' });
  const [sort, setSort] = useState('mission-asc');
  const snapshot = useMemo(() => {
    try { return { items: collaborationStore.listOpportunities(user.id).filter((item) => item.missionId && item.status === 'published').flatMap(item => item.roles.map(role => ({ ...item, listingKey: item.id + ':' + role, roles: [role], availableRoles: item.availableRoles.filter(value => value === role), ownRequests: item.ownRequests.filter(request => request.requestedRole === role), ownRequest: item.ownRequests.find(request => request.requestedRole === role && request.status === 'pending') || item.ownRequests.find(request => request.requestedRole === role) || null }))), error: '', revision }; }
    catch (error) { return { items: [], error: error.message, revision }; }
  }, [user.id, revision]);
  const needle = search.trim().toLocaleLowerCase();
  const items = snapshot.items.filter(item => (!needle || `${missionName(item)} ${item.project?.name} ${ownerName(item)} ${item.roles.join(' ')}`.toLocaleLowerCase().includes(needle))
    && matchesFilter(filters.project, item.projectId) && (!filters.role || filterValues(filters.role).some(role => item.roles.includes(role))) && matchesFilter(filters.founder, item.ownerId)).sort((a, b) => {
      const value = item => ({ mission: missionName(item), project: item.project.name, founder: ownerName(item), role: item.roles[0], allocation: item.allocationPercentage })[sort.split('-')[0]];
      return compareCollectionValues(value(a), value(b), sort.endsWith('desc')) || a.id.localeCompare(b.id);
    });
  const projects = [...new Map(snapshot.items.map(item => [item.projectId, item.project?.name])).entries()];
  const roles = [...new Set(snapshot.items.flatMap(item => item.roles))].sort().map(role => [role, role]);
  const pages = Math.max(1, Math.ceil(items.length / PROJECTS_PER_PAGE));
  const requestedPage = Number(searchParams.get('page') || 1);
  const page = Math.min(pages, Math.max(1, Number.isSafeInteger(requestedPage) ? requestedPage : 1));
  const from = items.length ? (page - 1) * PROJECTS_PER_PAGE + 1 : 0;
  const to = Math.min(items.length, page * PROJECTS_PER_PAGE);
  const selected = snapshot.items.find((item) => item.listingKey === selectedId);
  const updatePage = (value) => setSearchParams((current) => {
    const next = new URLSearchParams(current);
    if (value > 1) next.set('page', String(value)); else next.delete('page');
    return next;
  }, { replace: true });

  return <section className="roadmap-opportunities" aria-label="Browse Opportunities">
    <div className="mission-collection-heading">
      <h2>Browse Opportunities <span>{snapshot.items.length}</span></h2>
      <CollectionToolbar description="Find a mission and join its team." label="mission opportunities" search={search} onSearch={value => { setSearch(value); updatePage(1); }} values={filters} fields={[
        { key: 'project', label: 'Project', options: [['', 'All projects'], ...projects] },
        { key: 'role', label: 'Role', options: [['', 'All roles'], ...roles] },
        { key: 'founder', label: 'Founder', options: [['', 'All founders'], ...[...new Map(snapshot.items.map(item => [item.ownerId, ownerName(item)])).entries()]] },
      ]} onApply={next => { setFilters(next); updatePage(1); }} />
    </div>
    {snapshot.error && <p className="roadmap-team-error" role="alert">{snapshot.error}</p>}
    {items.length ? <><div className="projects-list" role="region" aria-label="Mission opportunities list" tabIndex={0}><table className="projects-table mission-requests-table mission-opportunities-table"><caption className="projects-sr-only">Mission opportunities</caption>
      <thead><tr>{[['mission', 'Mission'], ['project', 'Project'], ['founder', 'Founder'], ['role', 'Role'], ['allocation', 'Allocation(%)']].map(([field, label]) => <SortColumn key={field} field={field} label={label} accessory={field === 'allocation' ? <PercentageAllocated iconOnly /> : undefined} sort={sort} onSort={value => { setSort(value); updatePage(1); }} />)}</tr></thead>
      <tbody>{items.slice(from - 1, to).map(opportunity => <tr className="project-row mission-opportunity-row mission-clickable-row" key={opportunity.listingKey} tabIndex={0} aria-label={`Open ${missionName(opportunity)} in ${opportunity.project?.name}`} onClick={() => setSelectedId(opportunity.listingKey)} onKeyDown={event => { if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); setSelectedId(opportunity.listingKey); } }}>
        <th scope="row" data-label="Mission"><button className="project-row__title-link" type="button" onClick={() => setSelectedId(opportunity.listingKey)}><GridText>{missionName(opportunity)}</GridText></button></th>
        <td data-label="Project"><div className="mission-request-cell"><strong><GridText>{opportunity.project?.name}</GridText></strong><small><GridText>{roadmapName(opportunity)}</GridText></small></div></td>
        <td data-label="Founder"><PersonLink userId={opportunity.ownerId} name={ownerName(opportunity)}><GridText>{ownerName(opportunity)}</GridText></PersonLink></td>
        <td data-label="Role"><div className="mission-role-tags"><span><GridText>{opportunity.roles[0]}</GridText></span></div></td>
        <td data-label="Allocation(%)"><span className="mission-reward">{formatOfferedPercentage(opportunity.allocationPercentage)}</span></td>
      </tr>)}</tbody></table></div><ProjectsPagination itemLabel="missions" total={items.length} from={from} to={to} page={page} pages={pages} onPageChange={updatePage} /></> : !snapshot.error && <div className="roadmap-collaboration-empty">{needle || Object.values(filters).some(Boolean) ? 'No missions match your search or filters.' : 'No mission opportunities have been published yet. Roadmap owners can publish opportunities from a mission popup.'}</div>}
    {selected && <MissionOpportunityPreview key={`${user.id}:${selected.id}`} opportunity={selected} user={user} onClose={() => setSelectedId(null)} />}
  </section>;
}
