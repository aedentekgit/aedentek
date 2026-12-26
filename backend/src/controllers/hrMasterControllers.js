import LeaveType from '../models/LeaveType.js';
import Shift from '../models/Shift.js';
import SalaryStructure from '../models/SalaryStructure.js';
import SalaryAdvance from '../models/SalaryAdvance.js';
import PayrollAdjustment from '../models/PayrollAdjustment.js';
import Staff from '../models/Staff.js';
import { buildCrud, safeContains } from '../utils/hrCrud.js';
import { validateBranchSelection, branchMatchFilter } from '../utils/branchHelper.js';

const hrStrictDb = (req) => process.env.NODE_ENV !== 'test' || Boolean(req?.headers?.['x-strict-branch']);

const enforceHrBranch = async (body, existing, req, { allowAll = true, required = false, defaultToPrimary = !existing, fallbackAll = allowAll } = {}) => {
  if (existing && body?.branch === undefined) return body;
  const res = await validateBranchSelection(body?.branch, {
    allowAll,
    required,
    defaultToPrimary,
    fallbackAll,
    strictDb: hrStrictDb(req)
  });
  if (!res.ok) {
    throw Object.assign(new Error(res.message), { statusCode: 400 });
  }
  return { ...(body || {}), branch: res.branch };
};

// ---------------------------------------------------------------------------
// Leave Types
// ---------------------------------------------------------------------------
const leaveTypeCrud = buildCrud({
  Model: LeaveType,
  entity: 'Leave type',
  branchScoped: 'shared',
  beforeSave: (body, existing, req) =>
    enforceHrBranch(body, existing, req, { allowAll: true, required: Boolean(existing && body?.branch !== undefined), defaultToPrimary: !existing, fallbackAll: true }),
  buildQuery: (req) => {
    const query = {};
    if (req.query.status) query.status = req.query.status;
    if (req.query.branch && req.query.branch !== 'All Branches') {
      const bf = branchMatchFilter(req.query.branch);
      if (bf) query.branch = bf;
    }
    if (req.query.q) query.name = safeContains(req.query.q);
    return query;
  },
  buildKpis: (docs) => ({
    total: docs.length,
    paid: docs.filter((d) => d.paid).length,
    unpaid: docs.filter((d) => !d.paid).length
  })
});

export const getAllLeaveTypes = leaveTypeCrud.list;
export const getLeaveTypeById = leaveTypeCrud.getById;
export const createLeaveType = leaveTypeCrud.create;
export const updateLeaveType = leaveTypeCrud.update;
export const deleteLeaveType = leaveTypeCrud.remove;

// ---------------------------------------------------------------------------
// Shifts
// ---------------------------------------------------------------------------
const shiftCrud = buildCrud({
  Model: Shift,
  entity: 'Shift',
  branchScoped: 'shared',
  beforeSave: (body, existing, req) =>
    enforceHrBranch(body, existing, req, { allowAll: true, required: Boolean(existing && body?.branch !== undefined), defaultToPrimary: !existing, fallbackAll: true }),
  buildQuery: (req) => {
    const query = {};
    if (req.query.status) query.status = req.query.status;
    if (req.query.branch && req.query.branch !== 'All Branches') {
      const bf = branchMatchFilter(req.query.branch);
      if (bf) query.branch = bf;
    }
    if (req.query.q) query.name = safeContains(req.query.q);
    return query;
  },
  buildKpis: (docs) => ({
    total: docs.length,
    active: docs.filter((d) => d.status === 'Active').length,
    withAllowance: docs.filter((d) => Number(d.shiftAllowance) > 0).length
  })
});

export const getAllShifts = shiftCrud.list;
export const getShiftById = shiftCrud.getById;
export const createShift = shiftCrud.create;
export const updateShift = shiftCrud.update;
export const deleteShift = shiftCrud.remove;

// ---------------------------------------------------------------------------
// Salary Structures
// ---------------------------------------------------------------------------
const salaryStructureCrud = buildCrud({
  Model: SalaryStructure,
  entity: 'Salary structure',
  branchScoped: true,
  beforeSave: async (body, existing, req) => {
    if (!existing && !body.staffRef && !body.staffId) {
      throw Object.assign(new Error('Employee (staffRef or staffId) is required'), { statusCode: 400 });
    }
    const blankBranch = body?.branch === undefined || !String(body.branch ?? '').trim();
    if (blankBranch) {
      // No branch chosen: keep the record's branch; otherwise inherit the employee's branch,
      // falling back to the primary branch. (A blank branch used to be stored on create and then
      // rejected on every later save with "Branch is required.")
      const { branch: _omit, ...rest } = body || {};
      if (existing && existing.branch) return rest;
      let inherited;
      const ref = body?.staffRef || existing?.staffRef;
      if (ref) {
        try { inherited = (await Staff.findById(ref).select('branch').lean())?.branch || undefined; } catch { inherited = undefined; }
      }
      return enforceHrBranch({ ...rest, branch: inherited }, null, req, { allowAll: false, required: false, defaultToPrimary: true, fallbackAll: false });
    }
    return enforceHrBranch(body, existing, req, { allowAll: false, required: true, defaultToPrimary: false });
  },
  buildQuery: (req) => {
    const query = {};
    if (req.query.status) query.status = req.query.status;
    if (req.query.branch && req.query.branch !== 'All Branches') {
      const bf = branchMatchFilter(req.query.branch);
      if (bf) query.branch = bf;
    }
    if (req.query.staffRef) query.staffRef = req.query.staffRef;
    if (req.query.q) query.staffName = safeContains(req.query.q);
    return query;
  },
  buildKpis: (docs) => ({
    total: docs.length,
    active: docs.filter((d) => d.status === 'Active').length,
    totalGross: Math.round(docs.reduce((s, d) => s + (Number(d.gross) || 0), 0)),
    totalNet: Math.round(docs.reduce((s, d) => s + (Number(d.netSalary) || 0), 0))
  })
});

export const getAllSalaryStructures = salaryStructureCrud.list;
export const getSalaryStructureById = salaryStructureCrud.getById;
export const createSalaryStructure = salaryStructureCrud.create;
export const updateSalaryStructure = salaryStructureCrud.update;
export const deleteSalaryStructure = salaryStructureCrud.remove;

// ---------------------------------------------------------------------------
// Salary Advances
// ---------------------------------------------------------------------------
const salaryAdvanceCrud = buildCrud({
  Model: SalaryAdvance,
  entity: 'Salary advance',
  branchScoped: true,
  resolveBranch: async (doc) => {
    if (!doc?.staffRef) return '';
    try { return (await Staff.findById(doc.staffRef).select('branch').lean())?.branch || ''; } catch { return ''; }
  },
  buildQuery: async (req) => {
    const query = {};
    if (req.query.status) query.status = req.query.status;
    if (req.query.staffRef) query.staffRef = req.query.staffRef;
    else if (req.query.branch && req.query.branch !== 'All Branches') {
      const bf = branchMatchFilter(req.query.branch);
      const staffIds = bf ? await Staff.find({ branch: bf }).distinct('_id') : [];
      query.staffRef = { $in: staffIds };
    }
    if (req.query.q) query.staffName = safeContains(req.query.q);
    return query;
  },
  buildKpis: (docs) => ({
    active: docs.filter((d) => d.status === 'Active').length,
    outstanding: Math.round(docs.reduce((s, d) => s + (Number(d.balance) || 0), 0)),
    disbursed: Math.round(docs.reduce((s, d) => s + (Number(d.amount) || 0), 0))
  })
});

export const getAllSalaryAdvances = salaryAdvanceCrud.list;
export const getSalaryAdvanceById = salaryAdvanceCrud.getById;
export const createSalaryAdvance = salaryAdvanceCrud.create;
export const updateSalaryAdvance = salaryAdvanceCrud.update;
export const deleteSalaryAdvance = salaryAdvanceCrud.remove;

// ---------------------------------------------------------------------------
// Payroll Adjustments
// ---------------------------------------------------------------------------
const payrollAdjustmentCrud = buildCrud({
  Model: PayrollAdjustment,
  entity: 'Payroll adjustment',
  branchScoped: true,
  resolveBranch: async (doc) => {
    if (!doc?.staffRef) return '';
    try { return (await Staff.findById(doc.staffRef).select('branch').lean())?.branch || ''; } catch { return ''; }
  },
  buildQuery: async (req) => {
    const query = {};
    if (req.query.period) query.period = req.query.period;
    if (req.query.type) query.type = req.query.type;
    if (req.query.staffRef) query.staffRef = req.query.staffRef;
    else if (req.query.branch && req.query.branch !== 'All Branches') {
      const bf = branchMatchFilter(req.query.branch);
      const staffIds = bf ? await Staff.find({ branch: bf }).distinct('_id') : [];
      query.staffRef = { $in: staffIds };
    }
    if (req.query.q) query.staffName = safeContains(req.query.q);
    return query;
  },
  buildKpis: (docs) => ({
    total: docs.length,
    credits: Math.round(docs.filter((d) => d.type === 'credit').reduce((s, d) => s + (Number(d.amount) || 0), 0)),
    deductions: Math.round(docs.filter((d) => d.type === 'deduction').reduce((s, d) => s + (Number(d.amount) || 0), 0))
  })
});

export const getAllPayrollAdjustments = payrollAdjustmentCrud.list;
export const getPayrollAdjustmentById = payrollAdjustmentCrud.getById;
export const createPayrollAdjustment = payrollAdjustmentCrud.create;
export const updatePayrollAdjustment = payrollAdjustmentCrud.update;
export const deletePayrollAdjustment = payrollAdjustmentCrud.remove;
