import { PersonLink } from '../../../components/common/PersonLink.jsx'
import { BackControl } from '../../../components/common/BackControl.jsx'
import { MissionPoints } from './MissionPoints.jsx';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Check, ChevronRight, ClipboardList, FlaskConical, Layers,
  LockKeyhole, Play, Rocket,
} from 'lucide-react';
import { RoadmapScenery, RoadmapSummitFlag } from './RoadmapScenery.jsx';
import { buildMountainGeometry, mountainProgressUnits, MOUNTAIN_VIEW_BOX } from '../services/mountain_geometry.js';
import './RoadmapJourney.css';
import './RoadmapMountain.css';

function DiscoverIcon(props) {
  return <svg viewBox="0 0 40 40" fill="none" {...props}><path d="M36 3C24 9 9 6 5 21c-2 6 2 11 8 10C25 29 33 17 36 3Z" fill="currentColor"/><path d="M4 37C8 24 19 18 29 11" stroke="#063447" strokeWidth="1.8" strokeLinecap="round"/></svg>;
}

function GrowthIcon(props) {
  return <svg viewBox="0 0 40 40" fill="currentColor" {...props}><rect x="3" y="25" width="8" height="12" rx="2"/><rect x="16" y="16" width="8" height="21" rx="2"/><rect x="29" y="4" width="8" height="33" rx="2"/></svg>;
}

const STAGE_ICONS = [DiscoverIcon, FlaskConical, Layers, Rocket, GrowthIcon];
const isCovered = (mission) => ['completed', 'credited', 'skipped'].includes(mission.state);

function levelStatus(level, activeLevelId) {
  const missions = level.milestones;
  if (missions.every(isCovered)) return missions.some((mission) => mission.state === 'credited') ? 'credited' : 'completed';
  if (level.id === activeLevelId || missions.some((mission) => mission.state === 'active')) return 'current';
  if (missions.some((mission) => ['available', 'optional'].includes(mission.state))) return 'available';
  return 'locked';
}

function LevelMissionsPage({ project, level, stage, status, canOpen, onOpenMission, lockedFeedbackId, onLockedMission, lockedMessage }) {
  const hasScrollableMissions = level.milestones.length > 3;
  return <section className="rmj-mission-page" aria-labelledby="rmj-level-page-title">
    <div className="rmj-mission-page-heading">
      <span className="rmj-eyebrow">STAGE {stage.index + 1} · {stage.name} · LEVEL {level.number}</span>
      <h2 id="rmj-level-page-title">{level.name}</h2>
      <p>{lockedMessage
        ? 'Only the mission assigned to you is available. Other missions and levels remain locked.'
        : status === 'locked'
          ? 'This level unlocks after you complete the missions before it. Preview the work ahead.'
          : 'Complete each mission in order to keep moving through this level.'}</p>
    </div>
    <ol className={`rmj-mission-page-list${hasScrollableMissions ? ' is-scrollable' : ''}`}>
      {level.milestones.map((mission, index) => {
        const accessible = mission.state !== 'locked' && (mission.state !== 'skipped' || mission.isOptional) && canOpen(mission);
        const previousMission = level.milestones[index - 1];
        const isLocked = mission.state === 'locked';
        const isActionLocked = !accessible && !isLocked && !isCovered(mission);
        const label = mission.state === 'completed' ? 'Completed'
          : mission.state === 'credited' ? 'Covered by placement'
            : mission.state === 'skipped' ? 'Optional · skipped'
              : mission.state === 'optional' ? 'Optional · available'
                : mission.state === 'submitted' ? 'Submitted for review'
                : mission.state === 'active' ? accessible ? 'Ready to begin' : 'Awaiting founder' : 'Locked';
        const canActivate = accessible || isLocked || isActionLocked;
        const activate = () => accessible ? onOpenMission(mission) : onLockedMission(mission.id);
        return <li key={mission.id} className={`rmj-mission-tile is-${mission.state}${isActionLocked ? ' is-action-locked' : ''}${accessible ? ' is-clickable' : ''}${lockedFeedbackId === mission.id ? ' is-rejected' : ''}`}
          data-locked-hint={isLocked || isActionLocked ? lockedMessage || `Complete Mission ${previousMission?.order || mission.order - 1} to unlock` : undefined}
          role={canActivate ? 'button' : undefined} tabIndex={canActivate ? 0 : undefined}
          aria-label={isLocked || isActionLocked ? `Mission ${mission.order} locked. ${lockedMessage || `Complete Mission ${previousMission?.order || mission.order - 1} to unlock.`}` : undefined}
          onClick={canActivate ? activate : undefined}
          onKeyDown={canActivate ? (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              activate();
            }
          } : undefined}>
          <div className="rmj-mission-tile-top">
            <MissionPoints mission={mission} project={project} className="rmj-mission-points" />
            {mission.isOptional && <span className="rmj-mission-optional">Optional</span>}
            <span className="rmj-mission-state">{isLocked || isActionLocked ? <><LockKeyhole size={13} />Locked</> : label}</span>
          </div>
          {isLocked || isActionLocked
            ? <div className="rmj-mission-locked-indicator" aria-hidden="true"><LockKeyhole size={24} /></div>
            : <div className="rmj-mission-copy"><strong>{mission.name}</strong><p>{mission.description}</p></div>}
        </li>;
      })}
    </ol>
  </section>;
}

function RoadmapLevelCard({ point, points, canvasSize, startPoint, children, ...props }) {
  const cardRef = useRef(null);
  const [cardSize, setCardSize] = useState({ width: 260, height: 120 });
  useLayoutEffect(() => {
    const card = cardRef.current;
    const measure = () => setCardSize(previous => {
      const width = card.offsetWidth, height = card.offsetHeight;
      return previous.width === width && previous.height === height ? previous : { width, height };
    });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  const { width, height } = canvasSize;
  const nodeX = point.x / 100 * width, nodeY = point.y / 100 * height;
  const obstacles = points.map(({ x, y }) => ({
    left: x / 100 * width - 44, top: y / 100 * height - 37,
    right: x / 100 * width + 44, bottom: y / 100 * height + 63,
  }));
  if (startPoint) obstacles.push({
    left: startPoint.x / 100 * width - 60, right: startPoint.x / 100 * width + 60,
    top: startPoint.y / 100 * height - 98, bottom: startPoint.y / 100 * height - 42,
  });
  const candidates = [
    [nodeX + 64, nodeY - cardSize.height - 12],
    [nodeX - cardSize.width / 2, nodeY + 70],
    [nodeX - cardSize.width / 2, nodeY - cardSize.height - 48],
    [nodeX + 64, nodeY - cardSize.height / 2],
    [nodeX - cardSize.width - 64, nodeY - cardSize.height / 2],
  ];
  // Search the open terrain too, so later levels never cover another marker.
  // Include the bottom/right edges; a fixed-step grid can miss the last clear
  // strip of space below a level label on small screens.
  candidates.push([14, height - cardSize.height - 14], [width - cardSize.width - 14, height - cardSize.height - 14]);
  for (let y = 14; y <= height - cardSize.height - 14; y += 24) {
    for (let x = 14; x <= width - cardSize.width - 14; x += 24) candidates.push([x, y]);
  }
  const ranked = candidates.map(([x, y], index) => {
    const left = Math.max(14, Math.min(x, width - cardSize.width - 14));
    const top = Math.max(14, Math.min(y, height - cardSize.height - 14));
    const overlap = obstacles.reduce((total, obstacle) => total
      + Math.max(0, Math.min(left + cardSize.width, obstacle.right) - Math.max(left, obstacle.left))
      * Math.max(0, Math.min(top + cardSize.height, obstacle.bottom) - Math.max(top, obstacle.top)), 0);
    const distance = Math.hypot(left + cardSize.width / 2 - nodeX, top + cardSize.height / 2 - nodeY);
    return { left, top, score: overlap * 10000 + distance + (index < 5 ? 0 : 40) };
  }).sort((a, b) => a.score - b.score);
  const position = ranked[0];
  return <article {...props} ref={cardRef} className="rmj-level-card"
    style={{ '--card-left': `${position.left}px`, '--card-top': `${position.top - nodeY}px` }}>{children}</article>;
}

export function RoadmapJourney({
  project, roadmap, currentMission, selectedLevelId, onSelectLevel, canOpen,
  onOpenMission, headerBar, operations, showOperations = false, lockedMessage, progressRoadmap = roadmap,
}) {
  const cardIdPrefix = useId();
  const [expandedCard, setExpandedCard] = useState(null);

  const cardTrigger = useRef(null);
  const [canvas, setCanvas] = useState(null);
  const [canvasSize, setCanvasSize] = useState({ width: 1000, height: 500 });
  useLayoutEffect(() => {
    if (!canvas) return undefined;
    const measure = () => setCanvasSize(previous => {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      return previous.width === width && previous.height === height ? previous : { width, height };
    });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [canvas]);
  const currentStage = roadmap.stages.find((stage) => stage.isCurrent) || roadmap.stages[roadmap.currentStageIndex] || roadmap.stages[0];
  const [selectedStageId, setSelectedStageId] = useState(currentStage.id);
  const previousCurrentStageId = useRef(currentStage.id);
  const lockedFeedbackTimer = useRef(null);
  const [levelPageId, setLevelPageId] = useState(null);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [lockedFeedbackId, setLockedFeedbackId] = useState(null);
  const selectedStage = roadmap.stages.find((stage) => stage.id === selectedStageId) || currentStage;
  const geometry = useMemo(() => buildMountainGeometry(selectedStage.levels, selectedStage.index), [selectedStage]);
  const activeLevelId = currentMission ? `${currentMission.stageName.toLowerCase()}-level-${currentMission.level}` : null;
  const pageEntry = selectedStage.levels.find((level) => level.id === levelPageId);
  const coveredMissionCount = roadmap.completedCount + (roadmap.creditedCount || 0);
  const resolvedMissionCount = project.visualDemo ? roadmap.resolvedCount ?? coveredMissionCount : coveredMissionCount;
  const isFreshRoadmap = resolvedMissionCount === 0 && roadmap.completedCount === 0
    && (roadmap.creditedCount || 0) === 0 && (roadmap.skippedCount || 0) === 0;
  const selectedLevel = selectedStage.levels.find((level) => level.id === selectedLevelId)
    || selectedStage.levels.find((level) => level.id === activeLevelId)
    || selectedStage.levels[0];
  const SelectedStageIcon = STAGE_ICONS[selectedStage.index];
  const stageResolvedMissions = selectedStage.levels.flatMap((level) => level.milestones).filter(isCovered).length;
  const stageMissionCount = selectedStage.levels.reduce((count, level) => count + level.milestones.length, 0);
  const stageComplete = selectedStage.levels.every((level) => level.milestones.every(isCovered));
  const summitComplete = selectedStage.levels.at(-1).milestones.every(isCovered);
  const stageProgressUnits = stageComplete ? 1000 : stageMissionCount ? Math.round(stageResolvedMissions / stageMissionCount * 1000) : 0;
  const roadFlowDuration = `${Math.round(100 - stageProgressUnits / 1000 * 40)}s`;
  // Member access masks other missions as locked; illumination follows shared progress.
  const progressStage = progressRoadmap.stages.find((stage) => stage.id === selectedStage.id) || selectedStage;
  const roadProgressUnits = mountainProgressUnits(progressStage.levels, geometry);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateReducedMotion = () => setReducedMotion(media.matches);
    media.addEventListener('change', updateReducedMotion);
    return () => {
      media.removeEventListener('change', updateReducedMotion);
      window.clearTimeout(lockedFeedbackTimer.current);

    };
  }, []);
  useEffect(() => {
    if (previousCurrentStageId.current === currentStage.id) return;
    if (selectedStageId === previousCurrentStageId.current) setSelectedStageId(currentStage.id);
    previousCurrentStageId.current = currentStage.id;
  }, [currentStage.id, selectedStageId]);

  const dismissLevelCard = useCallback((restoreFocus = false) => {

    window.clearTimeout(lockedFeedbackTimer.current);
    setExpandedCard(null);
    setLockedFeedbackId(null);
    if (restoreFocus) cardTrigger.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!expandedCard && !lockedFeedbackId) return undefined;
    const onPointerDown = (event) => {
      if (!event.target.closest('.rmj-level-stop.is-card-open')) dismissLevelCard();
    };
    const onEscape = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dismissLevelCard(true);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onEscape);
    };
  }, [dismissLevelCard, expandedCard, lockedFeedbackId]);

  const previewLevel = (event, level) => {
    window.clearTimeout(lockedFeedbackTimer.current);
    setLockedFeedbackId(null);
    cardTrigger.current = event.currentTarget;
    setExpandedCard({ id: level.id });
  };

  const stageStatus = (stage) => {
    if (stage.levels.every((level) => level.milestones.every(isCovered))) return 'complete';
    return stage.isCurrent ? 'current' : 'locked';
  };
  const showLockedFeedback = (id) => {

    setExpandedCard(null);
    window.clearTimeout(lockedFeedbackTimer.current);
    setLockedFeedbackId(id);
    lockedFeedbackTimer.current = window.setTimeout(() => setLockedFeedbackId(null), 2400);
  };
  const openMission = (mission) => onOpenMission(mission);
  const selectStage = (stage) => {
    if (!stage.isUnlocked && stageStatus(stage) !== 'complete') {
      showLockedFeedback(stage.id);
      return;
    }
    setSelectedStageId(stage.id);
    setLevelPageId(null);
    dismissLevelCard();
    const target = stage.levels.find((level) => level.id === activeLevelId)
      || stage.levels.find((level) => levelStatus(level, activeLevelId) !== 'locked')
      || stage.levels[0];
    onSelectLevel(target.id);
  };
  const selectLevel = (level) => {
    onSelectLevel(level.id);
  };
  const activateLevel = (level, status) => {
    dismissLevelCard();
    selectLevel(level);
    if (status !== 'locked') setLevelPageId(level.id);
  };

  return <section className={`rmj-shell${project.memberView ? ' is-member-view' : ''}`} aria-label={`${project.name} roadmap journey`} style={{ '--stage-color': selectedStage.tier.color }}>
    <header className="rmj-header">
      {headerBar && <div className="rmj-breadcrumb">{pageEntry ? <div className="rmj-breadcrumb-context"><BackControl label="Back to journey" onClick={() => setLevelPageId(null)} /></div> : headerBar}</div>}
      {project.memberView && <div className="rmj-title-row">
        <div className="rmj-project-title">
          <span className="rmj-eyebrow"><PersonLink userId={project.owner_id || project.ownerId} name={project.founderName || project.created_by || 'Founder'} /> Roadmap</span>
        </div>
      </div>}
      <nav className="rmj-stage-track" aria-label="Stage progression">
        {roadmap.stages.map((stage, index) => {
          const status = stageStatus(stage);
          const count = stage.levels.filter((level) => level.milestones.every(isCovered)).length;
          const unlocked = stage.isUnlocked || status === 'complete';
          const previousStage = roadmap.stages[index - 1];
          const StageIcon = STAGE_ICONS[index];
          return <button key={stage.id} type="button" className={`rmj-stage-step is-${status}${selectedStage.id === stage.id ? ' is-selected' : ''}${lockedFeedbackId === stage.id ? ' is-rejected' : ''}`} style={{ '--stage-color': stage.tier.color }}
            aria-label={`Stage ${index + 1}: ${stage.name}, ${count} of 5 levels complete${unlocked ? '' : ', locked'}`}
            aria-current={stage.isCurrent ? 'step' : undefined} onClick={() => selectStage(stage)}>
            <span className="rmj-stage-icon">{status === 'complete' ? <Check size={17} /> : <StageIcon size={18} />}</span>
            <span className="rmj-stage-copy"><span className="rmj-stage-name">{stage.name}</span><small>Stage {index + 1}</small></span>
            {status === 'locked' && <LockKeyhole className="rmj-stage-lock" size={14} aria-hidden="true" />}
            {index < roadmap.stages.length - 1 && <ChevronRight className="rmj-stage-chevron" size={20} aria-hidden="true"/>}
            {!unlocked && <span className="rmj-stage-lock-hint">{lockedMessage || `Complete ${previousStage?.name || 'the previous stage'} to unlock`}</span>}
          </button>;
        })}
      </nav>
      {showOperations && operations}
    </header>

    {pageEntry
      ? <div className="rmj-viewport rmj-viewport--missions" role="region" aria-label={`${selectedStage.name} level ${pageEntry.number} missions`}>
        <LevelMissionsPage project={project} level={pageEntry} stage={selectedStage} status={levelStatus(pageEntry, activeLevelId)}
          canOpen={canOpen} onOpenMission={openMission}
          lockedFeedbackId={lockedFeedbackId} onLockedMission={showLockedFeedback} lockedMessage={lockedMessage} />
      </div>
      : <div className="rmj-mountain-viewport" role="region" aria-label={`${selectedStage.name} stage mountain roadmap`}>
        <div ref={setCanvas} className={`rmj-mountain-canvas${selectedStage.id === 'grow' ? ' is-premium' : ''}`}>
          <RoadmapScenery geometry={geometry} />
          <svg className="rmj-mountain-road" viewBox={MOUNTAIN_VIEW_BOX} preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="rmj-road-surface" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#33484d" />
                <stop offset=".25" stopColor="#394953" />
                <stop offset=".58" stopColor="#3c4856" />
                <stop offset="1" stopColor="#414b5c" />
              </linearGradient>
              <linearGradient id="rmj-road-glow" x1="0" y1="0" x2="1000" y2="0" gradientUnits="userSpaceOnUse" spreadMethod="repeat">
                <stop offset="0" stopColor="#31cce7" />
                <stop offset=".34" stopColor="#55e8f5" />
                <stop offset=".5" stopColor="#c5fbff" />
                <stop offset=".66" stopColor="#55e8f5" />
                <stop offset="1" stopColor="#31cce7" />
                {!reducedMotion && <animateTransform attributeName="gradientTransform" type="translate" from="-1000 0" to="0 0" dur={roadFlowDuration} repeatCount="indefinite" />}
              </linearGradient>
            </defs>
            <path className="rmj-mountain-road-shadow" d={geometry.path} />
            <path className="rmj-mountain-road-edge" d={geometry.path} />
            <path className="rmj-mountain-road-bed" d={geometry.path} />
            <path className="rmj-mountain-road-sheen" d={geometry.path} />
            <path className="rmj-mountain-road-lane" d={geometry.path} />
            <path className="rmj-mountain-road-progress" d={geometry.path} pathLength="1000"
              style={{ strokeDasharray: `${roadProgressUnits} 1000`, opacity: roadProgressUnits ? 1 : 0 }} />
            <path className="rmj-mountain-road-flow" d={geometry.path} pathLength="1000"
              style={{ strokeDasharray: `${roadProgressUnits} 1000`, opacity: roadProgressUnits ? 1 : 0 }} />
          </svg>
          <RoadmapSummitFlag complete={summitComplete} />
          {geometry.points.map((point) => {
            const level = point.level;
            const status = levelStatus(level, activeLevelId);
            const isSelected = selectedLevel.id === level.id;
            const cardPosition = point.y < 42 ? 'below' : 'above';
            const previousStage = roadmap.stages.find((stage) => stage.index === selectedStage.index - 1);
            const lockedReason = lockedMessage || (level.number > 1
              ? `Complete Level ${level.number - 1} to unlock this level.`
              : `Complete all levels in ${previousStage?.name || 'the previous stage'} to unlock this stage.`);
            const isJourneyLevel = level.id === activeLevelId
              || (!currentMission && isFreshRoadmap && selectedStage.isCurrent && level.number === 1);
            const completedMissions = level.milestones.filter(isCovered).length;
            const isCardOpen = expandedCard?.id === level.id || lockedFeedbackId === level.id;
            const cardId = `${cardIdPrefix}-${level.id}`;
            return <div key={level.id} className={`rmj-level-stop is-${status} is-card-${cardPosition}${isJourneyLevel ? ' is-journey-level' : ''}${isSelected ? ' is-selected' : ''}${lockedFeedbackId === level.id ? ' is-rejected' : ''}${isCardOpen ? ' is-card-open' : ''}`}
              style={{ top: `${point.y}%`, '--node-x': `${point.x}%`, '--node-y': `${point.y}%`, '--level-color': selectedStage.tier.color }}>
              {isJourneyLevel && isFreshRoadmap && <button type="button" className="rmj-start-sign" onClick={() => activateLevel(level, status)}>Start Here</button>}
              <RoadmapLevelCard point={point} points={geometry.points} canvasSize={canvasSize}
                startPoint={isFreshRoadmap && selectedStage.isCurrent ? geometry.points[0] : null}
                id={cardId} aria-hidden={!isCardOpen} inert={!isCardOpen}
                onClick={status !== 'locked' ? event => { if (!event.target.closest('button')) activateLevel(level, status); } : undefined}
                aria-label={`${selectedStage.name}, Level ${level.number}: ${level.name}`}>
                {status !== 'locked' && <SelectedStageIcon className="rmj-level-card-icon" aria-hidden="true"/>}
                <span className="rmj-level-overline">{selectedStage.name} – Level {level.number}</span>
                {status === 'locked'
                  ? <><strong className="rmj-level-lock-title">Level {level.number} locked</strong><p className="rmj-level-lock-reason">{lockedReason}</p></>
                  : <><strong>{selectedStage.index === 0 && level.number === 1 ? 'Problem Statement' : level.name}</strong><div className="rmj-level-card-footer">
                    <span><ClipboardList size={16} aria-hidden="true"/>{completedMissions} / {level.milestones.length} Missions</span>
                    <button type="button" className="rmj-level-guidance" aria-label={isJourneyLevel ? isFreshRoadmap ? 'Start' : 'Continue' : `Open Level ${level.number}`}
                      onClick={() => activateLevel(level, status)}><Play size={16} fill="currentColor" aria-hidden="true"/></button>
                  </div></>}
              </RoadmapLevelCard>
              <button type="button" className={`rmj-level-node${status === 'locked' && lockedFeedbackId === level.id ? ' is-rejected' : ''}`} aria-label={`Stage ${selectedStage.index + 1}, Level ${level.number}: ${level.name}, ${status}`}
                aria-pressed={isSelected} aria-expanded={isCardOpen} aria-controls={cardId}
                onPointerEnter={event => { if (event.pointerType !== 'touch') previewLevel(event, level); }}
                onFocus={event => previewLevel(event, level)}
                onClick={(event) => {
                  if (status !== 'locked') return activateLevel(level, status);
                  cardTrigger.current = event.currentTarget;
                  showLockedFeedback(level.id);
                }}>
                {status === 'completed' || status === 'credited' ? <Check size={20} /> : status === 'current' || status === 'available' ? <Play size={16} /> : <LockKeyhole size={16} />}
              </button>
              <span className="rmj-level-label">L{level.number}</span>
            </div>;
          })}
        </div>
      </div>}
  </section>;
}
