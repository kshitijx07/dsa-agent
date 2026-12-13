import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createDraftStore, MAX_DRAFT_CHARS } from '../../src/utils/workspaceDrafts.js';

function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

describe('Fix 4.6: workspace drafts survive leaving the tab', () => {
  it('code saved for a language comes back after the workspace is closed and reopened', () => {
    const storage = memoryStorage();
    createDraftStore({ storage, userId: 'u1' }).save('python', 'def solve(): return 42');
    const reopened = createDraftStore({ storage, userId: 'u1' });
    assert.equal(reopened.load('python'), 'def solve(): return 42');
  });

  it('each language keeps its own draft (switching language does not lose code)', () => {
    const store = createDraftStore({ storage: memoryStorage(), userId: 'u1' });
    store.save('python', 'py code');
    store.save('java', 'java code');
    assert.equal(store.load('python'), 'py code');
    assert.equal(store.load('java'), 'java code');
    assert.equal(store.load('cpp'), null);
  });

  it('the last used language is remembered', () => {
    const storage = memoryStorage();
    createDraftStore({ storage, userId: 'u1' }).setLanguage('java');
    assert.equal(createDraftStore({ storage, userId: 'u1' }).getLanguage(), 'java');
  });

  it("users sharing a browser do not see each other's drafts", () => {
    const storage = memoryStorage();
    createDraftStore({ storage, userId: 'alice' }).save('python', 'alice code');
    assert.equal(createDraftStore({ storage, userId: 'bob' }).load('python'), null);
  });

  it('code sent from chat is applied once, not again every time the tab reopens', () => {
    const storage = memoryStorage();
    const store = createDraftStore({ storage, userId: 'u1' });
    assert.equal(store.shouldApplySeed('seed code'), true);
    store.markSeedApplied('seed code');
    assert.equal(createDraftStore({ storage, userId: 'u1' }).shouldApplySeed('seed code'), false);
    assert.equal(store.shouldApplySeed('different seed'), true);
  });

  it('very large drafts and broken storage never crash the editor', () => {
    const store = createDraftStore({ storage: memoryStorage(), userId: 'u1' });
    store.save('python', 'x'.repeat(MAX_DRAFT_CHARS + 1));
    assert.equal(store.load('python'), null);
    const broken = {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('quota');
      },
      removeItem() {},
    };
    const safe = createDraftStore({ storage: broken, userId: 'u1' });
    assert.doesNotThrow(() => safe.save('python', 'x'));
    assert.equal(safe.load('python'), null);
  });
});
