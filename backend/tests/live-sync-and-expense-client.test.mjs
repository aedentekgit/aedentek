/**
 * Integration tests for:
 * 1. Real-Time Live Sync SSE endpoint (/api/events) & automatic mutation broadcasting
 * 2. Expense Type ("Normal" vs "Client") validation, persistence, search & Inward/Expense party mapping
 */
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';
import authRoutes from '../src/routes/authRoutes.js';
import clientRoutes from '../src/routes/clientRoutes.js';
import accountsRoutes from '../src/routes/accountsRoutes.js';
import hrRoutes from '../src/routes/hrRoutes.js';
import { authenticateUser, generateToken } from '../src/middleware/rbac.js';
import { paginateResponses } from '../src/middleware/paginate.js';
import { sseHandler, liveMutationBroadcaster } from '../src/utils/liveEvents.js';
import { notFound, errorHandler } from '../src/middleware/errorHandler.js';
import User from '../src/models/User.js';
import Branch from '../src/models/Branch.js';
import Client from '../src/models/Client.js';
import Expense from '../src/models/accounts/Expense.js';
import ExpenseCategory from '../src/models/accounts/ExpenseCategory.js';

const PORT = 5096;
const BASE = `http://127.0.0.1:${PORT}`;
const STAMP = Date.now().toString().slice(-6);

const api = async (method, reqPath, body = null, token = '') => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${reqPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
};

let server;
const created = { branchId: '', catId: '', clientId: '', normalExpId: '', clientExpId: '' };
let tok = '';

try {
  await connectDB();

  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api', authenticateUser);
  app.get('/api/events', sseHandler);
  app.use('/api', liveMutationBroadcaster);
  app.use('/api', paginateResponses);
  app.use('/api/auth', authRoutes);
  app.use('/api/clients', clientRoutes);
  app.use('/api', hrRoutes);
  app.use('/api/accounts', accountsRoutes);
  app.use(notFound);
  app.use(errorHandler);

  server = await new Promise((resolve) => {
    const s = app.listen(PORT, () => resolve(s));
  });

  const adminUser = await User.findOne({ role: 'Admin', active: { $ne: false } });
  assert.ok(adminUser, 'Need an active Admin user in local DB');
  tok = generateToken(adminUser);

  const br = await Branch.create({ name: `SyncBranch${STAMP}`, code: `SB${STAMP.slice(-3)}`, status: 'Active' });
  created.branchId = String(br._id);
  const cat = await ExpenseCategory.create({ name: `SyncCat${STAMP}`, code: `SC${STAMP.slice(-4)}`, status: 'Active' });
  created.catId = String(cat._id);

  // 1. SSE auth guard
  const unauthSse = await fetch(`${BASE}/api/events`);
  assert.equal(unauthSse.status, 401, 'Unauthenticated /api/events must return 401');
  console.log('✓ [PASS] 1. /api/events rejects unauthenticated connections (401)');

  // 2. Connect SSE client and listen for real-time mutation broadcasts
  let ctrl;
  ctrl = new AbortController();
  const sseRes = await fetch(`${BASE}/api/events`, {
    headers: { Authorization: `Bearer ${tok}`, Accept: 'text/event-stream' },
    signal: ctrl.signal
  });
  assert.equal(sseRes.status, 200);
  assert.ok((sseRes.headers.get('content-type') || '').includes('text/event-stream'));
  const reader = sseRes.body.getReader();
  const dec = new TextDecoder();
  const events = [];
  const readLoop = (async () => {
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let sep;
      while ((sep = buf.indexOf('\n\n')) !== -1) {
        const block = buf.slice(0, sep);
        buf = buf.slice(sep + 2);
        let ev = 'message';
        let data = '';
        for (const ln of block.split('\n')) {
          if (ln.startsWith('event:')) ev = ln.slice(6).trim();
          else if (ln.startsWith('data:')) data += ln.slice(5).trim();
        }
        if (data) events.push({ ev, data: JSON.parse(data) });
      }
    }
  })().catch(() => {});

  // Wait briefly for initial "ready" frame
  for (let i = 0; i < 20 && !events.some((e) => e.ev === 'ready'); i++) {
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(events.some((e) => e.ev === 'ready'), 'Expected initial SSE ready event');
  console.log('✓ [PASS] 2. Authenticated SSE stream connects and emits ready event');

  // 3. Create client -> expect live SSE event with scope "clients"
  const cRes = await api('POST', '/api/clients', {
    company: `LiveSyncCorp_${STAMP}`,
    name: `Contact_${STAMP}`,
    email: `sync_${STAMP}@example.com`,
    phone: '9820099999',
    branch: br.name
  }, tok);
  assert.equal(cRes.status, 201, `Create client failed: ${JSON.stringify(cRes.data)}`);
  created.clientId = cRes.data.data.clientId || String(cRes.data.data._id);

  for (let i = 0; i < 30 && !events.some((e) => e.ev === 'crm:changed' && e.data?.scope === 'clients'); i++) {
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(events.some((e) => e.ev === 'crm:changed' && e.data?.scope === 'clients' && e.data?.method === 'POST'), 'Expected SSE crm:changed event for client creation');
  console.log('✓ [PASS] 3. Client mutation immediately broadcasts SSE crm:changed event (scope=clients)');

  // 4. Create Normal expense (strips any clientId/clientName)
  const nExp = await api('POST', '/api/accounts/expenses', {
    name: `OfficeRent_${STAMP}`,
    expenseType: 'Normal',
    clientId: created.clientId,
    clientName: 'ShouldBeCleared',
    category: cat.name,
    amount: 1200,
    date: '2026-12-17',
    branch: br.name,
    paymentMode: 'Cash'
  }, tok);
  assert.equal(nExp.status, 201, `Normal expense create failed: ${JSON.stringify(nExp.data)}`);
  assert.equal(nExp.data.data.expenseType, 'Normal');
  assert.equal(nExp.data.data.clientId, '');
  assert.equal(nExp.data.data.clientName, '');
  created.normalExpId = String(nExp.data.data._id);
  console.log('✓ [PASS] 4. Normal expense stores expenseType="Normal" with empty client fields');

  // 5. Client expense validation: missing client rejected (400)
  const badClientExp = await api('POST', '/api/accounts/expenses', {
    name: `BadClientExp_${STAMP}`,
    expenseType: 'Client',
    category: cat.name,
    amount: 500,
    date: '2026-12-17',
    branch: br.name
  }, tok);
  assert.equal(badClientExp.status, 400);
  console.log('✓ [PASS] 5. Client expense without selected client is rejected (400)');

  // 6. Client expense creation + SSE broadcast + filters + Inward/Expenses party mapping + PUT toggle
  const cExp = await api('POST', '/api/accounts/expenses', {
    name: `ClientHosting_${STAMP}`,
    expenseType: 'Client',
    clientId: created.clientId,
    category: cat.name,
    amount: 3500,
    date: '2026-12-17',
    branch: br.name,
    paymentMode: 'UPI'
  }, tok);
  assert.equal(cExp.status, 201, `Client expense create failed: ${JSON.stringify(cExp.data)}`);
  assert.equal(cExp.data.data.expenseType, 'Client');
  assert.equal(cExp.data.data.clientId, created.clientId);
  assert.equal(cExp.data.data.clientName, `LiveSyncCorp_${STAMP}`);
  created.clientExpId = String(cExp.data.data._id);

  for (let i = 0; i < 30 && !events.some((e) => e.ev === 'crm:changed' && e.data?.scope === 'accounts'); i++) {
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(events.some((e) => e.ev === 'crm:changed' && e.data?.scope === 'accounts'), 'Expected SSE crm:changed event for expense create');

  const onlyClients = await api('GET', `/api/accounts/expenses?expenseType=Client&q=${encodeURIComponent(`LiveSyncCorp_${STAMP}`)}`, null, tok);
  assert.equal(onlyClients.status, 200);
  assert.equal(onlyClients.data.data.length, 1);
  assert.equal(onlyClients.data.data[0]._id, created.clientExpId);

  const inwExp = await api('GET', `/api/accounts/inward-expenses?type=Expense&q=${encodeURIComponent(`LiveSyncCorp_${STAMP}`)}`, null, tok);
  assert.equal(inwExp.status, 200);
  const matchedInw = inwExp.data.data.find((r) => r._id === created.clientExpId);
  assert.ok(matchedInw && matchedInw.party === `LiveSyncCorp_${STAMP}`, 'Inward & Expenses register shows Client in party column');

  // Switch Client expense back to Normal -> clears clientId & clientName
  const updRes = await api('PUT', `/api/accounts/expenses/${created.clientExpId}`, {
    expenseType: 'Normal'
  }, tok);
  assert.equal(updRes.status, 200);
  assert.equal(updRes.data.data.expenseType, 'Normal');
  assert.equal(updRes.data.data.clientId, '');
  assert.equal(updRes.data.data.clientName, '');
  console.log('✓ [PASS] 6. Client expense resolves client, filters & searches cleanly, maps Inward party, and clears on switch to Normal');

  ctrl.abort();
  await readLoop;
} finally {
  if (typeof ctrl !== 'undefined') try { ctrl.abort(); } catch {}
  if (created.normalExpId) await api('DELETE', `/api/accounts/expenses/${created.normalExpId}`, null, tok).catch(() => {});
  if (created.clientExpId) await api('DELETE', `/api/accounts/expenses/${created.clientExpId}`, null, tok).catch(() => {});
  if (created.clientId) await Client.deleteOne({ clientId: created.clientId }).catch(() => {});
  if (created.catId) await ExpenseCategory.deleteOne({ _id: created.catId }).catch(() => {});
  if (created.branchId) await Branch.deleteOne({ _id: created.branchId }).catch(() => {});
  if (server) {
    try { server.closeAllConnections?.(); } catch {}
    await new Promise((r) => server.close(r));
  }
  await disconnectDB();
}
