import { useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { formatOfferedPercentage } from '../services/opportunity_rewards.js';
import './MissionPoints.css';
import { useDelayedTooltip } from '../../../components/common/useDelayedTooltip.js';

export function PercentageAllocated({ percentage, label, iconOnly = false, missionPoints = 100 }) {
  const id = useId();
  const infoRef = useRef(null);
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const tooltipOpen = useDelayedTooltip(hovered || pinned);
  const [position, setPosition] = useState({});
  useEffect(() => {
    if (!hovered && !pinned) return;
    const dismissOutside = event => {
      if (!infoRef.current?.contains(event.target)) {
        setHovered(false);
        setPinned(false);
      }
    };
    document.addEventListener('pointerdown', dismissOutside, true);
    return () => document.removeEventListener('pointerdown', dismissOutside, true);
  }, [hovered, pinned]);
  function locate(event) {
    const box = event.currentTarget.getBoundingClientRect();
    const width = Math.min(300, window.innerWidth - 24);
    const below = window.innerHeight - box.bottom - 20;
    const above = box.top - 20;
    const openAbove = below < 260 && above > below;
    setPosition({ width, left: Math.max(12, Math.min(box.right - width, window.innerWidth - width - 12)),
      ...(openAbove ? { bottom: window.innerHeight - box.top + 8 } : { top: box.bottom + 8 }),
      maxHeight: Math.max(60, openAbove ? above : below) });
  }
  const pool = missionPoints * 0.5;
  const allocated = Number.isFinite(percentage) ? percentage : 20;
  const points = Math.floor(missionPoints * 50 * Math.round(allocated * 100) / 10000) / 100;
  const message = <span className="mission-allocation-explanation">
    <strong>How percentage allocation works</strong>
    <span><b>Founder share: 50%</b> of the mission reward.</span>
    <span><b>Contributor share: 50%</b> of the mission reward. This share becomes <b>100% to divide among contributors</b>.</span>
    <span><b>{Number.isFinite(percentage) ? 'This allocation' : 'Example allocation'}: {formatOfferedPercentage(allocated)}</b> of the contributor share, not the full mission reward.</span>
    <span><b>Remaining:</b> The percentage still available to assign to contributors.</span>
    <span className="mission-allocation-example">For a {missionPoints}-point mission, contributors share {pool} points. A {formatOfferedPercentage(allocated)} allocation gives {points} points.</span>
  </span>;
  return <span className="mission-points-with-info">{iconOnly ? null : label || formatOfferedPercentage(percentage)}
    <span ref={infoRef} className="mission-points-info" onMouseEnter={event => { locate(event); setHovered(true); }} onMouseLeave={() => setHovered(false)}>
      <button type="button" aria-label="About allocation (%)" aria-expanded={tooltipOpen} aria-describedby={tooltipOpen ? id : undefined}
        onBlur={() => { setHovered(false); setPinned(false); }}
        onClick={event => { event.stopPropagation(); locate(event); setHovered(false); setPinned(value => !value); }}
        onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape') { event.preventDefault(); setHovered(false); setPinned(false); } }}><Info size={15} aria-hidden="true" /></button>
      {tooltipOpen && <span id={id} className="mission-points-tooltip" role="tooltip" style={position} onClick={event => event.stopPropagation()}>{message}</span>}
    </span>
  </span>;
}
