import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readChatStream, STREAM_INTERRUPTED_MESSAGE } from '../../src/utils/sseStream.js';

/** A fetch-like body that delivers the given text chunks (split anywhere, like a real network). */
function bodyOf(chunks) {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
}
const ev = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

describe('Fix 4.5: chat stream reader', () => {
  it('a complete stream returns the final payload and passes tokens on', async () => {
    const tokens = [];
    const raw = ev('start', {}) + ev('token', { delta: 'Hel' }) + ev('token', { delta: 'lo' }) + ev('complete', { answer: 'Hello' });
    const res = await readChatStream(bodyOf([raw.slice(0, 17), raw.slice(17, 50), raw.slice(50)]), {
      onToken: (t) => tokens.push(t),
    });
    assert.equal(res.answer, 'Hello');
    assert.equal(tokens.join(''), 'Hello');
  });

  it('a stream cut off before "complete" is reported, keeping the partial text', async () => {
    const raw = ev('start', {}) + ev('token', { delta: 'Partial ans' });
    await assert.rejects(readChatStream(bodyOf([raw]), {}), (err) => {
      assert.equal(err.message, STREAM_INTERRUPTED_MESSAGE);
      assert.equal(err.partialText, 'Partial ans');
      return true;
    });
  });

  it('a stream cut off in the middle of an event is reported too', async () => {
    const raw = ev('token', { delta: 'abc' }) + 'event: complete\ndata: {"answ';
    await assert.rejects(readChatStream(bodyOf([raw]), {}), (err) => err.message === STREAM_INTERRUPTED_MESSAGE);
  });

  it('an error event from the server is shown as that error', async () => {
    const raw = ev('token', { delta: 'x' }) + ev('error', { error: 'Something went wrong on our side.' });
    await assert.rejects(readChatStream(bodyOf([raw]), {}), /Something went wrong on our side/);
  });

  it('progress events are passed on', async () => {
    const seen = [];
    const raw = ev('agent_progress', { node: 'retrievalAgent' }) + ev('complete', { answer: 'ok' });
    await readChatStream(bodyOf([raw]), { onProgress: (d) => seen.push(d.node) });
    assert.deepEqual(seen, ['retrievalAgent']);
  });
});

describe('Fix 4.5: chat requests go through the shared request helper (expired login -> /login)', () => {
  it('GeminiChatView has no direct fetch() calls left', async () => {
    const fs = await import('node:fs');
    const src = fs.readFileSync(new URL('../../src/components/GeminiChatView.jsx', import.meta.url), 'utf8');
    const direct = src.match(/(^|[^\w.])fetch\(/gm) || [];
    assert.equal(direct.length, 0, `direct fetch() calls bypass the 401 -> /login handling: ${direct.length}`);
  });
});
