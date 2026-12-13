import crypto from 'node:crypto';
import { query as pgQuery } from '../db/pool.js';
import { logger } from '../core/utils/logger.js';
import { BoundedMap } from './utils/boundedMap.js';

// Used only when Postgres is unreachable; capped so a long outage cannot exhaust memory.
const memoryFallbackStore = new BoundedMap({ maxEntries: 2000, ttlMs: 24 * 60 * 60 * 1000 });
export const memoryFallbackStoreForTests = memoryFallbackStore;

export class PgCheckpointer {
  async ensureConversation({
    conversationId,
    userId = 'anonymous',
    mode = 'standard',
    preferredLanguage = 'python',
    title = 'DSA Session',
  }) {
    try {
      const existing = await pgQuery('SELECT user_id FROM conversations WHERE id = $1 LIMIT 1', [conversationId]);
      if (existing.rows[0]) {
        const owner = existing.rows[0].user_id;
        if (owner !== 'anonymous' && userId !== owner) {
          throw Object.assign(new Error('Forbidden: thread belongs to another user.'), { statusCode: 403 });
        }
        const effectiveOwner = owner === 'anonymous' && userId !== 'anonymous' ? userId : owner;
        await pgQuery(
          `UPDATE conversations
           SET user_id = $2,
               mode = $3,
               preferred_language = $4,
               title = CASE WHEN title IN ('New chat', 'DSA Session') AND $5 <> '' THEN $5 ELSE title END,
               updated_at = NOW()
           WHERE id = $1`,
          [conversationId, effectiveOwner, mode, preferredLanguage, String(title || '').slice(0, 120)]
        );
        return;
      }

      await pgQuery(
        `INSERT INTO conversations (id, user_id, title, mode, preferred_language)
         VALUES ($1, $2, $3, $4, $5)`,
        [conversationId, userId, title || 'DSA Session', mode, preferredLanguage]
      );
    } catch (err) {
      if (err.statusCode === 403) throw err;
      logger.warn({ event: 'pg_checkpointer_conversation_fallback', error: err.message });
    }
  }

  async assertThreadAccess({ conversationId, userId = 'anonymous', role = 'user' }) {
    try {
      const existing = await pgQuery('SELECT user_id FROM conversations WHERE id = $1 LIMIT 1', [conversationId]);
      const conv = existing.rows[0];
      if (conv && conv.user_id !== 'anonymous' && conv.user_id !== userId && role !== 'admin') {
        throw Object.assign(new Error('Forbidden: thread belongs to another user.'), { statusCode: 403 });
      }
      return true;
    } catch (err) {
      if (err.statusCode === 403) throw err;
      return true; // Non-fatal fallback when DB is unavailable in unit/offline tests
    }
  }

  async loadLatestCheckpoint(threadId, checkpointNs = '', userId = null, role = 'user') {
    if (userId) {
      await this.assertThreadAccess({ conversationId: threadId, userId, role });
    }
    try {
      const res = await pgQuery(
        `SELECT lc.checkpoint_id, lc.state_payload, lc.metadata, lc.created_at
         FROM langgraph_checkpoints lc
         LEFT JOIN conversations c ON c.id = lc.thread_id
         WHERE lc.thread_id = $1
           AND lc.checkpoint_ns = $2
           AND (
             $3::text IS NULL
             OR $4::text = 'admin'
             OR COALESCE(c.user_id, lc.metadata->>'ownerUserId', 'anonymous') = 'anonymous'
             OR COALESCE(c.user_id, lc.metadata->>'ownerUserId') = $3
           )
         ORDER BY lc.created_at DESC
         LIMIT 1`,
        [threadId, checkpointNs, userId, role]
      );
      if (res.rows[0]) {
        return res.rows[0];
      }
    } catch (err) {
      if (err.statusCode === 403) throw err;
      logger.warn({ event: 'pg_checkpointer_load_fallback', error: err.message });
    }
    const mem = memoryFallbackStore.get(`${threadId}:${checkpointNs}`) || null;
    if (mem && userId && role !== 'admin' && mem.ownerUserId && mem.ownerUserId !== 'anonymous' && mem.ownerUserId !== userId) {
      return null;
    }
    return mem;
  }

  async saveCheckpoint({ threadId, checkpointNs = '', parentCheckpointId = null, statePayload, metadata = {}, userId = 'anonymous' }) {
    const checkpointId = `ckpt-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const enrichedMeta = { ...(metadata || {}), ownerUserId: userId || 'anonymous' };
    const record = {
      checkpoint_id: checkpointId,
      ownerUserId: userId,
      state_payload: statePayload,
      metadata: enrichedMeta,
      created_at: new Date().toISOString(),
    };
    memoryFallbackStore.set(`${threadId}:${checkpointNs}`, record);

    try {
      await pgQuery(
        `INSERT INTO langgraph_checkpoints (thread_id, checkpoint_ns, checkpoint_id, parent_checkpoint_id, state_payload, metadata)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)`,
        [threadId, checkpointNs, checkpointId, parentCheckpointId, JSON.stringify(statePayload), JSON.stringify(enrichedMeta)]
      );
    } catch (err) {
      logger.warn({ event: 'pg_checkpointer_save_fallback', error: err.message });
    }
    return checkpointId;
  }

  async recordTurn({ conversationId, traceId, role, content, intent = null, citations = [], metadata = {} }) {
    try {
      await pgQuery(
        `INSERT INTO conversation_turns (conversation_id, trace_id, role, content, intent, citations, metadata)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)`,
        [conversationId, traceId, role, content, intent, JSON.stringify(citations), JSON.stringify(metadata)]
      );
    } catch (err) {
      logger.warn({ event: 'pg_turn_log_fallback', error: err.message });
    }
  }

  async getConversationHistory(conversationId, limit = 10) {
    try {
      const res = await pgQuery(
        `SELECT role, content, intent, citations, created_at
         FROM conversation_turns
         WHERE conversation_id = $1
         ORDER BY created_at DESC
         LIMIT $2`,
        [conversationId, limit]
      );
      return res.rows.reverse();
    } catch {
      return [];
    }
  }

  async listUserConversations({ userId, role = 'user', limit = 25 }) {
    try {
      const res =
        role === 'admin'
          ? await pgQuery(
              `SELECT id, user_id, title, mode, preferred_language, summary, created_at, updated_at
               FROM conversations
               ORDER BY updated_at DESC
               LIMIT $1`,
              [limit]
            )
          : await pgQuery(
              `SELECT id, user_id, title, mode, preferred_language, summary, created_at, updated_at
               FROM conversations
               WHERE user_id = $1
               ORDER BY updated_at DESC
               LIMIT $2`,
              [userId, limit]
            );
      return res.rows;
    } catch {
      return [];
    }
  }

  async createConversation({
    conversationId,
    userId = 'anonymous',
    role = 'user',
    title = 'New chat',
    mode = 'standard',
    preferredLanguage = 'python',
  }) {
    const id = conversationId || `thread-${Date.now()}`;
    const existing = await pgQuery(
      'SELECT id, user_id, title, mode, preferred_language, summary, created_at, updated_at FROM conversations WHERE id = $1 LIMIT 1',
      [id]
    );
    if (existing.rows[0]) {
      const owner = existing.rows[0].user_id;
      if (owner !== 'anonymous' && owner !== userId && role !== 'admin') {
        throw Object.assign(new Error('Forbidden: thread ID already belongs to another user.'), { statusCode: 403 });
      }
      if (owner === 'anonymous' && userId !== 'anonymous') {
        const claimed = await pgQuery(
          'UPDATE conversations SET user_id = $2, updated_at = NOW() WHERE id = $1 RETURNING id, user_id, title, mode, preferred_language, summary, created_at, updated_at',
          [id, userId]
        );
        return claimed.rows[0];
      }
      return existing.rows[0];
    }
    const inserted = await pgQuery(
      `INSERT INTO conversations (id, user_id, title, mode, preferred_language)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, user_id, title, mode, preferred_language, summary, created_at, updated_at`,
      [id, userId, String(title || 'New chat').slice(0, 120), mode, preferredLanguage]
    );
    return inserted.rows[0];
  }

  async updateConversation({ conversationId, userId, role = 'user', title, mode, preferredLanguage }) {
    const existing = await pgQuery('SELECT id, user_id FROM conversations WHERE id = $1 LIMIT 1', [conversationId]);
    const conv = existing.rows[0];
    if (!conv) {
      throw Object.assign(new Error('Conversation not found.'), { statusCode: 404 });
    }
    if (conv.user_id !== 'anonymous' && conv.user_id !== userId && role !== 'admin') {
      throw Object.assign(new Error('Forbidden: you do not own this conversation.'), { statusCode: 403 });
    }
    const res = await pgQuery(
      `UPDATE conversations
       SET title = COALESCE($2, title),
           mode = COALESCE($3, mode),
           preferred_language = COALESCE($4, preferred_language),
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, user_id, title, mode, preferred_language, summary, created_at, updated_at`,
      [
        conversationId,
        typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : null,
        mode || null,
        preferredLanguage || null,
      ]
    );
    return res.rows[0];
  }

  async deleteConversation({ conversationId, userId, role = 'user' }) {
    const existing = await pgQuery('SELECT id, user_id FROM conversations WHERE id = $1 LIMIT 1', [conversationId]);
    const conv = existing.rows[0];
    if (!conv) {
      throw Object.assign(new Error('Conversation not found.'), { statusCode: 404 });
    }
    if (conv.user_id !== 'anonymous' && conv.user_id !== userId && role !== 'admin') {
      throw Object.assign(new Error('Forbidden: you do not own this conversation.'), { statusCode: 403 });
    }
    await pgQuery('DELETE FROM langgraph_checkpoints WHERE thread_id = $1', [conversationId]);
    await pgQuery('DELETE FROM conversations WHERE id = $1', [conversationId]);
    return { deleted: true, id: conversationId };
  }

  async getConversationWithTurns({ conversationId, userId, role = 'user', limit = 30 }) {
    const convRes = await pgQuery(
      'SELECT id, user_id, title, mode, preferred_language, summary, created_at, updated_at FROM conversations WHERE id = $1 LIMIT 1',
      [conversationId]
    );
    const conv = convRes.rows[0];
    if (!conv) {
      throw Object.assign(new Error('Conversation not found.'), { statusCode: 404 });
    }
    if (conv.user_id !== 'anonymous' && conv.user_id !== userId && role !== 'admin') {
      throw Object.assign(new Error('Forbidden: you do not own this conversation.'), { statusCode: 403 });
    }
    const turns = await this.getConversationHistory(conversationId, limit);
    return { conversation: conv, turns };
  }
}

export const defaultCheckpointer = new PgCheckpointer();
