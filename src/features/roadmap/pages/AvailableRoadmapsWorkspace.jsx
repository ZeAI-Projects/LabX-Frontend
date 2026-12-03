import { useId, useRef } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { AvailableRoadmaps } from './AvailableRoadmaps.jsx';
import { RoadmapInvitations } from './RoadmapInvitations.jsx';

const sections = [['browse', 'Browse Opportunities'], ['invitations', 'Invitations']];

export function AvailableRoadmapsWorkspace() {
  const [params, setParams] = useSearchParams();
  const id = useId();
  const tabs = useRef([]);
  const section = params.get('section') === 'invitations' ? 'invitations' : 'browse';

  // Preserve earlier request bookmarks within their new parent tab.
  if (params.get('view') === 'invitations') {
    const next = new URLSearchParams(params);
    next.set('view', 'available');
    next.set('section', 'invitations');
    return <Navigate to={`/roadmap?${next}`} replace />;
  }

  const selectSection = (value) => setParams((current) => {
    const next = new URLSearchParams(current);
    next.set('view', 'available');
    if (value === 'invitations') next.set('section', value);
    else next.delete('section');
    ['requests', 'page', 'q', 'status', 'domain', 'sort'].forEach((key) => next.delete(key));
    return next;
  });

  const navigateTabs = (event, index) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - index;
    tabs.current[nextIndex]?.focus();
    selectSection(sections[nextIndex][0]);
  };

  return <section className="available-roadmaps-workspace" aria-label="Available Roadmaps">
    <nav aria-label="Available Roadmaps views">
      <div className="mission-invitation-tabs available-roadmaps-tabs" role="tablist" aria-label="Available Roadmaps sections">
        {sections.map(([value, label], index) => <button key={value} ref={(node) => { tabs.current[index] = node; }}
          type="button" role="tab" id={`${id}-tab-${value}`} aria-selected={section === value}
          aria-controls={`${id}-panel-${value}`} tabIndex={section === value ? 0 : -1}
          onClick={() => selectSection(value)} onKeyDown={(event) => navigateTabs(event, index)}>{label}</button>)}
      </div>
    </nav>
    <div key={section} id={`${id}-panel-${section}`} role="tabpanel" aria-labelledby={`${id}-tab-${section}`}>
      {section === 'invitations' ? <RoadmapInvitations /> : <AvailableRoadmaps />}
    </div>
  </section>;
}
