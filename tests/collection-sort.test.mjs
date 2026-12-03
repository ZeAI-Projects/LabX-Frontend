import assert from 'node:assert/strict';
import test from 'node:test';
import { compareCollectionValues } from '../src/features/roadmap/services/collection_sort.js';

test('roadmap percentages sort numerically and keep missing offers last in either direction', () => {
  const offers = [null, 40, 0, 8, undefined, 100];
  assert.deepEqual(offers.toSorted((a, b) => compareCollectionValues(a, b, false)), [0, 8, 40, 100, null, undefined]);
  assert.deepEqual(offers.toSorted((a, b) => compareCollectionValues(a, b, true)), [100, 40, 8, 0, null, undefined]);
});

test('mission names sort naturally without case affecting the order', () => {
  const missions = ['Mission 10', 'mission 2', 'Alpha'];
  assert.deepEqual(missions.toSorted((a, b) => compareCollectionValues(a, b, false)), ['Alpha', 'mission 2', 'Mission 10']);
  assert.deepEqual(missions.toSorted((a, b) => compareCollectionValues(a, b, true)), ['Mission 10', 'mission 2', 'Alpha']);
});
