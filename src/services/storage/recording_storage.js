// A recording uses a disposable view of browser data. Reads can see existing
// demo fixtures; every write and removal stays in memory until the take ends.
export function createRecordingStorage({ localStorage, sessionStorage }) {
  let overlays = null;
  const resolve = value => typeof value === 'function' ? value() : value;
  function backing(name, source) {
    if (!overlays) return resolve(source);
    if (!overlays.has(name)) {
      const values = new Map();
      const original = () => resolve(source);
      const keys = () => {
        const storage = original();
        const all = new Set(Array.from({ length: storage?.length || 0 }, (_, index) => storage.key(index)));
        for (const [key, value] of values) {
          if (value === null) all.delete(key);
          else all.add(key);
        }
        return [...all];
      };
      overlays.set(name, {
        getItem: key => values.has(key) ? values.get(key) : original()?.getItem(key) ?? null,
        setItem: (key, value) => values.set(key, String(value)),
        removeItem: key => values.set(key, null),
        get length() { return keys().length; },
        key: index => keys()[index] ?? null,
      });
    }
    return overlays.get(name);
  }
  return {
    local: () => backing('local', localStorage),
    session: () => backing('session', sessionStorage),
    start: () => { overlays = new Map(); },
    stop: () => { overlays = null; },
    isActive: () => overlays !== null,
    token: () => overlays,
  };
}

export const recordingStorage = createRecordingStorage({
  localStorage: () => globalThis.localStorage,
  sessionStorage: () => globalThis.sessionStorage,
});
