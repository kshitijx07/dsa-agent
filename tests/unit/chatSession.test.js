import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createChatSessionStore,
  toStoredMessages,
  mergeServerTurns,
  awaitingReply,
  MAX_SAVED_MESSAGES,
  CHAT_STORAGE_PREFIX,
} from '../../src/utils/chatSession.js';

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    key: (i) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
    map,
  };
}

describe('Chat session kept outside the Chat page', () => {
  it('keeps messages, thread and draft when the page goes away and comes back', () => {
    const store = createChatSessionStore({ storage: fakeStorage() });
    const thread = store.get('u1').threadId;
    store.set('u1', 'messages', (prev) => [...prev, { role: 'user', content: 'What is BST?' }]);
    store.set('u1', 'inputQuery', 'and AVL?');
    // The page unmounts (Workspace opened) and mounts again: it reads the same store.
    const back = store.get('u1');
    assert.equal(back.threadId, thread);
    assert.deepEqual(back.messages, [{ role: 'user', content: 'What is BST?' }]);
    assert.equal(back.inputQuery, 'and AVL?');
  });

  it('lets an answer keep streaming in while the page is closed', () => {
    const store = createChatSessionStore({ storage: fakeStorage() });
    const setText = (v) => store.set('u1', 'streamingText', v); // the setter captured by the running request
    store.set('u1', 'isStreaming', true);
    setText((p) => p + 'A BST is ');
    setText((p) => p + 'a binary tree...');
    assert.equal(store.get('u1').streamingText, 'A BST is a binary tree...');
    assert.equal(store.get('u1').isStreaming, true);
  });

  it('survives a reload (new store, same storage) but never a stale stream', () => {
    const storage = fakeStorage();
    const first = createChatSessionStore({ storage });
    first.set('u1', 'messages', [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }]);
    first.set('u1', 'hintMode', true);
    first.set('u1', 'isStreaming', true);
    first.set('u1', 'streamingText', 'half an answer');
    const afterReload = createChatSessionStore({ storage }).get('u1');
    assert.equal(afterReload.messages.length, 2);
    assert.equal(afterReload.hintMode, true);
    assert.equal(afterReload.isStreaming, false);
    assert.equal(afterReload.streamingText, '');
  });

  it('keeps each user separate, and sign-out clears every saved chat', () => {
    const storage = fakeStorage();
    const store = createChatSessionStore({ storage });
    store.set('alice', 'messages', [{ role: 'user', content: 'alice question' }]);
    assert.deepEqual(store.get('bob').messages, []);
    storage.setItem('dsa_platform_jwt', 'token');
    store.clearAll();
    assert.deepEqual(store.get('alice').messages, []);
    assert.equal([...storage.map.keys()].some((k) => k.startsWith(CHAT_STORAGE_PREFIX)), false);
    assert.equal(storage.getItem('dsa_platform_jwt'), 'token', 'only chat keys are removed');
  });

  it('notifies the page on change, and not when nothing changed', () => {
    const store = createChatSessionStore({ storage: fakeStorage() });
    let calls = 0;
    const off = store.subscribe(() => (calls += 1));
    store.set('u1', 'inputQuery', 'x');
    store.set('u1', 'inputQuery', 'x');
    off();
    store.set('u1', 'inputQuery', 'y');
    assert.equal(calls, 1);
  });

  it('saves no dead blob: previews and only the newest messages', () => {
    const many = Array.from({ length: MAX_SAVED_MESSAGES + 5 }, (_, i) => ({ role: 'user', content: String(i) }));
    many.push({ role: 'user', content: 'img', imagePreviewUrl: 'blob:http://x/1' });
    const stored = toStoredMessages(many);
    assert.equal(stored.length, MAX_SAVED_MESSAGES);
    assert.equal(stored.at(-1).imagePreviewUrl, undefined);
  });

  it('starts fresh when saved data is unreadable', () => {
    const storage = fakeStorage();
    storage.setItem(`${CHAT_STORAGE_PREFIX}:u1`, '{not json');
    assert.deepEqual(createChatSessionStore({ storage }).get('u1').messages, []);
  });

  it('takes the server copy only when it has the missing reply', () => {
    const local = [{ role: 'user', content: 'q' }];
    assert.equal(awaitingReply(local), true);
    assert.equal(mergeServerTurns(local, [{ role: 'user', content: 'q' }]), null);
    const merged = mergeServerTurns(local, [
      { role: 'user', content: 'q' },
      { role: 'assistant', content: 'a', intent: 'CONCEPTUAL_DSA', citations: [{ citationId: 'c1' }] },
    ]);
    assert.equal(merged.length, 2);
    assert.equal(merged[1].role, 'assistant');
    assert.equal(awaitingReply(merged), false);
  });
});
