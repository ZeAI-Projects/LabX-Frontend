import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateDemoPercentageAllocations } from '../src/features/roadmap/services/demo_percentage_allocations.js';
import { ROADMAP_VISUAL_JOINED_DATA } from '../src/features/projects/services/roadmap_visual_mock_data.js';

test('static joined examples all specify contributor percentages', () => {
  assert.ok(ROADMAP_VISUAL_JOINED_DATA.length > 0);
  assert.ok(ROADMAP_VISUAL_JOINED_DATA.every(item => item.allocationPercentage > 0 && item.allocationPercentage <= 100));
});

test('old demo data upgrades once while preserving user percentages, identities and unrelated projects', () => {
  const map = new Map();
  const storage = { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) };
  const key = 'labx:roadmap-collaboration:v1';
  const base = { ownerId: 'owner', projectId: 'demo', missionId: 'discover-l1-m2', status: 'published' };
  const data = { opportunities: [
    { ...base, id: 'edited', roles: ['Developer'], roleAllocationPercentage: 47 },
    { ...base, id: 'old', roles: ['Researcher'] },
    { ...base, projectId: 'personal', id: 'personal', roles: ['Designer'] },
  ], invitations: [{ ...base, id: 'invitation', recipientId: 'member', status: 'pending' }], assignments: [], memberships: [], requests: [{ id: 'keep-request', status: 'declined' }] };
  storage.setItem(key, JSON.stringify(data));
  storage.setItem('session', 'unchanged');
  const summary = { projects: [{ id: 'demo' }] };
  const result = migrateDemoPercentageAllocations(storage, 'marker', summary);
  const migrated = JSON.parse(storage.getItem(key));
  assert.equal(migrated.opportunities[0].roleAllocationPercentage, 47);
  assert.equal(migrated.opportunities[1].roleAllocationPercentage, 26.5);
  assert.equal(migrated.invitations[0].poolAllocationPercentage, 26.5);
  assert.deepEqual(migrated.opportunities[2], data.opportunities[2]);
  assert.deepEqual(migrated.requests, data.requests);
  assert.equal(storage.getItem('session'), 'unchanged');
  const before = storage.getItem(key);
  assert.deepEqual(migrateDemoPercentageAllocations(storage, 'marker', result), result);
  assert.equal(storage.getItem(key), before);
});
