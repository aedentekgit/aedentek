import mongoose from 'mongoose';
import Branch from '../models/Branch.js';
import Role from '../models/Role.js';
import User from '../models/User.js';
import Staff from '../models/Staff.js';
import Client from '../models/Client.js';
import Invoice from '../models/Invoice.js';
import Propagation from '../models/Propagation.js';
import ServiceType from '../models/ServiceType.js';
import ProjectStage from '../models/ProjectStage.js';
import { GstTaxRate } from '../models/GstTaxRate.js';
import { SettingsProfile } from '../models/SettingsProfile.js';
import OfferLetterTemplate from '../models/OfferLetterTemplate.js';
import OfferLetter from '../models/OfferLetter.js';
import LeaveType from '../models/LeaveType.js';
import Shift from '../models/Shift.js';
import LeaveRequest from '../models/LeaveRequest.js';
import StaffAttendance from '../models/StaffAttendance.js';
import SalaryStructure from '../models/SalaryStructure.js';
import SalaryAdvance from '../models/SalaryAdvance.js';
import PayrollAdjustment from '../models/PayrollAdjustment.js';
import PayrollRun from '../models/PayrollRun.js';
import TeamChannel from '../models/TeamChannel.js';
import {
  Deal, Touchpoint, WorkspaceProject, InboxThread, CalendarTask,
  OutreachSequence, OutreachTemplate, Playbook, SupportTicket, TeamMember,
  WorkspacePerson, WorkspaceCompany
} from '../models/Workspace.js';
import AcctExpense from '../models/accounts/Expense.js';
import AcctExpenseCategory from '../models/accounts/ExpenseCategory.js';
import AcctAsset from '../models/accounts/Asset.js';
import AcctAssetCategory from '../models/accounts/AssetCategory.js';
import AcctEmi from '../models/accounts/Emi.js';
import AcctStockInward from '../models/accounts/StockInward.js';
import AcctBankAccount from '../models/accounts/BankAccount.js';
import AcctBankTransfer from '../models/accounts/BankTransfer.js';
import AcctCreditNote from '../models/accounts/CreditNote.js';
import AcctJournalEntry from '../models/accounts/JournalEntry.js';
import AcctJournalVoucher from '../models/accounts/JournalVoucher.js';
import AcctSalesInvoice from '../models/accounts/SalesInvoice.js';
import { splitBranchList } from './branchHelper.js';
import { projectIdPrefix, nextProjectId } from '../controllers/clientSubController.js';

const ALL_BR_RX = /^all(\s+branches)?$/i;

/**
 * Idempotent startup migration populating canonical ObjectId foreign references
 * (`branchIds`/`allBranches`, `roleId`, and `categoryId`) on legacy documents
 * while preserving display snapshot labels.
 */
export async function backfillIdReferences() {
  if (mongoose.connection.readyState !== 1) return;

  try {
    const branches = await Branch.find({}).select('_id name').lean();
    const brByLower = new Map(branches.map((b) => [String(b.name || '').trim().toLowerCase(), b]));

    const resolveBranchMeta = (raw) => {
      const tokens = splitBranchList(raw);
      if (!tokens.length) return { branchIds: [], allBranches: false };
      if (tokens.some((t) => ALL_BR_RX.test(t))) return { branchIds: [], allBranches: true };
      const ids = [];
      const seen = new Set();
      for (const t of tokens) {
        const doc = brByLower.get(t.toLowerCase());
        if (doc && !seen.has(String(doc._id))) {
          seen.add(String(doc._id));
          ids.push(doc._id);
        }
      }
      return { branchIds: ids, allBranches: false };
    };

    const singleBranchModels = [
      User, Staff, Client, Invoice, Propagation, ServiceType, ProjectStage,
      GstTaxRate, SettingsProfile, OfferLetterTemplate, OfferLetter, LeaveType,
      Shift, LeaveRequest, StaffAttendance, SalaryStructure, SalaryAdvance,
      PayrollAdjustment, PayrollRun, TeamChannel,
      Deal, Touchpoint, WorkspaceProject, InboxThread, CalendarTask,
      OutreachSequence, OutreachTemplate, Playbook, SupportTicket, TeamMember,
      WorkspacePerson, WorkspaceCompany,
      AcctExpense, AcctExpenseCategory, AcctAsset, AcctAssetCategory, AcctEmi,
      AcctStockInward, AcctBankAccount, AcctBankTransfer, AcctCreditNote,
      AcctJournalEntry, AcctJournalVoucher, AcctSalesInvoice
    ];

    const needBrQuery = {
      $and: [
        { branch: { $exists: true, $nin: ['', null] } },
        { $or: [{ branchIds: { $exists: false } }, { branchIds: { $size: 0 } }] },
        { allBranches: { $ne: true } }
      ]
    };

    for (const M of singleBranchModels) {
      const docs = await M.find(needBrQuery).select('_id branch').lean();
      for (const d of docs) {
        const meta = resolveBranchMeta(d.branch);
        if (meta.allBranches || meta.branchIds.length) {
          await M.updateOne({ _id: d._id }, { $set: meta });
        }
      }
    }

    const roles = await Role.find({}).select('_id name slug key branches branchIds allBranches').lean();
    for (const r of roles) {
      if (!r.allBranches && (!Array.isArray(r.branchIds) || !r.branchIds.length)) {
        const meta = resolveBranchMeta(r.branches);
        if (meta.allBranches || meta.branchIds.length) {
          await Role.updateOne({ _id: r._id }, { $set: meta });
        }
      }
    }

    const roleByKeyOrName = new Map();
    for (const r of roles) {
      if (r.name) roleByKeyOrName.set(String(r.name).trim().toLowerCase(), r._id);
      if (r.slug) roleByKeyOrName.set(String(r.slug).trim().toLowerCase(), r._id);
      if (r.key) roleByKeyOrName.set(String(r.key).trim().toLowerCase(), r._id);
    }

    const usersMissingRole = await User.find({ $or: [{ roleId: null }, { roleId: { $exists: false } }] })
      .select('_id role accessLevel')
      .lean();
    for (const u of usersMissingRole) {
      const key = String(u.accessLevel || u.role || 'staff').trim().toLowerCase();
      const rid = roleByKeyOrName.get(key) || roleByKeyOrName.get(key.replace(/[^a-z0-9]/g, ''));
      if (rid) await User.updateOne({ _id: u._id }, { $set: { roleId: rid } });
    }

    const staffMissingRole = await Staff.find({ $or: [{ roleId: null }, { roleId: { $exists: false } }] })
      .select('_id accessLevel role')
      .lean();
    for (const st of staffMissingRole) {
      const key = String(st.accessLevel || st.role || 'staff').trim().toLowerCase();
      const rid = roleByKeyOrName.get(key) || roleByKeyOrName.get(key.replace(/[^a-z0-9]/g, ''));
      if (rid) await Staff.updateOne({ _id: st._id }, { $set: { roleId: rid } });
    }

    const expCats = await AcctExpenseCategory.find({}).select('_id name').lean();
    const expCatMap = new Map(expCats.map((c) => [String(c.name || '').trim().toLowerCase(), c._id]));
    for (const M of [AcctExpense, AcctEmi, AcctStockInward]) {
      const docs = await M.find({ $or: [{ categoryId: null }, { categoryId: { $exists: false } }] })
        .select('_id category')
        .lean();
      for (const d of docs) {
        const cid = expCatMap.get(String(d.category || '').trim().toLowerCase());
        if (cid) await M.updateOne({ _id: d._id }, { $set: { categoryId: cid } });
      }
    }

    const assetCats = await AcctAssetCategory.find({}).select('_id name').lean();
    const assetCatMap = new Map(assetCats.map((c) => [String(c.name || '').trim().toLowerCase(), c._id]));
    const assetsMissingCat = await AcctAsset.find({ $or: [{ categoryId: null }, { categoryId: { $exists: false } }] })
      .select('_id category')
      .lean();
    for (const a of assetsMissingCat) {
      const cid = assetCatMap.get(String(a.category || '').trim().toLowerCase());
      if (cid) await AcctAsset.updateOne({ _id: a._id }, { $set: { categoryId: cid } });
    }

    // Backfill Client.credentials[].serviceTypeId and Client.projects[].leadEngineerId + Invoice.projectId
    const svcTypes = await ServiceType.find({}).select('_id name').lean();
    const svcByLower = new Map(svcTypes.map((s) => [String(s.name || '').trim().toLowerCase(), s._id]));
    const staffDocs = await Staff.find({}).select('_id name').lean();
    const staffByLower = new Map(staffDocs.map((s) => [String(s.name || '').trim().toLowerCase(), s._id]));

    const cleanProjHost = (raw) => String(raw || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    const domainSlug = (raw) => cleanProjHost(raw).replace(/^www\./i, '').split('/')[0].split('.')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
    const titleSlugs = (raw) => {
      const full = String(raw || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const trimmed = full.replace(/(ltd|limited|inc|pvt|llc)$/, '');
      return trimmed && trimmed !== full ? [full, trimmed] : [full];
    };

    const clientsToCheck = await Client.find({
      $or: [
        { 'credentials.0': { $exists: true } },
        { 'projects.0': { $exists: true } }
      ]
    }).select('_id clientId company name credentials projects websites invoices projectEstimations complaints').lean();

    const clientProjMap = new Map();
    for (const cl of clientsToCheck) {
      let credChanged = false;
      const nextCreds = (cl.credentials || []).map((c) => {
        if (!c.serviceTypeId && c.type) {
          const sid = svcByLower.get(String(c.type).trim().toLowerCase());
          if (sid) { credChanged = true; return { ...c, serviceTypeId: sid }; }
        }
        return c;
      });
      const webs = Array.isArray(cl.websites) ? cl.websites : [];
      const claimedWebIds = new Set((cl.projects || []).map((p) => p.websiteId).filter(Boolean));
      const prefix = projectIdPrefix(cl);
      const idRx = new RegExp(`^${prefix} - \\d{3,}$`);
      const idMap = new Map();
      const allocatedProjs = (cl.projects || []).filter((p) => idRx.test(String(p?.id || '')));
      let projChanged = false;
      const nextProjs = (cl.projects || []).map((p) => {
        let updated = p;
        if (!idRx.test(String(updated.id || ''))) {
          const oldId = updated.id;
          const newId = nextProjectId(cl, allocatedProjs);
          allocatedProjs.push({ id: newId });
          if (oldId) idMap.set(oldId, newId);
          projChanged = true;
          updated = { ...updated, id: newId };
        }
        if (!updated.leadEngineerId && updated.leadEngineer) {
          const lid = staffByLower.get(String(updated.leadEngineer).trim().toLowerCase());
          if (lid) { projChanged = true; updated = { ...updated, leadEngineerId: lid }; }
        }
        if (updated.websiteId && !updated.domain) {
          const w = webs.find((x) => x.id === updated.websiteId);
          if (w?.domain) {
            projChanged = true;
            updated = { ...updated, domain: cleanProjHost(w.domain) };
          }
        } else if (!updated.websiteId && !updated.domain && webs.length) {
          const slugs = titleSlugs(updated.title);
          const w = webs.find((x) => !claimedWebIds.has(x.id) && slugs.includes(domainSlug(x.domain)));
          if (w) {
            claimedWebIds.add(w.id);
            projChanged = true;
            updated = { ...updated, websiteId: w.id, domain: cleanProjHost(w.domain) };
          }
        }
        return updated;
      });

      const projMap = new Map();
      nextProjs.forEach((p) => {
        if (p?.title && p?.id) projMap.set(String(p.title).trim().toLowerCase(), p);
      });
      if (cl.clientId) clientProjMap.set(cl.clientId, projMap);

      const remapArr = (arr) => {
        let changed = false;
        const next = (arr || []).map((item) => {
          if (item?.projectId && idMap.has(item.projectId)) {
            changed = true;
            return { ...item, projectId: idMap.get(item.projectId) };
          }
          return item;
        });
        return { changed, next };
      };
      const invRemap = idMap.size ? remapArr(cl.invoices) : { changed: false };
      const estRemap = idMap.size ? remapArr(cl.projectEstimations) : { changed: false };
      const cmpRemap = idMap.size ? remapArr(cl.complaints) : { changed: false };

      if (credChanged || projChanged || invRemap.changed || estRemap.changed || cmpRemap.changed) {
        const $set = {};
        if (credChanged) $set.credentials = nextCreds;
        if (projChanged) $set.projects = nextProjs;
        if (invRemap.changed) $set.invoices = invRemap.next;
        if (estRemap.changed) $set.projectEstimations = estRemap.next;
        if (cmpRemap.changed) $set.complaints = cmpRemap.next;
        await Client.updateOne({ _id: cl._id }, { $set });
      }
      for (const [oldId, newId] of idMap.entries()) {
        await Invoice.updateMany({ clientId: cl.clientId, projectId: oldId }, { $set: { projectId: newId } });
      }
    }

    // Backfill Invoice.gstTaxRateId and Invoice.projectId
    const gstSlabs = await GstTaxRate.find({}).select('_id hsnCode gstRate status isDefault').lean();
    const invDocs = await Invoice.find({
      $or: [
        { gstTaxRateId: null },
        { gstTaxRateId: { $exists: false } },
        { projectId: { $in: ['', null] } },
        { projectId: { $exists: false } }
      ]
    }).select('_id clientId projectId projectName gstRate gstTaxRateId gstCategory gstType hsn').lean();
    for (const inv of invDocs) {
      const $set = {};
      const isNoGst = inv.gstCategory === 'Export LUT' || inv.gstType === 'Export LUT' || inv.gstType === 'Exempted';
      if (!isNoGst && !inv.gstTaxRateId && (Number(inv.gstRate) > 0 || inv.hsn)) {
        const exact = gstSlabs.find((s) => Number(s.gstRate) === Number(inv.gstRate) && inv.hsn && String(s.hsnCode || '').trim() === String(inv.hsn).trim());
        const byRate = exact || gstSlabs.find((s) => Number(s.gstRate) === Number(inv.gstRate) && s.isDefault) || gstSlabs.find((s) => Number(s.gstRate) === Number(inv.gstRate));
        if (byRate) $set.gstTaxRateId = byRate._id;
      }
      if (!inv.projectId && inv.clientId && inv.projectName) {
        const pm = clientProjMap.get(inv.clientId);
        const matchedPrj = pm?.get(String(inv.projectName).trim().toLowerCase());
        if (matchedPrj) $set.projectId = matchedPrj.id;
      }
      if (Object.keys($set).length) {
        await Invoice.updateOne({ _id: inv._id }, { $set });
      }
    }
  } catch (err) {
    console.warn('[ID Backfill] Warning:', err.message);
  }
}
