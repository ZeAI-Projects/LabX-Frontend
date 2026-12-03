import { Send } from 'lucide-react';

export function MissionDeliverablesForm({ id, notes, url, onNotes, onUrl, onSubmit, saving, error, actionLabel = 'Transmit Mission Deliverable', children }) {
  return <form className="mission-reference-form" onSubmit={onSubmit} noValidate aria-busy={saving}>
    <h3>Submit Mission Deliverables</h3>
    <label htmlFor={`${id}-notes`}>Submission debrief / notes</label>
    <textarea id={`${id}-notes`} rows={3} maxLength={10000} value={notes} onChange={event => onNotes(event.target.value)} disabled={saving} placeholder="Describe your execution, key findings, or architecture..." />
    <label htmlFor={`${id}-url`}>Artifact URL (Figma, GitHub, Loom, Notion, Docs)</label>
    <input id={`${id}-url`} type="text" inputMode="url" maxLength={2000} value={url} onChange={event => onUrl(event.target.value)} disabled={saving} placeholder="https://..." />
    {error && <p className="rm-error" role="alert">{error}</p>}
    <div className="mission-reference-submit">{children}<button type="submit" disabled={saving}>{saving ? 'Saving...' : actionLabel}<Send size={15} /></button></div>
  </form>;
}
