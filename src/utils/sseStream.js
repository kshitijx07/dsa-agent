export const STREAM_INTERRUPTED_MESSAGE = 'The connection was interrupted before the answer finished. Please try again.';

/**
 * Reads the /chat/stream Server-Sent Events body.
 * Resolves with the 'complete' payload. Rejects with the server's message on an 'error' event, or with
 * STREAM_INTERRUPTED_MESSAGE (and err.partialText) when the stream ends without 'complete'.
 */
export async function readChatStream(body, { onToken, onProgress, signal } = {}) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let partialText = '';
  let finalPayload = null;

  const onAbort = () => {
    reader.cancel().catch(() => {});
  };
  if (signal) {
    if (signal.aborted) {
      onAbort();
      throw Object.assign(new Error(STREAM_INTERRUPTED_MESSAGE), { partialText, aborted: true });
    }
    signal.addEventListener('abort', onAbort, { once: true });
  }

  const handle = (chunk) => {
    const lines = chunk.split('\n');
    const eventLine = lines.find((l) => l.startsWith('event: '));
    const dataLine = lines.find((l) => l.startsWith('data: '));
    if (!eventLine || !dataLine) return;
    const eventName = eventLine.slice('event: '.length).trim();
    const data = JSON.parse(dataLine.slice('data: '.length));
    if (eventName === 'token') {
      partialText += data.delta || '';
      onToken?.(data.delta || '');
    } else if (eventName === 'agent_progress') {
      onProgress?.(data);
    } else if (eventName === 'complete') {
      finalPayload = data;
    } else if (eventName === 'error') {
      throw Object.assign(new Error(data.error || 'Stream error'), { partialText });
    }
  };

  try {
    while (true) {
      if (signal?.aborted) break;
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split('\n\n');
      buffer = events.pop() || '';
      for (const chunk of events) handle(chunk);
    }
  } catch (err) {
    if (err.partialText !== undefined) throw err; // server 'error' event
    // Network dropped or aborted mid-read.
    throw Object.assign(new Error(STREAM_INTERRUPTED_MESSAGE), { partialText, cause: err, aborted: Boolean(signal?.aborted) });
  } finally {
    if (signal) signal.removeEventListener('abort', onAbort);
    reader.releaseLock?.();
  }

  if (!finalPayload) {
    throw Object.assign(new Error(STREAM_INTERRUPTED_MESSAGE), { partialText, aborted: Boolean(signal?.aborted) });
  }
  return finalPayload;
}
