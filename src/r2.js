'use strict';
// Minimal Cloudflare R2 client (S3-compatible API, AWS Signature V4) built on Node's own fetch and crypto,
// so the app needs no extra dependency. Only what the database backup needs: HEAD, GET and PUT of one object.
const crypto = require('crypto');
const config = require('./config');

const sha256hex = data => crypto.createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
const EMPTY_HASH = sha256hex('');
// RFC 3986 encoding as SigV4 requires ("/" is kept by the caller, who encodes each path segment).
const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

// Returns the headers (including Authorization) for a signed request.
function sign({ method, url, headers = {}, payloadHash = EMPTY_HASH, accessKeyId, secretAccessKey, region = 'auto', now = new Date() }) {
  const u = new URL(url);
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const day = amzDate.slice(0, 8);
  const all = { ...headers, host: u.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const lower = {};
  for (const [k, v] of Object.entries(all)) lower[k.toLowerCase()] = String(v).trim().replace(/\s+/g, ' ');
  const names = Object.keys(lower).sort();
  const query = [...u.searchParams.entries()].map(([k, v]) => [enc(k), enc(v)])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`).join('&');
  const canonical = [
    method.toUpperCase(), u.pathname, query,
    names.map(n => `${n}:${lower[n]}\n`).join(''), names.join(';'), payloadHash
  ].join('\n');
  const scope = `${day}/${region}/s3/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256hex(canonical)].join('\n');
  const key = hmac(hmac(hmac(hmac('AWS4' + secretAccessKey, day), region), 's3'), 'aws4_request');
  const signature = crypto.createHmac('sha256', key).update(toSign).digest('hex');
  const out = { ...lower };
  delete out.host; // fetch sets it
  out.authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`;
  return out;
}

function objectUrl(c) {
  return `${c.endpoint}/${enc(c.bucket)}/${c.key.split('/').map(enc).join('/')}`;
}

async function request(method, body, c = config.r2) {
  const url = objectUrl(c);
  const headers = sign({
    method, url, payloadHash: body ? sha256hex(body) : EMPTY_HASH,
    headers: body ? { 'content-type': 'application/vnd.sqlite3' } : {},
    accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, region: c.region
  });
  const res = await fetch(url, { method, headers, body: body || undefined, signal: AbortSignal.timeout(c.timeoutMs || 120000) });
  return res;
}

function r2Hint(status, msg, c) {
  if (/InvalidAccessKeyId/.test(msg)) return ' -> R2_ACCESS_KEY_ID is wrong: use the "Access Key ID" from an R2 API token, not the token value.';
  if (/SignatureDoesNotMatch/.test(msg)) return ' -> R2_SECRET_ACCESS_KEY is wrong: paste the "Secret Access Key" from the same R2 API token.';
  if (/NoSuchBucket/.test(msg)) return ` -> bucket "${c.bucket}" does not exist in this account: check R2_BUCKET and R2_ACCOUNT_ID.`;
  if (status === 403) return ` -> the token cannot read bucket "${c.bucket}": give it "Object Read & Write" on this bucket, and check R2_ACCOUNT_ID (${c.endpoint}).`;
  return '';
}

async function failure(res, what) {
  let detail = '';
  try { detail = (await res.text()).replace(/\s+/g, ' ').slice(0, 300); } catch { /* ignore */ }
  return new Error(`R2 ${what} failed: HTTP ${res.status}${detail ? ' ' + detail : ''}`);
}

// { size, lastModified: Date } or null when the object does not exist yet.
async function head(c) {
  const res = await request('HEAD', null, c);
  if (res.status === 404) return null;
  if (!res.ok) {
    // A HEAD answer has no body, so repeat the request as GET to read R2's error code (e.g. AccessDenied).
    let detail = res;
    try { detail = await request('GET', null, c); } catch { /* keep the HEAD answer */ }
    if (detail.ok) { try { await detail.arrayBuffer(); } catch { /* ignore */ } detail = res; }
    const err = await failure(detail, 'access check');
    err.message += r2Hint(detail.status, err.message, c);
    throw err;
  }
  const lm = res.headers.get('last-modified');
  return { size: Number(res.headers.get('content-length') || 0), lastModified: lm ? new Date(lm) : new Date(0) };
}

// { body: Buffer, lastModified: Date } or null when the object does not exist yet.
async function get(c) {
  const res = await request('GET', null, c);
  if (res.status === 404) { try { await res.arrayBuffer(); } catch { /* ignore */ } return null; }
  if (!res.ok) throw await failure(res, 'download');
  const lm = res.headers.get('last-modified');
  return { body: Buffer.from(await res.arrayBuffer()), lastModified: lm ? new Date(lm) : new Date() };
}

async function put(buffer, c) {
  const res = await request('PUT', buffer, c);
  if (!res.ok) throw await failure(res, 'upload');
  try { await res.arrayBuffer(); } catch { /* ignore */ }
}

module.exports = { sign, head, get, put, objectUrl };
