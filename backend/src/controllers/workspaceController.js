import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Client from '../models/Client.js';
import Invoice from '../models/Invoice.js';
import User from '../models/User.js';
import {
  Deal,
  Touchpoint,
  WorkspaceProject,
  InboxThread,
  CalendarTask,
  OutreachSequence,
  OutreachTemplate,
  Playbook,
  SupportTicket,
  Notice,
  TeamMember,
  WorkspacePerson,
  WorkspaceCompany,
  CommissionPayout,
  DashboardMonthlyMetric
} from '../models/Workspace.js';
import { seedWorkspaceData, SEED_DASHBOARD_METRICS } from '../utils/seedWorkspace.js';
import { demoSeedEnabled } from '../utils/demoSeed.js';
import {
  validateBranchSelection,
  parseBranchQueryFilter,
  branchMatchFilter,
  matchesBranch,
  resolveUserBranchScope,
  canUserAccessBranch,
  canUserWriteBranch,
  resolveScopedWriteBranch,
  branchScopeMongoFilter,
  denyBranchAccess
} from '../utils/branchHelper.js';
import { isPageOwnOnly, pageAccess } from '../middleware/rbac.js';
import { computeOverallProfitAndLoss } from '../utils/accountsEngine.js';
import { getCached } from '../utils/responseCache.js';

const TONES = ['cobalt', 'slate', 'amber', 'teal', 'citron', 'sky'];
const STAGE_LABELS = {
  qualify: 'Qualify',
  sample: 'Samples sent',
  proposal: 'Proposal',
  negotiate: 'Negotiation',
  won: 'Won',
  lost: 'Lost'
};
const PROJECT_STAGES = ['spec', 'samples', 'ordered', 'delivery', 'installed'];
const DEAL_STAGES = ['qualify', 'sample', 'proposal', 'negotiate', 'won', 'lost'];
const FORECAST_CATS = ['', 'commit', 'best', 'pipe', 'omit'];

const todayStr = () => new Date().toISOString().slice(0, 10);
const nowTimeStr = () => new Date().toTimeString().slice(0, 5);
const genId = (prefix) => `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
// Workspace amounts are in Indian rupees (the UI shows ₹ everywhere); name kept for existing callers.
const fmtUsd = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0));

const buildCleanList = (docs) => docs.map((d) => {
  const obj = { ...d };
  delete obj._id;
  delete obj.__v;
  delete obj.createdAt;
  delete obj.updatedAt;
  return obj;
});

async function resolveCurrentMemberId(req, users) {
  const email = String(req.user?.email || '').toLowerCase().trim();
  const username = String(req.user?.username || '').toLowerCase().trim();
  const name = String(req.user?.name || '').toLowerCase().trim();
  if (email) {
    const byEmail = users.find((u) => String(u.email || '').toLowerCase() === email);
    if (byEmail) return byEmail.id;
  }
  if (username) {
    const byUsername = users.find((u) => String(u.email || '').toLowerCase().startsWith(username + '@') || u.id === username);
    if (byUsername) return byUsername.id;
  }
  if (name) {
    const byName = users.find((u) => String(u.name || '').toLowerCase() === name);
    if (byName) return byName.id;
  }
  return req.user?.id || users[0]?.id || '';
}

async function resolveOwnerTokens(req) {
  const tokens = new Set();
  if (req.user?.id) tokens.add(String(req.user.id).toLowerCase());
  if (req.user?.username) tokens.add(String(req.user.username).toLowerCase());
  if (req.user?.email) tokens.add(String(req.user.email).toLowerCase());
  if (req.user?.name) tokens.add(String(req.user.name).toLowerCase());
  try {
    const teamDocs = await TeamMember.find().lean();
    const meId = await resolveCurrentMemberId(req, buildCleanList(teamDocs));
    if (meId) tokens.add(String(meId).toLowerCase());
  } catch {}
  return tokens;
}

function isOwnWorkspaceDoc(doc, tokens) {
  if (!doc || !tokens || !tokens.size) return false;
  if (doc.owner && tokens.has(String(doc.owner).toLowerCase())) return true;
  if (doc.createdBy && tokens.has(String(doc.createdBy).toLowerCase())) return true;
  if (Array.isArray(doc.team) && doc.team.some((t) => tokens.has(String(t).toLowerCase()))) return true;
  return false;
}

const STAGE_PROBS = {
  qualify: 10,
  sample: 30,
  proposal: 55,
  negotiate: 80,
  won: 100,
  lost: 0
};

async function computeDashboardAnalytics({ deals, users, meId, metricDocs, startDate = '', endDate = '' }) {
  let rows = Array.isArray(metricDocs) ? metricDocs : [];
  if (!rows.length && demoSeedEnabled()) {
    await DashboardMonthlyMetric.insertMany(SEED_DASHBOARD_METRICS, { ordered: false }).catch(() => {});
    rows = await DashboardMonthlyMetric.find().sort({ order: 1 }).lean();
  }
  const cleanMetrics = buildCleanList(rows).sort((a, b) => (a.order || 0) - (b.order || 0));
  // "Month to date" is the real current month (or explicit global date window if supplied).
  const currentMonthKey = (startDate && String(startDate).slice(0, 7)) || todayStr().slice(0, 7);

  const openDeals = deals.filter((d) => d.stage !== 'won' && d.stage !== 'lost');
  const wonDeals = deals.filter((d) => d.stage === 'won');
  const lostDeals = deals.filter((d) => d.stage === 'lost');

  const wonMtdDeals = (startDate || endDate)
    ? wonDeals.filter((d) => {
        const dt = String(d.close || '').slice(0, 10);
        return dt && (!startDate || dt >= startDate) && (!endDate || dt <= endDate);
      })
    : wonDeals.filter((d) => String(d.close || '').startsWith(currentMonthKey));
  const wonMtd = wonMtdDeals.reduce((sum, d) => sum + (Number(d.value) || 0), 0);
  const openPipeline = openDeals.reduce((sum, d) => sum + (Number(d.value) || 0), 0);
  const weightedPipeline = openDeals.reduce(
    (sum, d) => sum + (Number(d.value) || 0) * ((STAGE_PROBS[d.stage] || 0) / 100),
    0
  );

  const labels = cleanMetrics.map((m) => m.label);
  const wonSeries = cleanMetrics.map((m, idx) =>
    idx === cleanMetrics.length - 1 ? wonMtd : (Number(m.wonHistorical) || 0)
  );
  const pipelineSeries = cleanMetrics.map((m, idx) =>
    idx === cleanMetrics.length - 1 ? openPipeline : (Number(m.pipelineHistorical) || 0)
  );
  const targetSeries = cleanMetrics.map((m) => Number(m.targetRevenue) || 0);

  const ytdPriorWon = cleanMetrics.reduce((sum, m) => sum + (Number(m.ytdPriorWon) || 0), 0);
  const meUser = users.find((u) => u.id === meId) || users[0] || { id: '', quota: 0 };
  const curYrStart = `${todayStr().slice(0, 4)}-01-01`;
  const myYtdDealsWon = wonDeals
    .filter((d) => d.owner === meUser.id && String(d.close || '') >= curYrStart)
    .reduce((sum, d) => sum + (Number(d.value) || 0), 0);
  const quotaWon = myYtdDealsWon + (meUser.quota ? ytdPriorWon : 0);
  const quotaTarget = Number(meUser.quota) || 0;
  const quotaPct = quotaTarget > 0 ? Math.round((quotaWon / quotaTarget) * 1000) / 10 : 0;

  const decidedCount = wonDeals.length + lostDeals.length;
  const winRatePct = decidedCount > 0 ? Math.round((wonDeals.length / decidedCount) * 100) : 0;

  const closedWithDates = [...wonDeals, ...lostDeals].filter((d) => d.created && d.close);
  let avgCycleDays = 0;
  if (closedWithDates.length > 0) {
    const totalDays = closedWithDates.reduce((sum, d) => {
      const a = Date.parse(d.created);
      const b = Date.parse(d.close);
      if (Number.isFinite(a) && Number.isFinite(b) && b >= a) {
        return sum + Math.round((b - a) / 86400000);
      }
      return sum;
    }, 0);
    avgCycleDays = Math.max(1, Math.round(totalDays / closedWithDates.length));
  }

  return {
    currentMonthKey,
    labels,
    wonSeries,
    pipelineSeries,
    targetSeries,
    ytdPriorWon,
    wonMtd,
    wonCountMtd: wonMtdDeals.length,
    openPipeline,
    weightedPipeline,
    openCount: openDeals.length,
    winRatePct,
    avgCycleDays,
    quotaWon,
    quotaTarget,
    quotaPct
  };
}

export async function getMergedWorkspaceState(req) {
  const userKey = [
    req?.user?.id || 'anon',
    req?.user?.role || '',
    req?.user?.accessLevel || '',
    req?.user?.isSuperAdmin ? '1' : '0',
    req?.query?.branch || 'all',
    Array.isArray(req?.user?.allowedBranches) ? req.user.allowedBranches.join('|') : '*'
  ].join('::');

  return getCached(`workspace:${userKey}`, 10000, async () => {
    const [
      teamDocs,
      companyDocs,
      personDocs,
      dealDocs,
      touchDocs,
      taskDocs,
      projectDocs,
      payoutDocs,
      sequenceDocs,
      templateDocs,
      threadDocs,
      playbookDocs,
      noticeDocs,
      ticketDocs,
      metricDocs,
      clientDocs,
      dbUsers,
      dbInvoices
    ] = await Promise.all([
      TeamMember.find().lean(),
      WorkspaceCompany.find().lean(),
      WorkspacePerson.find().lean(),
      Deal.find().sort({ createdAt: -1 }).lean(),
      Touchpoint.find().sort({ at: -1, time: -1 }).lean(),
      CalendarTask.find().lean(),
      WorkspaceProject.find().lean(),
      CommissionPayout.find().lean(),
      OutreachSequence.find().lean(),
      OutreachTemplate.find().lean(),
      InboxThread.find().lean(),
      Playbook.find().lean(),
      Notice.find().sort({ createdAt: -1 }).lean(),
      SupportTicket.find().sort({ createdAt: -1 }).lean(),
      DashboardMonthlyMetric.find().sort({ order: 1 }).lean(),
      Client.find().select('clientId name company category city branch status website').lean(),
      User.find({ active: true }).select('_id username name email phone accessLevel role branch passwordChangedAt lastLogin').lean(),
      Invoice.find().select('invoiceNumber clientId clientName branch issueDate dueDate status paidDate totalAmount items').lean()
    ]);

  const users = buildCleanList(teamDocs);
  for (const u of dbUsers) {
    const email = String(u.email || '').toLowerCase().trim();
    const matched = users.find((m) => (email && String(m.email || '').toLowerCase() === email) || m.id === String(u._id));
    if (matched) {
      if (u.username) matched.username = u.username;
      if (u.phone) matched.phone = u.phone;
      if (u.passwordChangedAt) matched.passwordChangedAt = u.passwordChangedAt;
      if (u.lastLogin) matched.lastLogin = u.lastLogin;
      if (u.name) matched.name = u.name;
      if (u.branch) matched.branch = u.branch;
    } else {
      users.push({
        id: String(u._id),
        username: u.username || '',
        name: u.name || u.username || 'User',
        role: `Team member (${u.accessLevel || u.role || 'Staff'})`,
        accessLevel: u.accessLevel || u.role || 'Staff',
        email: u.email || '',
        phone: u.phone || '',
        passwordChangedAt: u.passwordChangedAt || null,
        lastLogin: u.lastLogin || null,
        region: 'National',
        branch: u.branch || '',
        quota: 0,
        tone: TONES[users.length % TONES.length],
        status: 'online'
      });
    }
  }

  const companies = buildCleanList(companyDocs);
  for (const c of clientDocs) {
    const cid = c.clientId || String(c._id);
    const cname = c.company || c.name;
    if (!cname) continue;
    const idx = companies.findIndex((x) => x.id === cid || x.name.toLowerCase() === cname.toLowerCase());
    const mapped = {
      id: cid,
      name: cname,
      kind: c.category || 'Enterprise',
      city: c.city || 'Headquarters',
      branch: c.branch || '',
      size: c.status || 'Active',
      site: c.website || '',
      tone: 'cobalt'
    };
    if (idx !== -1) companies[idx] = { ...companies[idx], ...mapped };
    else companies.push(mapped);
  }

  const invoices = dbInvoices.map((inv) => ({
    id: String(inv._id),
    no: inv.invoiceNumber || `INV-${String(inv._id).slice(-4)}`,
    companyId: inv.clientId || '',
    companyName: inv.clientName || '',
    branch: inv.branch || '',
    issued: inv.issueDate || '',
    due: inv.dueDate || '',
    status: String(inv.status || 'draft').toLowerCase(),
    paidOn: inv.paidDate || '',
    total: Number(inv.totalAmount) || 0,
    lines: Array.isArray(inv.items)
      ? inv.items.map((it) => ({
          item: it.description || 'Service',
          qty: Number(it.qty) || 1,
          unit: 'unit',
          price: Number(it.price) || 0
        }))
      : []
  }));

  const brScope = resolveUserBranchScope(req.user, req?.query?.branch);
  const byBr = (arr) => {
    if (brScope.unauthorized) return [];
    let out = arr.filter((x) => canUserAccessBranch(req.user, x.branch));
    if (brScope.filterBranch) out = out.filter((x) => matchesBranch(x.branch, brScope.filterBranch));
    return out;
  };

  const meId = await resolveCurrentMemberId(req, users);
  const ownerTokens = new Set([meId, req.user?.id, req.user?.username, req.user?.email, req.user?.name].filter(Boolean).map((v) => String(v).toLowerCase()));
  const ownDeals = isPageOwnOnly(req.user, '/deals');
  const ownProjects = isPageOwnOnly(req.user, '/projects');
  const ownTasks = isPageOwnOnly(req.user, '/calendar');

  const allDeals = buildCleanList(dealDocs);
  const filteredDeals = ownDeals ? byBr(allDeals).filter((d) => isOwnWorkspaceDoc(d, ownerTokens)) : byBr(allDeals);
  const filteredProjects = ownProjects ? byBr(buildCleanList(projectDocs)).filter((p) => isOwnWorkspaceDoc(p, ownerTokens)) : byBr(buildCleanList(projectDocs));
  const filteredTasks = ownTasks ? byBr(buildCleanList(taskDocs)).filter((t) => isOwnWorkspaceDoc(t, ownerTokens)) : byBr(buildCleanList(taskDocs));
  const filteredUsers = byBr(users);
  const canViewPnl = req?.user && (pageAccess(req.user, '/accounts', 'view') || pageAccess(req.user, '/accounts/reports', 'view'));
  const [dashboard, pl] = await Promise.all([
    computeDashboardAnalytics({
      deals: filteredDeals,
      users: filteredUsers.length ? filteredUsers : users,
      meId,
      metricDocs
    }),
    canViewPnl
      ? computeOverallProfitAndLoss({ branch: brScope.filterBranch || 'All Branches', user: req.user })
      : Promise.resolve(null)
  ]);

  let overallPnl = null;
  if (pl) {
    overallPnl = {
      revenue: pl.revenue.net,
      grossRevenue: pl.revenue.gross,
      returns: pl.revenue.returns,
      cogs: pl.cogs,
      grossProfit: pl.grossProfit,
      expenses: pl.opex.total,
      netProfit: pl.netProfit,
      opexBreakdown: pl.opex.byCategory
    };
  }
  dashboard.overallPnl = overallPnl;

    return {
      users: filteredUsers,
      companies: byBr(companies),
      people: byBr(buildCleanList(personDocs)),
      deals: filteredDeals,
      touches: byBr(buildCleanList(touchDocs)),
      tasks: filteredTasks,
      projects: filteredProjects,
      payouts: buildCleanList(payoutDocs),
      sequences: byBr(buildCleanList(sequenceDocs)),
      templates: byBr(buildCleanList(templateDocs)),
      threads: byBr(buildCleanList(threadDocs)),
      playbooks: byBr(buildCleanList(playbookDocs)),
      notices: buildCleanList(noticeDocs),
      tickets: byBr(buildCleanList(ticketDocs)),
      invoices: byBr(invoices),
      dashboard,
      meId
    };
  });
}

// ---------- BOOTSTRAP, DASHBOARD & RESET ----------
export const getWorkspaceBootstrap = async (req, res, next) => {
  try {
    const data = await getMergedWorkspaceState(req);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const getWorkspaceDashboard = async (req, res, next) => {
  try {
    const [teamDocs, dealDocs, metricDocs, dbUsers] = await Promise.all([
      TeamMember.find().lean(),
      Deal.find().lean(),
      DashboardMonthlyMetric.find().sort({ order: 1 }).lean(),
      User.find({ active: true }).select('-password -authKey').lean()
    ]);
    const users = buildCleanList(teamDocs);
    for (const u of dbUsers) {
      const email = String(u.email || '').toLowerCase().trim();
      if (!users.some((m) => (email && String(m.email || '').toLowerCase() === email) || m.id === String(u._id))) {
        users.push({ id: String(u._id), name: u.name || u.username || 'User', email: u.email || '', quota: 0 });
      }
    }
    const meId = await resolveCurrentMemberId(req, users);
    const brScope = resolveUserBranchScope(req.user, req.query.branch);
    if (brScope.unauthorized) {
      return denyBranchAccess(res, req, req.query.branch, 'workspace dashboard');
    }
    let deals = buildCleanList(dealDocs).filter((d) => canUserAccessBranch(req.user, d.branch));
    if (brScope.filterBranch) deals = deals.filter((d) => matchesBranch(d.branch, brScope.filterBranch));
    if (isPageOwnOnly(req.user, '/deals')) {
      deals = deals.filter((d) => matchesUserOwner(d.owner, req.user));
    }
    const effStart = String(req.query.startDate || req.query.from || '').trim();
    const effEnd = String(req.query.endDate || req.query.to || '').trim();
    const pnlFrom = String(req.query.pnlFrom || '').trim();
    const pnlTo = String(req.query.pnlTo || '').trim();
    const canViewPnl = req?.user && (pageAccess(req.user, '/accounts', 'view') || pageAccess(req.user, '/accounts/reports', 'view'));
    const [dashboard, pl] = await Promise.all([
      computeDashboardAnalytics({ deals, users, meId, metricDocs, startDate: effStart, endDate: effEnd }),
      canViewPnl
        ? computeOverallProfitAndLoss({
            from: pnlFrom,
            to: pnlTo,
            branch: req.query.branch || brScope.filterBranch || 'All Branches',
            user: req.user
          })
        : Promise.resolve(null)
    ]);
    let overallPnl = null;
    if (pl) {
      overallPnl = {
        revenue: pl.revenue.net,
        grossRevenue: pl.revenue.gross,
        returns: pl.revenue.returns,
        cogs: pl.cogs,
        grossProfit: pl.grossProfit,
        expenses: pl.opex.total,
        netProfit: pl.netProfit,
        opexBreakdown: pl.opex.byCategory,
        from: pnlFrom,
        to: pnlTo
      };
    }
    res.json({ success: true, data: { ...dashboard, overallPnl, activeBranch: brScope.filterBranch || (brScope.restricted ? brScope.allowedBranches.join(', ') : 'All Branches') } });
  } catch (err) {
    next(err);
  }
};

export const resetWorkspace = async (req, res, next) => {
  try {
    if (!demoSeedEnabled()) {
      return res.status(403).json({ success: false, message: 'Demo reset is disabled unless SEED_DEMO_DATA=true' });
    }
    await seedWorkspaceData({ force: true });
    const data = await getMergedWorkspaceState(req);
    res.json({ success: true, message: 'Workspace reset to seeded data', data });
  } catch (err) {
    next(err);
  }
};

// ---------- PEOPLE & COMPANIES ----------
export const createWorkspacePerson = async (req, res, next) => {
  try {
    const {
      name,
      title = '',
      companyId,
      newCompany,
      email,
      phone = '',
      owner = req.user?.id || '',
      stage = 'lead',
      branch
    } = req.body || {};

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Client full name is required' });
    }
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email).trim())) {
      return res.status(400).json({ success: false, message: 'Valid email is required' });
    }
    const requestedBranch = resolveScopedWriteBranch(req.user, branch);
    const branchRes = await validateBranchSelection(requestedBranch, { allowAll: false, defaultToPrimary: true });
    if (!branchRes.ok) {
      return res.status(400).json({ success: false, message: branchRes.message });
    }
    if (!canUserWriteBranch(req.user, branchRes.branch)) {
      return denyBranchAccess(res, req, branchRes.branch, 'client');
    }

    let resolvedCompanyId = String(companyId || '').trim();
    let createdCompany = null;

    if (resolvedCompanyId === 'new' || !resolvedCompanyId) {
      if (!newCompany || !String(newCompany).trim()) {
        return res.status(400).json({ success: false, message: 'Company name is required' });
      }
      const existingCount = await WorkspaceCompany.countDocuments();
      resolvedCompanyId = genId('co');
      createdCompany = await WorkspaceCompany.create({
        id: resolvedCompanyId,
        name: String(newCompany).trim(),
        kind: '',
        city: '',
        size: '—',
        site: '',
        branch: branchRes.branch,
        tone: TONES[existingCount % TONES.length]
      });
    }

    const coDoc = createdCompany || await WorkspaceCompany.findOne({ id: resolvedCompanyId }).lean();
    const resolvedBranch = branch ? branchRes.branch : (coDoc?.branch || branchRes.branch);
    if (!canUserWriteBranch(req.user, resolvedBranch)) {
      return denyBranchAccess(res, req, resolvedBranch, 'client');
    }
    const peopleCount = await WorkspacePerson.countDocuments();
    const personId = req.body.id ? String(req.body.id) : genId('p');

    const person = await WorkspacePerson.create({
      id: personId,
      name: String(name).trim(),
      title: String(title || '').trim(),
      companyId: resolvedCompanyId,
      email: String(email).trim(),
      phone: String(phone || '').trim(),
      city: coDoc?.city || '',
      branch: resolvedBranch,
      owner: String(owner || req.user?.id || ''),
      stage,
      health: 0,
      lastContact: todayStr(),
      lastTime: nowTimeStr(),
      tags: ['New'],
      starred: false,
      tone: TONES[peopleCount % TONES.length],
      since: todayStr()
    });

    res.status(201).json({
      success: true,
      data: {
        person: person.toJSON(),
        company: createdCompany ? createdCompany.toJSON() : null
      }
    });
  } catch (err) {
    next(err);
  }
};

export const deleteWorkspacePerson = async (req, res, next) => {
  try {
    const existing = await WorkspacePerson.findOne({ id: req.params.id });
    if (!existing) return res.status(404).json({ success: false, message: 'Person not found' });
    if (!canUserAccessBranch(req.user, existing.branch)) {
      return denyBranchAccess(res, req, existing.branch, 'person');
    }
    await WorkspacePerson.deleteOne({ id: req.params.id });
    res.json({ success: true, data: existing.toJSON() });
  } catch (err) {
    next(err);
  }
};

// ---------- TOUCHPOINTS ----------
export const listTouches = async (req, res, next) => {
  try {
    const scopeCheck = branchScopeMongoFilter(req.user, req.query.branch);
    if (scopeCheck.unauthorized) {
      return denyBranchAccess(res, req, req.query.branch, 'touchpoints');
    }
    const filter = {};
    if (scopeCheck.filter) filter.branch = scopeCheck.filter;
    if (req.query.contactId) filter.contactId = String(req.query.contactId);
    if (req.query.dealId) filter.dealId = String(req.query.dealId);
    const list = await Touchpoint.find(filter).sort({ at: -1, time: -1 });
    res.json({ success: true, data: list.map((d) => d.toJSON()) });
  } catch (err) {
    next(err);
  }
};

export const createTouch = async (req, res, next) => {
  try {
    const { contactId, kind = 'call', title, dealId = '', by, branch } = req.body || {};
    if (!contactId || !title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'contactId and title are required' });
    }
    const person = await WorkspacePerson.findOne({ id: String(contactId) });
    if (person && !canUserAccessBranch(req.user, person.branch)) {
      return denyBranchAccess(res, req, person.branch, 'person');
    }
    const requestedBranch = resolveScopedWriteBranch(req.user, branch || person?.branch);
    const branchRes = await validateBranchSelection(requestedBranch, { allowAll: false, defaultToPrimary: true });
    if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
    if (!canUserWriteBranch(req.user, branchRes.branch)) {
      return denyBranchAccess(res, req, branchRes.branch, 'touchpoint');
    }
    const at = todayStr();
    const time = nowTimeStr();
    const touch = await Touchpoint.create({
      id: genId('t'),
      contactId: String(contactId),
      kind,
      at,
      time,
      title: String(title).trim(),
      by: String(by || req.user?.id || ''),
      dealId: String(dealId || ''),
      branch: branchRes.branch
    });

    if (person) {
      person.lastContact = at;
      person.lastTime = time;
      const curHealth = Number.isFinite(Number(person.health)) ? Number(person.health) : 0;
      person.health = Math.min(100, curHealth + 3);
      await person.save();
    }

    res.status(201).json({
      success: true,
      data: touch.toJSON(),
      person: person ? person.toJSON() : null
    });
  } catch (err) {
    next(err);
  }
};

// ---------- DEALS ----------
export const listDeals = async (req, res, next) => {
  try {
    const brScope = resolveUserBranchScope(req.user, req.query.branch);
    if (brScope.unauthorized) return res.json({ success: true, data: [] });
    const filter = {};
    if (req.query.stage) filter.stage = String(req.query.stage);
    if (req.query.owner) filter.owner = String(req.query.owner);
    if (brScope.filterBranch) {
      const bf = branchMatchFilter(brScope.filterBranch);
      if (bf) filter.branch = bf;
    }
    let deals = (await Deal.find(filter).sort({ createdAt: -1 })).map((d) => d.toJSON());
    deals = deals.filter((d) => canUserAccessBranch(req.user, d.branch));
    if (isPageOwnOnly(req.user, '/deals')) {
      const tokens = await resolveOwnerTokens(req);
      deals = deals.filter((d) => isOwnWorkspaceDoc(d, tokens));
    }
    res.json({ success: true, data: deals });
  } catch (err) {
    next(err);
  }
};

export const getDeal = async (req, res, next) => {
  try {
    const deal = await Deal.findOne({ id: req.params.id });
    if (!deal) return res.status(404).json({ success: false, message: 'Deal not found' });
    if (!canUserAccessBranch(req.user, deal.branch)) {
      return res.status(403).json({ success: false, code: 'BRANCH_ACCESS_DENIED', message: 'Access restricted: deal belongs to another branch.' });
    }
    if (isPageOwnOnly(req.user, '/deals')) {
      const tokens = await resolveOwnerTokens(req);
      if (!isOwnWorkspaceDoc(deal, tokens)) {
        return res.status(403).json({ success: false, code: 'OWN_ONLY_RESTRICTED', message: 'Access restricted: you can only view your own deals.' });
      }
    }
    res.json({ success: true, data: deal.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const createDeal = async (req, res, next) => {
  try {
    const { title, contactId, value, stage = 'qualify', line = '', sqm = 0, close, owner, note = '', branch } = req.body || {};
    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Deal title is required' });
    }
    const numVal = Number(value);
    if (!Number.isFinite(numVal) || numVal <= 0) {
      return res.status(400).json({ success: false, message: 'Deal value must be greater than 0' });
    }
    if (!DEAL_STAGES.includes(stage)) {
      return res.status(400).json({ success: false, message: 'Invalid deal stage' });
    }

    let companyId = req.body.companyId || '';
    let tone = req.body.tone || 'cobalt';
    let resolvedOwner = owner || req.user?.id || '';
    let person = null;
    if (contactId) {
      person = await WorkspacePerson.findOne({ id: String(contactId) }).lean();
      if (person) {
        companyId = companyId || person.companyId || '';
        tone = req.body.tone || person.tone || 'cobalt';
      }
    }
    const branchRes = await validateBranchSelection(branch || person?.branch, { allowAll: false, defaultToPrimary: true });
    if (!branchRes.ok) {
      return res.status(400).json({ success: false, message: branchRes.message });
    }
    if (!canUserAccessBranch(req.user, branchRes.branch)) {
      return res.status(403).json({ success: false, code: 'BRANCH_ACCESS_DENIED', message: `Access restricted: cannot create deal in branch '${branchRes.branch}'.` });
    }

    const deal = await Deal.create({
      id: req.body.id ? String(req.body.id) : genId('d'),
      title: String(title).trim(),
      contactId: String(contactId || ''),
      companyId,
      value: numVal,
      stage,
      forecastCategory: req.body.forecastCategory || '',
      close: close || todayStr(),
      owner: resolvedOwner,
      line,
      sqm: Number(sqm) || 0,
      created: req.body.created || todayStr(),
      branch: branchRes.branch,
      tone,
      team: Array.isArray(req.body.team) && req.body.team.length ? req.body.team : [resolvedOwner],
      note: String(note || '')
    });

    res.status(201).json({ success: true, data: deal.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const updateDeal = async (req, res, next) => {
  try {
    const deal = await Deal.findOne({ id: req.params.id });
    if (!deal) return res.status(404).json({ success: false, message: 'Deal not found' });
    if (!canUserAccessBranch(req.user, deal.branch)) {
      return res.status(403).json({ success: false, code: 'BRANCH_ACCESS_DENIED', message: 'Access restricted: deal belongs to another branch.' });
    }
    if (isPageOwnOnly(req.user, '/deals')) {
      const tokens = await resolveOwnerTokens(req);
      if (!isOwnWorkspaceDoc(deal, tokens)) {
        return res.status(403).json({ success: false, code: 'OWN_ONLY_RESTRICTED', message: 'Access restricted: you can only modify your own deals.' });
      }
    }

    const prevStage = deal.stage;
    const {
      title,
      stage,
      value,
      close,
      line,
      sqm,
      owner,
      note,
      forecastCategory,
      team,
      branch,
      createNotice = true
    } = req.body || {};

    if (branch !== undefined) {
      const branchRes = await validateBranchSelection(branch, { allowAll: false, required: true, defaultToPrimary: false });
      if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
      deal.branch = branchRes.branch;
    }

    if (stage !== undefined) {
      if (!DEAL_STAGES.includes(stage)) {
        return res.status(400).json({ success: false, message: 'Invalid deal stage' });
      }
      deal.stage = stage;
      if ((stage === 'won' || stage === 'lost') && close === undefined) {
        deal.close = todayStr();
      }
    }
    if (forecastCategory !== undefined) {
      if (!FORECAST_CATS.includes(forecastCategory)) {
        return res.status(400).json({ success: false, message: 'Invalid forecast category' });
      }
      deal.forecastCategory = forecastCategory;
    }
    if (req.body && req.body.contactId !== undefined && String(req.body.contactId) !== String(deal.contactId || '')) {
      const person = await WorkspacePerson.findOne({ id: String(req.body.contactId) }).lean();
      if (!person) return res.status(400).json({ success: false, message: 'Client not found' });
      deal.contactId = person.id;
      deal.companyId = person.companyId || deal.companyId;
    }
    if (title !== undefined && String(title).trim()) deal.title = String(title).trim();
    if (value !== undefined && Number.isFinite(Number(value))) deal.value = Number(value);
    if (close !== undefined) deal.close = String(close);
    if (line !== undefined) deal.line = String(line);
    if (sqm !== undefined && Number.isFinite(Number(sqm))) deal.sqm = Number(sqm);
    if (owner !== undefined) deal.owner = String(owner);
    if (note !== undefined) deal.note = String(note);
    if (Array.isArray(team)) deal.team = team.map(String);

    await deal.save();

    let notice = null;
    if (createNotice && prevStage !== 'won' && deal.stage === 'won') {
      const createdNotice = await Notice.create({
        id: genId('n'),
        text: `${deal.title} moved to Won — ${fmtUsd(deal.value)}`,
        at: todayStr(),
        time: nowTimeStr(),
        read: false,
        route: `/deals/board/${deal.id}`,
        kind: 'deal'
      });
      notice = createdNotice.toJSON();
    }

    res.json({
      success: true,
      data: deal.toJSON(),
      notice,
      stageLabel: STAGE_LABELS[deal.stage] || deal.stage
    });
  } catch (err) {
    next(err);
  }
};

export const deleteDeal = async (req, res, next) => {
  try {
    const deal = await Deal.findOne({ id: req.params.id });
    if (!deal) return res.status(404).json({ success: false, message: 'Deal not found' });
    if (!canUserAccessBranch(req.user, deal.branch)) {
      return res.status(403).json({ success: false, code: 'BRANCH_ACCESS_DENIED', message: 'Access restricted: deal belongs to another branch.' });
    }
    if (isPageOwnOnly(req.user, '/deals')) {
      const tokens = await resolveOwnerTokens(req);
      if (!isOwnWorkspaceDoc(deal, tokens)) {
        return res.status(403).json({ success: false, code: 'OWN_ONLY_RESTRICTED', message: 'Access restricted: you can only delete your own deals.' });
      }
    }
    await Deal.deleteOne({ _id: deal._id });
    res.json({ success: true, data: deal.toJSON() });
  } catch (err) {
    next(err);
  }
};

// ---------- PROJECTS ----------
export const listProjects = async (req, res, next) => {
  try {
    const brScope = resolveUserBranchScope(req.user, req.query.branch);
    if (brScope.unauthorized) return res.json({ success: true, data: [] });
    const filter = {};
    if (req.query.stage) filter.stage = String(req.query.stage);
    if (brScope.filterBranch) {
      const bf = branchMatchFilter(brScope.filterBranch);
      if (bf) filter.branch = bf;
    }
    let list = (await WorkspaceProject.find(filter).sort({ start: 1 })).map((p) => p.toJSON());
    list = list.filter((p) => canUserAccessBranch(req.user, p.branch));
    if (isPageOwnOnly(req.user, '/projects')) {
      const tokens = await resolveOwnerTokens(req);
      list = list.filter((p) => isOwnWorkspaceDoc(p, tokens));
    }
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
};

export const getProject = async (req, res, next) => {
  try {
    const project = await WorkspaceProject.findOne({ id: req.params.id });
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    if (!canUserAccessBranch(req.user, project.branch)) {
      return denyBranchAccess(res, req, project.branch, 'project');
    }
    if (isPageOwnOnly(req.user, '/projects')) {
      const tokens = await resolveOwnerTokens(req);
      if (!isOwnWorkspaceDoc(project, tokens)) {
        return res.status(403).json({ success: false, code: 'OWN_ONLY_RESTRICTED', message: 'Access restricted: you can only view your own projects.' });
      }
    }
    res.json({ success: true, data: project.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const createProject = async (req, res, next) => {
  try {
    const { name, companyId = '', dealId = '', contactId = '', stage = 'spec', start = todayStr(), end = todayStr(), sqm = 0, value = 0, lines = [], site = '', owner = req.user?.id || '', progress = 0, tone = 'cobalt', branch } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Project name is required' });
    }
    if (!PROJECT_STAGES.includes(stage)) {
      return res.status(400).json({ success: false, message: 'Invalid project stage' });
    }
    const requestedBranch = resolveScopedWriteBranch(req.user, branch);
    const branchRes = await validateBranchSelection(requestedBranch, { allowAll: false, defaultToPrimary: true });
    if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
    if (!canUserWriteBranch(req.user, branchRes.branch)) {
      return denyBranchAccess(res, req, branchRes.branch, 'project');
    }
    const proj = await WorkspaceProject.create({
      id: req.body.id ? String(req.body.id) : genId('j'),
      name: String(name).trim(),
      companyId,
      dealId,
      contactId,
      stage,
      start,
      end,
      sqm: Number(sqm) || 0,
      value: Number(value) || 0,
      lines: Array.isArray(lines) ? lines : (lines ? [String(lines)] : []),
      site,
      owner,
      progress: Number(progress) || 0,
      branch: branchRes.branch,
      tone
    });
    res.status(201).json({ success: true, data: proj.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const deleteProject = async (req, res, next) => {
  try {
    const proj = await WorkspaceProject.findOne({ id: req.params.id });
    if (!proj) return res.status(404).json({ success: false, message: 'Project not found' });
    if (!canUserAccessBranch(req.user, proj.branch)) {
      return denyBranchAccess(res, req, proj.branch, 'project');
    }
    if (isPageOwnOnly(req.user, '/projects')) {
      const tokens = await resolveOwnerTokens(req);
      if (!isOwnWorkspaceDoc(proj, tokens)) {
        return res.status(403).json({ success: false, code: 'OWN_ONLY_RESTRICTED', message: 'Access restricted: you can only delete your own projects.' });
      }
    }
    await WorkspaceProject.deleteOne({ _id: proj._id });
    res.json({ success: true, data: proj.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const updateProject = async (req, res, next) => {
  try {
    const proj = await WorkspaceProject.findOne({ id: req.params.id });
    if (!proj) return res.status(404).json({ success: false, message: 'Project not found' });
    if (!canUserAccessBranch(req.user, proj.branch)) {
      return denyBranchAccess(res, req, proj.branch, 'project');
    }
    if (isPageOwnOnly(req.user, '/projects')) {
      const tokens = await resolveOwnerTokens(req);
      if (!isOwnWorkspaceDoc(proj, tokens)) {
        return res.status(403).json({ success: false, code: 'OWN_ONLY_RESTRICTED', message: 'Access restricted: you can only modify your own projects.' });
      }
    }

    const { stage, progress, name, site, end, branch } = req.body || {};
    if (branch !== undefined) {
      const branchRes = await validateBranchSelection(branch, { allowAll: false, required: true, defaultToPrimary: false });
      if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
      if (!canUserWriteBranch(req.user, branchRes.branch)) {
        return denyBranchAccess(res, req, branchRes.branch, 'project');
      }
      proj.branch = branchRes.branch;
    }
    if (stage !== undefined) {
      if (!PROJECT_STAGES.includes(stage)) {
        return res.status(400).json({ success: false, message: 'Invalid project stage' });
      }
      proj.stage = stage;
      if (progress === undefined) {
        const idx = PROJECT_STAGES.indexOf(stage);
        proj.progress = stage === 'installed' ? 100 : Math.max(5, Math.round((idx / 4) * 90));
      }
    }
    if (progress !== undefined && Number.isFinite(Number(progress))) {
      proj.progress = Math.max(0, Math.min(100, Number(progress)));
    }
    if (name !== undefined && String(name).trim()) proj.name = String(name).trim();
    if (site !== undefined) proj.site = String(site);
    if (end !== undefined) proj.end = String(end);

    await proj.save();
    res.json({ success: true, data: proj.toJSON() });
  } catch (err) {
    next(err);
  }
};

// ---------- INBOX ----------
export const listThreads = async (req, res, next) => {
  try {
    const scopeCheck = branchScopeMongoFilter(req.user, req.query.branch);
    if (scopeCheck.unauthorized) {
      return denyBranchAccess(res, req, req.query.branch, 'inbox threads');
    }
    const threads = await InboxThread.find(scopeCheck.filter ? { branch: scopeCheck.filter } : {});
    res.json({ success: true, data: threads.map((t) => t.toJSON()) });
  } catch (err) {
    next(err);
  }
};

export const getThread = async (req, res, next) => {
  try {
    const thread = await InboxThread.findOne({ id: req.params.id });
    if (!thread) return res.status(404).json({ success: false, message: 'Conversation not found' });
    if (!canUserAccessBranch(req.user, thread.branch)) {
      return denyBranchAccess(res, req, thread.branch, 'conversation');
    }
    res.json({ success: true, data: thread.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const updateThread = async (req, res, next) => {
  try {
    const thread = await InboxThread.findOne({ id: req.params.id });
    if (!thread) return res.status(404).json({ success: false, message: 'Conversation not found' });
    if (!canUserAccessBranch(req.user, thread.branch)) {
      return denyBranchAccess(res, req, thread.branch, 'conversation');
    }

    const { unread, starred, archived } = req.body || {};
    if (typeof unread === 'number' && unread >= 0) {
      thread.unread = unread;
      if (unread === 0) {
        await Notice.updateMany({ route: `/inbox/${thread.id}` }, { $set: { read: true } });
      }
    }
    if (typeof starred === 'boolean') thread.starred = starred;
    if (typeof archived === 'boolean') thread.archived = archived;

    await thread.save();
    res.json({ success: true, data: thread.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const appendThreadMessage = async (req, res, next) => {
  try {
    const { from = 'me', text, at, time } = req.body || {};
    if (!text || !String(text).trim()) {
      return res.status(400).json({ success: false, message: 'Message text is required' });
    }
    const sender = from === 'them' ? 'them' : 'me';
    const msg = {
      from: sender,
      text: String(text).trim(),
      at: String(at || todayStr()),
      time: String(time || nowTimeStr())
    };
    const existing = await InboxThread.findOne({ id: req.params.id });
    if (!existing) return res.status(404).json({ success: false, message: 'Conversation not found' });
    if (!canUserAccessBranch(req.user, existing.branch)) {
      return denyBranchAccess(res, req, existing.branch, 'conversation');
    }
    const thread = await InboxThread.findOneAndUpdate(
      { id: req.params.id },
      { $push: { messages: msg } },
      { new: true }
    );
    res.status(201).json({ success: true, data: thread.toJSON(), message: msg });
  } catch (err) {
    next(err);
  }
};

// ---------- CALENDAR TASKS ----------
export const listTasks = async (req, res, next) => {
  try {
    const brScope = resolveUserBranchScope(req.user, req.query.branch);
    if (brScope.unauthorized) return res.json({ success: true, data: [] });
    const filter = {};
    if (brScope.filterBranch) {
      const bf = branchMatchFilter(brScope.filterBranch);
      if (bf) filter.branch = bf;
    }
    let tasks = (await CalendarTask.find(filter).sort({ due: 1 })).map((t) => t.toJSON());
    tasks = tasks.filter((t) => canUserAccessBranch(req.user, t.branch));
    if (isPageOwnOnly(req.user, '/calendar')) {
      const tokens = await resolveOwnerTokens(req);
      tasks = tasks.filter((t) => isOwnWorkspaceDoc(t, tokens));
    }
    res.json({ success: true, data: tasks });
  } catch (err) {
    next(err);
  }
};

export const createTask = async (req, res, next) => {
  try {
    const { title, due, kind = 'call', time = '', contactId = '', dealId = '', owner, done = false, branch } = req.body || {};
    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Task title is required' });
    }
    if (!due || !String(due).trim()) {
      return res.status(400).json({ success: false, message: 'Due date is required' });
    }
    const requestedBranch = resolveScopedWriteBranch(req.user, branch);
    const branchRes = await validateBranchSelection(requestedBranch, { allowAll: false, defaultToPrimary: true });
    if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
    if (!canUserWriteBranch(req.user, branchRes.branch)) {
      return denyBranchAccess(res, req, branchRes.branch, 'task');
    }
    const task = await CalendarTask.create({
      id: req.body.id ? String(req.body.id) : genId('k'),
      title: String(title).trim(),
      due: String(due),
      time: kind === 'todo' ? '' : String(time || ''),
      kind,
      owner: String(owner || req.user?.id || ''),
      done: Boolean(done),
      contactId: String(contactId || ''),
      dealId: String(dealId || ''),
      branch: branchRes.branch
    });
    res.status(201).json({ success: true, data: task.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const updateTask = async (req, res, next) => {
  try {
    const task = await CalendarTask.findOne({ id: req.params.id });
    if (!task) return res.status(404).json({ success: false, message: 'Task not found' });
    if (!canUserAccessBranch(req.user, task.branch)) {
      return denyBranchAccess(res, req, task.branch, 'task');
    }
    if (isPageOwnOnly(req.user, '/calendar')) {
      const tokens = await resolveOwnerTokens(req);
      if (!isOwnWorkspaceDoc(task, tokens)) {
        return res.status(403).json({ success: false, code: 'OWN_ONLY_RESTRICTED', message: 'Access restricted: you can only modify your own tasks.' });
      }
    }

    const { done, due, time, title, kind, branch } = req.body || {};
    if (branch !== undefined) {
      const branchRes = await validateBranchSelection(branch, { allowAll: false, required: true, defaultToPrimary: false });
      if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
      if (!canUserWriteBranch(req.user, branchRes.branch)) {
        return denyBranchAccess(res, req, branchRes.branch, 'task');
      }
      task.branch = branchRes.branch;
    }
    if (typeof done === 'boolean') task.done = done;
    if (due !== undefined) task.due = String(due);
    if (time !== undefined) task.time = String(time || '');
    if (title !== undefined && String(title).trim()) task.title = String(title).trim();
    if (kind !== undefined) task.kind = String(kind);
    if (req.body && req.body.contactId !== undefined) task.contactId = String(req.body.contactId || '');

    await task.save();
    res.json({ success: true, data: task.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const deleteTask = async (req, res, next) => {
  try {
    const task = await CalendarTask.findOne({ id: req.params.id });
    if (!task) return res.status(404).json({ success: false, message: 'Task not found' });
    if (!canUserAccessBranch(req.user, task.branch)) {
      return denyBranchAccess(res, req, task.branch, 'task');
    }
    if (isPageOwnOnly(req.user, '/calendar')) {
      const tokens = await resolveOwnerTokens(req);
      if (!isOwnWorkspaceDoc(task, tokens)) {
        return res.status(403).json({ success: false, code: 'OWN_ONLY_RESTRICTED', message: 'Access restricted: you can only delete your own tasks.' });
      }
    }
    await CalendarTask.deleteOne({ id: req.params.id });
    res.json({ success: true, data: task.toJSON() });
  } catch (err) {
    next(err);
  }
};

// ---------- OUTREACH: SEQUENCES & TEMPLATES ----------
export const listSequences = async (req, res, next) => {
  try {
    const scopeCheck = branchScopeMongoFilter(req.user, req.query.branch, { includeAllBranchesDocs: true });
    if (scopeCheck.unauthorized) {
      return denyBranchAccess(res, req, req.query.branch, 'sequences');
    }
    const seqs = await OutreachSequence.find(scopeCheck.filter ? { branch: scopeCheck.filter } : {});
    res.json({ success: true, data: seqs.map((s) => s.toJSON()) });
  } catch (err) {
    next(err);
  }
};

export const createSequence = async (req, res, next) => {
  try {
    const { name, audience, owner = req.user?.id || '', active = false, enrolled = 0, replied = 0, booked = 0, tone, steps, branch } = req.body || {};
    if (!name || !String(name).trim() || !audience || !String(audience).trim()) {
      return res.status(400).json({ success: false, message: 'Sequence name and audience are required' });
    }
    const requestedBranch = resolveScopedWriteBranch(req.user, branch);
    const branchRes = await validateBranchSelection(requestedBranch, { allowAll: true, defaultToPrimary: true });
    if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
    if (!canUserWriteBranch(req.user, branchRes.branch)) {
      return denyBranchAccess(res, req, branchRes.branch, 'sequence');
    }
    const count = await OutreachSequence.countDocuments();
    const seq = await OutreachSequence.create({
      id: req.body.id ? String(req.body.id) : genId('s'),
      name: String(name).trim(),
      audience: String(audience).trim(),
      owner: String(owner || req.user?.id || ''),
      active: Boolean(active),
      enrolled: Number(enrolled) || 0,
      replied: Number(replied) || 0,
      booked: Number(booked) || 0,
      branch: branchRes.branch,
      tone: tone || TONES[count % TONES.length],
      steps: Array.isArray(steps) ? steps : []
    });
    res.status(201).json({ success: true, data: seq.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const updateSequence = async (req, res, next) => {
  try {
    const seq = await OutreachSequence.findOne({ id: req.params.id });
    if (!seq) return res.status(404).json({ success: false, message: 'Sequence not found' });
    if (!canUserAccessBranch(req.user, seq.branch)) {
      return denyBranchAccess(res, req, seq.branch, 'sequence');
    }

    const { name, audience, active, steps, owner, branch } = req.body || {};
    if (branch !== undefined) {
      const branchRes = await validateBranchSelection(branch, { allowAll: true, required: true, defaultToPrimary: false });
      if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
      if (!canUserWriteBranch(req.user, branchRes.branch)) {
        return denyBranchAccess(res, req, branchRes.branch, 'sequence');
      }
      seq.branch = branchRes.branch;
    }
    if (name !== undefined && String(name).trim()) seq.name = String(name).trim();
    if (audience !== undefined && String(audience).trim()) seq.audience = String(audience).trim();
    if (typeof active === 'boolean') seq.active = active;
    if (owner !== undefined) seq.owner = String(owner);
    if (Array.isArray(steps)) {
      seq.steps = steps.map((s) => ({
        day: Number(s.day) || 0,
        kind: ['email', 'call', 'sample', 'linkedin'].includes(s.kind) ? s.kind : 'email',
        subject: String(s.subject || '').trim()
      }));
    }

    await seq.save();
    res.json({ success: true, data: seq.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const deleteSequence = async (req, res, next) => {
  try {
    const seq = await OutreachSequence.findOne({ id: req.params.id });
    if (!seq) return res.status(404).json({ success: false, message: 'Sequence not found' });
    if (!canUserAccessBranch(req.user, seq.branch)) {
      return denyBranchAccess(res, req, seq.branch, 'sequence');
    }
    await OutreachSequence.deleteOne({ id: req.params.id });
    res.json({ success: true, data: seq.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const listTemplates = async (req, res, next) => {
  try {
    const scopeCheck = branchScopeMongoFilter(req.user, req.query.branch, { includeAllBranchesDocs: true });
    if (scopeCheck.unauthorized) {
      return denyBranchAccess(res, req, req.query.branch, 'templates');
    }
    const list = await OutreachTemplate.find(scopeCheck.filter ? { branch: scopeCheck.filter } : {});
    res.json({ success: true, data: list.map((t) => t.toJSON()) });
  } catch (err) {
    next(err);
  }
};

export const createTemplate = async (req, res, next) => {
  try {
    const { name, category = 'Intro', subject, body, uses = 0, replyRate = 0, updated = todayStr(), branch } = req.body || {};
    if (!name || !String(name).trim() || !subject || !String(subject).trim() || !body || !String(body).trim()) {
      return res.status(400).json({ success: false, message: 'Template name, subject, and body are required' });
    }
    const requestedBranch = resolveScopedWriteBranch(req.user, branch);
    const branchRes = await validateBranchSelection(requestedBranch, { allowAll: true, defaultToPrimary: true, fallbackAll: true });
    if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
    if (!canUserWriteBranch(req.user, branchRes.branch)) {
      return denyBranchAccess(res, req, branchRes.branch, 'template');
    }
    const tpl = await OutreachTemplate.create({
      id: req.body.id ? String(req.body.id) : genId('tp'),
      name: String(name).trim(),
      category: String(category || 'Intro'),
      subject: String(subject).trim(),
      body: String(body),
      uses: Number(uses) || 0,
      replyRate: Number(replyRate) || 0,
      updated: String(updated || todayStr()),
      branch: branchRes.branch
    });
    res.status(201).json({ success: true, data: tpl.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const updateTemplate = async (req, res, next) => {
  try {
    const tpl = await OutreachTemplate.findOne({ id: req.params.id });
    if (!tpl) return res.status(404).json({ success: false, message: 'Template not found' });
    if (!canUserAccessBranch(req.user, tpl.branch)) {
      return denyBranchAccess(res, req, tpl.branch, 'template');
    }

    const { name, category, subject, body, uses, replyRate, branch } = req.body || {};
    if (branch !== undefined) {
      const branchRes = await validateBranchSelection(branch, { allowAll: true, required: true, defaultToPrimary: false });
      if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
      if (!canUserWriteBranch(req.user, branchRes.branch)) {
        return denyBranchAccess(res, req, branchRes.branch, 'template');
      }
      tpl.branch = branchRes.branch;
    }
    if (name !== undefined && String(name).trim()) tpl.name = String(name).trim();
    if (category !== undefined) tpl.category = String(category);
    if (subject !== undefined && String(subject).trim()) tpl.subject = String(subject).trim();
    if (body !== undefined) tpl.body = String(body);
    if (uses !== undefined) tpl.uses = Number(uses) || 0;
    if (replyRate !== undefined) tpl.replyRate = Number(replyRate) || 0;
    tpl.updated = todayStr();

    await tpl.save();
    res.json({ success: true, data: tpl.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const deleteTemplate = async (req, res, next) => {
  try {
    const tpl = await OutreachTemplate.findOne({ id: req.params.id });
    if (!tpl) return res.status(404).json({ success: false, message: 'Template not found' });
    if (!canUserAccessBranch(req.user, tpl.branch)) {
      return denyBranchAccess(res, req, tpl.branch, 'template');
    }
    await OutreachTemplate.deleteOne({ id: req.params.id });
    res.json({ success: true, data: tpl.toJSON() });
  } catch (err) {
    next(err);
  }
};

// ---------- PLAYBOOKS ----------
export const listPlaybooks = async (req, res, next) => {
  try {
    const scopeCheck = branchScopeMongoFilter(req.user, req.query.branch, { includeAllBranchesDocs: true });
    if (scopeCheck.unauthorized) {
      return denyBranchAccess(res, req, req.query.branch, 'playbooks');
    }
    const list = await Playbook.find(scopeCheck.filter ? { branch: scopeCheck.filter } : {});
    res.json({ success: true, data: list.map((b) => b.toJSON()) });
  } catch (err) {
    next(err);
  }
};

export const updatePlaybook = async (req, res, next) => {
  try {
    const book = await Playbook.findOne({ id: req.params.id });
    if (!book) return res.status(404).json({ success: false, message: 'Playbook not found' });
    if (!canUserAccessBranch(req.user, book.branch)) {
      return denyBranchAccess(res, req, book.branch, 'playbook');
    }

    const { saved, progress, branch } = req.body || {};
    if (branch !== undefined) {
      const branchRes = await validateBranchSelection(branch, { allowAll: true, required: true, defaultToPrimary: false });
      if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
      if (!canUserWriteBranch(req.user, branchRes.branch)) {
        return denyBranchAccess(res, req, branchRes.branch, 'playbook');
      }
      book.branch = branchRes.branch;
    }
    if (typeof saved === 'boolean') book.saved = saved;
    if (progress !== undefined && Number.isFinite(Number(progress))) {
      book.progress = Math.max(0, Math.min(100, Math.round(Number(progress))));
    }

    await book.save();
    res.json({ success: true, data: book.toJSON() });
  } catch (err) {
    next(err);
  }
};

// ---------- SUPPORT TICKETS ----------
export const listTickets = async (req, res, next) => {
  try {
    const scopeCheck = branchScopeMongoFilter(req.user, req.query.branch);
    if (scopeCheck.unauthorized) {
      return denyBranchAccess(res, req, req.query.branch, 'support tickets');
    }
    const list = await SupportTicket.find(scopeCheck.filter ? { branch: scopeCheck.filter } : {}).sort({ createdAt: -1 });
    res.json({ success: true, data: list.map((t) => t.toJSON()) });
  } catch (err) {
    next(err);
  }
};

export const createTicket = async (req, res, next) => {
  try {
    const { topic = '', subject, body, branch } = req.body || {};
    if (!subject || !String(subject).trim() || !body || !String(body).trim()) {
      return res.status(400).json({ success: false, message: 'Ticket subject and message are required' });
    }
    const requestedBranch = resolveScopedWriteBranch(req.user, branch);
    const branchRes = await validateBranchSelection(requestedBranch, { allowAll: false, defaultToPrimary: true });
    if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
    if (!canUserWriteBranch(req.user, branchRes.branch)) {
      return denyBranchAccess(res, req, branchRes.branch, 'support ticket');
    }
    const ticket = await SupportTicket.create({
      id: genId('tk'),
      topic: String(topic || ''),
      subject: String(subject).trim(),
      body: String(body).trim(),
      at: todayStr(),
      status: 'open',
      createdBy: req.user?.email || req.user?.username || 'user',
      branch: branchRes.branch
    });
    res.status(201).json({ success: true, data: ticket.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const updateTicket = async (req, res, next) => {
  try {
    const ticket = await SupportTicket.findOne({ id: req.params.id });
    if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });
    if (!canUserAccessBranch(req.user, ticket.branch)) {
      return denyBranchAccess(res, req, ticket.branch, 'support ticket');
    }
    const { status, branch } = req.body || {};
    if (branch !== undefined) {
      const branchRes = await validateBranchSelection(branch, { allowAll: false, required: true, defaultToPrimary: false });
      if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
      if (!canUserWriteBranch(req.user, branchRes.branch)) {
        return denyBranchAccess(res, req, branchRes.branch, 'support ticket');
      }
      ticket.branch = branchRes.branch;
    }
    if (status !== undefined) {
      if (!['open', 'answered', 'closed'].includes(status)) {
        return res.status(400).json({ success: false, message: 'Status must be open, answered or closed' });
      }
      ticket.status = status;
    }
    await ticket.save();
    res.json({ success: true, data: ticket.toJSON() });
  } catch (err) {
    next(err);
  }
};

// ---------- TEAM ----------
export const listTeam = async (req, res, next) => {
  try {
    const scopeCheck = branchScopeMongoFilter(req.user, req.query.branch);
    if (scopeCheck.unauthorized) {
      return denyBranchAccess(res, req, req.query.branch, 'team members');
    }
    const memberFilter = scopeCheck.filter ? { branch: scopeCheck.filter } : {};
    const branchFilter = scopeCheck.scope.filterBranch;
    const [members, dbUsers, deals, touches] = await Promise.all([
      TeamMember.find(memberFilter).lean(),
      User.find({ active: true }).select('-password -authKey').lean(),
      Deal.find(memberFilter).lean(),
      Touchpoint.find(memberFilter).lean()
    ]);

    const merged = buildCleanList(members);
    for (const u of dbUsers) {
      const br = u.branch || '';
      if (!canUserAccessBranch(req.user, br)) continue;
      if (branchFilter && !matchesBranch(br, branchFilter)) continue;
      const email = String(u.email || '').toLowerCase().trim();
      const matched = merged.find((m) => (email && String(m.email || '').toLowerCase() === email) || m.id === String(u._id));
      if (matched) {
        if (u.username) matched.username = u.username;
        if (u.phone) matched.phone = u.phone;
        if (u.name) matched.name = u.name;
        if (u.branch) matched.branch = u.branch;
      } else {
        merged.push({
          id: String(u._id),
          username: u.username || '',
          name: u.name || u.username || 'User',
          role: `Team member (${u.accessLevel || u.role || 'Staff'})`,
          accessLevel: u.accessLevel || u.role || 'Staff',
          email: u.email || '',
          phone: u.phone || '',
          region: '',
          branch: br,
          quota: 0,
          tone: TONES[merged.length % TONES.length],
          status: 'online'
        });
      }
    }

    const curYrStart = `${todayStr().slice(0, 4)}-01-01`;
    const curMo = todayStr().slice(0, 7);

    const data = merged.map((u) => {
      const wonDeals = deals.filter((d) => d.owner === u.id && d.stage === 'won' && String(d.close || '') >= curYrStart);
      const won = wonDeals.reduce((sum, d) => sum + (Number(d.value) || 0), 0);
      const open = deals.filter((d) => d.owner === u.id && d.stage !== 'won' && d.stage !== 'lost');
      const pipe = open.reduce((sum, d) => sum + (Number(d.value) || 0), 0);
      const touchCount = touches.filter((t) => t.by === u.id && String(t.at || '').startsWith(curMo)).length;
      return {
        ...u,
        metrics: {
          won,
          pipe,
          openDeals: open.length,
          touches: touchCount,
          quotaPct: u.quota ? (won / u.quota) * 100 : -1
        }
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const inviteTeamMember = async (req, res, next) => {
  try {
    const { name, email, role = '', region = '', branch, quota = 0 } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Name is required' });
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'Valid work email is required' });
    }
    const requestedBranch = resolveScopedWriteBranch(req.user, branch);
    const branchRes = await validateBranchSelection(requestedBranch, { allowAll: false, defaultToPrimary: true });
    if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
    if (!canUserWriteBranch(req.user, branchRes.branch)) {
      return denyBranchAccess(res, req, branchRes.branch, 'team member');
    }

    const exists = await TeamMember.findOne({ email: cleanEmail });
    if (exists) {
      return res.status(409).json({ success: false, message: 'That email is already on the team' });
    }

    const count = await TeamMember.countDocuments();
    const roleLabel = String(role).includes('invited') ? String(role).trim() : `${String(role).trim()} · invited`;
    const member = await TeamMember.create({
      id: req.body.id ? String(req.body.id) : genId('u'),
      name: String(name).trim(),
      email: cleanEmail,
      role: roleLabel,
      accessLevel: roleLabel.toLowerCase().includes('coordinator') ? 'Manager' : 'Staff',
      region: String(region || ''),
      branch: branchRes.branch,
      quota: Number(quota) || 0,
      tone: TONES[count % TONES.length],
      status: 'off'
    });

    res.status(201).json({ success: true, data: member.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const updateTeamMember = async (req, res, next) => {
  try {
    let member = await TeamMember.findOne({ id: req.params.id });
    if (!member && mongoose.Types.ObjectId.isValid(String(req.params.id))) {
      const dbUser = await User.findById(req.params.id).lean();
      if (dbUser) {
        const cleanEmail = String(dbUser.email || '').trim().toLowerCase();
        member = cleanEmail ? await TeamMember.findOne({ email: cleanEmail }) : null;
        if (!member) {
          const count = await TeamMember.countDocuments();
          const roleName = dbUser.accessLevel || dbUser.role || 'Staff';
          member = new TeamMember({
            id: String(dbUser._id),
            name: dbUser.name || dbUser.username || 'User',
            email: cleanEmail || `${dbUser.username || String(dbUser._id)}@crm.local`,
            role: `Team member (${roleName})`,
            accessLevel: roleName,
            region: 'National',
            branch: dbUser.branch || 'All Branches',
            quota: 0,
            tone: TONES[count % TONES.length],
            status: 'online'
          });
        }
      }
    }
    if (!member) return res.status(404).json({ success: false, message: 'Team member not found' });
    if (!canUserAccessBranch(req.user, member.branch)) {
      return denyBranchAccess(res, req, member.branch, 'team member');
    }
    const { role, region, branch, quota, status } = req.body || {};
    if (branch !== undefined) {
      const branchRes = await validateBranchSelection(branch, { allowAll: false, required: true, defaultToPrimary: false });
      if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
      if (!canUserWriteBranch(req.user, branchRes.branch)) {
        return denyBranchAccess(res, req, branchRes.branch, 'team member');
      }
      member.branch = branchRes.branch;
    }
    if (role !== undefined) member.role = String(role);
    if (region !== undefined) member.region = String(region);
    if (quota !== undefined) {
      const qNum = Number(quota);
      if (!Number.isFinite(qNum) || qNum < 0) {
        return res.status(400).json({ success: false, message: 'Sales quota must be a non-negative number' });
      }
      member.quota = qNum;
    }
    if (['online', 'away', 'off'].includes(status)) member.status = status;
    await member.save();
    res.json({ success: true, data: member.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const deleteTeamMember = async (req, res, next) => {
  try {
    const member = await TeamMember.findOne({ id: req.params.id });
    if (!member) return res.status(404).json({ success: false, message: 'Team member not found' });
    if (!canUserAccessBranch(req.user, member.branch)) {
      return denyBranchAccess(res, req, member.branch, 'team member');
    }
    await TeamMember.deleteOne({ id: req.params.id });
    res.json({ success: true, data: member.toJSON() });
  } catch (err) {
    next(err);
  }
};

// ---------- NOTICES ----------
export const listNotices = async (req, res, next) => {
  try {
    const list = await Notice.find().sort({ createdAt: -1 });
    res.json({ success: true, data: list.map((n) => n.toJSON()) });
  } catch (err) {
    next(err);
  }
};

export const markNoticeRead = async (req, res, next) => {
  try {
    const notice = await Notice.findOneAndUpdate(
      { id: req.params.id },
      { $set: { read: true } },
      { new: true }
    );
    if (!notice) return res.status(404).json({ success: false, message: 'Notice not found' });
    res.json({ success: true, data: notice.toJSON() });
  } catch (err) {
    next(err);
  }
};

export const markAllNoticesRead = async (req, res, next) => {
  try {
    await Notice.updateMany({ read: false }, { $set: { read: true } });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};
