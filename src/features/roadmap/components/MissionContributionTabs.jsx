import './MissionContributionTabs.css';

export function MissionContributionTabs({ active, onSelect, disabled = false }) {
  return <nav className="mission-contribution-tabs" aria-label="Mission contributions">
    <button type="button" disabled={disabled} aria-pressed={active === 'founder'} onClick={() => onSelect('founder')}>My work</button>
    <button type="button" disabled={disabled} aria-pressed={active === 'members'} onClick={() => onSelect('members')}>Member submissions</button>
  </nav>;
}
