import assert from 'node:assert/strict';
import test from 'node:test';
import { webcrypto } from 'node:crypto';
import { createMockAuthStore, AUTH_STORAGE_KEYS } from '../src/features/authentication/services/mock_auth.js';
import { createRecordingStorage } from '../src/services/storage/recording_storage.js';
import { createSafeStorage } from '../src/services/storage/local_storage.js';

function memory() {
  const values = new Map();
  return { values, getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key),
    get length() { return values.size; }, key: index => [...values.keys()][index] ?? null };
}
function fixture() {
  const localStorage = memory();
  const sessionStorage = memory();
  const options = { localStorage, sessionStorage, crypto: webcrypto };
  return { ...options, store: createMockAuthStore(options), refresh: () => createMockAuthStore(options) };
}
const email = 'recording@example.test';
const password = 'Recording123!';
const signup = store => store.requestRegistration(email, password, 'Maya Dev', { role: 'founder', rememberMe: true });

test('recording signup, verification, edits and session never reach either backing store', async () => {
  const app = fixture();
  app.localStorage.setItem('existing', 'keep local data');
  app.sessionStorage.setItem('existing', 'keep session data');
  const before = [new Map(app.localStorage.values), new Map(app.sessionStorage.values)];
  const pending = await signup(app.store);
  assert.deepEqual([app.localStorage.values, app.sessionStorage.values], before);
  const { user } = await app.store.verifyRegistration(email, pending.demoCode);
  assert.equal(app.store.getUser().id, user.id);
  assert.equal(app.store.getSessionExpiresAt(), null, 'Remember Me cannot persist a recording');
  app.store.updateProfileIdentity({ full_name: 'Maya Dev', username: 'recording_founder' }, user.id);
  assert.deepEqual([app.localStorage.values, app.sessionStorage.values], before);
  app.store.logout();
  assert.equal(app.store.getUser(), null);
  assert.deepEqual([app.localStorage.values, app.sessionStorage.values], before);
  await assert.rejects(app.store.login(email, password), /incorrect/);
});

test('the same recording email can sign up again after sign-out with fresh identity and progress', async () => {
  const { store, localStorage } = fixture();
  const ids = new Set();
  for (let take = 0; take < 3; take++) {
    const pending = await signup(store);
    const { user } = await store.verifyRegistration(email, pending.demoCode);
    assert.equal(user.assessment_completed, false);
    assert.equal(user.total_points, 0);
    assert.equal(ids.has(user.id), false);
    ids.add(user.id);
    store.logout();
  }
  assert.equal(localStorage.getItem(AUTH_STORAGE_KEYS.profiles), null);
});

test('a refreshed recording loses both pending signup and a verified account', async () => {
  const app = fixture();
  const pending = await signup(app.store);
  await assert.rejects(app.refresh().verifyRegistration(email, pending.demoCode), /No pending signup/);
  await app.store.verifyRegistration(email, pending.demoCode);
  const refreshed = app.refresh();
  assert.equal(refreshed.getUser(), null);
  await assert.rejects(refreshed.login(email, password), /incorrect/);
  const next = await signup(refreshed);
  assert.equal((await refreshed.verifyRegistration(email, next.demoCode)).user.full_name, 'Maya Dev');
});

test('ordinary accounts remain durable and their email cannot be replaced by a recording', async () => {
  const app = fixture();
  const { user } = await app.store.register('normal@example.test', password, 'Normal Founder', { role: 'founder' });
  app.store.logout();
  const saved = app.localStorage.getItem(AUTH_STORAGE_KEYS.profiles);
  await assert.rejects(app.store.requestRegistration(user.email, password, 'Maya Dev', { role: 'founder' }), /already exists/);
  const recording = await signup(app.store);
  await app.store.verifyRegistration(email, recording.demoCode);
  app.store.logout();
  assert.equal(app.localStorage.getItem(AUTH_STORAGE_KEYS.profiles), saved);
  assert.equal((await app.refresh().login(user.email, password)).user.id, user.id);
});

test('recording-name matching accepts casing and spacing without changing other Maya accounts', async () => {
  const app = fixture();
  await app.store.register(email, password, '  MAYA   DEV  ', { role: 'founder' });
  assert.equal(app.localStorage.getItem(AUTH_STORAGE_KEYS.profiles), null);
  app.store.logout();
  const { user } = await app.store.register(email, password, 'Maya Chen', { role: 'founder' });
  assert.equal(app.refresh().getUser().id, user.id);
});

test('recording storage keeps strict writes, removals and raw assessment writes in memory', () => {
  const localStorage = memory();
  const sessionStorage = memory();
  localStorage.setItem('prior', 'original');
  const scope = createRecordingStorage({ localStorage, sessionStorage });
  const store = createSafeStorage(scope.local);
  scope.start();
  store.writeJSONStrict('points', { balance: 100 });
  store.removeItem('prior');
  scope.local().setItem('assessment', 'draft');
  scope.session().setItem('verification', 'temporary');
  assert.deepEqual(store.readJSON('points'), { balance: 100 });
  assert.equal(store.getItem('prior'), null);
  assert.deepEqual([...localStorage.values], [['prior', 'original']]);
  assert.equal(sessionStorage.length, 0);
  assert.equal(scope.local().length, 2);
  scope.stop();
  store.resetCache();
  assert.equal(store.readJSON('points'), null);
  assert.equal(store.getItem('prior'), 'original');
});

test('a pending recording signup cannot save to browser storage after sign-out', async () => {
  const app = fixture();
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  const store = createMockAuthStore({ localStorage: app.localStorage, sessionStorage: app.sessionStorage, crypto: {
    getRandomValues: value => webcrypto.getRandomValues(value),
    subtle: { digest: async (...args) => { await wait; return webcrypto.subtle.digest(...args); } },
  } });
  const pending = store.register(email, password, 'Maya Dev', { role: 'founder' });
  store.logout();
  release();
  await assert.rejects(pending, /recording ended/);
  assert.equal(app.localStorage.length, 0);
  assert.equal(app.sessionStorage.length, 0);
});
