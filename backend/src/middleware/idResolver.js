import mongoose from 'mongoose';
import Branch from '../models/Branch.js';
import Role from '../models/Role.js';
import AcctExpenseCategory from '../models/accounts/ExpenseCategory.js';
import AcctAssetCategory from '../models/accounts/AssetCategory.js';

const HEX24_RX = /^[0-9a-fA-F]{24}$/;
const ALL_BR_RX = /^all(\s+branches)?$/i;

/**
 * Resolves ID-based inputs (`branchIds`, `branchId`, `roleId`, `categoryId`) on incoming
 * requests into synchronized display labels while preserving the canonical ObjectIds
 * for persistence in controllers and idSyncPlugin.
 */
export async function resolveIncomingIdReferences(req, _res, next) {
  try {
    if (mongoose.connection.readyState !== 1) return next();
    const urlPath = String(req.originalUrl || req.url || '').split('?')[0].toLowerCase();

    // 1. Resolve query-string ID filters (?branchId=, ?roleId=, ?categoryId=)
    if (req.query && typeof req.query === 'object') {
      const qBrIds = req.query.branchId || req.query.branchIds;
      if (qBrIds && !req.query.branch) {
        const rawList = Array.isArray(qBrIds) ? qBrIds : String(qBrIds).split(',').map((s) => s.trim()).filter(Boolean);
        if (rawList.some((x) => ALL_BR_RX.test(x) || /^all$/i.test(x))) {
          req.query.branch = 'All Branches';
        } else {
          const validIds = rawList.filter((x) => HEX24_RX.test(x));
          if (validIds.length) {
            const docs = await Branch.find({ _id: { $in: validIds } }).select('name').lean();
            req.query.branch = docs.length ? docs.map((d) => d.name).join(', ') : '__UNKNOWN_BRANCH_ID__';
          }
        }
      }

      if (req.query.roleId && !req.query.role && HEX24_RX.test(String(req.query.roleId).trim())) {
        const roleDoc = await Role.findById(String(req.query.roleId).trim()).select('name').lean();
        if (roleDoc) req.query.role = roleDoc.name;
      }

      if (req.query.categoryId && !req.query.category && HEX24_RX.test(String(req.query.categoryId).trim())) {
        const isAsset = urlPath.includes('/assets');
        const CatModel = isAsset ? AcctAssetCategory : AcctExpenseCategory;
        const catDoc = await CatModel.findById(String(req.query.categoryId).trim()).select('name').lean();
        if (catDoc) req.query.category = catDoc.name;
      }
    }

    // 2. Resolve write-body ID references (`branchIds`, `roleId`, `categoryId`)
    if (['POST', 'PUT', 'PATCH'].includes(req.method) && req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
      if (req.body.allBranches === true) {
        req.body.branch = 'All Branches';
        req.body.branches = ['All Branches'];
      } else if (req.body.branchIds !== undefined) {
        const idList = Array.isArray(req.body.branchIds)
          ? req.body.branchIds.map((x) => String(x || '').trim()).filter(Boolean)
          : String(req.body.branchIds || '').split(',').map((s) => s.trim()).filter(Boolean);
        if (idList.some((x) => ALL_BR_RX.test(x) || /^all$/i.test(x))) {
          req.body.allBranches = true;
          req.body.branch = 'All Branches';
          req.body.branches = ['All Branches'];
        } else if (idList.length) {
          const validIds = idList.filter((x) => HEX24_RX.test(x));
          const docs = validIds.length ? await Branch.find({ _id: { $in: validIds } }).select('_id name status').lean() : [];
          const byId = new Map(docs.map((d) => [String(d._id), d]));
          // Preserve unresolved/inactive IDs as tokens so validateBranchSelection rejects them with a 400 error
          const resolvedTokens = idList.map((tok) => (byId.get(tok) ? byId.get(tok).name : tok));
          if (urlPath.includes('/roles') || urlPath.includes('/hr/roles')) {
            req.body.branches = resolvedTokens;
          } else {
            req.body.branch = resolvedTokens.join(', ');
          }
        } else if (req.body.branch === undefined && !urlPath.includes('/roles')) {
          req.body.branch = '';
        }
      }

      if (req.body.roleId && HEX24_RX.test(String(req.body.roleId).trim())) {
        const roleDoc = await Role.findById(String(req.body.roleId).trim()).select('_id name').lean();
        if (roleDoc) {
          req.body.role = roleDoc.name;
          if (!req.body.accessLevel) req.body.accessLevel = roleDoc.name;
        }
      }

      if (req.body.categoryId && HEX24_RX.test(String(req.body.categoryId).trim())) {
        const isAsset = urlPath.includes('/assets');
        const CatModel = isAsset ? AcctAssetCategory : AcctExpenseCategory;
        const catDoc = await CatModel.findById(String(req.body.categoryId).trim()).select('_id name accountCode').lean();
        if (catDoc) {
          req.body.category = catDoc.name;
          if (!req.body.accountCode && catDoc.accountCode) req.body.accountCode = catDoc.accountCode;
        }
      }
    }
  } catch {
    // Non-fatal: pass through to route validation
  }
  return next();
}
