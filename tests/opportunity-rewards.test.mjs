import assert from 'node:assert/strict';
import test from 'node:test';
import { getContributorAllocation } from '../src/features/roadmap/services/opportunity_rewards.js';

test('40% of 100 points is split by three published places, even with one completion', () => {
  const empty = getContributorAllocation(100, 40, 3);
  const one = getContributorAllocation(100, 40, 3, 1);
  const three = getContributorAllocation(100, 40, 3, 3);
  assert.equal(empty.rewardPoints, 40);
  assert.equal(empty.founderRetainedPoints, 100);
  assert.equal(one.contributorRewardPoints, 13);
  assert.equal(one.distributedPoints, 13);
  assert.equal(one.founderRetainedPoints, 87);
  assert.equal(three.contributorRewardPoints, one.contributorRewardPoints);
  assert.equal(three.distributedPoints, 39);
  assert.equal(three.founderRetainedPoints, 61);
});

test('allocation handles zero/full offers and rejects invalid percentages and capacities', () => {
  assert.equal(getContributorAllocation(100, 0, 3, 1).founderRetainedPoints, 100);
  assert.equal(getContributorAllocation(100, 100, 1, 1).founderRetainedPoints, 0);
  for (const percentage of [-1, 0.5, 40.5, 101, NaN, Infinity]) assert.throws(() => getContributorAllocation(100, percentage, 3));
  for (const capacity of [0, -1, 1.5, 101]) assert.throws(() => getContributorAllocation(100, 40, capacity));
  assert.throws(() => getContributorAllocation(100, 40, 3, 4));
});

test('every allocation is integer-valued and conserves the original points', () => {
  for (const points of [0, 1, 75, 100, 125]) for (const percent of [0, 1, 33, 40, 99, 100]) for (const capacity of [1, 3, 7]) {
    const split = getContributorAllocation(points, percent, capacity, capacity);
    for (const value of Object.values(split)) if (typeof value === 'number') assert.ok(Number.isInteger(value));
    assert.equal(split.distributedPoints + split.founderRetainedPoints, points);
    assert.ok(split.distributedPoints <= points * percent / 100);
  }
});


test('founder share is removed before role percentages are calculated', async () => {
  const { getPoolAllocation } = await import('../src/features/roadmap/services/opportunity_rewards.js');
  const roles = [50, 30, 20].map(percentage => getPoolAllocation(100, 40, percentage));
  assert.deepEqual(roles.map(role => role.rewardPoints), [30, 18, 12]);
  assert.equal(roles[0].contributorPoolPoints, 60);
  assert.equal(roles[0].founderRetainedPoints + roles.reduce((sum, role) => sum + role.rewardPoints, 0), 100);
  assert.equal(getPoolAllocation(100, 100, 100).rewardPoints, 0);
  assert.equal(getPoolAllocation(100, 0, 100).rewardPoints, 100);
  assert.equal(getPoolAllocation(75, 33, 20).rewardPoints, 10.05);
  for (const value of [-1, 101, NaN, 1.5]) assert.throws(() => getPoolAllocation(100, value, 50));
});


test('fractional role points cannot round above the contributor pool', async () => {
  const { getPoolAllocation } = await import('../src/features/roadmap/services/opportunity_rewards.js');
  for (const points of [1, 75, 100, 125]) for (const founder of [0, 33, 98, 99, 100]) {
    const shares = [33, 33, 34].map(percentage => getPoolAllocation(points, founder, percentage));
    assert.ok(shares.reduce((sum, share) => sum + Math.round(share.rewardPoints * 100), 0) <= Math.round(shares[0].contributorPoolPoints * 100));
  }
});


test('fixed half pool is shared by actual contributors with the remainder kept by founder', async () => {
  const { getEqualMissionAllocation } = await import('../src/features/roadmap/services/opportunity_rewards.js');
  assert.equal(getEqualMissionAllocation(100, 0).founderRetainedPoints, 100);
  assert.equal(getEqualMissionAllocation(100, 1).contributorRewardPoints, 50);
  assert.equal(getEqualMissionAllocation(100, 2).contributorRewardPoints, 25);
  const three = getEqualMissionAllocation(100, 3);
  assert.equal(three.contributorRewardPoints, 16.66);
  assert.equal(three.founderRetainedPoints, 50.02);
  for (const points of [0, 1, 75, 100, 125]) for (const count of [0, 1, 2, 3, 7, 100]) {
    const share = getEqualMissionAllocation(points, count);
    assert.equal(Math.round(share.distributedPoints * 100) + Math.round(share.founderRetainedPoints * 100), points * 100);
    assert.ok(share.distributedPoints <= points / 2);
  }
  for (const count of [-1, 1.5, NaN]) assert.throws(() => getEqualMissionAllocation(100, count));
});
