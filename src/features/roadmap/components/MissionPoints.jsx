import { Coins } from 'lucide-react';
import { useAuth } from '../../../hooks/use_auth.js';
import { collaborationStore } from '../services/roadmap_collaboration.js';
import { useCollaborationVersion } from './collaboration_ui.js';
import './MissionPoints.css';

export function MissionPoints({ mission, project, allocation, showMissionTotal = false, className = 'mission-pill-points' }) {
  const { user } = useAuth();
  useCollaborationVersion();
  const ownerId = project?.owner_id || allocation?.ownerId;
  const isOwner = !allocation && (ownerId ? ownerId === user?.id : Boolean(project && !project.memberView));
  const total = allocation?.actualMissionPoints ?? mission.labxPoints ?? 100;
  let share = allocation;
  if (!showMissionTotal && !share && !isOwner && project && user) {
    try { share = collaborationStore.listMyAssignments(user.id).find(item => item.projectId === project.id && item.missionId === mission.id && (!ownerId || item.ownerId === ownerId)); } catch { /* Parent handles unavailable roadmaps. */ }
  }
  const percentage = share?.allocationPercentage ?? project?.allocationPercentage;
  const points = isOwner || showMissionTotal ? total : Number.isFinite(share?.rewardPoints) ? share.rewardPoints
    : Number.isFinite(percentage) ? Math.floor(total * 50 * Math.round(percentage * 100) / 10000) / 100 : null;
  return <span className={className}><Coins size={13} aria-hidden="true" />{Number.isFinite(points) ? points + ' LabX points' : 'Allocation pending'}</span>;
}
