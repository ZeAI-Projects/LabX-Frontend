import assert from 'node:assert/strict';
import test from 'node:test';
import { closeJoinRoadmapSearch, joinRoadmapSearch, legacyJoinRoadmapUrl } from '../src/features/roadmap/services/join_roadmap_navigation.js';

test('Browse Opportunities selects Available Roadmaps without popup state or unrelated filters', () => {
  const params = new URLSearchParams(joinRoadmapSearch('?view=joined&q=Research&page=2&stage=Validate&milestone=old&join=1'));
  assert.deepEqual([...params], [['view', 'available']]);
});

test('legacy discovery links stay on the Roadmap screen', () => {
  const url = new URL(legacyJoinRoadmapUrl('?view=browse'), 'https://labx.test');
  assert.equal(url.pathname, '/roadmap');
  assert.equal(url.searchParams.get('view'), 'available');
  assert.equal(url.searchParams.has('join'), false);
});

test('legacy activity links select Invitations and retain notices', () => {
  const url = new URL(legacyJoinRoadmapUrl('?view=activity&method=direct&project=project%2F1&notice=accepted'), 'https://labx.test');
  assert.equal(url.pathname, '/roadmap');
  assert.equal(url.searchParams.get('view'), 'available');
  assert.equal(url.searchParams.get('section'), 'invitations');
  assert.equal(url.searchParams.get('notice'), 'accepted');
  assert.equal(url.searchParams.has('join'), false);
  assert.equal(url.searchParams.has('joinMethod'), false);
});

test('legacy popup parameters can be removed without altering the selected tab', () => {
  assert.equal(closeJoinRoadmapSearch('?view=available&join=1&joinView=browse'), 'view=available');
});

test('legacy sent requests open the dedicated collection screen', () => {
  const url = new URL(legacyJoinRoadmapUrl('?view=activity&requests=sent&page=2'), 'https://labx.test');
  assert.equal(url.searchParams.get('view'), 'sent');
  assert.equal(url.searchParams.has('section'), false);
  assert.equal(url.searchParams.has('page'), false);
});
