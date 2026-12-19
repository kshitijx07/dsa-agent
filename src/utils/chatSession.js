// Keeps the chat (current thread, messages, typed draft, settings, and an answer that is still streaming)
// outside the Chat page, so switching to the Workspace or another page and back does not erase it, and an
// answer that is still arriving keeps arriving while the page is closed.
//
// One session per signed-in user. The finished parts (thread, messages, draft, language, hint mode) are also
// saved in localStorage so a reload keeps them; the live stream fields are memory only. Sign-out clears them
// (clearChatSessions), so another account on the same browser never sees them.

export const CHAT_STORAGE_PREFIX = 'dsa_chat_v1';
export const MAX_SAVED_MESSAGES = 100;
const PERSISTED_FIELDS = ['threadId', 'messages', 'inputQuery', 'language', 'hintMode'];

function defaultStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function newThreadId(now = Date.now()) {
  return `thread-${now}`;
}

function freshSession() {
  return {
    threadId: newThreadId(),
    messages: [],
    inputQuery: '',
    language: 'python',
    hintMode: false,
    // memory only: never saved, so a reload never shows a stream that is no longer running
    isStreaming: false,
    streamStage: '',
    streamingText: '',
  };
}

/** What is safe and useful to keep: no blob: or large data: image previews, newest messages only. */
export function toStoredMessages(messages = []) {
  return messages.slice(-MAX_SAVED_MESSAGES).map((m) => {
    const { imagePreviewUrl, ...rest } = m || {};
    const urlStr = String(imagePreviewUrl || '');
    const keepUrl = urlStr && !urlStr.startsWith('blob:') && !urlStr.startsWith('data:');
    return keepUrl ? { ...rest, imagePreviewUrl: urlStr } : rest;
  });
}

export function createChatSessionStore({ storage = defaultStorage() } = {}) {
  const sessions = new Map(); // userKey -> session
  const listeners = new Set();
  const keyFor = (userKey) => `${CHAT_STORAGE_PREFIX}:${userKey || 'guest'}`;

  const load = (userKey) => {
    const session = freshSession();
    try {
      const raw = storage?.getItem(keyFor(userKey));
      if (raw) {
        const saved = JSON.parse(raw);
        for (const field of PERSISTED_FIELDS) {
          if (saved[field] !== undefined) session[field] = saved[field];
        }
        if (!Array.isArray(session.messages)) session.messages = [];
      }
    } catch {
      // unreadable or blocked storage: start fresh
    }
    return session;
  };

  const save = (userKey, session) => {
    try {
      if (!storage) return;
      const out = {};
      for (const field of PERSISTED_FIELDS) out[field] = session[field];
      out.messages = toStoredMessages(session.messages);
      storage.setItem(keyFor(userKey), JSON.stringify(out));
    } catch {
      // quota exceeded / storage disabled: the in-memory session still survives page switches
    }
  };

  const get = (userKey) => {
    if (!sessions.has(userKey)) sessions.set(userKey, load(userKey));
    return sessions.get(userKey);
  };

  /** Set one field; `value` may be a function of the previous value, like a React state setter. */
  const set = (userKey, field, value) => {
    const prev = get(userKey);
    const nextValue = typeof value === 'function' ? value(prev[field]) : value;
    if (Object.is(nextValue, prev[field])) return;
    const next = { ...prev, [field]: nextValue };
    sessions.set(userKey, next);
    if (PERSISTED_FIELDS.includes(field)) save(userKey, next);
    for (const listener of listeners) listener();
  };

  const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  /** Forget every user's chat in this browser (memory and storage). */
  const clearAll = () => {
    sessions.clear();
    try {
      if (storage) {
        const doomed = [];
        for (let i = 0; i < storage.length; i += 1) {
          const k = storage.key(i);
          if (k && k.startsWith(`${CHAT_STORAGE_PREFIX}:`)) doomed.push(k);
        }
        doomed.forEach((k) => storage.removeItem(k));
      }
    } catch {
      // ignore
    }
    for (const listener of listeners) listener();
  };

  return { get, set, subscribe, clearAll };
}

/** The app's one store; it lives as long as the browser tab, independent of which page is shown. */
export const chatSessions = createChatSessionStore();

export function clearChatSessions() {
  chatSessions.clearAll();
}

/**
 * After a reload the last question may have no reply yet locally, while the server finished and saved it.
 * Returns the server's turns when they have more than the local copy, else null.
 */
export function mergeServerTurns(localMessages = [], serverTurns = []) {
  const loaded = serverTurns.map((t) => ({
    role: t.role === 'user' ? 'user' : 'assistant',
    content: t.content,
    intent: t.intent,
    citations: t.citations || [],
    blocked: t.intent === 'GUARDRAIL_BLOCKED',
  }));
  return loaded.length > localMessages.length ? loaded : null;
}

export function awaitingReply(messages = []) {
  return messages.length > 0 && messages[messages.length - 1].role === 'user';
}
