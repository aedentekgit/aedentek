import ServiceType from '../models/ServiceType.js';
import Client from '../models/Client.js';
import { demoSeedEnabled } from '../utils/demoSeed.js';
import {
  validateBranchSelection,
  branchScopeMongoFilter,
  canUserAccessBranch,
  canUserWriteBranch,
  resolveScopedWriteBranch,
  denyBranchAccess
} from '../utils/branchHelper.js';

export const SEED_SERVICE_TYPES = [];

const ensureSeeded = async () => {
  if (demoSeedEnabled() && (await ServiceType.countDocuments()) === 0) await ServiceType.insertMany(SEED_SERVICE_TYPES);
};

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const collation = { locale: 'en', strength: 2 };

// GET /api/service-types?status=Active&q=&branch=
export const listServiceTypes = async (req, res, next) => {
  try {
    await ensureSeeded();
    const { status, q, branch } = req.query;
    const brCheck = branchScopeMongoFilter(req.user, branch, { includeAllBranchesDocs: true });
    if (brCheck.unauthorized) {
      return res.json({ success: true, data: [], count: 0, kpis: { total: 0, active: 0, inactive: 0 } });
    }
    const query = {};
    if (brCheck.filter) query.branch = brCheck.filter;
    if (status && status !== 'All') query.status = status;
    if (q && String(q).trim()) {
      const re = new RegExp(escapeRe(String(q).trim()), 'i');
      query.$or = [{ name: re }, { description: re }];
    }
    const data = await ServiceType.find(query).sort({ name: 1 });
    const kpiBr = branchScopeMongoFilter(req.user, branch, { includeAllBranchesDocs: true });
    const everything = await ServiceType.find(kpiBr.filter ? { branch: kpiBr.filter } : {}, 'status');
    const kpis = { total: everything.length, active: everything.filter((x) => x.status === 'Active').length, inactive: everything.filter((x) => x.status !== 'Active').length };
    res.json({ success: true, data, count: data.length, kpis });
  } catch (e) { next(e); }
};

export const getServiceType = async (req, res, next) => {
  try {
    const doc = await ServiceType.findById(req.params.id).catch(() => null);
    if (!doc) return res.status(404).json({ success: false, message: 'Service type not found' });
    if (!canUserAccessBranch(req.user, doc.branch)) return denyBranchAccess(res, req, doc.branch, 'service type');
    res.json({ success: true, data: doc });
  } catch (e) { next(e); }
};

export const createServiceType = async (req, res, next) => {
  try {
    const { name, description = '', status = 'Active', branch } = req.body || {};
    if (!name || !String(name).trim()) return res.status(400).json({ success: false, message: 'Service type name is required' });
    if (!['Active', 'Inactive'].includes(status)) return res.status(400).json({ success: false, message: 'Status must be Active or Inactive' });
    const brRes = await validateBranchSelection(resolveScopedWriteBranch(req.user, branch), { allowAll: true, defaultToPrimary: false, fallbackAll: true });
    if (!brRes.ok) return res.status(400).json({ success: false, message: brRes.message });
    if (!canUserWriteBranch(req.user, brRes.branch)) return denyBranchAccess(res, req, brRes.branch, 'service type');
    const dup = await ServiceType.findOne({ name: String(name).trim() }).collation(collation);
    if (dup) return res.status(409).json({ success: false, message: `Service type '${dup.name}' already exists` });
    const doc = await ServiceType.create({ name: String(name).trim(), description, status, branch: brRes.branch || 'All Branches' });
    res.status(201).json({ success: true, message: 'Service type created', data: doc });
  } catch (e) { next(e); }
};

export const updateServiceType = async (req, res, next) => {
  try {
    const doc = await ServiceType.findById(req.params.id).catch(() => null);
    if (!doc) return res.status(404).json({ success: false, message: 'Service type not found' });
    if (!canUserAccessBranch(req.user, doc.branch)) return denyBranchAccess(res, req, doc.branch, 'service type');
    const b = req.body || {};
    const prevName = doc.name;
    if ('branch' in b) {
      const brRes = await validateBranchSelection(resolveScopedWriteBranch(req.user, b.branch), { allowAll: true, defaultToPrimary: false, fallbackAll: true });
      if (!brRes.ok) return res.status(400).json({ success: false, message: brRes.message });
      if (!canUserWriteBranch(req.user, brRes.branch)) return denyBranchAccess(res, req, brRes.branch, 'service type');
      doc.branch = brRes.branch || 'All Branches';
    }
    if ('name' in b) {
      if (!String(b.name || '').trim()) return res.status(400).json({ success: false, message: 'Service type name is required' });
      const dup = await ServiceType.findOne({ name: String(b.name).trim(), _id: { $ne: doc._id } }).collation(collation);
      if (dup) return res.status(409).json({ success: false, message: `Service type '${dup.name}' already exists` });
      doc.name = String(b.name).trim();
    }
    if ('status' in b) {
      if (!['Active', 'Inactive'].includes(b.status)) return res.status(400).json({ success: false, message: 'Status must be Active or Inactive' });
      doc.status = b.status;
    }
    if ('description' in b) doc.description = b.description;
    doc.set('code', undefined, { strict: false });
    await doc.save();
    if (doc.name && doc.name !== prevName) {
      await Client.updateMany(
        { 'credentials.serviceTypeId': doc._id },
        { $set: { 'credentials.$[el].type': doc.name } },
        { arrayFilters: [{ 'el.serviceTypeId': doc._id }] }
      );
    }
    res.json({ success: true, message: 'Service type updated', data: doc });
  } catch (e) { next(e); }
};

export const deleteServiceType = async (req, res, next) => {
  try {
    const existing = await ServiceType.findById(req.params.id).catch(() => null);
    if (!existing) return res.status(404).json({ success: false, message: 'Service type not found' });
    if (!canUserAccessBranch(req.user, existing.branch)) return denyBranchAccess(res, req, existing.branch, 'service type');
    await Client.updateMany(
      { 'credentials.serviceTypeId': existing._id },
      { $set: { 'credentials.$[el].serviceTypeId': null } },
      { arrayFilters: [{ 'el.serviceTypeId': existing._id }] }
    );
    await ServiceType.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: `Service type '${existing.name}' deleted`, data: { _id: existing._id } });
  } catch (e) { next(e); }
};
