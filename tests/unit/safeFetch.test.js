import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { safeFetch, isPublicAddress, assertPublicUrlSyntax } from '../../core/utils/safeFetch.js';
import { assertSafePublicHttpUrl } from '../../services/platformService.js';

describe('Fix 4.2: private / internal addresses are recognised', () => {
  for (const ip of [
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.100.100.200',
    '0.0.0.0',
    '::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    'fd00::1',
    'fe80::1',
  ]) {
    it(`${ip} is not public`, () => assert.equal(isPublicAddress(ip), false));
  }
  for (const ip of ['93.184.216.34', '140.82.112.3', '2606:4700::6810:84e5']) {
    it(`${ip} is public`, () => assert.equal(isPublicAddress(ip), true));
  }

  it('URL checks catch IPv6-wrapped private addresses and credentials', () => {
    assert.throws(() => assertPublicUrlSyntax('http://[::ffff:127.0.0.1]/'), /non-public/);
    assert.throws(() => assertPublicUrlSyntax('http://[::ffff:169.254.169.254]/latest/meta-data'), /non-public/);
    assert.throws(() => assertPublicUrlSyntax('http://100.100.100.200/'), /non-public/);
    assert.throws(() => assertPublicUrlSyntax('http://user:pw@example.com/'), /credentials/);
    assert.throws(() => assertPublicUrlSyntax('file:///etc/passwd'), /protocol/);
    assert.doesNotThrow(() => assertPublicUrlSyntax('https://leetcode.com/problems/two-sum/'));
  });

  it('the import-URL check uses the same rules', () => {
    assert.throws(() => assertSafePublicHttpUrl('http://[::ffff:127.0.0.1]/x'), (e) => e.statusCode === 400);
    assert.throws(() => assertSafePublicHttpUrl('http://100.64.0.1/x'), (e) => e.statusCode === 400);
  });
});

describe('Fix 4.2: safeFetch checks the real address it connects to, and every redirect', () => {
  let server;
  let port;
  // Test-only address policy: treat our local test server (127.0.0.1) as "public"; everything else uses the real rules.
  const testPolicy = (ip) => ip === '127.0.0.1' || isPublicAddress(ip);
  // Test-only DNS: names the tests use, so no real network is needed.
  const testResolve = async (host) =>
    ({ 'public.test': ['127.0.0.1'], 'internal.test': ['10.0.0.5'], 'mixed.test': ['127.0.0.1', '192.168.0.10'] })[host] || [];
  const opts = (extra = {}) => ({ isAddressAllowed: testPolicy, resolve: testResolve, ...extra });

  before(async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/ok') return res.end('hello');
      if (req.url === '/to-internal') {
        res.writeHead(302, { Location: 'http://internal.test/secret' });
        return res.end();
      }
      if (req.url === '/to-metadata') {
        res.writeHead(301, { Location: 'http://169.254.169.254/latest/meta-data' });
        return res.end();
      }
      if (req.url === '/to-ok') {
        res.writeHead(302, { Location: '/ok' });
        return res.end();
      }
      if (req.url === '/loop') {
        res.writeHead(302, { Location: '/loop' });
        return res.end();
      }
      if (req.url === '/big') return res.end('x'.repeat(5000));
      res.statusCode = 404;
      res.end();
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    port = server.address().port;
  });
  after(() => new Promise((r) => server.close(r)));

  it('a normal (allowed) address works', async () => {
    const res = await safeFetch(`http://public.test:${port}/ok`, opts());
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'hello');
  });

  it('a name that resolves to a private address is blocked before connecting', async () => {
    await assert.rejects(safeFetch(`http://internal.test:${port}/`, opts()), /non-public/);
  });

  it('a name with ANY private address among its answers is blocked', async () => {
    await assert.rejects(safeFetch(`http://mixed.test:${port}/ok`, opts()), /non-public/);
  });

  it('a redirect to an internal name is blocked', async () => {
    await assert.rejects(safeFetch(`http://public.test:${port}/to-internal`, opts()), /non-public/);
  });

  it('a redirect to the cloud metadata address is blocked', async () => {
    await assert.rejects(safeFetch(`http://public.test:${port}/to-metadata`, opts()), /non-public/);
  });

  it('an allowed redirect is followed', async () => {
    const res = await safeFetch(`http://public.test:${port}/to-ok`, opts());
    assert.equal(await res.text(), 'hello');
  });

  it('redirect loops stop', async () => {
    await assert.rejects(safeFetch(`http://public.test:${port}/loop`, opts()), /redirects/);
  });

  it('responses larger than the limit are refused', async () => {
    await assert.rejects(safeFetch(`http://public.test:${port}/big`, opts({ maxBytes: 1000 })), /too large/);
  });

  it('with the real rules, the local server itself (127.0.0.1) is blocked', async () => {
    await assert.rejects(safeFetch(`http://127.0.0.1:${port}/ok`), /non-public/);
  });
});
