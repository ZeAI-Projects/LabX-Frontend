import { useId } from 'react';
import { MOUNTAIN_VIEW_BOX, MOUNTAIN_SUMMIT } from '../services/mountain_geometry.js';

/** Road contours and their downhill rock faces share the exact same geometry. */
export function RoadmapScenery({ geometry }) {
  const id = useId().replace(/:/g, '');
  const paint = (name) => `url(#${id}-${name})`;
  const { terrain } = geometry;

  return <svg className="rmj-mountain-art" viewBox={MOUNTAIN_VIEW_BOX} preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}-slope`} x1=".1" y1="0" x2=".7" y2="1">
        <stop stopColor="#304554" />
        <stop offset=".45" stopColor="#203340" />
        <stop offset="1" stopColor="#111f2b" />
      </linearGradient>
      <linearGradient id={`${id}-foreground`} x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="#172c35" />
        <stop offset="1" stopColor="#0b141f" />
      </linearGradient>
      {terrain.terraces.map((terrace, index) => <linearGradient key={index} id={`${id}-face-${index}`} x1="0" y1="0" x2=".15" y2="1">
        <stop stopColor={index > 2 ? '#3b505e' : '#314753'} />
        <stop offset=".3" stopColor="#273c49" />
        <stop offset="1" stopColor="#142430" />
      </linearGradient>)}
      <clipPath id={`${id}-mountain-clip`}><path d={terrain.mountain} /></clipPath>
      {terrain.terraces.map((terrace, index) => <clipPath key={index} id={`${id}-face-clip-${index}`}><path d={terrace.face} /></clipPath>)}
      <g id={`${id}-pine`}>
        <path d="M0 0V-28" stroke="#0a1520" strokeWidth="2" />
        <path d="M0-34-7-20h4l-8 12h7l-10 10h28L4-8h7L3-20h4Z" fill="#11232e" />
        <path d="M0-34-7-20h4l-8 12h7l-10 10H0Z" fill="#1f3a45" opacity=".56" />
      </g>
    </defs>

    <path className="rmj-mountain-mass" d={terrain.mountain} fill={paint('slope')} />
    <g clipPath={paint('mountain-clip')}>
      {/* Each slope begins on a road pass and descends into the mountain below. */}
      {terrain.terraces.map((terrace, index) => <g key={index} className="rmj-mountain-terrace" data-road-contour={terrace.roadPath}>
        <path className="rmj-mountain-rock-face" d={terrace.face} fill={paint(`face-${index}`)} />
        <g clipPath={paint(`face-clip-${index}`)}>
          {terrace.facets.map((facet, facetIndex) => <g key={facetIndex}>
            <path d={facet.face} fill={facetIndex % 2 ? '#70909a' : '#071722'} opacity={facetIndex % 2 ? '.06' : '.15'} />
            <path d={facet.fissure} fill="none" stroke="#0b1b28" strokeWidth="1.2" opacity=".3" />
          </g>)}
          <path d={terrace.contour} fill="none" stroke="#78919a" strokeWidth="1" opacity=".1" />
        </g>
      </g>)}
      {/* This narrow earth shoulder follows every bend without a separate outline. */}
      <path className="rmj-mountain-road-shoulder rmj-terrain-shoulder" d={terrain.shoulder} fill="none" stroke="#405561" strokeWidth="24" strokeLinecap="round" strokeLinejoin="round" />
    </g>
    <path d={terrain.ridge} fill="none" stroke="#7f9aa7" strokeWidth="1" opacity=".18" />

    {/* Foothills finish the same slope; their low silhouettes stay below the route. */}
    <path d="M0 485C87 464 141 494 226 482S355 452 439 473 550 477 625 464 747 454 832 476 943 460 1000 476V500H0Z" fill={paint('foreground')} opacity=".72" />
    <path d="M0 489C79 466 107 491 172 477S285 483 337 472 445 490 505 477 607 480 678 466 795 489 858 475 951 481 1000 468V500H0Z" fill="#0b141f" opacity=".8" />

    {/* Sparse alpine trees stay out of the road and card areas. */}
    <g opacity=".78">
      <use href={`#${id}-pine`} transform="translate(17 482) scale(1.4)" />
      <use href={`#${id}-pine`} transform="translate(39 490) scale(.86)" />
      <use href={`#${id}-pine`} transform="translate(431 470) scale(.8)" />
      <use href={`#${id}-pine`} transform="translate(447 473) scale(.55)" />
      <use href={`#${id}-pine`} transform="translate(977 470) scale(1.15)" />
      <use href={`#${id}-pine`} transform="translate(995 485) scale(1.5)" />
    </g>
  </svg>;
}

export function RoadmapSummitFlag({ complete }) {
  const id = useId().replace(/:/g, '');
  return <svg className="rmj-summit-art" viewBox={MOUNTAIN_VIEW_BOX} preserveAspectRatio="none" role="img"
    aria-label={complete ? 'Summit reached: Level 5 complete' : 'Summit flag: complete Level 5 to light it'}>
    <defs>
      <linearGradient id={`${id}-flag`} x1="0" y1="0" x2="1" y2="1">
        <stop stopColor={complete ? '#c6f7ff' : '#a5b4fc'} />
        <stop offset="1" stopColor={complete ? '#65d9ed' : '#6366f1'} />
      </linearGradient>
      <radialGradient id={`${id}-halo`}>
        <stop stopColor="#83e4f7" stopOpacity=".55" />
        <stop offset=".45" stopColor="#818cf8" stopOpacity=".25" />
        <stop offset="1" stopColor="#6366f1" stopOpacity="0" />
      </radialGradient>
    </defs>
    <g className={`rmj-peak-flag${complete ? ' is-complete' : ''}`} data-complete={complete}
      data-summit-x={MOUNTAIN_SUMMIT.x} data-summit-y={MOUNTAIN_SUMMIT.y}>
      <ellipse className="rmj-peak-halo" cx="914" cy="4" rx="52" ry="44" fill={`url(#${id}-halo)`} />
      <g className="rmj-peak-banner">
        <path d="M906 51V-5" fill="none" stroke={complete ? '#d6faff' : '#aabbd3'} strokeWidth="1.6" />
        <circle cx="906" cy="-5" r="1.6" fill={complete ? '#e8fdff' : '#c2d2e6'} />
        <path d="M907-3C914-7 918 1 927-2L922 4L928 9C919 12 914 4 907 9Z" fill={`url(#${id}-flag)`} />
      </g>
    </g>
  </svg>;
}
