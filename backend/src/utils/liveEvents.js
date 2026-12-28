/**
 * Real-time SSE event stream and automatic API mutation broadcaster.
 * Any successful POST/PUT/PATCH/DELETE under /api notifies all open clients so
 * every CRM view refreshes without manual page reloads.
 */

const sseClients = new Set();

export function deriveLiveScope(rawUrl = '') {
  const clean = String(rawUrl || '')
    .split('?')[0]
    .replace(/^\/api\/?/, '');
  const parts = clean.split('/').filter(Boolean);
  if (!parts.length) return 'general';
  const [first, second] = parts;
  if (first === 'hr' && second) {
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
  const frame = `event: crm:changed\ndata: ${JSON.stringify({
    scope: payload.scope || 'general',
    path: payload.path || '',
    method: payload.method || '',
    actorId: payload.actorId || '',
    ts: Date.now()
  })}\n\n`;
  for (const res of Array.from(sseClients)) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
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

  res.write(`event: ready\ndata: ${JSON.stringify({ ok: true, ts: Date.now() })}\n\n`);
  sseClients.add(res);

  const pingTimer = setInterval(() => {
    if (res.writableEnded || res.destroyed) {
      clearInterval(pingTimer);
      sseClients.delete(res);
      return;
    }
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(pingTimer);
      sseClients.delete(res);
    }
  }, 25000);
  if (typeof pingTimer.unref === 'function') pingTimer.unref();

  const cleanup = () => {
    clearInterval(pingTimer);
    sseClients.delete(res);
  };
  req.on('close', cleanup);
  res.on('error', cleanup);
}

const SKIP_MUTATION_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/refresh',
  '/api/auth/verify',
  '/api/events',
  '/api/uploads'
]);

export function liveMutationBroadcaster(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  res.on('finish', () => {
    if (res.statusCode < 200 || res.statusCode >= 400) return;
    const fullPath = `${req.baseUrl || ''}${req.path || ''}` || req.originalUrl || '';
    const cleanPath = fullPath.split('?')[0];
    if (SKIP_MUTATION_PATHS.has(cleanPath)) return;
    emitLiveChange({
      scope: deriveLiveScope(cleanPath),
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
