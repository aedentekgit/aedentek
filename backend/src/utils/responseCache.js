/**
 * Lightweight in-memory TTL + in-flight request deduplication cache.
 * Automatically bypassed in NODE_ENV === 'test' and invalidated on any write mutation.
 */
const entries = new Map();
const inflight = new Map();

export function isCacheEnabled() {
  return process.env.NODE_ENV !== 'test' && process.env.DISABLE_RESPONSE_CACHE !== '1';
}

export async function getCached(key, ttlMs, loader) {
  if (!isCacheEnabled() || ttlMs <= 0) {
    return loader();
  }
  const now = Date.now();
  const hit = entries.get(key);
  if (hit && hit.expiresAt > now) {
    return hit.value;
  }
  if (inflight.has(key)) {
    return inflight.get(key);
  }
  const p = Promise.resolve()
    .then(loader)
    .then((value) => {
      if (value !== undefined) {
        entries.set(key, { value, expiresAt: Date.now() + ttlMs });
      }
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, p);
  return p;
}

export function invalidateCachePrefix(prefix = '') {
  if (!prefix) {
    entries.clear();
    return;
  }
  for (const k of entries.keys()) {
    if (k.startsWith(prefix)) entries.delete(k);
  }
}

export function clearAllResponseCache() {
  entries.clear();
}
