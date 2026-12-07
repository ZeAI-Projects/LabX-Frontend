import { MissionAttachmentList } from './MissionAttachmentList.jsx';
import { DraftSavedNotice } from './DraftSavedNotice.jsx';
import { hasMissionDraftContent } from '../services/mission_draft.js';
import { useSearchParams } from 'react-router-dom';
import { MissionContributionTabs } from './MissionContributionTabs.jsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { roadmapStore } from '../services/roadmap_store.js';
import { openRoadmapDialog } from '../services/roadmap_dialog.js';
import { MemberMissionDialog } from './MemberMissionDialog.jsx';
import { MissionSuccess } from './MissionSuccess.jsx';
import { MissionOpportunityPanel } from './MissionOpportunityPanel.jsx';
import { MissionBrief } from './MissionBrief.jsx';
import { MissionDialogHeader } from './MissionDialogHeader.jsx';
import { MissionDeliverablesForm } from './MissionDeliverablesForm.jsx';
import { missionIsComplete } from '../services/mission_brief.js';

export function MissionDialog(props) {
  const [params, setParams] = useSearchParams();
  const hasMemberWork = Boolean(props.roadmap.missionWorkflowsById?.[props.mission.id]);
  const founderView = props.isOwner && (params.get('work') === 'founder' || !hasMemberWork);
  const selectContribution = view => setParams(current => {
    const next = new URLSearchParams(current);
    if (view === 'founder') next.set('work', 'founder'); else next.delete('work');
    next.delete('panel');
    return next;
  }, { replace: true });
  const shared = { ...props, showContributionTabs: props.isOwner && hasMemberWork, onContributionChange: selectContribution };
  return founderView ? <OwnerMissionDialog {...shared} /> : <MemberMissionDialog {...shared} />;
}

function OwnerMissionDialog({ project, ownerId, userId, mission, roadmap, onClose, onChange, isOwner, onPublish, publishing = false, onBack, showContributionTabs, onContributionChange }) {
  const dialogRef = useRef(null);
  const ownWork = roadmap.founderWorkByMissionId?.[mission.id];
  const legacySubmission = roadmap.submissionsByMilestone[mission.id];
  const previous = ownWork?.submission || (legacySubmission?.submittedBy === ownerId ? legacySubmission : null);
  const draft = ownWork?.draft || previous;
  const [notes, setNotes] = useState(draft?.notes || '');
  const [url, setUrl] = useState(draft?.url || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(null);
  const [notice, setNotice] = useState('');
  const completed = ownWork?.status === 'completed' || previous?.status === 'approved' || project.status === 'completed';
  const missionCompleted = missionIsComplete(mission, roadmap, project);
  useEffect(() => openRoadmapDialog(dialogRef.current), []);
  function saveDraft() {
    if (completed) return true;
    if (!hasMissionDraftContent({ notes, url })) return false;
    try {
      const next = roadmapStore.saveFounderMissionDraft(project.id, ownerId, mission.id, { notes, url, submissionMode: 'manual' }, userId);
      onChange(next); setError(''); setNotice(Date.now()); return true;
    } catch (err) { setError(err.message || 'Unable to save your draft.'); return false; }
  }
  function switchContribution(view) {
    if (view === 'founder' || !hasMissionDraftContent({ notes, url }) || saveDraft()) onContributionChange(view);
  }
  function submit(event) {
    event.preventDefault();
    if (saving || completed) return;
    setError(''); setSaving(true);
    try {
      const next = roadmapStore.submitMission(project.id, ownerId, mission.id, { notes, url, submissionMode: 'manual' }, userId);
      onChange(next);
      const awarded = next.founderWorkByMissionId?.[mission.id]?.submission?.labxPointsAwarded;
      setSuccess({ title: showContributionTabs ? 'Your work submitted' : 'Mission Completed Successfully', message: Number.isFinite(awarded) ? `${Number((awarded / (mission.labxPoints || 100) * 100).toFixed(2))}% awarded. Your mission contribution is saved.` : showContributionTabs ? 'Your contribution is saved. Member submissions remain separate and available for review.' : next.isComplete ? 'Your roadmap is complete.' : 'Your deliverable is saved and your next mission is ready.' });
    } catch (err) { setError(err.message || 'Unable to save this submission. Please try again.'); }
    finally { setSaving(false); }
  }
  return createPortal(<dialog ref={dialogRef} className="rm-dialog mission-reference-dialog" aria-labelledby="mission-dialog-title" onCancel={event => event.preventDefault()}>
    <MissionDialogHeader project={project} userId={userId} mission={mission} titleId="mission-dialog-title" completed={completed} canPublish={isOwner && !missionCompleted} publishing={publishing} onBack={onBack} onPublish={onPublish} onClose={onClose} saving={saving} />
    {publishing && isOwner && <MissionOpportunityPanel project={project} mission={mission} roadmap={roadmap} userId={userId} onBack={onBack} onChange={onChange} />}
    <div className="rm-dialog-content">
      {showContributionTabs && <MissionContributionTabs active="founder" onSelect={switchContribution} disabled={saving} />}
      {showContributionTabs && <p className="mission-founder-notice">Your work is saved separately from each member's submission.</p>}
      <MissionBrief project={project} mission={mission} ownerId={ownerId} userId={userId} editable={isOwner && !missionCompleted} />
      {completed ? previous && <section className="rm-submitted-work"><h3>Submitted work</h3><p>{previous.notes}</p>{previous.url && <a href={previous.url} target="_blank" rel="noopener noreferrer">Open artifact</a>}{previous.file && <MissionAttachmentList files={[previous.file]} />}</section>
        : <MissionDeliverablesForm id="mission" notes={notes} url={url} onNotes={setNotes} onUrl={setUrl} onSubmit={submit} saving={saving} error={error}><button className="rm-button" type="button" disabled={saving || !hasMissionDraftContent({ notes, url })} onClick={saveDraft}>Save draft</button></MissionDeliverablesForm>}
      <DraftSavedNotice savedAt={notice} />
    </div>
    {success && <MissionSuccess {...success} onReturn={onClose} />}
  </dialog>, document.body);
}
