import Branch from '../models/Branch.js';
import Staff from '../models/Staff.js';
import LeaveType from '../models/LeaveType.js';
import Client from '../models/Client.js';
import Invoice from '../models/Invoice.js';
import Propagation from '../models/Propagation.js';
import PayrollRun from '../models/PayrollRun.js';
import {
  Deal, Touchpoint, WorkspaceProject, InboxThread, CalendarTask,
  OutreachSequence, OutreachTemplate, SupportTicket, TeamMember,
  WorkspacePerson, WorkspaceCompany
} from '../models/Workspace.js';
import SalesInvoice from '../models/accounts/SalesInvoice.js';
import Expense from '../models/accounts/Expense.js';
import Emi from '../models/accounts/Emi.js';
import Asset from '../models/accounts/Asset.js';
import CreditNote from '../models/accounts/CreditNote.js';
import JournalEntry from '../models/accounts/JournalEntry.js';
import JournalVoucher from '../models/accounts/JournalVoucher.js';
import BankAccount from '../models/accounts/BankAccount.js';
import BankTransfer from '../models/accounts/BankTransfer.js';
import Role from '../models/Role.js';
import TeamChannel from '../models/TeamChannel.js';
import { safeContains } from '../utils/hrCrud.js';
import { omitFields } from '../middleware/sanitize.js';
import { userAllowedBranches, splitBranchList, branchMatchFilter } from '../utils/branchHelper.js';
import { getCached } from '../utils/responseCache.js';
import {
  IP_RESTRICTION_MODES,
  normalizeAndValidateAllowedIps,
  extractClientIp,
  detectBranchesForIp
} from '../utils/ipHelper.js';

const applyBranchIpPolicy = (body = {}, existingDoc = null) => {
  const mode = body.ipRestrictionMode !== undefined
    ? (String(body.ipRestrictionMode ?? '').trim() || 'disabled')
    : (existingDoc?.ipRestrictionMode || 'disabled');

  if (!IP_RESTRICTION_MODES.includes(mode)) {
    return {
      ok: false,
      message: `Invalid ipRestrictionMode "${mode}". Must be one of: ${IP_RESTRICTION_MODES.join(', ')}.`
    };
  }

  let allowedIps = Array.isArray(existingDoc?.allowedIps) ? existingDoc.allowedIps : [];
  if (body.allowedIps !== undefined) {
    const validated = normalizeAndValidateAllowedIps(body.allowedIps);
    if (!validated.ok) return validated;
    allowedIps = validated.allowedIps;
  }

  if (mode !== 'disabled' && allowedIps.length === 0) {
    return {
      ok: false,
      message: 'Add at least one valid office public IP or CIDR before enabling office IP restriction.'
    };
  }

  return { ok: true, ipRestrictionMode: mode, allowedIps };
};

const normalizeBranchHexColor = (raw, fieldLabel, existingVal = '') => {
  if (raw === undefined) return { ok: true, value: existingVal || '' };
  const trimmed = String(raw ?? '').trim().toLowerCase();
  if (!trimmed) return { ok: true, value: '' };
  const val = /^[0-9a-f]{6}$/.test(trimmed) ? `#${trimmed}` : trimmed;
  if (!/^#[0-9a-f]{6}$/.test(val)) {
    return { ok: false, message: `${fieldLabel} must be a valid 6-digit hex color (e.g. #7627c4).` };
  }
  return { ok: true, value: val };
};

const BRANCH_THEME_MODES = ['Day', 'Night', 'Auto', ''];
const BRANCH_THEME_TYPES = ['Lite', 'Dark', ''];
const BRANCH_HEADER_FONTS = ['Outfit', 'Plus Jakarta Sans', 'Inter', 'Cabinet Grotesk', ''];
const BRANCH_PARAGRAPH_FONTS = ['Inter', 'Plus Jakarta Sans', 'Roboto', ''];

const applyBranchThemePolicy = (body = {}, existingDoc = null) => {
  const primSource = body.themeColor !== undefined ? body.themeColor : body.primaryColor;
  const prim = normalizeBranchHexColor(primSource, 'Primary Theme Color', existingDoc?.themeColor || '');
  if (!prim.ok) return prim;

  const sec = normalizeBranchHexColor(body.secondaryColor, 'Secondary Theme Color', existingDoc?.secondaryColor || '');
  if (!sec.ok) return sec;

  const modeSource = body.themeMode !== undefined ? body.themeMode : body.mode;
  const themeMode = modeSource !== undefined ? String(modeSource ?? '').trim() : (existingDoc?.themeMode || '');
  if (!BRANCH_THEME_MODES.includes(themeMode)) {
    return { ok: false, message: `Invalid Theme Mode "${themeMode}". Must be Day, Night, or Auto.` };
  }

  const typeSource = body.themeType !== undefined ? body.themeType : body.type;
  const themeType = typeSource !== undefined ? String(typeSource ?? '').trim() : (existingDoc?.themeType || '');
  if (!BRANCH_THEME_TYPES.includes(themeType)) {
    return { ok: false, message: `Invalid Theme Type "${themeType}". Must be Lite or Dark.` };
  }

  const headerFont = body.headerFont !== undefined ? String(body.headerFont ?? '').trim() : (existingDoc?.headerFont || '');
  if (!BRANCH_HEADER_FONTS.includes(headerFont)) {
    return { ok: false, message: `Invalid Header Font "${headerFont}".` };
  }

  const paragraphFont = body.paragraphFont !== undefined ? String(body.paragraphFont ?? '').trim() : (existingDoc?.paragraphFont || '');
  if (!BRANCH_PARAGRAPH_FONTS.includes(paragraphFont)) {
    return { ok: false, message: `Invalid Paragraph Font "${paragraphFont}".` };
  }

  const showThemeToggle = body.showThemeToggle !== undefined
    ? Boolean(body.showThemeToggle === true || body.showThemeToggle === 'true')
    : Boolean(existingDoc?.showThemeToggle);

  return {
    ok: true,
    themeColor: prim.value,
    secondaryColor: sec.value,
    themeMode,
    themeType,
    headerFont,
    paragraphFont,
    showThemeToggle
  };
};

const ENTITY = 'Branch';
const isDuplicate = (error) => error && error.code === 11000;
const duplicate = (res) =>
  res.status(409).json({ success: false, message: 'A branch with this name already exists' });

const kpis = (docs) => ({
  total: docs.length,
  active: docs.filter((d) => d.status === 'Active').length,
  inactive: docs.filter((d) => d.status !== 'Active').length
});

// GET /api/hr/branches?status=&q=
export const getAllBranches = async (req, res, next) => {
  try {
    const query = {};
    if (req.query.status) query.status = req.query.status;
    if (req.query.q) {
      const rx = safeContains(req.query.q);
      query.$or = [{ name: rx }, { city: rx }, { address: rx }, { manager: rx }];
    }
    const docs = await Branch.find(query).sort({ name: 1 });
    const all = req.query.status || req.query.q ? await Branch.find() : docs;
    // Staff head-count per branch (resolves canonical branchIds first, falls back to legacy branch names).
    const staffDocs = await Staff.find().select('branch branchIds').lean();
    const byId = new Map();
    const byName = new Map();
    for (const s of staffDocs) {
      if (Array.isArray(s.branchIds) && s.branchIds.length) {
        for (const bid of s.branchIds) {
          const k = String(bid || '').trim();
          if (k) byId.set(k, (byId.get(k) || 0) + 1);
        }
      } else {
        for (const b of splitBranchList(s.branch)) {
          const key = b.toLowerCase();
          byName.set(key, (byName.get(key) || 0) + 1);
        }
      }
    }
    const data = docs.map((d) => ({
      ...d.toObject(),
      staffCount: byId.has(String(d._id))
        ? byId.get(String(d._id))
        : (byName.get(String(d.name || '').toLowerCase()) || 0)
    }));
    const defaultDoc = all.find((d) => d.isDefault && d.status === 'Active') || all.find((d) => d.isDefault) || all[0];
    const defaultBranch = defaultDoc ? defaultDoc.name : '';
    // Overall unique staff head-count across the company.
    const employees = staffDocs.length;
    return res.status(200).json({ success: true, message: 'Branches retrieved successfully', data, kpis: { ...kpis(all), employees }, defaultBranch });
  } catch (error) {
    return next(error);
  }
};

// GET /api/hr/branches/options — active branch names for dropdowns (scoped to logged-in user's branch restriction)
export const getBranchOptions = async (req, res, next) => {
  try {
    const allowed = userAllowedBranches(req.user);
    const cacheKey = `branches:options:${allowed ? allowed.join('|') : '*'}::${req.user?.branch || ''}`;
    const payload = await getCached(cacheKey, 15000, async () => {
      const docs = await Branch.find({ status: 'Active' }).sort({ name: 1 }).lean();
      const allowedLower = allowed ? new Set(allowed.map((b) => String(b || '').trim().toLowerCase())) : null;
      const filteredDocs = allowedLower
        ? docs.filter((d) => allowedLower.has(String(d.name || '').trim().toLowerCase()))
        : docs;
      const visibleNames = filteredDocs.length
        ? filteredDocs.map((d) => d.name)
        : (allowed ? allowed.filter(Boolean) : []);
      const userTokens = splitBranchList(req.user?.branch);
      const matchedUserBranch = userTokens.length
        ? visibleNames.find((n) => userTokens.some((t) => n.toLowerCase() === t.toLowerCase())) || ''
        : '';
      const defaultDoc = filteredDocs.find((d) => d.isDefault) || null;
      const firstOrFallback = filteredDocs[0] ? filteredDocs[0].name : (visibleNames[0] || '');
      const defaultBranch = allowed
        ? (matchedUserBranch || (defaultDoc ? defaultDoc.name : firstOrFallback))
        : (defaultDoc ? defaultDoc.name : (matchedUserBranch || firstOrFallback));
      const branchItems = filteredDocs.map((d) => ({
        _id: String(d._id),
        id: String(d._id),
        name: d.name,
        code: String(d.code || '').trim(),
        logo: String(d.logo || '').trim(),
        themeColor: String(d.themeColor || '').trim(),
        secondaryColor: String(d.secondaryColor || '').trim(),
        themeMode: String(d.themeMode || '').trim(),
        themeType: String(d.themeType || '').trim(),
        headerFont: String(d.headerFont || '').trim(),
        paragraphFont: String(d.paragraphFont || '').trim(),
        showThemeToggle: Boolean(d.showThemeToggle),
        isDefault: Boolean(d.isDefault)
      }));
      const defaultBranchDoc = filteredDocs.find((d) => d.isDefault) || filteredDocs[0] || null;
      const defaultBranchId = defaultBranchDoc ? String(defaultBranchDoc._id) : '';
      const allowedBranchIds = filteredDocs.map((d) => String(d._id));
      const userBranchIds = Array.isArray(req.user?.branchIds) && req.user.branchIds.length
        ? req.user.branchIds.map((id) => String(id))
        : splitBranchList(req.user?.branch)
            .map((n) => docs.find((d) => String(d.name || '').trim().toLowerCase() === n.toLowerCase()))
            .filter(Boolean)
            .map((d) => String(d._id));

      return {
        success: true,
        message: 'Branch options retrieved successfully',
        data: visibleNames,
        branchItems,
        defaultBranch,
        defaultBranchId,
        allowAll: !allowed,
        locked: Boolean(allowed && visibleNames.length <= 1),
        userBranch: String(req.user?.branch || '').trim() || matchedUserBranch,
        userBranchIds,
        allowedBranchIds: allowed ? allowedBranchIds : []
      };
    });

    return res.status(200).json(payload);
  } catch (error) {
    return next(error);
  }
};

export const getBranchById = async (req, res, next) => {
  try {
    const doc = await Branch.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: `${ENTITY} not found` });
    return res.status(200).json({ success: true, message: `${ENTITY} retrieved successfully`, data: doc });
  } catch (error) {
    return next(error);
  }
};

// GET /api/hr/branches/my-ip — detects current client public IP & matching active branches
export const getMyBranchIp = async (req, res, next) => {
  try {
    const clientIp = extractClientIp(req);
    const branches = await Branch.find({ status: 'Active' })
      .select('name allowedIps ipRestrictionMode')
      .lean();
    const matched = detectBranchesForIp(clientIp, branches).map((b) => ({
      _id: String(b._id),
      name: b.name,
      ipRestrictionMode: b.ipRestrictionMode || 'disabled'
    }));
    return res.status(200).json({
      success: true,
      data: {
        ip: clientIp,
        matchedBranches: matched
      }
    });
  } catch (error) {
    return next(error);
  }
};

export const createBranch = async (req, res, next) => {
  try {
    const payload = omitFields(req.body);
    const ipCheck = applyBranchIpPolicy(payload);
    if (!ipCheck.ok) {
      return res.status(400).json({ success: false, message: ipCheck.message });
    }
    payload.ipRestrictionMode = ipCheck.ipRestrictionMode;
    payload.allowedIps = ipCheck.allowedIps;
    const themeCheck = applyBranchThemePolicy(payload);
    if (!themeCheck.ok) {
      return res.status(400).json({ success: false, message: themeCheck.message });
    }
    payload.themeColor = themeCheck.themeColor;
    payload.secondaryColor = themeCheck.secondaryColor;
    payload.themeMode = themeCheck.themeMode;
    payload.themeType = themeCheck.themeType;
    payload.headerFont = themeCheck.headerFont;
    payload.paragraphFont = themeCheck.paragraphFont;
    payload.showThemeToggle = themeCheck.showThemeToggle;

    const wantsDefault = payload.isDefault === true || payload.isDefault === 'true';
    if (wantsDefault) {
      await Branch.updateMany({}, { isDefault: false });
      payload.isDefault = true;
    } else {
      const count = await Branch.countDocuments();
      payload.isDefault = count === 0;
    }
    const doc = await Branch.create(payload);
    return res.status(201).json({ success: true, message: `${ENTITY} created successfully`, data: doc });
  } catch (error) {
    return isDuplicate(error) ? duplicate(res) : next(error);
  }
};

export const updateBranch = async (req, res, next) => {
  try {
    const doc = await Branch.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: `${ENTITY} not found` });
    const oldName = doc.name;
    const cleanBody = omitFields(req.body);
    const ipCheck = applyBranchIpPolicy(cleanBody, doc);
    if (!ipCheck.ok) {
      return res.status(400).json({ success: false, message: ipCheck.message });
    }
    cleanBody.ipRestrictionMode = ipCheck.ipRestrictionMode;
    cleanBody.allowedIps = ipCheck.allowedIps;
    const themeCheck = applyBranchThemePolicy(cleanBody, doc);
    if (!themeCheck.ok) {
      return res.status(400).json({ success: false, message: themeCheck.message });
    }
    cleanBody.themeColor = themeCheck.themeColor;
    cleanBody.secondaryColor = themeCheck.secondaryColor;
    cleanBody.themeMode = themeCheck.themeMode;
    cleanBody.themeType = themeCheck.themeType;
    cleanBody.headerFont = themeCheck.headerFont;
    cleanBody.paragraphFont = themeCheck.paragraphFont;
    cleanBody.showThemeToggle = themeCheck.showThemeToggle;

    if (cleanBody.isDefault === true || cleanBody.isDefault === 'true') {
      await Branch.updateMany({ _id: { $ne: doc._id } }, { isDefault: false });
      cleanBody.isDefault = true;
    } else if (cleanBody.isDefault === false || cleanBody.isDefault === 'false') {
      cleanBody.isDefault = false;
    }
    Object.assign(doc, cleanBody);
    await doc.save();
    if (doc.name !== oldName) {
      // Branch names are stored as strings (single or comma-separated) on dependants — cascade cleanly.
      const cascadeModels = [
        Staff, LeaveType, Client, Invoice, Propagation, PayrollRun,
        Deal, Touchpoint, WorkspaceProject, InboxThread, CalendarTask,
        OutreachSequence, OutreachTemplate, SupportTicket, TeamMember,
        WorkspacePerson, WorkspaceCompany, SalesInvoice, Expense, Emi,
        Asset, CreditNote, JournalEntry, JournalVoucher, BankAccount, BankTransfer,
        TeamChannel
      ];
      const bfOld = branchMatchFilter(oldName);
      const replaceToken = (str) => splitBranchList(str).map((b) => (b.toLowerCase() === oldName.toLowerCase() ? doc.name : b)).join(', ');
      await Promise.all([
        ...cascadeModels.map(async (M) => {
          const cond = bfOld ? { $or: [{ branchIds: doc._id }, { branch: bfOld }] } : { branchIds: doc._id };
          const docsToUpdate = await M.find(cond).select('_id branch branchIds').lean();
          for (const d of docsToUpdate) {
            const nextBranchStr = d.branch ? replaceToken(d.branch) : doc.name;
            await M.updateOne(
              { _id: d._id },
              { $set: { branch: nextBranchStr }, $addToSet: { branchIds: doc._id } }
            );
          }
        }),
        Role.updateMany(
          { $or: [{ branchIds: doc._id }, { branches: oldName }] },
          { $set: { 'branches.$[el]': doc.name } },
          { arrayFilters: [{ el: oldName }] }
        )
      ]);
    }
    return res.status(200).json({ success: true, message: `${ENTITY} updated successfully`, data: doc });
  } catch (error) {
    return isDuplicate(error) ? duplicate(res) : next(error);
  }
};

export const setDefaultBranch = async (req, res, next) => {
  try {
    const doc = await Branch.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: `${ENTITY} not found` });
    await Branch.updateMany({ _id: { $ne: doc._id } }, { $set: { isDefault: false } });
    const updated = await Branch.findByIdAndUpdate(
      doc._id,
      { $set: { isDefault: true, status: 'Active' } },
      { new: true }
    );
    return res.status(200).json({
      success: true,
      message: `${updated.name} set as default branch`,
      data: updated
    });
  } catch (error) {
    return next(error);
  }
};

export const deleteBranch = async (req, res, next) => {
  try {
    const doc = await Branch.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: `${ENTITY} not found` });
    const inUseFilter = branchMatchFilter(doc.name);
    const inUseQuery = inUseFilter
      ? { $or: [{ branchIds: doc._id }, { branch: inUseFilter }] }
      : { $or: [{ branchIds: doc._id }, { branch: doc.name }] };
    const inUse = await Staff.countDocuments(inUseQuery);
    if (inUse > 0) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete ${doc.name}: ${inUse} employee(s) are assigned to it. Reassign them or mark the branch Inactive.`
      });
    }
    await doc.deleteOne();
    return res.status(200).json({
      success: true,
      message: `${ENTITY} deleted successfully`,
      data: { id: req.params.id }
    });
  } catch (error) {
    return next(error);
  }
};
