import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { errorHandlerMiddleware, publicErrorMessage } from '../../backend/middleware/trace.js';
import { AuthService } from '../../services/authService.js';

function run(err) {
  const out = {};
  const res = {
    status(code) {
      out.status = code;
      return this;
    },
    json(body) {
      out.body = body;
      return this;
    },
  };
  errorHandlerMiddleware(err, { traceId: 'trace-123' }, res, () => {});
  return out;
}

describe('Fix 4.7: internal error details never reach users', () => {
  it('a 500 hides the internal message and gives a reference id', () => {
    const { status, body } = run(new Error('duplicate key value violates unique constraint "users_email_key"'));
    assert.equal(status, 500);
    assert.ok(!JSON.stringify(body).includes('duplicate key'), 'internal message leaked');
    assert.match(body.error, /something went wrong/i);
    assert.equal(body.traceId, 'trace-123');
  });

  it('errors from libraries carrying a 5xx status are hidden too', () => {
    const { status, body } = run(Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:5432'), { status: 503 }));
    assert.equal(status, 503);
    assert.ok(!body.error.includes('ECONNREFUSED'));
  });

  it('deliberate 4xx messages are kept so users know what to fix', () => {
    const { status, body } = run(Object.assign(new Error('Invalid URL format.'), { statusCode: 400 }));
    assert.equal(status, 400);
    assert.equal(body.error, 'Invalid URL format.');
  });

  it('validation errors keep their field details', () => {
    let zerr;
    try {
      z.object({ email: z.string() }).parse({});
    } catch (e) {
      zerr = e;
    }
    const { status, body } = run(zerr);
    assert.equal(status, 400);
    assert.ok(Array.isArray(body.details));
  });

  it('the stream error message uses the same rule', () => {
    assert.match(publicErrorMessage(new Error('pg: relation "x" does not exist')), /something went wrong/i);
    assert.equal(publicErrorMessage(Object.assign(new Error('Too many requests'), { statusCode: 429 })), 'Too many requests');
  });
});

describe('Fix 4.7: duplicate-email sign-up race returns 409, not a database error', () => {
  it('a unique-violation from the database becomes "already exists" (409)', async () => {
    const repo = {
      async findByEmail() {
        return null; // the other request has not committed yet
      },
      async createUser() {
        throw Object.assign(new Error('duplicate key value violates unique constraint "users_email_key"'), { code: '23505' });
      },
    };
    const svc = new AuthService({ repo, secret: 'x'.repeat(40) });
    await assert.rejects(
      svc.register({ email: 'race@dsa.dev', name: 'Racer', password: 'StrongPass123!' }),
      (err) => err.statusCode === 409 && /already exists/.test(err.message)
    );
  });
});
