import { MissionAttachmentList } from './MissionAttachmentList.jsx';
import { DraftSavedNotice } from './DraftSavedNotice.jsx';
import { hasMissionDraftContent } from '../services/mission_draft.js';
import { MissionContributionTabs } from './MissionContributionTabs.jsx';
import { formatRoadmapDate } from '../../projects/services/project_list.js';
import { MissionDialogHeader } from './MissionDialogHeader.jsx';
import { MissionDeliverablesForm } from './MissionDeliverablesForm.jsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock3, FlaskConical, History, RotateCcw, Upload } from 'lucide-react';
import { roadmapStore } from '../services/roadmap_store.js';
import { openRoadmapDialog } from '../services/roadmap_dialog.js';
import { MISSION_WORKFLOW_LABELS } from '../services/mission_review.js';
import { MissionSuccess } from './MissionSuccess.jsx';
import { MissionOpportunityPanel } from './MissionOpportunityPanel.jsx';
import { MissionBrief } from './MissionBrief.jsx';
import { missionIsComplete } from '../services/mission_brief.js';
import './MemberMissionDialog.css';

const formatDate = formatRoadmapDate;
const reviewLabel = { pending: 'Awaiting founder review', under_review: 'Under Founder Review', approved: 'Founder Approved', changes_requested: 'Changes Requested' };

function Evidence({ payload }) {
  if (!payload) return null;
  return <div className="mr-evidence"><p>{payload.notes}</p>{payload.url && <a href={payload.url} target="_blank" rel="noopener noreferrer">Open evidence link ↗</a>}{payload.file && <MissionAttachmentList files={[payload.file]} />}</div>;
}

export function MemberMissionDialog({ project, ownerId, userId, mission, roadmap, onClose, onChange, isOwner, onPublish, publishing = false, onBack, showContributionTabs, onContributionChange }) {
  const [, setSearchParams] = useSearchParams();
  const work = roadmap.missionWorkflowsById?.[mission.id] || { status: 'assigned', latestVersion: 0, versions: [], evaluationJobs: [], history: [] };
  const assignments = Object.values(roadmap.missionWorkflowsByAssignment || {}).filter((item) => item.missionId === mission.id);
  const latest = work.versions.at(-1);
  const job = work.evaluationJobs.at(-1);
  const completedWork = project.status === 'completed' || (work.status === 'completed' && job?.result?.outcome === 'meets_requirements');
  const draft = work.draft || latest?.payload || {};
  const [notes, setNotes] = useState(draft.notes || '');
  const [url, setUrl] = useState(draft.url || '');
  const [file] = useState(draft.file || null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [notice, setNotice] = useState('');
  const [draftSavedAt, setDraftSavedAt] = useState(null);
  const [success, setSuccess] = useState(null);
  const [saving, setSaving] = useState('');
  const [uploadConfirm, setUploadConfirm] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const dialogRef = useRef(null);
  const editable = !completedWork && !isOwner && ['in_progress', 'revision_in_progress'].includes(work.status);
  const reviewable = !completedWork && isOwner && ['submitted', 'resubmitted', 'under_review'].includes(work.status);
  const approved = latest?.review.status === 'approved';
  const canRevise = !completedWork && !isOwner && (['awaiting_upload', 'founder_approved', 'failed', 'changes_requested'].includes(work.status) || work.status === 'completed' && job?.result?.outcome === 'needs_improvement');

  useEffect(() => {
    const dialog = dialogRef.current;
    mounted.current = true;
    const closeDialog = openRoadmapDialog(dialog);
    return () => { mounted.current = false; closeDialog(); };
  }, []);

  useEffect(() => {
    if (isOwner || completedWork || work.status !== 'assigned') return undefined;
    const timer = window.setTimeout(() => {
      try {
        onChange(roadmapStore.startMission(project.id, ownerId, mission.id, userId, work.assignmentId));
      } catch (err) {
        setError(err.message || 'Unable to start this mission. Please try again.');
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isOwner, mission.id, onChange, ownerId, project.id, userId, work.status, work.assignmentId, completedWork]);

  async function perform(label, action, successMessage = '', acknowledgement = null) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(label); setError(''); setFields({}); setNotice('');
    try {
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (!mounted.current) return;
      const result = action();
      onChange(result);
      if (successMessage === 'Draft saved.') setDraftSavedAt(Date.now());
      else setNotice(successMessage);
      if (acknowledgement) setSuccess(acknowledgement);
    } catch (err) { if (mounted.current) { setError(err.message || 'Unable to save. Your work is preserved; please retry.'); setFields(err.fields || {}); } }
    finally { inFlight.current = false; if (mounted.current) setSaving(''); }
  }
  const args = [project.id, ownerId, mission.id];
  const submittedPayload = () => ({ notes, url, file, submissionMode: 'manual' });
  function submit(event) {
    event.preventDefault();
    perform('Sending to founder…', () => {
      return roadmapStore.submitToFounder(...args, submittedPayload(), userId, work.assignmentId);
    }, 'Submission saved. The founder can now review this version.', {
      title: 'Work Saved',
      message: 'Your work is saved for founder review. Only the founder can finalize this mission.',
    });
  }
  const advance = (action) => perform('Updating evaluation…', () => roadmapStore.advanceEvaluation(...args, { jobId: job.id, action, assignmentId: work.assignmentId }, userId));
  const fieldError = (key) => fields[key] ? <small id={`mr-${key}-error`} className="rm-error" role="alert">{fields[key]}</small> : null;

  return createPortal(<dialog ref={dialogRef} className="rm-dialog mr-dialog mission-reference-dialog" aria-labelledby="member-mission-title" onCancel={(event) => event.preventDefault()}>
    <MissionDialogHeader memberNavigation={!isOwner} project={project} userId={userId} mission={mission} titleId="member-mission-title" completed={completedWork} submitted={['submitted', 'resubmitted', 'under_review'].includes(work.status)} canPublish={isOwner && !missionIsComplete(mission, roadmap, project)} publishing={publishing} onBack={onBack} onPublish={onPublish} onClose={onClose} saving={Boolean(saving)} />
    {publishing && isOwner && <MissionOpportunityPanel project={project} mission={mission} roadmap={roadmap} userId={userId} onBack={onBack} onChange={onChange} />}
    <div className="rm-dialog-content" aria-busy={Boolean(saving)}>
      {showContributionTabs && <MissionContributionTabs active="members" onSelect={onContributionChange} disabled={Boolean(saving)} />}
      <MissionBrief project={project} mission={mission} ownerId={ownerId} userId={userId} editable={isOwner && !missionIsComplete(mission, roadmap, project)} />
      {assignments.length > 1 && <div className="rm-field mr-assignment-selector"><label htmlFor="mr-assigned-contributor">Assigned contributor / role</label><select id="mr-assigned-contributor" value={work.assignmentId || ''} disabled={Boolean(saving)} onChange={(event) => {
        const assignmentId = event.target.value;
        setSearchParams((params) => { const next = new URLSearchParams(params); next.set('assignment', assignmentId); return next; }, { replace: true });
      }}>{assignments.map((assignment) => <option key={assignment.assignmentId} value={assignment.assignmentId}>{assignment.memberName || assignment.memberId} · {assignment.role || 'Member'}</option>)}</select><p>View the selected contributor’s work, submission, and review status.</p></div>}
      <div className="mr-status-row" role="status" aria-live="polite"><span className={`mr-status is-${work.status}`}><Clock3 size={15} />{MISSION_WORKFLOW_LABELS[work.status] || work.status}</span><span>{work.memberName || 'Assigned member'}{work.role && ` · ${work.role}`} · {work.latestVersion ? `Latest: version ${work.latestVersion}` : 'No submission yet'}</span></div>
      {!isOwner && work.status === 'assigned' && <div className="mr-action-card"><h3>Your assigned mission</h3><p>This mission will be marked as in progress while you view it.</p>{error && <button className="rm-button rm-button-primary" disabled={Boolean(saving)} onClick={() => perform('Starting mission…', () => roadmapStore.startMission(...args, userId, work.assignmentId))}>Retry opening mission<ArrowRight size={15} /></button>}</div>}
      {isOwner && ['assigned', 'in_progress', 'revision_in_progress'].includes(work.status) && <div className="mr-action-card"><h3>{work.status === 'revision_in_progress' ? 'Member Revises Mission' : 'Waiting for member submission'}</h3><p>{work.memberName || 'Your team member'} can submit evidence from their assigned missions. A version will appear here for review when submitted.</p></div>}
      {latest?.review.feedback && <section className="mr-feedback"><h3>Founder feedback · version {latest.version}</h3><p>{latest.review.feedback}</p></section>}
      {!isOwner && ['submitted', 'resubmitted', 'under_review'].includes(work.status) && <div className="mr-action-card"><h3>Awaiting founder review</h3><p>Version {latest.version} was submitted on {formatDate(latest.submittedAt)}. Its evidence is frozen while your founder reviews it.</p></div>}
      {canRevise && <div className="mr-action-card"><h3>Member Revises Mission</h3><p>A revision creates a new submission version and needs founder review before another AI upload.</p><button className="rm-button" disabled={Boolean(saving)} onClick={() => perform('Starting revision…', () => roadmapStore.startRevision(...args, latest.version, userId, work.assignmentId))}><RotateCcw size={15} />Revise mission</button></div>}

      {editable && <MissionDeliverablesForm id="mr" notes={notes} url={url} onNotes={setNotes} onUrl={setUrl} onSubmit={submit} saving={Boolean(saving)} error={error} actionLabel={work.latestVersion ? 'Save revised work' : 'Save work'}>
        <button type="button" className="rm-button" disabled={Boolean(saving) || !hasMissionDraftContent(submittedPayload())} onClick={() => perform('Saving draft...', () => roadmapStore.saveMissionDraft(...args, submittedPayload(), userId, work.assignmentId), 'Draft saved.')}>Save draft</button>
      </MissionDeliverablesForm>}

      {latest && <section className="mr-submission"><div className="mr-section-title"><h3>{isOwner ? 'Mission Review and Approval' : 'Latest submitted evidence'}</h3><span>Version {latest.version} · {reviewLabel[latest.review.status]}</span></div><p className="mr-small">Submitted by {work.memberName || work.memberId} · {formatDate(latest.submittedAt)}</p><Evidence payload={latest.payload} />
        {reviewable && <><div className="rm-field"><label htmlFor="mr-feedback">Actionable feedback <span className="rm-optional">Required when requesting changes</span></label><textarea id="mr-feedback" rows={3} disabled={Boolean(saving)} value={feedback} onChange={(event) => setFeedback(event.target.value)} aria-invalid={Boolean(fields.feedback)} aria-describedby={fields.feedback ? 'mr-feedback-error' : undefined} placeholder="Explain what should change and what evidence would help." />{fieldError('feedback')}</div><div className="mr-actions">{work.status !== 'under_review' && <button className="rm-button" disabled={Boolean(saving)} onClick={() => perform('Opening founder review…', () => roadmapStore.beginReview(...args, { version: latest.version, submissionId: latest.id, assignmentId: work.assignmentId }, userId))}>Start founder review</button>}<button className="rm-button" disabled={Boolean(saving)} onClick={() => perform('Saving requested changes…', () => roadmapStore.reviewSubmission(...args, { version: latest.version, submissionId: latest.id, decision: 'changes_requested', feedback, assignmentId: work.assignmentId }, userId))}><RotateCcw size={15} />Request Changes</button><button className="rm-button rm-button-primary" disabled={Boolean(saving)} onClick={() => perform('Approving this version…', () => roadmapStore.reviewSubmission(...args, { version: latest.version, submissionId: latest.id, decision: 'approved', feedback, assignmentId: work.assignmentId }, userId))}><CheckCircle2 size={15} />Approve Submission</button></div></>}
      </section>}

      {!completedWork && approved && ['awaiting_upload', 'founder_approved'].includes(work.status) && <section className="mr-action-card"><h3>Founder Uploads Approved Mission Submission</h3><p><strong>Founder Approved · version {latest.version}</strong></p><p>Awaiting AI Upload. The approved evidence above is the exact snapshot prepared for evaluation.</p>{isOwner ? <>{!uploadConfirm ? <button className="rm-button rm-button-primary" disabled={Boolean(saving)} onClick={() => setUploadConfirm(true)}><Upload size={16} />Upload Approved Submission for AI Evaluation</button> : <div className="mr-confirm"><p>Confirm upload for <strong>{project.name} / {mission.name}</strong>, member <strong>{work.memberName || work.memberId}</strong>, version <strong>{latest.version}</strong>.</p><p>The notes, evidence link, and file metadata displayed above will be copied unchanged. </p><div className="mr-actions"><button className="rm-button" disabled={Boolean(saving)} onClick={() => setUploadConfirm(false)}>Cancel</button><button className="rm-button rm-button-primary" disabled={Boolean(saving)} onClick={() => perform('Preparing approved upload…', () => roadmapStore.beginApprovedUpload(...args, { version: latest.version, submissionId: latest.id, assignmentId: work.assignmentId }, userId))}>Confirm approved upload<Upload size={15} /></button></div></div>}</> : <p>Your founder will upload this approved version as a separate step.</p>}</section>}

      {job && job.status !== 'superseded' && <section className="mr-evaluation"><h3><FlaskConical size={20} />Simulated AI evaluation</h3><div className="mr-evaluation-states" aria-label="AI evaluation states">{['awaiting_upload', 'uploading', 'queued', 'evaluating', 'completed', 'failed'].map((status) => <span key={status} aria-current={work.status === status ? 'step' : undefined} className={work.status === status ? 'is-current' : ''}>{MISSION_WORKFLOW_LABELS[status]}</span>)}</div><p>Approved version {job.version} · {work.memberName || work.memberId} · {project.name}</p>
        {job.error && <p className="rm-error" role="alert">{job.error}</p>}
        {isOwner && !completedWork && ['uploading', 'queued', 'evaluating'].includes(job.status) && <div className="mr-simulation"><strong>Evaluation controls</strong><p>Manage the current evaluation step.</p><div className="mr-actions">{job.status === 'uploading' && <><button className="rm-button rm-button-primary" disabled={Boolean(saving)} onClick={() => advance('queue')}>Finish upload</button><button className="rm-button" disabled={Boolean(saving)} onClick={() => advance('fail_upload')}>Mark upload failed</button></>}{job.status === 'queued' && <button className="rm-button rm-button-primary" disabled={Boolean(saving)} onClick={() => advance('evaluate')}>Start evaluation</button>}{job.status === 'evaluating' && <><button className="rm-button rm-button-primary" disabled={Boolean(saving)} onClick={() => advance('complete_meets')}>Mark requirements met</button><button className="rm-button" disabled={Boolean(saving)} onClick={() => advance('complete_improve')}>Request improvements</button></>}{['queued', 'evaluating'].includes(job.status) && <button className="rm-button" disabled={Boolean(saving)} onClick={() => advance('fail_evaluation')}>Mark technical failure</button>}</div></div>}
        {isOwner && !completedWork && job.status === 'failed' && <button className="rm-button rm-button-primary" disabled={Boolean(saving)} onClick={() => perform('Retrying approved submission…', () => roadmapStore.retryEvaluation(...args, { jobId: job.id, assignmentId: work.assignmentId }, userId))}><RotateCcw size={15} />{job.failurePhase === 'upload' ? 'Retry approved upload' : 'Retry evaluation'}</button>}
        {!isOwner && job.status === 'failed' && <p>Your approved evidence is preserved. Your founder can retry this technical step.</p>}
        {job.result && <div className="mr-result"><h4>{job.result.outcome === 'meets_requirements' ? 'Meets requirements' : 'Needs improvement'}</h4><p>{job.result.feedback}</p><p className="mr-small">Evaluated version {job.result.version} · {formatDate(job.result.evaluatedAt)}</p><ul>{job.result.criteria.map((item) => <li key={item.id}><strong>{item.label}:</strong> {item.passed ? 'Requirement present' : item.message}</li>)}</ul>{job.result.strengths.length > 0 && <p><strong>Strengths:</strong> {job.result.strengths.join(' · ')}</p>}{job.result.gaps.length > 0 && <p><strong>Improve:</strong> {job.result.gaps.join(' ')}</p>}</div>}
      </section>}

      {work.versions.length > 0 && <details className="mr-history"><summary><History size={17} />Submission and review history · {work.versions.length} {work.versions.length === 1 ? 'version' : 'versions'}</summary>{[...work.versions].reverse().map((entry) => <article key={entry.id}><h4>Version {entry.version}{entry.version === work.latestVersion ? ' · Latest' : ''} — {reviewLabel[entry.review.status]}</h4><p className="mr-small">Submitted {formatDate(entry.submittedAt)}{entry.review.reviewedAt ? ` · Reviewed ${formatDate(entry.review.reviewedAt)}` : ''}</p>{entry.review.feedback && <p><strong>Founder feedback:</strong> {entry.review.feedback}</p>}<Evidence payload={entry.payload} />{work.evaluationJobs.filter((item) => item.version === entry.version).map((item) => <p key={item.id}>Evaluation: {MISSION_WORKFLOW_LABELS[item.status] || 'Superseded by a revision'}{item.result ? ` · ${item.result.outcome === 'meets_requirements' ? 'Meets requirements' : 'Needs improvement'}` : ''}</p>)}</article>)}</details>}
      {isOwner && work.previousAssignments?.length > 0 && <details className="mr-history"><summary><History size={17} />Previous assignment history</summary>{work.previousAssignments.map((previous, index) => <article key={`${previous.memberId}:${index}`}><h4>{previous.memberName || previous.memberId} · Previous assignment</h4><p className="mr-small">Retained for the founder. This work is not shared with the newly assigned member.</p>{previous.versions.map((entry) => <div key={entry.id}><p>Version {entry.version} · {reviewLabel[entry.review.status]}</p>{entry.review.feedback && <p>{entry.review.feedback}</p>}<Evidence payload={entry.payload} /></div>)}</article>)}</details>}
      {error && <p className="rm-error" role="alert">{error}</p>}
      <p className="mr-announcement" aria-live="polite" role="status">{saving || notice}</p>
      <DraftSavedNotice savedAt={draftSavedAt} />

    </div>
    {success && <MissionSuccess {...success} onReturn={onClose} />}
  </dialog>, document.body);
}
