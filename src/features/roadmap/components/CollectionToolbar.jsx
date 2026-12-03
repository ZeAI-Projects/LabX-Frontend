import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Filter, Search, X } from 'lucide-react';
import { ProjectFilterSelect } from '../../projects/components/ProjectsCollectionControls.jsx';
import './CollectionToolbar.css';

export function CollectionToolbar({ label, description, search, onSearch, fields, values, onApply, actionLabel = label }) {
  const id = useId();
  const anchor = useRef(null);
  const popup = useRef(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(values);
  const active = Object.values(values).filter(Boolean).length;
  useLayoutEffect(() => {
    if (!open) return;
    const panel = popup.current;
    const trigger = anchor.current;
    const position = () => {
      const bounds = trigger.getBoundingClientRect();
      const margin = 12, gap = 10;
      panel.style.removeProperty('width');
      const width = panel.getBoundingClientRect().width;
      const naturalHeight = panel.scrollHeight + 2;
      const below = Math.max(0, window.innerHeight - bounds.bottom - gap - margin);
      const above = Math.max(0, bounds.top - gap - margin);
      const placeBelow = below >= Math.min(naturalHeight, 320) || below >= above;
      const available = Math.max(80, placeBelow ? below : above);
      const height = Math.min(naturalHeight, available);
      const top = placeBelow ? bounds.bottom + gap : bounds.top - gap - height;
      Object.assign(panel.style, {
        left: `${Math.max(margin, Math.min(bounds.right - width, window.innerWidth - width - margin))}px`,
        top: `${Math.max(margin, Math.min(top, window.innerHeight - height - margin))}px`,
        maxHeight: `${available}px`,
      });
    };
    position();
    panel.querySelector('button')?.focus({ preventScroll: true });
    const observer = new ResizeObserver(position);
    observer.observe(panel);
    observer.observe(trigger);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => { observer.disconnect(); window.removeEventListener('resize', position); window.removeEventListener('scroll', position, true); };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const page = document.getElementById('root');
    const wasInert = page?.inert;
    if (page) page.inert = true;
    const keepFocus = event => {
      if (event.key !== 'Tab') return;
      const buttons = [...popup.current.querySelectorAll('button:not(:disabled)')];
      const first = buttons[0], last = buttons.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', keepFocus);
    return () => { if (page) page.inert = wasInert; document.removeEventListener('keydown', keepFocus); };
  }, [open]);
  return <div className="projects-controls roadmap-collection-toolbar" aria-label={label + ' controls'}>
    {description && <p className="collection-description">{description}</p>}
    <form className="projects-compact-search" role="search" onSubmit={event => event.preventDefault()}>
      <Search size={16} aria-hidden="true" />
      <input type="search" aria-label={'Search ' + label} placeholder="Search" value={search} maxLength={100} enterKeyHint="search" onChange={event => onSearch(event.target.value)} />
    </form>
    <div className="projects-controls-actions">
      <button ref={anchor} type="button" className={'projects-filter-button' + (open ? ' is-active' : '')} aria-label={'Toggle ' + actionLabel + ' filters'} title="Filters" aria-expanded={open} aria-controls={id + '-filters'} onClick={() => { setDraft(values); setOpen(true); }}><Filter size={18} aria-hidden="true" />{active > 0 && <span className="projects-filter-count">{active}</span>}</button>
    </div>
    {open && createPortal(<><div className="collection-filter-backdrop" /><div ref={popup} id={id + '-filters'} className="projects-filter-panel roadmap-filter-popover" role="region" aria-label={label + ' filters'}>
      <header className="collection-filter-heading"><h2>Filter</h2><button type="button" className="collection-filter-close" aria-label="Close filters" onClick={() => { setOpen(false); requestAnimationFrame(() => anchor.current?.focus()); }}><X size={16} aria-hidden="true" /></button></header>
      <div className="collection-filter-fields">{fields.map(({ key, label: title, options }) => <ProjectFilterSelect multiple key={key} label={title} value={draft[key] || ''} options={options} onChange={value => setDraft(current => ({ ...current, [key]: value }))} />)}</div>
      <div className="collection-filter-actions"><button type="button" className="roadmap-team-button" onClick={() => { const empty = Object.fromEntries(Object.keys(values).map(key => [key, ''])); setDraft(empty); onApply(empty); }}>Clear</button><button type="button" className="roadmap-team-button roadmap-team-button--primary" onClick={() => onApply(draft)}>Apply</button></div>
    </div></>, document.body)}
  </div>;
}
