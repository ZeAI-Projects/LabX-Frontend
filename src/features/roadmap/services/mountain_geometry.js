// Art, road and markers share this coordinate system, including sky for the flag.
export const MOUNTAIN_VIEW_BOX = '0 -45 1000 545';
export const MOUNTAIN_SUMMIT = { x: 906, y: 51 };

const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const pointOnCurve = ([start, first, second, end], t) => {
  const u = 1 - t;
  return {
    x: u ** 3 * start[0] + 3 * u ** 2 * t * first[0] + 3 * u * t ** 2 * second[0] + t ** 3 * end[0],
    y: u ** 3 * start[1] + 3 * u ** 2 * t * first[1] + 3 * u * t ** 2 * second[1] + t ** 3 * end[1],
  };
};

const coordinates = ([x, y], dx = 0, dy = 0) => `${Number((x + dx).toFixed(2))} ${Number((y + dy).toFixed(2))}`;
const curveCommands = (curves, dx = 0, dy = 0) => curves
  .map(curve => `C ${curve.slice(1).map(point => coordinates(point, dx, dy)).join(', ')}`).join(' ');
const curvePath = (curves, dx = 0, dy = 0) => `M ${coordinates(curves[0][0], dx, dy)} ${curveCommands(curves, dx, dy)}`;

/** The downhill face is a continuation of a road contour, not a separate hill. */
function contourFace(curves, depth, shear) {
  const reversed = [...curves].reverse().map(curve => [...curve].reverse());
  return `${curvePath(curves)} L ${coordinates(reversed[0][0], shear, depth)} ${curveCommands(reversed, shear, depth)} Z`;
}

function buildTerrain(sections, { middleTurn, upperTurn }) {
  const allCurves = sections.flat();
  const terraces = sections.map((curves, index) => {
    const depth = [74, 98, 88, 77, 63][index];
    const shear = [26, 18, 38, 24, 28][index];
    const facetPoints = [.18, .42, .68, .88].map(fraction => {
      const position = fraction * curves.length;
      return pointOnCurve(curves[Math.floor(position)], position % 1);
    });
    return {
      roadPath: curvePath(curves),
      face: contourFace(curves, depth, shear),
      contour: curvePath(curves, shear * .38, depth * .43),
      facets: facetPoints.map(({ x, y }, facetIndex) => ({
        face: `M ${x} ${y + 9} l ${14 + facetIndex * 5} 5 ${shear + 13} ${depth - 14} -${38 + facetIndex * 5} -3 Z`,
        fissure: `M ${x + 14} ${y + 20} l ${shear * .45} ${depth * .28} -7 ${depth * .25}`,
      })),
    };
  });

  // The outer shoulder follows the left-hand hairpins, then joins the summit.
  // All road passes sit inside this single solid mountainside.
  const ridge = `M 0 500 C 45 472, 80 431, 118 410
    C 202 355, ${middleTurn - 109} 297, ${middleTurn - 27} 222
    C ${middleTurn + 35} 167, 584 151, 653 81
    C 715 50, ${upperTurn - 43} 50, ${MOUNTAIN_SUMMIT.x} ${MOUNTAIN_SUMMIT.y}
    C 944 79, 980 121, 1000 163`;

  return {
    mountain: `${ridge} L 1000 500 Z`,
    ridge,
    shoulder: curvePath(allCurves),
    terraces,
  };
}

export function buildMountainGeometry(levels, stageIndex = 0) {
  const bend = stageIndex * 6;
  const lowerTurn = 720 + bend;
  const middleTurn = 430 - bend / 2;
  const upperTurn = 850 - bend / 2;
  // Each section ends at a hairpin apex. Vertical tangents at those markers
  // connect the incoming and outgoing legs into a smooth 180-degree turn.
  const sections = [
    [
      [[210, 466], [170, 466], [140, 450], [140, 430]],
    ],
    [
      [[140, 430], [140, 410], [170, 398], [210, 398]],
      [[210, 398], [350, 398], [520, 365], [650, 365]],
      [[650, 365], [lowerTurn - 25, 365], [lowerTurn, 350], [lowerTurn, 330]],
    ],
    [
      [[lowerTurn, 330], [lowerTurn, 310], [lowerTurn - 30, 295], [650, 295]],
      [[650, 295], [610, 295], [545, 280], [490, 280]],
      [[490, 280], [middleTurn + 22, 280], [middleTurn, 265], [middleTurn, 245]],
    ],
    [
      [[middleTurn, 245], [middleTurn, 225], [middleTurn + 30, 210], [500, 210]],
      [[500, 210], [590, 210], [690, 185], [780, 185]],
      [[780, 185], [upperTurn - 30, 185], [upperTurn, 170], [upperTurn, 150]],
    ],
    [
      [[upperTurn, 150], [upperTurn, 130], [upperTurn - 28, 115], [785, 115]],
      [[785, 115], [755, 115], [740, 110], [715, 110]],
      [[715, 110], [695, 110], [680, 100], [680, 90]],
      [[680, 90], [680, 80], [693, 70], [715, 70]],
      [[715, 70], [775, 70], [845, 51], [MOUNTAIN_SUMMIT.x, MOUNTAIN_SUMMIT.y]],
    ],
  ];
  const segmentLengths = sections.map(curves => curves.reduce((length, curve) => {
    let previous = pointOnCurve(curve, 0);
    for (let step = 1; step <= 200; step += 1) {
      const point = pointOnCurve(curve, step / 200);
      length += distance(previous, point);
      previous = point;
    }
    return length;
  }, 0));
  const checkpoints = levels.map((level, index) => {
    const [x, y] = sections[index].at(-1).at(-1);
    return { level, x: x / 10, y: (y + 45) / 545 * 100 };
  });
  return {
    points: checkpoints,
    path: curvePath(sections.flat()),
    terrain: buildTerrain(sections, { middleTurn, upperTurn }),
    segmentLengths,
    totalLength: segmentLengths.reduce((sum, length) => sum + length, 0),
  };
}

// A checkpoint marks the start of its level. Completing that level reaches the
// next checkpoint; only consecutive covered missions illuminate the road.
export function mountainProgressUnits(levels, geometry) {
  const covered = mission => ['completed', 'credited', 'skipped'].includes(mission.state);
  if (!levels[0]?.milestones[0] || !covered(levels[0].milestones[0])) return 0;
  let distance = geometry.segmentLengths[0] || 0;
  for (let index = 0; index < levels.length; index += 1) {
    const missions = levels[index].milestones;
    let count = 0;
    for (const mission of missions) { if (!covered(mission)) break; count += 1; }
    distance += (geometry.segmentLengths[index + 1] || 0) * (missions.length ? count / missions.length : 0);
    if (count < missions.length) break;
  }
  return geometry.totalLength ? Math.min(1000, Math.round(distance / geometry.totalLength * 1000)) : 0;
}
