import { Link } from 'react-router-dom';
import { Bell, ArrowRight, Mail } from 'lucide-react';
import { useAuth } from '../../../hooks/use_auth.js';
import { collaborationStore } from '../services/roadmap_collaboration.js';
import { useCollaborationVersion, collaborationDate } from '../components/collaboration_ui.js';
import './RoadmapNotifications.css';

export function RoadmapNotifications() {
  const { user } = useAuth();
  useCollaborationVersion();
  let items = []; let error = '';
  if (user?.role === 'founder') {
    try { items = collaborationStore.listInvitations(user.id); } catch (err) { error = err.message; }
  }
  return <section className="mission-notifications" aria-labelledby="mission-notifications-title">
    <header><Bell size={22} aria-hidden="true" /><div><h2 id="mission-notifications-title">Your notifications</h2><p>Mission invitations and their latest status.</p></div></header>
    {error && <p role="alert">{error}</p>}
    {!items.length && !error && <p className="mission-notifications-empty">You have no invitations yet. New invitations will appear here.</p>}
    <ul>{items.map(invitation => <li key={invitation.id} className={invitation.status === 'pending' ? 'is-pending' : ''}>
      <Mail size={20} aria-hidden="true" /><div><h3>{invitation.missionName || 'Team invitation'}</h3><p><strong>{invitation.inviter?.full_name || invitation.project.created_by}</strong> invited you to {invitation.project.name}{invitation.missionRole ? ` as ${invitation.missionRole}` : ''}.{Number.isInteger(invitation.allocationPercentage) ? ` Allocation: ${invitation.allocationPercentage}%.` : ''}</p><small>{collaborationDate(invitation.createdAt)}  |  {invitation.status === 'pending' ? 'Awaiting your response' : invitation.status === 'declined' ? 'Declined' : 'Accepted'}</small><Link to="/roadmap?view=available&section=invitations">View invitation<ArrowRight size={14} aria-hidden="true" /></Link></div>
    </li>)}</ul>
  </section>;
}
