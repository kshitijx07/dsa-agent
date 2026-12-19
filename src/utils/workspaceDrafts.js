// Keeps the Problem Workspace editor contents in the browser so switching tabs or languages does not
// lose work. One draft per user and language. Storage errors (private mode, quota) are ignored.

export const MAX_DRAFT_CHARS = 64 * 1024;
const PREFIX = 'dsa_ws_v1';

function defaultStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function hash(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return `${text.length}:${h}`;
}

export function createDraftStore({ storage = defaultStorage(), userId = 'guest' } = {}) {
  const key = (name) => `${PREFIX}:${userId || 'guest'}:${name}`;
  const get = (name) => {
    try {
      return storage ? storage.getItem(key(name)) : null;
    } catch {
      return null;
    }
  };
  const set = (name, value) => {
    try {
      if (!storage) return;
      if (value === null) storage.removeItem(key(name));
      else storage.setItem(key(name), value);
    } catch {
      // quota exceeded / storage disabled: drafts are a convenience only
    }
  };

  return {
    load: (language) => get(`code:${language}`),
    save: (language, code) => {
      const text = String(code ?? '');
      set(`code:${language}`, text.length > MAX_DRAFT_CHARS ? null : text);
    },
    getLanguage: () => get('language'),
    setLanguage: (language) => set('language', language),
    // Code handed over from the chat ("open in workspace") stays in App state; apply it only once.
    shouldApplySeed: (seed) => Boolean(seed) && get('seed') !== hash(seed),
    markSeedApplied: (seed) => set('seed', hash(String(seed))),
  };
}

/** Removes all workspace code drafts from browser storage (called on logout / session reset). */
export function clearWorkspaceDrafts(storage = defaultStorage()) {
  try {
    if (!storage) return;
    const doomed = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k && k.startsWith(`${PREFIX}:`)) doomed.push(k);
    }
    doomed.forEach((k) => storage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}
