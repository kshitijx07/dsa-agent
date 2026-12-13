// H1: chat threads belong to exactly one owner. Logged-in users can no longer read or claim anonymous threads.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { PgCheckpointer } from '../../core/pgCheckpointer.js';
import { checkDatabaseHealth, closePool, query } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

const health = await checkDatabaseHealth();
const skip = !health.healthy && 'test database not available';
const tag = `own-${Date.now()}`;
const anonThread = `thread-${tag}-anon`;

after(async () => {
  await query('DELETE FROM langgraph_checkpoints WHERE thread_id LIKE $1', [`thread-${tag}%`]).catch(() => {});
  await query('DELETE FROM conversations WHERE id LIKE $1', [`thread-${tag}%`]).catch(() => {});
  await closePool();
  await cacheService.close?.();
});

const forbidden = (err) => err.statusCode === 403;

describe('H1: anonymous threads cannot be read or taken over by logged-in users', { skip }, () => {
  it('an anonymous thread stays anonymous and is closed to other users', async () => {
    const cp = new PgCheckpointer();
    await cp.ensureConversation({ conversationId: anonThread, userId: 'anonymous', title: 'anon secret' });
    await cp.saveCheckpoint({ threadId: anonThread, statePayload: { summary: 'anon private summary' }, userId: 'anonymous' });

    await assert.rejects(cp.assertThreadAccess({ conversationId: anonThread, userId: 'user-mallory' }), forbidden);
    await assert.rejects(cp.loadLatestCheckpoint(anonThread, '', 'user-mallory'), forbidden);
    await assert.rejects(cp.ensureConversation({ conversationId: anonThread, userId: 'user-mallory' }), forbidden);
    await assert.rejects(cp.createConversation({ conversationId: anonThread, userId: 'user-mallory' }), forbidden);
    await assert.rejects(cp.updateConversation({ conversationId: anonThread, userId: 'user-mallory', title: 'mine' }), forbidden);

    const owner = await query('SELECT user_id FROM conversations WHERE id = $1', [anonThread]);
    assert.equal(owner.rows[0].user_id, 'anonymous', 'not claimed');
    // The anonymous caller and admins still have access.
    assert.equal((await cp.loadLatestCheckpoint(anonThread, '', 'anonymous'))?.state_payload?.summary, 'anon private summary');
    assert.ok(await cp.loadLatestCheckpoint(anonThread, '', 'admin-1', 'admin'));
  });

  it('a user\'s own thread works as before', async () => {
    const cp = new PgCheckpointer();
    const mine = `thread-${tag}-alice`;
    await cp.ensureConversation({ conversationId: mine, userId: 'user-alice' });
    await cp.assertThreadAccess({ conversationId: mine, userId: 'user-alice' });
    await assert.rejects(cp.assertThreadAccess({ conversationId: mine, userId: 'anonymous' }), forbidden);
  });
});

describe('H1: requests without a thread id get a personal default thread', () => {
  it('resolveThreadId never returns one shared id', async () => {
    const { resolveThreadId } = await import('../../services/dsaService.js');
    assert.equal(resolveThreadId(undefined, 'user-a'), 'default-user-a');
    assert.equal(resolveThreadId('default-thread', 'user-b'), 'default-user-b');
    assert.equal(resolveThreadId('thread-123', 'user-a'), 'thread-123');
  });
});
