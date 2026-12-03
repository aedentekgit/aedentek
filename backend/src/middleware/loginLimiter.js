/**
 * In-memory brute-force protection for POST /api/auth/login.
 *
 * Failed attempts are counted per (client IP + identifier) and per client IP. Once a bucket reaches its
 * limit inside the window, further attempts get 429 + Retry-After until the window expires.
 * A successful login clears the (IP + identifier) bucket.
 *
 * Single-process store: fine for the current one-container deploy. If the API is ever scaled out,
 * move the buckets to Redis/Mongo so the limits are shared.
 * Behind a reverse proxy, set TRUST_PROXY so req.ip is the real client and not the proxy.
 */

const WINDOW_MS = Number(process.env.LOGIN_WINDOW_MS) || 15 * 60 * 1000;
const MAX_PER_ACCOUNT = Number(process.env.LOGIN_MAX_FAILURES) || 5;
const MAX_PER_IP = Number(process.env.LOGIN_MAX_FAILURES_PER_IP) || 50;

const buckets = new Map(); // key -> { count, resetAt }

const prune = (now) => {
  if (buckets.size < 5000) return;
  for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
};

const read = (key, now) => {
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) return null;
  return b;
};

const keysFor = (req, identifier) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return { accountKey: `acct:${ip}|${String(identifier || '').trim().toLowerCase()}`, ipKey: `ip:${ip}` };
};

/** Returns seconds to wait if this request is currently blocked, otherwise 0. */
export const loginBlockedFor = (req, identifier) => {
  const now = Date.now();
  const { accountKey, ipKey } = keysFor(req, identifier);
  const a = read(accountKey, now);
  const i = read(ipKey, now);
  if (a && a.count >= MAX_PER_ACCOUNT) return Math.ceil((a.resetAt - now) / 1000);
  if (i && i.count >= MAX_PER_IP) return Math.ceil((i.resetAt - now) / 1000);
  return 0;
};

export const recordLoginFailure = (req, identifier) => {
  const now = Date.now();
  prune(now);
  const { accountKey, ipKey } = keysFor(req, identifier);
  for (const key of [accountKey, ipKey]) {
    const b = read(key, now);
    if (b) b.count += 1;
    else buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
  }
};

export const recordLoginSuccess = (req, identifier) => {
  buckets.delete(keysFor(req, identifier).accountKey);
};

/** Test hook: clear all counters. */
export const resetLoginLimiter = () => buckets.clear();
