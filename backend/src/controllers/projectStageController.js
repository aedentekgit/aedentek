import ProjectStage from '../models/ProjectStage.js';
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

export const SEED_PROJECT_STAGES = [];

const collation = { locale: 'en', strength: 2 };
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const ensureSeeded = async () => {
  if (demoSeedEnabled() && (await ProjectStage.countDocuments()) === 0) await ProjectStage.insertMany(SEED_PROJECT_STAGES);
};

// GET /api/project-stages?status=Active&q=&branch=
export const listProjectStages = async (req, res, next) => {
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
    const data = await ProjectStage.find(query).sort({ sequence: 1, name: 1 });
    const everything = await ProjectStage.find(brCheck.filter ? { branch: brCheck.filter } : {}, 'status');
    const kpis = { total: everything.length, active: everything.filter((x) => x.status === 'Active').length, inactive: everything.filter((x) => x.status !== 'Active').length };
    res.json({ success: true, data, count: data.length, kpis });
  } catch (e) { next(e); }
};

export const getProjectStage = async (req, res, next) => {
  try {
    const doc = await ProjectStage.findById(req.params.id).catch(() => null);
    if (!doc) return res.status(404).json({ success: false, message: 'Project stage not found' });
    if (!canUserAccessBranch(req.user, doc.branch)) return denyBranchAccess(res, req, doc.branch, 'project stage');
    res.json({ success: true, data: doc });
  } catch (e) { next(e); }
};

const validate = (b, partial) => {
  if (!partial || 'name' in b) { if (!b.name || !String(b.name).trim()) return 'Stage name is required'; }
  if ('status' in b && !['Active', 'Inactive'].includes(b.status)) return 'Status must be Active or Inactive';
  if ('sequence' in b && b.sequence !== '' && (!Number.isFinite(Number(b.sequence)) || Number(b.sequence) < 0)) return 'Sequence must be 0 or more';
  return null;
};

export const createProjectStage = async (req, res, next) => {
  try {
    const b = req.body || {};
    const err = validate(b, false);
    if (err) return res.status(400).json({ success: false, message: err });
    const brRes = await validateBranchSelection(resolveScopedWriteBranch(req.user, b.branch), { allowAll: true, defaultToPrimary: false, fallbackAll: true });
    if (!brRes.ok) return res.status(400).json({ success: false, message: brRes.message });
    if (!canUserWriteBranch(req.user, brRes.branch)) return denyBranchAccess(res, req, brRes.branch, 'project stage');
    const name = String(b.name).trim();
    if (await ProjectStage.findOne({ name }).collation(collation)) return res.status(409).json({ success: false, message: `Stage '${name}' already exists` });
    let sequence = Number(b.sequence);
    if (!Number.isFinite(sequence) || b.sequence === '' || b.sequence === undefined) {
      const last = await ProjectStage.findOne().sort({ sequence: -1 });
      sequence = (last?.sequence || 0) + 1;
    }
    const doc = await ProjectStage.create({ name, description: b.description || '', branch: brRes.branch || 'All Branches', sequence, status: b.status || 'Active' });
    res.status(201).json({ success: true, message: 'Project stage created', data: doc });
  } catch (e) { next(e); }
};

export const updateProjectStage = async (req, res, next) => {
  try {
    const doc = await ProjectStage.findById(req.params.id).catch(() => null);
    if (!doc) return res.status(404).json({ success: false, message: 'Project stage not found' });
    if (!canUserAccessBranch(req.user, doc.branch)) return denyBranchAccess(res, req, doc.branch, 'project stage');
    const b = req.body || {};
    const prevName = doc.name;
    const err = validate(b, true);
    if (err) return res.status(400).json({ success: false, message: err });
    if ('branch' in b) {
      const brRes = await validateBranchSelection(resolveScopedWriteBranch(req.user, b.branch), { allowAll: true, defaultToPrimary: false, fallbackAll: true });
      if (!brRes.ok) return res.status(400).json({ success: false, message: brRes.message });
      if (!canUserWriteBranch(req.user, brRes.branch)) return denyBranchAccess(res, req, brRes.branch, 'project stage');
      doc.branch = brRes.branch || 'All Branches';
    }
    if ('name' in b) {
      const name = String(b.name).trim();
      if (await ProjectStage.findOne({ name, _id: { $ne: doc._id } }).collation(collation)) return res.status(409).json({ success: false, message: `Stage '${name}' already exists` });
      doc.name = name;
    }
    ['description', 'status'].forEach((k) => { if (k in b) doc[k] = b[k]; });
    if ('sequence' in b && b.sequence !== '') doc.sequence = Number(b.sequence);
    await doc.save();
    if (doc.name && doc.name !== prevName) {
      await Client.updateMany(
        { 'projects.stages.stageId': String(doc._id) },
        { $set: { 'projects.$[].stages.$[st].name': doc.name } },
        { arrayFilters: [{ 'st.stageId': String(doc._id) }] }
      );
    }
    res.json({ success: true, message: 'Project stage updated', data: doc });
  } catch (e) { next(e); }
};

export const deleteProjectStage = async (req, res, next) => {
  try {
    const existing = await ProjectStage.findById(req.params.id).catch(() => null);
    if (!existing) return res.status(404).json({ success: false, message: 'Project stage not found' });
    if (!canUserAccessBranch(req.user, existing.branch)) return denyBranchAccess(res, req, existing.branch, 'project stage');
    await ProjectStage.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: `Project stage '${existing.name}' deleted`, data: { _id: existing._id } });
  } catch (e) { next(e); }
};
