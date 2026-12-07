import { getMissionRewardSnapshot } from '../services/opportunity_rewards.js';
import { localStore } from '../../../services/storage/local_storage.js';
import { MissionAttachmentList } from './MissionAttachmentList.jsx';
import { DraftSavedNotice } from './DraftSavedNotice.jsx';
import { hasMissionDraftContent } from '../services/mission_draft.js';
import { MissionContributionTabs } from './MissionContributionTabs.jsx';
import { MissionDialogHeader } from './MissionDialogHeader.jsx';
import { MissionDeliverablesForm } from './MissionDeliverablesForm.jsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Clock3 } from 'lucide-react';
import { roadmapUploadStore } from '../services/roadmap_upload_store.js';
import { openRoadmapDialog } from '../services/roadmap_dialog.js';
import { MissionSuccess } from './MissionSuccess.jsx';
import { MissionOpportunityPanel } from './MissionOpportunityPanel.jsx';
import { MissionBrief } from './MissionBrief.jsx';
import { missionIsComplete } from '../services/mission_brief.js';

export function MockMissionDialog({ project, userId, roadmap, mission, onClose, onComplete, onPublish, publishing = false, onBack }) {
  const dialogRef = useRef(null);
  const memberSubmission = roadmap.submissionsByMissionId?.[mission.id];
  const sharedMission = !project.memberView && (memberSubmission?.status === 'submitted' || memberSubmission?.workOwner === 'member' || Boolean(memberSubmission?.submittedBy));
  const [workView, setWorkView] = useState(sharedMission ? 'member' : 'mine');
  const ownWork = roadmap.founderWorkByMissionId?.[mission.id];
  const viewingOwnWork = sharedMission && workView === 'mine';
  const previous = viewingOwnWork ? ownWork : memberSubmission;
  const initialDraft = sharedMission ? ownWork : previous;
  const [notes, setNotes] = useState(initialDraft?.notes || '');
  const [url, setUrl] = useState(initialDraft?.url || '');
  const [savedFiles, setSavedFiles] = useState([]);
  const [savedFilesError, setSavedFilesError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(null);
  const completed = project.status === 'completed' || (viewingOwnWork ? ownWork?.status === 'completed' : sharedMission ? memberSubmission?.status === 'completed' : missionIsComplete(mission, roadmap, project));
  const submitted = !viewingOwnWork && !completed && (mission.state === 'submitted' || previous?.status === 'submitted');

  useEffect(() => {
    const dialog = dialogRef.current;
    return openRoadmapDialog(dialog);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let objectUrls = [];
    async function loadAttachments() {
      const references = previous?.attachments || [];
      if (!references.length) {
        setSavedFiles([]);
        setSavedFilesError('');
        return;
      }
      try {
        const stored = await roadmapUploadStore.read(references);
        const storedById = new Map(stored.map((entry) => [entry.id, entry]));
        const resolved = references.map((reference) => {
          const blob = reference.mockContent !== undefined
            ? new Blob([reference.mockContent], { type: reference.type })
            : storedById.get(reference.id)?.blob;
          if (!blob) throw new Error(`${reference.name} is no longer available in this browser.`);
          const url = URL.createObjectURL(blob);
          objectUrls.push(url);
          return { ...reference, url };
        });
        if (cancelled) objectUrls.forEach((url) => URL.revokeObjectURL(url));
        else {
          setSavedFiles(resolved);
          setSavedFilesError('');
        }
      } catch (loadError) {
        if (!cancelled) setSavedFilesError(loadError.message || 'Unable to load the uploaded mission files.');
      }
    }
    loadAttachments();
    return () => {
      cancelled = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [mission.id, previous?.attachments]);

  const approveSavedWork = async () => {
    if (project.memberView || completed || saving || !submitted) return;
    setSaving(true);
    setError('');
    try {
      await onComplete(mission.id, { notes: previous.notes, url: previous.url, attachments: previous.attachments, submissionMode: 'manual', workOwner: 'member-review' });
      setSuccess({ title: 'Mission Completed Successfully', message: 'The saved member work is approved and the roadmap progress has been updated.' });
    } catch (err) { setError(err.message || 'Unable to complete this mission. Please retry.'); }
    finally { setSaving(false); }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (saving || completed || submitted) return;
    setError('');
    setSaving(true);
    try {
      await onComplete(mission.id, { notes, url, attachments: [], submissionMode: 'manual', ...(viewingOwnWork ? { workOwner: 'founder' } : {}) });
      const reward = getMissionRewardSnapshot(localStore, project.owner_id || userId, project.id, mission.id, mission.labxPoints || 100);
      setSuccess(project.memberView
        ? {
          title: 'Work Saved',
          message: 'Your work is saved for founder review. Only the founder can finalize this mission.',
        }
        : {
          title: viewingOwnWork ? 'Your work submitted' : 'Mission Completed Successfully',
          message: `${Number((reward.founderRetainedPoints / (mission.labxPoints || 100) * 100).toFixed(2))}% awarded. Your mission contribution is saved.`,
        });
    } catch (submitError) {
      setError(submitError.message || 'Unable to save this prototype mission.');
      setSaving(false);
    }
  };

  const saveDraft = async () => {
    if (saving || completed || !viewingOwnWork || !hasMissionDraftContent({ notes, url })) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await onComplete(mission.id, { notes, url, attachments: [], submissionMode: 'manual', workOwner: 'founder', workStatus: 'draft' });
      setNotice(Date.now());
    } catch (err) { setError(err.message || 'Unable to save your draft.'); }
    finally { setSaving(false); }
  };

  return createPortal(<dialog ref={dialogRef} className="rmj-level-dialog rmj-mock-mission-dialog mission-reference-dialog" aria-labelledby="rmj-mock-mission-title"
    onCancel={(event) => event.preventDefault()}>
    <MissionDialogHeader memberNavigation={project.memberView} project={project} userId={userId} mission={mission} titleId="rmj-mock-mission-title" completed={completed} submitted={submitted} canPublish={!project.memberView && !missionIsComplete(mission, roadmap, project)} publishing={publishing} onBack={onBack} onPublish={onPublish} onClose={onClose} saving={saving} />
    {publishing && !project.memberView && <MissionOpportunityPanel project={project} mission={mission} roadmap={roadmap} userId={userId} onBack={onBack} />}
    <div className="rmj-mock-mission-content">
      {sharedMission && <MissionContributionTabs active={workView === 'mine' ? 'founder' : 'members'} disabled={saving} onSelect={next => { setWorkView(next === 'founder' ? 'mine' : 'member'); setError(''); setNotice(''); }} />}
      <MissionBrief project={project} mission={mission} userId={userId} editable={!project.memberView && !missionIsComplete(mission, roadmap, project)} />
      {completed ? <>
        <div className="rmj-mock-awarded"><CheckCircle2 size={18} /><strong>Mission Conquered &amp; Verified! {project.memberView ? Number.isFinite(project.allocationPercentage) ? project.allocationPercentage + '% awarded.' : 'Mission verified.' : Number(((previous?.labxPointsAwarded ?? mission.labxPoints ?? 100) / (mission.labxPoints || 100) * 100).toFixed(2)) + '% awarded.'}</strong></div>
        {previous?.url && <p><a href={previous.url} target="_blank" rel="noopener noreferrer">Open artifact</a></p>}
        {previous?.notes && <section className="rmj-mock-submission"><h3>Submitted work</h3><p>{previous.notes}</p></section>}
        {savedFilesError && <p className="rmj-mock-error" role="alert">{savedFilesError}</p>}
        {savedFiles.length > 0 && <section className="rmj-mock-submission"><h3>Uploaded deliverables</h3><MissionAttachmentList files={savedFiles} /></section>}

      </> : submitted ? <>
        <div className="rmj-mock-submitted"><Clock3 size={18} /><strong>Submitted to founder · Awaiting review</strong></div>
        {previous?.submittedBy && <p className="rmj-mock-submitted-by">Submitted by <strong>{previous.submittedBy}</strong></p>}
        {previous?.url && <p><a href={previous.url} target="_blank" rel="noopener noreferrer">Open artifact</a></p>}
        {previous?.notes && <section className="rmj-mock-submission"><h3>Submitted work</h3><p>{previous.notes}</p></section>}
        {savedFilesError && <p className="rmj-mock-error" role="alert">{savedFilesError}</p>}
        {savedFiles.length > 0 && <section className="rmj-mock-submission"><h3>Uploaded deliverables</h3><MissionAttachmentList files={savedFiles} /></section>}
        <p className="mission-completed-label">Saved for founder review.</p>
        {!project.memberView && <div className="rmj-mock-actions"><button type="button" className="rmj-launch-button" disabled={saving} onClick={approveSavedWork}>{saving ? 'Saving...' : 'Approve and complete mission'}</button></div>}
        {error && <p className="rmj-mock-error" role="alert">{error}</p>}
      </> : <MissionDeliverablesForm id="rmj-mission" notes={notes} url={url} onNotes={setNotes} onUrl={setUrl} onSubmit={submit} saving={saving} error={error} actionLabel={project.memberView ? 'Save work' : 'Transmit Mission Deliverable'}>{viewingOwnWork && <button type="button" className="rm-button" disabled={saving || !hasMissionDraftContent({ notes, url })} onClick={saveDraft}>Save draft</button>}</MissionDeliverablesForm>
      }
      <DraftSavedNotice savedAt={notice} />
    </div>
    {success && <MissionSuccess {...success} onReturn={onClose} />}
  </dialog>, document.body);
}
