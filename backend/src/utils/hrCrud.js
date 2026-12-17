import {
  branchScopeMongoFilter,
  canUserAccessBranch,
  canUserWriteBranch,
  denyBranchAccess
} from './branchHelper.js';

/**
 * Shared CRUD factory for the HR master-configuration modules
 * (Leave Types, Shifts, Salary Structures, Salary Advances, Payroll Adjustments).
 *
 * The four modules that carry their own domain logic — Employees, Biometric
 * Attendance, Leave Requests and Payroll — implement their controllers by hand.
 */

/**
 * @param {object} cfg
 * @param {import('mongoose').Model} cfg.Model
 * @param {string} cfg.entity             Human-readable entity name, e.g. 'Leave type'.
 * @param {(req) => object} cfg.buildQuery  Turns the request into a Mongo filter.
 * @param {(docs) => object} [cfg.buildKpis] Optional KPI payload for the list response.
 * @param {(body, doc) => object} [cfg.beforeSave] Optional mutation applied before save.
 * @param {boolean|'shared'} [cfg.branchScoped] Enforces user branch scope when true or 'shared'.
 * @param {(doc) => Promise<string>} [cfg.resolveBranch] Optional async resolver when doc lacks direct .branch.
 */
export const buildCrud = ({ Model, entity, buildQuery, buildKpis, beforeSave, branchScoped = false, resolveBranch }) => {
  const docBranchOf = async (doc) => {
    if (!doc) return '';
    if (doc.branch !== undefined && doc.branch !== null && String(doc.branch).trim() !== '') return doc.branch;
    return resolveBranch ? await resolveBranch(doc) : '';
  };

  const list = async (req, res, next) => {
    try {
      const query = buildQuery ? await buildQuery(req) : {};
      let docs = await Model.find(query).sort({ createdAt: -1 });
      if (branchScoped) {
        const brCheck = branchScopeMongoFilter(req.user, req.query?.branch, {
          includeAllBranchesDocs: branchScoped === 'shared'
        });
        if (brCheck.unauthorized) {
          docs = [];
        } else {
          const filtered = [];
          for (const d of docs) {
            const br = await docBranchOf(d);
            if (branchScoped === 'shared' ? canUserAccessBranch(req.user, br) : (br ? canUserAccessBranch(req.user, br) : true)) {
              filtered.push(d);
            }
          }
          docs = filtered;
        }
      }
      const payload = { success: true, message: `${entity}s retrieved successfully`, data: docs };
      if (buildKpis) payload.kpis = buildKpis(docs);
      return res.status(200).json(payload);
    } catch (error) {
      return next(error);
    }
  };

  const getById = async (req, res, next) => {
    try {
      const doc = await Model.findById(req.params.id);
      if (!doc) {
        return res.status(404).json({ success: false, message: `${entity} not found` });
      }
      if (branchScoped) {
        const br = await docBranchOf(doc);
        if (!canUserAccessBranch(req.user, br)) {
          return denyBranchAccess(res, req, br, entity.toLowerCase());
        }
      }
      return res.status(200).json({ success: true, message: `${entity} retrieved successfully`, data: doc });
    } catch (error) {
      return next(error);
    }
  };

  const create = async (req, res, next) => {
    try {
      const payload = beforeSave ? await beforeSave(req.body, null, req) : req.body;
      if (branchScoped === true) {
        const br = await docBranchOf(payload);
        if (br && !canUserWriteBranch(req.user, br)) {
          return denyBranchAccess(res, req, br, entity.toLowerCase());
        }
      }
      const doc = await Model.create(payload);
      return res.status(201).json({ success: true, message: `${entity} created successfully`, data: doc });
    } catch (error) {
      return next(error);
    }
  };

  const update = async (req, res, next) => {
    try {
      const doc = await Model.findById(req.params.id);
      if (!doc) {
        return res.status(404).json({ success: false, message: `${entity} not found` });
      }
      if (branchScoped) {
        const existingBr = await docBranchOf(doc);
        if (existingBr && !canUserAccessBranch(req.user, existingBr)) {
          return denyBranchAccess(res, req, existingBr, entity.toLowerCase());
        }
      }
      const payload = beforeSave ? await beforeSave(req.body, doc, req) : req.body;
      if (branchScoped === true && payload?.branch !== undefined && !canUserWriteBranch(req.user, payload.branch)) {
        return denyBranchAccess(res, req, payload.branch, entity.toLowerCase());
      }
      Object.assign(doc, payload);
      await doc.save();
      return res.status(200).json({ success: true, message: `${entity} updated successfully`, data: doc });
    } catch (error) {
      return next(error);
    }
  };

  const remove = async (req, res, next) => {
    try {
      const doc = await Model.findById(req.params.id);
      if (!doc) {
        return res.status(404).json({ success: false, message: `${entity} not found` });
      }
      if (branchScoped) {
        const br = await docBranchOf(doc);
        if (br && !canUserAccessBranch(req.user, br)) {
          return denyBranchAccess(res, req, br, entity.toLowerCase());
        }
      }
      await Model.findByIdAndDelete(req.params.id);
      return res.status(200).json({
        success: true,
        message: `${entity} deleted successfully`,
        data: { id: req.params.id }
      });
    } catch (error) {
      return next(error);
    }
  };

  return { list, getById, create, update, remove };
};

/**
 * Case-insensitive contains matcher that escapes regex metacharacters.
 * Used by the HR list endpoints for the free-text search parameter.
 */
export const safeContains = (value) => new RegExp(String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
