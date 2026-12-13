import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';

/**
 * SSRF-safe fetch for user/admin-supplied URLs (built-in modules only).
 * - only http/https, no credentials in the URL;
 * - every address the host name resolves to must be public, checked in the socket's own DNS lookup,
 *   so a name cannot point somewhere else between the check and the connection;
 * - redirects are followed manually (max 3) and each target is checked the same way;
 * - response size and total time are capped.
 * Returns a standard Response.
 */

const blocked = new net.BlockList();
for (const [addr, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // carrier-grade NAT (also some cloud metadata endpoints)
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local, cloud metadata 169.254.169.254
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
]) {
  blocked.addSubnet(addr, prefix, 'ipv4');
}
for (const [addr, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
]) {
  blocked.addSubnet(addr, prefix, 'ipv6');
}

/** IPv4-mapped IPv6 (::ffff:a.b.c.d or ::ffff:7f00:1) -> the IPv4 address, else null. */
function mappedIpv4(ip) {
  const m = /^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/i.exec(ip);
  if (!m) return null;
  if (m[1]) return m[1];
  const hi = parseInt(m[2], 16);
  const lo = parseInt(m[3], 16);
  return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
}

export function isPublicAddress(ip) {
  const clean = String(ip || '').replace(/^\[|\]$/g, '');
  const family = net.isIP(clean);
  if (family === 0) return false;
  if (family === 6) {
    const v4 = mappedIpv4(clean);
    if (v4) return !blocked.check(v4, 'ipv4');
    return !blocked.check(clean, 'ipv6');
  }
  return !blocked.check(clean, 'ipv4');
}

function blockedError(detail) {
  return Object.assign(new Error(`Blocked non-public URL host: ${detail}`), { statusCode: 400 });
}

/**
 * Checks what can be checked without DNS: protocol, credentials, and IP-literal hosts.
 * (WHATWG URL already normalises forms like http://2130706433 to 127.0.0.1.)
 */
export function assertPublicUrlSyntax(rawUrl, { isAddressAllowed = isPublicAddress } = {}) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl).trim());
  } catch {
    throw Object.assign(new Error('Invalid URL format.'), { statusCode: 400 });
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw Object.assign(new Error(`Unsupported URL protocol: ${parsed.protocol}`), { statusCode: 400 });
  }
  if (parsed.username || parsed.password) {
    throw Object.assign(new Error('URLs with embedded credentials are not allowed.'), { statusCode: 400 });
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (host.toLowerCase() === 'localhost' || host.toLowerCase().endsWith('.localhost')) throw blockedError(host);
  if (net.isIP(host) && !isAddressAllowed(host)) throw blockedError(host);
  return parsed;
}

async function defaultResolve(host) {
  const answers = await dns.promises.lookup(host, { all: true, verbatim: true });
  return answers.map((a) => a.address);
}

/** A socket lookup that resolves the name and refuses if ANY answer is non-public. */
function guardedLookup(resolve, isAddressAllowed) {
  return (hostname, options, callback) => {
    const host = String(hostname).replace(/^\[|\]$/g, '');
    const literal = net.isIP(host);
    Promise.resolve(literal ? [host] : resolve(host))
      .then((addresses) => {
        if (!addresses.length) throw Object.assign(new Error(`Could not resolve host: ${host}`), { statusCode: 400 });
        const bad = addresses.find((a) => !isAddressAllowed(a));
        if (bad) throw blockedError(`${host} -> ${bad}`);
        const chosen = addresses[0];
        if (options && options.all) callback(null, addresses.map((a) => ({ address: a, family: net.isIP(a) })));
        else callback(null, chosen, net.isIP(chosen));
      })
      .catch((err) => callback(err));
  };
}

function requestOnce(url, { headers, maxBytes, deadline, lookup }) {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const remaining = deadline - Date.now();
    if (remaining <= 0) return reject(Object.assign(new Error('URL fetch timed out.'), { statusCode: 504 }));
    const req = lib.request(url, { method: 'GET', headers, lookup, timeout: remaining }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        return resolve({ redirect: new URL(res.headers.location, url), status });
      }
      const declared = Number(res.headers['content-length'] || 0);
      if (declared > maxBytes) {
        res.destroy();
        return reject(Object.assign(new Error(`Response too large (> ${maxBytes} bytes).`), { statusCode: 413 }));
      }
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > maxBytes) {
          res.destroy();
          reject(Object.assign(new Error(`Response too large (> ${maxBytes} bytes).`), { statusCode: 413 }));
          return;
        }
        chunks.push(c);
      });
      res.on('end', () => {
        const hdrs = new Headers();
        for (const [k, v] of Object.entries(res.headers)) {
          if (v !== undefined) hdrs.set(k, Array.isArray(v) ? v.join(', ') : String(v));
        }
        const body = status === 204 || status === 304 ? null : Buffer.concat(chunks);
        resolve({ response: new Response(body, { status: status < 200 || status > 599 ? 502 : status, headers: hdrs }) });
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('URL fetch timed out.'), { statusCode: 504 })));
    req.on('error', reject);
    req.end();
  });
}

export async function safeFetch(
  rawUrl,
  {
    headers = {},
    maxBytes = 2 * 1024 * 1024,
    timeoutMs = 10000,
    maxRedirects = 3,
    isAddressAllowed = isPublicAddress, // tests may widen this for a local test server
    resolve = defaultResolve, // tests may inject a fake DNS
  } = {}
) {
  const deadline = Date.now() + timeoutMs;
  const lookup = guardedLookup(resolve, isAddressAllowed);
  let url = assertPublicUrlSyntax(rawUrl, { isAddressAllowed });
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const result = await requestOnce(url, { headers, maxBytes, deadline, lookup });
    if (result.response) return result.response;
    url = assertPublicUrlSyntax(result.redirect.toString(), { isAddressAllowed });
  }
  throw Object.assign(new Error(`Too many redirects (more than ${maxRedirects}).`), { statusCode: 400 });
}
