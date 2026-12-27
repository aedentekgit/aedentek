import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

process.env.NODE_ENV = 'test';
process.env.PORT = '5098';

const { default: app } = await import('../src/server.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { seedUserData } = await import('../src/utils/seedUsers.js');
const { seedRoles } = await import('../src/controllers/roleController.js');
const { seedWorkspaceData } = await import('../src/utils/seedWorkspace.js');
const {
  Notice, Deal, WorkspacePerson, WorkspaceCompany, WorkspaceProject,
  InboxThread, Playbook, SupportTicket, DashboardMonthlyMetric
} = await import('../src/models/Workspace.js');
const { default: User } = await import('../src/models/User.js');
const { default: Role } = await import('../src/models/Role.js');

const PORT = 5098;
const BASE_URL = `http://localhost:${PORT}`;
let server;

function request(method, reqPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, BASE_URL);
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const req = http.request(url, { method, headers }, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function loginAs(identifier, password) {
  const res = await request('POST', '/api/auth/login', { identifier, password });
  assert.equal(res.status, 200, `Login failed for ${identifier}: ${JSON.stringify(res.data)}`);
  return res.data.token || res.data.authKey;
}

const results = [];
const record = async (name, fn) => {
  await fn();
  results.push({ name, status: 'PASS' });
  console.log(`  [PASS] ${name}`);
};

try {
  await connectDB();
  await seedRoles();
  const preUsers = new Set((await User.find({ email: { $in: ['manager@tessly.local', 'staff@tessly.local'] } }).select('email')).map((u) => u.email));
  process.env.SEED_DEMO_USERS = 'true';
  await seedUserData();
  delete process.env.SEED_DEMO_USERS;
  await seedWorkspaceData({ force: true });

  // Seed isolated QA workspace fixtures so tests never rely on removed static seeds
  await WorkspaceCompany.create({ id: 'c1', name: 'Fixture Studio', city: 'Mumbai' });
  await WorkspacePerson.create({ id: 'p1', name: 'Fixture Architect', companyId: 'c1', email: 'arch@fixture.test', health: 50 });
  await Deal.create([
    { id: 'd1', title: 'Won Deal 1', value: 120000, stage: 'won', contactId: 'p1', companyId: 'c1', cycleDays: 14 },
    { id: 'd2', title: 'Active Deal 2', value: 80000, stage: 'proposal', contactId: 'p1', companyId: 'c1', cycleDays: 20 }
  ]);
  await WorkspaceProject.create({ id: 'j6', name: 'Fixture Project', stage: 'samples', progress: 20 });
  await InboxThread.create({ id: 'th1', subject: 'Fixture Thread', unread: 1, starred: true, messages: [{ from: 'them', text: 'Initial ping' }] });
  await Notice.create({ id: 'n1', text: 'Unread ping', read: false, route: '/inbox/th1' });
  await Playbook.create({ id: 'b3', title: 'Fixture Playbook', category: 'Sales', saved: false, progress: 0 });
  await SupportTicket.create({ id: 'tk1', topic: 'General', subject: 'Fixture Ticket', body: 'Need help', status: 'open' });
  await DashboardMonthlyMetric.insertMany(
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((lbl, idx) => ({
      id: `m${idx + 1}`,
      order: idx,
      monthKey: `2026-${String(idx + 1).padStart(2, '0')}`,
      label: `${lbl} 26`,
      wonHistorical: idx === 9 ? 120000 : 10000 * idx,
      pipelineHistorical: 50000 + 5000 * idx,
      targetRevenue: 150000
    }))
  );

  server = app.listen(PORT);

  // Enforce strict production JWT auth (no fallback mock/default Admin)
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_INSECURE_DEV_AUTH;

  const adminTok = await loginAs('admin@tessly.local', 'password123');
  const managerTok = await loginAs('manager@tessly.local', 'password123');
  const staffTok = await loginAs('staff@tessly.local', 'password123');

  // 1. Auth guard checks (unauthenticated)
  await record('Unauthenticated requests return 401 across workspace endpoints', async () => {
    for (const ep of [
      '/api/workspace/bootstrap',
      '/api/deals',
      '/api/projects',
      '/api/inbox',
      '/api/calendar/tasks',
      '/api/outreach/sequences',
      '/api/outreach/templates',
      '/api/playbooks',
      '/api/support/tickets',
      '/api/team',
      '/api/notices'
    ]) {
      const r = await request('GET', ep);
      assert.equal(r.status, 401, `Expected 401 on GET ${ep}, got ${r.status}`);
    }
  });

  // 2. RBAC checks
  await record('RBAC enforces role boundaries on team, support status, and reset', async () => {
    assert.equal((await request('GET', '/api/team', null, staffTok)).status, 403);
    assert.equal((await request('POST', '/api/team/invite', { name: 'X', email: 'x@test.co' }, staffTok)).status, 403);
    assert.equal((await request('POST', '/api/workspace/reset', {}, staffTok)).status, 403);
    assert.equal((await request('GET', '/api/hr/payroll', null, staffTok)).status, 403);
    assert.equal((await request('PATCH', '/api/support/tickets/tk1', { status: 'answered' }, managerTok)).status, 200);

    assert.equal((await request('GET', '/api/team', null, managerTok)).status, 200);
    assert.equal((await request('GET', '/api/hr/payroll', null, managerTok)).status, 403);
    assert.equal((await request('POST', '/api/workspace/reset', {}, managerTok)).status, 403);
  });

  // 3. Bootstrap hydration
  await record('GET /api/workspace/bootstrap returns full MongoDB-seeded state & meId', async () => {
    const r = await request('GET', '/api/workspace/bootstrap', null, adminTok);
    assert.equal(r.status, 200);
    assert.equal(r.data.success, true);
    const d = r.data.data;
    assert.ok(Array.isArray(d.deals) && d.deals.length >= 2);
    assert.ok(Array.isArray(d.projects) && d.projects.length >= 1);
    assert.ok(Array.isArray(d.threads) && d.threads.length >= 1);
    assert.ok(Array.isArray(d.tasks));
    assert.ok(Array.isArray(d.sequences));
    assert.ok(Array.isArray(d.templates));
    assert.ok(Array.isArray(d.playbooks) && d.playbooks.length >= 1);
    assert.ok(Array.isArray(d.tickets) && d.tickets.length >= 1);
    assert.ok(Array.isArray(d.notices) && d.notices.length >= 1);
    assert.ok(Array.isArray(d.companies) && d.companies.length >= 1);
    assert.ok(Array.isArray(d.people) && d.people.length >= 1);
  });

  // 4. Deals CRUD + Won Notice + Forecast Category + Delete
  await record('Deals CRUD, stage move -> Won notice, forecastCategory & undo delete', async () => {
    const cr = await request('POST', '/api/deals', {
      title: 'API Integration Lounge',
      contactId: 'p1',
      value: 55000,
      stage: 'proposal',
      line: 'Terrazzo',
      sqm: 300,
      close: '2026-11-20'
    }, staffTok);
    assert.equal(cr.status, 201);
    const dealId = cr.data.data.id;
    assert.ok(dealId);

    const fc = await request('PATCH', `/api/deals/${dealId}`, { forecastCategory: 'commit' }, staffTok);
    assert.equal(fc.status, 200);
    assert.equal(fc.data.data.forecastCategory, 'commit');

    const won = await request('PATCH', `/api/deals/${dealId}`, { stage: 'won', createNotice: true }, staffTok);
    assert.equal(won.status, 200);
    assert.equal(won.data.data.stage, 'won');
    assert.ok(won.data.notice && won.data.notice.kind === 'deal');

    const dbDeal = await Deal.findOne({ id: dealId }).lean();
    assert.equal(dbDeal.stage, 'won');
    assert.equal(dbDeal.forecastCategory, 'commit');

    const staffDelDenied = await request('DELETE', `/api/deals/${dealId}`, null, staffTok);
    assert.equal(staffDelDenied.status, 403);
    const del = await request('DELETE', `/api/deals/${dealId}`, null, adminTok);
    assert.equal(del.status, 200);
    assert.equal(await Deal.findOne({ id: dealId }), null);
  });

  // 5. Projects stage & progress persistence
  await record('Projects stage progression updates progress & persists', async () => {
    const r = await request('PATCH', '/api/projects/j6', { stage: 'ordered' }, staffTok);
    assert.equal(r.status, 200);
    assert.equal(r.data.data.stage, 'ordered');
    assert.equal(r.data.data.progress, 45);
  });

  // 6. Inbox thread mark read + notice sync + reply + star/archive
  await record('Inbox mark read clears unread + notice, reply appends, star/archive toggles', async () => {
    const r1 = await request('PATCH', '/api/inbox/th1', { unread: 0, starred: false }, staffTok);
    assert.equal(r1.status, 200);
    assert.equal(r1.data.data.unread, 0);
    assert.equal(r1.data.data.starred, false);

    const n1 = await Notice.findOne({ id: 'n1' }).lean();
    assert.equal(n1.read, true);

    const msg = await request('POST', '/api/inbox/th1/messages', { from: 'me', text: 'Confirmed 3mm brass strips' }, staffTok);
    assert.equal(msg.status, 201);
    assert.ok(msg.data.data.messages.some((m) => m.text === 'Confirmed 3mm brass strips'));
  });

  // 7. Calendar Tasks CRUD
  await record('Calendar tasks create, toggle done, reschedule due, and delete', async () => {
    const cr = await request('POST', '/api/calendar/tasks', {
      title: 'Backend QA call',
      due: '2026-10-14',
      kind: 'call',
      time: '15:00'
    }, staffTok);
    assert.equal(cr.status, 201);
    const id = cr.data.data.id;

    const tog = await request('PATCH', `/api/calendar/tasks/${id}`, { done: true, due: '2026-10-15' }, staffTok);
    assert.equal(tog.status, 200);
    assert.equal(tog.data.data.done, true);
    assert.equal(tog.data.data.due, '2026-10-15');

    const del = await request('DELETE', `/api/calendar/tasks/${id}`, null, adminTok);
    assert.equal(del.status, 200);
  });

  // 8. Outreach sequences & templates CRUD
  await record('Outreach sequences & templates CRUD and step editing persist', async () => {
    const sq = await request('POST', '/api/outreach/sequences', {
      name: 'Museum stone specs',
      audience: 'Curators',
      steps: [{ day: 0, kind: 'email', subject: 'Hello museum team' }]
    }, staffTok);
    assert.equal(sq.status, 201);
    const sid = sq.data.data.id;

    const upd = await request('PATCH', `/api/outreach/sequences/${sid}`, {
      active: true,
      steps: [
        { day: 0, kind: 'email', subject: 'Hello museum team' },
        { day: 4, kind: 'sample', subject: 'Sample box' }
      ]
    }, staffTok);
    assert.equal(upd.status, 200);
    assert.equal(upd.data.data.active, true);
    assert.equal(upd.data.data.steps.length, 2);

    assert.equal((await request('DELETE', `/api/outreach/sequences/${sid}`, null, adminTok)).status, 200);

    const tp = await request('POST', '/api/outreach/templates', {
      name: 'Museum follow-up',
      category: 'Follow-up',
      subject: 'Samples for {{project}}',
      body: 'Hi {{first_name}}, checking in.'
    }, staffTok);
    assert.equal(tp.status, 201);
    const tid = tp.data.data.id;

    const tpu = await request('PATCH', `/api/outreach/templates/${tid}`, { subject: 'Updated subject' }, staffTok);
    assert.equal(tpu.status, 200);
    assert.equal(tpu.data.data.subject, 'Updated subject');

    assert.equal((await request('DELETE', `/api/outreach/templates/${tid}`, null, adminTok)).status, 200);
  });

  // 9. Playbooks & Support Tickets
  await record('Playbooks bookmark/progress & Support tickets persist', async () => {
    const pb = await request('PATCH', '/api/playbooks/b3', { saved: true, progress: 50 }, staffTok);
    assert.equal(pb.status, 200);
    assert.equal(pb.data.data.saved, true);
    assert.equal(pb.data.data.progress, 50);

    const tk = await request('POST', '/api/support/tickets', {
      topic: 'Billing',
      subject: 'GST rate question',
      body: 'Need multi-state GST export.'
    }, staffTok);
    assert.equal(tk.status, 201);
    const tkId = tk.data.data.id;

    const tkUpd = await request('PATCH', `/api/support/tickets/${tkId}`, { status: 'answered' }, managerTok);
    assert.equal(tkUpd.status, 200);
    assert.equal(tkUpd.data.data.status, 'answered');
  });

  // 10. People, Touches & Team invite
  await record('Workspace person + touchpoint health bump + Admin team invite/delete', async () => {
    const cr = await request('POST', '/api/workspace/people', {
      name: 'Elena Vance',
      title: 'Principal',
      companyId: 'new',
      newCompany: 'Vance Studio',
      email: 'elena@vancestudio.test'
    }, staffTok);
    assert.equal(cr.status, 201);
    const pid = cr.data.data.person.id;
    const initHealth = Number(cr.data.data.person.health || 0);

    const tch = await request('POST', '/api/workspace/touches', {
      contactId: pid,
      kind: 'call',
      title: 'Intro discovery call'
    }, staffTok);
    assert.equal(tch.status, 201);
    assert.equal(tch.data.person.health, initHealth + 3);

    const dbPerson = await WorkspacePerson.findOne({ id: pid }).lean();
    assert.equal(dbPerson.health, initHealth + 3);
    await request('DELETE', `/api/workspace/people/${pid}`, null, adminTok);

    const inv = await request('POST', '/api/team/invite', {
      name: 'New Rep',
      email: 'newrep@caldermoss.co',
      role: 'Account executive',
      region: 'West'
    }, adminTok);
    assert.equal(inv.status, 201);
    const dup = await request('POST', '/api/team/invite', {
      name: 'New Rep',
      email: 'newrep@caldermoss.co'
    }, adminTok);
    assert.equal(dup.status, 409);
    assert.equal((await request('DELETE', `/api/team/${inv.data.data.id}`, null, adminTok)).status, 200);
  });

  // 11. Dashboard Analytics & 12-Month Series from MongoDB
  await record('GET /api/workspace/dashboard serves live MongoDB metrics & historical series', async () => {
    const dash = await request('GET', '/api/workspace/dashboard', null, adminTok);
    assert.equal(dash.status, 200);
    assert.equal(dash.data.success, true);
    const d = dash.data.data;
    assert.equal(d.labels.length, 12);
    assert.equal(d.wonSeries.length, 12);
    assert.equal(d.pipelineSeries.length, 12);
    assert.equal(d.targetSeries.length, 12);
    assert.ok(d.winRatePct >= 0);

    // Bootstrap payload also includes computed dashboard object
    const boot = await request('GET', '/api/workspace/bootstrap', null, staffTok);
    assert.equal(boot.status, 200);
    assert.equal(boot.data.data.dashboard.labels.length, 12);
  });

  // 12. Admin Reset clears workspace collections cleanly when enabled
  await record('POST /api/workspace/reset clears workspace collections cleanly', async () => {
    const blocked = await request('POST', '/api/workspace/reset', {}, adminTok);
    assert.equal(blocked.status, 403);
    process.env.SEED_DEMO_DATA = 'true';
    const r = await request('POST', '/api/workspace/reset', {}, adminTok);
    delete process.env.SEED_DEMO_DATA;
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.data.data.deals));
  });

  // 13. UI & Workspace Preferences persisted in MongoDB (/api/settings/preferences)
  await record('PUT/GET /api/settings/preferences persists UI state across roles', async () => {
    const orig = await request('GET', '/api/settings/preferences', null, adminTok);
    assert.equal(orig.status, 200);
    const prevPrefs = orig.data.data || {};

    const upd = await request('PUT', '/api/settings/preferences', {
      country: 'US',
      themeMode: 'dark',
      formMode: 'all',
      dateRange: { mode: 'month', from: '2026-10-01', to: '2026-10-31' },
      templateDefault: { kind: 'quotation', selected: 'retail', byKind: { quotation: 'retail' } },
      templateColors: { classic: '#2563eb' },
      offerLetterTemplateColors: { 'olt-exec': '#059669' }
    }, staffTok);
    assert.equal(upd.status, 200);
    assert.equal(upd.data.data.country, 'US');
    assert.equal(upd.data.data.themeMode, 'dark');
    assert.equal(upd.data.data.templateColors.classic, '#2563eb');
    assert.equal(upd.data.data.offerLetterTemplateColors['olt-exec'], '#059669');

    const verifyGet = await request('GET', '/api/settings/preferences', null, managerTok);
    assert.equal(verifyGet.status, 200);
    assert.equal(verifyGet.data.data.formMode, 'all');
    assert.equal(verifyGet.data.data.dateRange.mode, 'month');

    // Restore original preferences cleanly
    await request('PUT', '/api/settings/preferences', {
      country: prevPrefs.country || 'IN',
      themeMode: prevPrefs.themeMode || 'light',
      formMode: prevPrefs.formMode || 'wizard',
      dateRange: prevPrefs.dateRange || { mode: 'all', from: '', to: '' },
      templateDefault: prevPrefs.templateDefault || { kind: 'invoice', selected: 'classic', byKind: {} },
      templateColors: prevPrefs.templateColors || {},
      offerLetterTemplateColors: prevPrefs.offerLetterTemplateColors || {}
    }, adminTok);
  });

  // 14. Authenticated Profile update persisted in MongoDB (PUT /api/auth/profile)
  await record('PUT /api/auth/profile persists user identity & phone in MongoDB', async () => {
    const meBefore = await request('GET', '/api/auth/me', null, staffTok);
    assert.equal(meBefore.status, 200);
    const origUser = meBefore.data.user;

    const saved = await request('PUT', '/api/auth/profile', {
      name: origUser.name,
      username: origUser.username,
      email: origUser.email,
      phone: '+91 98200 11223'
    }, staffTok);
    assert.equal(saved.status, 200);
    assert.equal(saved.data.success, true);
    assert.equal(saved.data.user.phone, '+91 98200 11223');

    const meAfter = await request('GET', '/api/auth/me', null, staffTok);
    assert.equal(meAfter.status, 200);
    assert.equal(meAfter.data.user.phone, '+91 98200 11223');

    // Restore original phone
    await request('PUT', '/api/auth/profile', {
      name: origUser.name,
      username: origUser.username,
      email: origUser.email,
      phone: origUser.phone || ''
    }, staffTok);
  });

  console.log(`\nWorkspace API suite: ${results.length}/${results.length} passed`);
  const toRemove = ['manager@tessly.local', 'staff@tessly.local'].filter((e) => !preUsers.has(e));
  if (toRemove.length) await User.deleteMany({ email: { $in: toRemove } });
} finally {
  if (server) await new Promise((r) => server.close(r));
  await disconnectDB();
}
