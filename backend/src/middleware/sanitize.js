/**
 * Request hardening applied to every /api request.
 *
 * - Removes MongoDB operator keys ($gt, $ne, $where, …) and prototype-pollution keys
 *   (__proto__, constructor, prototype) anywhere in req.body and req.query. No legitimate CRM payload
 *   uses keys like these, and leaving them in lets `{...req.body}` / Object.assign / find(req.query)
 *   become operator injection or prototype pollution.
 * - Query values that were parsed into objects (e.g. ?q[$ne]=x → { $ne: 'x' }) and end up empty
 *   after stripping are dropped, so handlers never receive an object where a string is expected.
 */
const BLOCKED = new Set(['__proto__', 'constructor', 'prototype']);
const TEXT_PARAMS = ['q', 'search', 'month', 'category'];
const isBad = (k) => BLOCKED.has(k) || k.startsWith('$');

const clean = (node, depth = 0) => {
  if (!node || typeof node !== 'object' || depth > 20) return node;
  if (Array.isArray(node)) {
    node.forEach((v) => clean(v, depth + 1));
    return node;
  }
  for (const key of Object.keys(node)) {
    if (isBad(key)) delete node[key];
    else clean(node[key], depth + 1);
  }
  return node;
};

export const sanitizeRequest = (req, res, next) => {
  if (req.body && typeof req.body === 'object') clean(req.body);
  if (req.query && typeof req.query === 'object') {
    clean(req.query);
    for (const [k, v] of Object.entries(req.query)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0) delete req.query[k];
    }
    // Free-text search params are always plain strings (handlers call .trim() on them).
    for (const k of TEXT_PARAMS) if (k in req.query) req.query[k] = qstr(req.query[k]);
  }
  next();
};

/** Coerce a query value to a plain string (first value for repeated keys; '' for objects). */
export const qstr = (v) => {
  if (Array.isArray(v)) return v.length ? qstr(v[0]) : '';
  if (v === undefined || v === null || typeof v === 'object') return '';
  return String(v);
};

/** Escape a string for literal use inside a RegExp. */
export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Fields no client may ever set directly on any document. */
export const SERVER_MANAGED_FIELDS = ['_id', 'id', '__v', 'createdAt', 'updatedAt'];

/** Shallow copy of `body` without the given keys (plus SERVER_MANAGED_FIELDS). */
export const omitFields = (body, extra = []) => {
  const out = { ...(body && typeof body === 'object' ? body : {}) };
  for (const k of [...SERVER_MANAGED_FIELDS, ...extra]) delete out[k];
  return out;
};
