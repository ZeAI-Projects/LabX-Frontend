import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMountainGeometry, mountainProgressUnits } from '../src/features/roadmap/services/mountain_geometry.js';

const levels = () => Array.from({ length: 5 }, () => ({ milestones: Array.from({ length: 3 }, () => ({ state: 'locked' })) }));
test('road illumination follows consecutive work and reaches the next checkpoint after a level', () => {
  const stage = levels();
  const geometry = buildMountainGeometry(stage);
  assert.equal(mountainProgressUnits(stage, geometry), 0);
  stage[0].milestones[0].state = 'completed';
  const partial = mountainProgressUnits(stage, geometry);
  assert.ok(partial > 0 && partial < 1000);
  stage[3].milestones[0].state = 'completed';
  assert.equal(mountainProgressUnits(stage, geometry), partial, 'Unrelated later work must not illuminate gaps');
  stage[0].milestones.forEach(mission => { mission.state = 'completed'; });
  assert.equal(mountainProgressUnits(stage, geometry), Math.round((geometry.segmentLengths[0] + geometry.segmentLengths[1]) / geometry.totalLength * 1000));
  stage.forEach(level => level.milestones.forEach(mission => { mission.state = 'credited'; }));
  assert.equal(mountainProgressUnits(stage, geometry), 1000);
});
