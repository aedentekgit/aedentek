/**
 * Real-time SSE event stream and automatic API mutation broadcaster.
 * Any successful POST/PUT/PATCH/DELETE under /api notifies connected clients
 * (with branch-scoped filtering for branch-restricted users) so every CRM view
 * refreshes without manual page reloads.
 */

const sseClients = new Set();

function normalizeBranchTokens(raw) {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : String(raw).split(',');
  const out = [];
  for (const item of list) {
    const clean = String(item || '').trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    if (/^all(\s+branches)?$/i.test(clean)) return [];
    const lower = clean.toLowerCase();
    if (!out.includes(lower)) out.push(lower);
  }
  return out;
}

function actionFromMethod(method = '') {
  const m = String(method || '').toUpperCase();
  if (m === 'POST') return 'create';
  if (m === 'PUT' || m === 'PATCH') return 'update';
  if (m === 'DELETE') return 'delete';
  return 'change';
}

function extractEntityId(req, cleanPath = '') {
  if (req?.params?.id) return String(req.params.id);
  const parts = String(cleanPath || '').split('/').filter(Boolean);
  const last = parts[parts.length - 1] || '';
  if (/^[a-f0-9]{24}$/i.test(last)) return last;
  if (req?.body && typeof req.body === 'object') {
    const idVal = req.body._id || req.body.id;
    if (idVal) return String(idVal);
  }
  return '';
}

export function deriveLiveScope(rawUrl = '') {
  const clean = String(rawUrl || '')
    .split('?')[0]
    .replace(/^\/api\/?/, '');
  const parts = clean.split('/').filter(Boolean);
  if (!parts.length) return 'general';
  const [first, second] = parts;
  if (first === 'social-posts') return 'social';
  if (first === 'hr' && second) {
    if (second === 'daily-reports') return 'daily-reports';
    if (second === 'branches') return 'branches';
    if (second === 'roles') return 'roles';
    if (second === 'logins') return 'logins';
    if (second === 'shifts') return 'shifts';
    if (second === 'leave-types') return 'leave-types';
    if (second === 'offer-letter-templates') return 'offer-letter-templates';
    if (second === 'offer-letters') return 'offer-letters';
    return 'hr';
  }
  if (first === 'staff' || first === 'salary-structures') return 'staff';
  if (first === 'calendar') return 'tasks';
  if (first === 'settings' && second === 'preferences') return 'preferences';
  if (first === 'settings' && second === 'profiles') return 'settings-profiles';
  if (first === 'settings' && second === 'gst-rates') return 'gst-rates';
  if (first === 'settings' && second === 'theme') return 'settings';
  if (first === 'auth' && second === 'profile') return 'auth';
  return first;
}

export function emitLiveChange(payload = {}) {
  if (!sseClients.size) return;
  const eventBranchRaw = payload.branch || '';
  const eventBranchTokens = normalizeBranchTokens(eventBranchRaw);
  const dataObj = {
    scope: payload.scope || 'general',
    resource: payload.resource || payload.scope || 'general',
    action: payload.action || actionFromMethod(payload.method),
    id: payload.id || '',
    branch: eventBranchRaw,
    path: payload.path || '',
    method: payload.method || '',
    actorId: payload.actorId || '',
    ts: Date.now()
  };
  const frame = `event: crm:changed\ndata: ${JSON.stringify(dataObj)}\n\n`;
  for (const client of Array.from(sseClients)) {
    // Branch isolation: skip branch-restricted clients when event targets another branch
    if (eventBranchTokens.length > 0 && !client.isGlobal) {
      const matched = eventBranchTokens.some((b) => client.branchSet.has(b));
      if (!matched) continue;
    }
    try {
      client.res.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

export function sseHandler(req, res) {
  if (req.socket && typeof req.socket.setNoDelay === 'function') {
    req.socket.setNoDelay(true);
  }
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const user = req.user || null;
  const allowedTokens = normalizeBranchTokens(user?.allowedBranches);
  const isGlobal =
    !user ||
    Boolean(user.isSuperAdmin) ||
    !Array.isArray(user.allowedBranches) ||
    user.allowedBranches.length === 0 ||
    user.allowedBranches.some((b) => /^all(\s+branches)?$/i.test(String(b || '')));

  const client = {
    res,
    userId: user?.id ? String(user.id) : '',
    isGlobal,
    branchSet: new Set(allowedTokens)
  };

  res.write(`event: ready\ndata: ${JSON.stringify({ ok: true, isGlobal, ts: Date.now() })}\n\n`);
  sseClients.add(client);

  const pingTimer = setInterval(() => {
    if (res.writableEnded || res.destroyed) {
      clearInterval(pingTimer);
      sseClients.delete(client);
      return;
    }
    try {
      res.write(`: keep-alive ${Date.now()}\n\n`);
    } catch {
      clearInterval(pingTimer);
      sseClients.delete(client);
    }
  }, 25000);
  if (typeof pingTimer.unref === 'function') pingTimer.unref();

  const cleanup = () => {
    clearInterval(pingTimer);
    sseClients.delete(client);
  };
  req.on('close', cleanup);
  res.on('error', cleanup);
}

import { clearAllResponseCache } from './responseCache.js';

const SKIP_MUTATION_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/refresh',
  '/api/auth/verify',
  '/api/events',
  '/api/realtime',
  '/api/uploads'
]);

export function liveMutationBroadcaster(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  res.on('finish', () => {
    if (res.statusCode < 200 || res.statusCode >= 400) return;
    const fullPath = `${req.baseUrl || ''}${req.path || ''}` || req.originalUrl || '';
    const cleanPath = fullPath.split('?')[0];
    if (SKIP_MUTATION_PATHS.has(cleanPath)) return;
    clearAllResponseCache();
    const scope = deriveLiveScope(cleanPath);
    const branchRaw =
      (req.body && (req.body.branch || req.body.branches)) ||
      (req.query && req.query.branch) ||
      '';
    const branch = Array.isArray(branchRaw) ? branchRaw.join(', ') : String(branchRaw || '').trim();
    emitLiveChange({
      scope,
      resource: scope,
      action: actionFromMethod(req.method),
      id: extractEntityId(req, cleanPath),
      branch,
      path: cleanPath,
      method: req.method,
      actorId: req.user?.id ? String(req.user.id) : ''
    });
  });
  return next();
}

export function getLiveClientCount() {
  return sseClients.size;
}
