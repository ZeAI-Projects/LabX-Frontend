import { Paperclip } from 'lucide-react';
import './MissionAttachmentList.css';
export function MissionAttachmentList({ files = [] }) {
  return <ul className="mission-attachment-list" aria-label="Uploaded deliverables">{files.map((file, index) => {
    const href = ['blob:', 'https://', 'http://'].some(prefix => (file.url || '').toLowerCase().startsWith(prefix)) ? file.url : null;
    return <li key={file.id || file.name + index}><Paperclip size={17} aria-hidden="true" />{href ? <a href={href} target="_blank" rel="noopener noreferrer" download={file.name}>{file.name}</a> : <span>{file.name}</span>}{Number.isFinite(file.size) && <small>{file.size >= 1048576 ? (file.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(file.size / 1024)) + ' KB'}</small>}</li>;
  })}</ul>;
}
