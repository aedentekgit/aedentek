import mongoose from 'mongoose';
import Staff from '../models/Staff.js';
import Client from '../models/Client.js';
import SalaryStructure from '../models/SalaryStructure.js';
import SalaryIncrement from '../models/SalaryIncrement.js';
import PayrollAdjustment from '../models/PayrollAdjustment.js';
import AcctExpense from '../models/accounts/Expense.js';
import AcctSalesInvoice from '../models/accounts/SalesInvoice.js';
import User, { generateAuthKey } from '../models/User.js';
import SalaryAdvance from '../models/SalaryAdvance.js';
import PayrollRun from '../models/PayrollRun.js';
import { hashBcrypt } from '../utils/password.js';
import { safeContains } from '../utils/hrCrud.js';
import { hasFullAccessGrant, normalizeRole, pageAccess, resolveRolePolicy, isSuperAdminUser, ROLES } from '../middleware/rbac.js';
import { emitLiveChange } from '../utils/liveEvents.js';
import { recordAudit, todayInTz } from '../utils/auditLogger.js';
import {
  validateBranchSelection,
  branchScopeMongoFilter,
  canUserAccessBranch,
  canUserWriteBranch,
  denyBranchAccess,
  splitBranchList
} from '../utils/branchHelper.js';
import Role from '../models/Role.js';
import { roleAssignDenial, roleBranchesDenial, roleSupportsBranch } from './roleController.js';

const escapeRegex = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function findRoleDoc(roleName, roleId = null) {
  if (roleId && mongoose.Types.ObjectId.isValid(String(roleId))) {
    const byId = await Role.findById(roleId).lean();
    if (byId) return byId;
  }
  const clean = String(roleName || '').trim();
  if (!clean) return null;
  if (mongoose.Types.ObjectId.isValid(clean)) {
    const byId = await Role.findById(clean).lean();
    if (byId) return byId;
  }
  const rx = new RegExp(`^${escapeRegex(clean)}$`, 'i');
  return Role.findOne({ $or: [{ name: rx }, { slug: clean.toLowerCase() }, { key: clean.toLowerCase() }] }).lean();
}

/** Branch code prefix used in staff codes, e.g. "Bandra" -> "BA". */
const branchPrefix = (branch) =>
  String(branch || 'GG').replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() || 'GG';

/**
 * Resolve the next free staff code for a branch, e.g. "BA-S-0001".
 */
const nextStaffCode = async (branch) => {
  const prefix = `${branchPrefix(branch)}-S-`;
  const existing = await Staff.find({ staffCode: new RegExp(`^${prefix}\\d+$`) })
    .sort({ staffCode: -1 })
    .limit(1);
  const last = existing[0]?.staffCode || `${prefix}0000`;
  const seq = Number(last.slice(prefix.length)) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
};

/**
 * Resolve the next global employee code, e.g. "GG001".
 */
const nextEmployeeCode = async () => {
  const existing = await Staff.find({ employeeCode: new RegExp('^GG\\d+$') })
    .sort({ employeeCode: -1 })
    .limit(1);
  const last = existing[0]?.employeeCode || 'GG000';
  const seq = Number(last.slice(2)) + 1;
  return `GG${String(seq).padStart(3, '0')}`;
};

/**
 * Upsert the salary structure that mirrors an employee's compensation.
 * Business rule 1.1 — creating or updating an employee with non-zero salary
 * components keeps an active SalaryStructure in sync.
 */
const syncSalaryStructure = async (staff) => {
  const components = {
    basic: staff.basic || 0,
    hra: staff.hra || 0,
    transportAllowance: staff.transportAllowance || 0,
    telephoneAllowance: staff.telephoneAllowance || 0,
    foodAllowance: staff.foodAllowance || 0,
    specialAllowance: staff.specialAllowance || 0,
    otherEarnings: staff.otherEarnings || 0
  };
  const hasComponents = Object.values(components).some((v) => Number(v) > 0);
  if (!hasComponents) return null;

  const existing = await SalaryStructure.findOne({ staffRef: staff._id, status: 'Active' });
  const payload = {
    ...components,
    staffRef: staff._id,
    staffId: staff.staffCode,
    staffName: staff.name,
    branch: staff.branch,
    effectiveFrom: staff.joiningDate,
    otherDeductions: staff.otherDeductions || 0,
    status: 'Active'
  };

  if (existing) {
    Object.assign(existing, payload);
    await existing.save();
    return existing;
  }
  return SalaryStructure.create(payload);
};

/**
 * Create, update, or deactivate the portal login account for an employee.
 * Business rule 1.2 — passwords are bcrypt hashed, role & accessLevel are mapped,
 * staffRef & email are stored, and disabling login or rotating passwords revokes old auth keys.
 */
const syncUserAccount = async (staff, rawPassword = null) => {
  const username = String(staff.username || '').trim().toLowerCase();
  const email = String(staff.email || '').trim().toLowerCase();
  const normalizedRole = normalizeRole(staff.accessLevel || 'Staff');
  const shouldBeActive = Boolean(
    staff.createLogin && username && staff.status !== 'Inactive' && staff.status !== 'Terminated'
  );

  let existing = await User.findOne({ staffRef: staff._id });
  if (!existing && username) {
    existing = await User.findOne({ username: new RegExp(`^${escapeRegex(username)}$`, 'i') });
  }

  if (!shouldBeActive) {
    if (existing) {
      existing.active = false;
      existing.authKey = generateAuthKey(); // immediately revoke existing auth keys
      await existing.save();
    }
    return existing || null;
  }

  const roleDoc = await findRoleDoc(normalizedRole, staff.roleId || null);
  const payload = {
    username,
    email,
    branch: staff.branch || '',
    roleId: staff.roleId || (roleDoc ? roleDoc._id : null),
    role: normalizedRole,
    accessLevel: normalizedRole,
    staffRef: staff._id,
    staffId: staff.staffCode,
    name: staff.name,
    active: true
  };

  if (existing) {
    Object.assign(existing, payload);
    if (rawPassword && String(rawPassword).trim()) {
      existing.password = hashBcrypt(String(rawPassword));
      existing.authKey = generateAuthKey(); // rotate auth key on password reset
    } else if (!existing.authKey) {
      existing.authKey = generateAuthKey();
    }
    await existing.save();
    return existing;
  }

  if (!rawPassword || !String(rawPassword).trim()) return null;
  return User.create({
    ...payload,
    password: hashBcrypt(String(rawPassword)),
    authKey: generateAuthKey()
  });
};

// ---------------------------------------------------------------------------
// GET /api/staff
// ---------------------------------------------------------------------------
export const getAllStaff = async (req, res, next) => {
  try {
    const { branch, department, status, q } = req.query;
    const brCheck = branchScopeMongoFilter(req.user, branch);
    if (brCheck.unauthorized) {
      return res.status(200).json({
        success: true,
        message: 'Staff retrieved successfully',
        data: [],
        kpis: { totalStaff: 0, activeStaff: 0, onLeave: 0, trainers: 0, branches: [] }
      });
    }
    const query = {};
    if (brCheck.filter) query.branch = brCheck.filter;
    if (department && department !== 'All') query.department = department;
    if (status && status !== 'All') query.status = status;
    if (q && q.trim()) {
      const rx = safeContains(q.trim());
      query.$or = [{ name: rx }, { staffCode: rx }, { employeeCode: rx }, { role: rx }, { email: rx }];
    }

    const staff = await Staff.find(query).sort({ createdAt: -1 });
    const kpiFilter = brCheck.filter ? { branch: brCheck.filter } : {};
    const all = await Staff.find(kpiFilter);
    const trainers = all.filter((s) => s.role === 'Trainer' || s.department === 'Trainers');

    return res.status(200).json({
      success: true,
      message: 'Staff retrieved successfully',
      data: staff,
      kpis: {
        totalStaff: all.length,
        activeStaff: all.filter((s) => s.status === 'Active').length,
        onLeave: all.filter((s) => s.status === 'On Leave').length,
        trainers: trainers.length,
        branches: [...new Set(all.flatMap((s) => splitBranchList(s.branch)))]
      }
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------------------
// GET /api/staff/branches
// ---------------------------------------------------------------------------
export const getStaffBranches = async (req, res, next) => {
  try {
    const rawBranches = await Staff.distinct('branch');
    const branches = [...new Set(rawBranches.flatMap((b) => splitBranchList(b)))]
      .filter((b) => b && canUserAccessBranch(req.user, b));
    return res.status(200).json({
      success: true,
      message: 'Branches retrieved successfully',
      data: branches.sort()
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------------------
// GET /api/staff/:id
// ---------------------------------------------------------------------------
export const getStaffById = async (req, res, next) => {
  try {
    let staff = null;
    if (mongoose.Types.ObjectId.isValid(req.params.id)) {
      staff = await Staff.findById(req.params.id);
    }
    if (!staff) {
      staff = await Staff.findOne({
        $or: [
          { staffCode: req.params.id },
          { employeeCode: req.params.id },
          { biometricId: req.params.id }
        ]
      });
    }
    if (!staff) {
      return res.status(404).json({ success: false, message: 'Staff member not found' });
    }
    if (!canUserAccessBranch(req.user, staff.branch)) {
      return denyBranchAccess(res, req, staff.branch, 'staff record');
    }

    const prevPolicy = await resolveRolePolicy(normalizeRole(staff.accessLevel || 'Staff'));
    if (prevPolicy.isSuperAdmin && !isSuperAdminUser(req.user)) {
      return res.status(403).json({ success: false, message: 'Only a Super Admin can delete a Super Admin account.' });
    }
    const structures = await SalaryStructure.find({ staffRef: staff._id }).sort({ effectiveFrom: -1 });
    const increments = canManageStaffSalary(req.user)
      ? await SalaryIncrement.find({ staffRef: staff._id }).sort({ createdAt: -1, effectiveDate: -1 }).lean()
      : [];
    return res.status(200).json({
      success: true,
      message: 'Staff record retrieved successfully',
      data: staff,
      salaryStructures: structures,
      salaryIncrements: increments
    });
  } catch (error) {
    return next(error);
  }
};

const canManageStaffSalary = (user) =>
  isSuperAdminUser(user) ||
  hasFullAccessGrant(user) ||
  normalizeRole(user?.role) === ROLES.ADMIN ||
  Boolean(user?.permissions?.hr?.salary) ||
  pageAccess(user, '/hr/salary', 'view');

async function resolveStaffDoc(idParam) {
  let staff = null;
  if (mongoose.Types.ObjectId.isValid(idParam)) {
    staff = await Staff.findById(idParam);
  }
  if (!staff) {
    staff = await Staff.findOne({
      $or: [
        { staffCode: idParam },
        { employeeCode: idParam },
        { biometricId: idParam }
      ]
    });
  }
  return staff;
}

const pickSalaryComponents = (src = {}) => ({
  basic: Math.max(0, Number(src.basic) || 0),
  hra: Math.max(0, Number(src.hra) || 0),
  transportAllowance: Math.max(0, Number(src.transportAllowance) || 0),
  telephoneAllowance: Math.max(0, Number(src.telephoneAllowance) || 0),
  foodAllowance: Math.max(0, Number(src.foodAllowance) || 0),
  specialAllowance: Math.max(0, Number(src.specialAllowance) || 0),
  otherEarnings: Math.max(0, Number(src.otherEarnings) || 0),
  otherDeductions: Math.max(0, Number(src.otherDeductions) || 0)
});

// ---------------------------------------------------------------------------
// GET /api/staff/:id/overview — Full Profile + Unified Transaction History + Salary Increments
// ---------------------------------------------------------------------------
export const getStaffOverview = async (req, res, next) => {
  try {
    const staff = await resolveStaffDoc(req.params.id);
    if (!staff) return res.status(404).json({ success: false, message: 'Staff member not found' });
    if (!canUserAccessBranch(req.user, staff.branch)) {
      return denyBranchAccess(res, req, staff.branch, 'staff record');
    }

    const canSalary = canManageStaffSalary(req.user);
    if (!canSalary) {
      return res.status(200).json({
        success: true,
        data: {
          staff: staff.toJSON(),
          canManageSalary: false,
          increments: [],
          transactions: [],
          summary: null
        }
      });
    }

    const idStrings = [...new Set([String(staff._id), staff.staffCode, staff.employeeCode].filter(Boolean))];
    const [increments, payrollRuns, advances, adjustments, expenses, inwards] = await Promise.all([
      SalaryIncrement.find({ staffRef: staff._id }).sort({ createdAt: -1, effectiveDate: -1 }).lean(),
      PayrollRun.find({
        $or: [{ 'payslips.staffRef': staff._id }, { 'payslips.staffId': { $in: idStrings } }]
      }).sort({ period: -1, createdAt: -1 }).lean(),
      SalaryAdvance.find({
        $or: [{ staffRef: staff._id }, { staffId: { $in: idStrings } }]
      }).sort({ issuedDate: -1, createdAt: -1 }).lean(),
      PayrollAdjustment.find({
        $or: [{ staffRef: staff._id }, { staffId: { $in: idStrings } }]
      }).sort({ period: -1, createdAt: -1 }).lean(),
      AcctExpense.find({ staffId: { $in: idStrings } }).sort({ date: -1, createdAt: -1 }).lean(),
      AcctSalesInvoice.find({ staffId: { $in: idStrings } }).sort({ invoiceDate: -1, createdAt: -1 }).lean()
    ]);

    const tx = [];
    let totalPayrollPaid = 0;
    let totalExpensesPaid = 0;
    let totalInward = 0;
    let totalAdvancesIssued = 0;
    let advanceBalance = 0;

    for (const run of payrollRuns) {
      const slip = (run.payslips || []).find(
        (p) => String(p.staffRef || '') === String(staff._id) || idStrings.includes(String(p.staffId || ''))
      );
      if (!slip) continue;
      const net = Number(slip.netPayout) || 0;
      if (run.status === 'Paid') totalPayrollPaid += net;
      const dt = (run.paidAt || run.finalizedAt || run.processedAt || `${run.period}-01`).slice(0, 10);
      tx.push({
        id: `pay_${run._id}_${slip.payslipNo || run.period}`,
        date: dt,
        sortKey: dt,
        type: 'Payroll Payslip',
        reference: slip.payslipNo || run.period,
        description: `Payroll ${run.period} · Gross ₹${Number(slip.grossPay || 0).toLocaleString('en-IN')} · Ded ₹${Number(slip.totalDeductions || 0).toLocaleString('en-IN')}`,
        direction: 'Outflow',
        amount: net,
        paymentMode: 'Payroll',
        status: run.status || 'Draft'
      });
    }

    for (const e of expenses) {
      const amt = Number(e.amount) || 0;
      totalExpensesPaid += amt;
      const dt = String(e.date || '').slice(0, 10) || String(e.createdAt || '').slice(0, 10);
      tx.push({
        id: `exp_${e._id}`,
        date: dt,
        sortKey: dt,
        type: 'Employee Expense',
        reference: e.category || 'Expense',
        description: e.description || e.name || e.notes || 'Employee payout / expense',
        direction: 'Outflow',
        amount: amt,
        paymentMode: e.paymentMode || 'Cash',
        status: 'Paid'
      });
    }

    for (const inv of inwards) {
      const amt = Number(inv.grandTotal || inv.paidAmount || 0);
      totalInward += amt;
      const dt = String(inv.invoiceDate || '').slice(0, 10) || String(inv.createdAt || '').slice(0, 10);
      tx.push({
        id: `inv_${inv._id}`,
        date: dt,
        sortKey: dt,
        type: 'Employee Inward',
        reference: inv.invoiceNumber || 'Inward',
        description: inv.purpose || inv.category || inv.notes || 'Employee inward receipt',
        direction: 'Inflow',
        amount: amt,
        paymentMode: inv.paymentMode || 'Cash',
        status: inv.status || 'Paid'
      });
    }

    for (const adv of advances) {
      const amt = Number(adv.amount) || 0;
      totalAdvancesIssued += amt;
      advanceBalance += Number(adv.balance) || 0;
      const dt = String(adv.issuedDate || '').slice(0, 10) || String(adv.createdAt || '').slice(0, 10);
      tx.push({
        id: `adv_${adv._id}`,
        date: dt,
        sortKey: dt,
        type: 'Salary Advance',
        reference: `${adv.installments || 1} EMI`,
        description: `${adv.reason || 'Salary Advance'} · Recovered ₹${Number(adv.recovered || 0).toLocaleString('en-IN')} · Bal ₹${Number(adv.balance || 0).toLocaleString('en-IN')}`,
        direction: 'Outflow',
        amount: amt,
        paymentMode: 'Advance',
        status: adv.status || 'Active'
      });
    }

    for (const adj of adjustments) {
      const dt = `${String(adj.period || '').slice(0, 7) || todayInTz().slice(0, 7)}-01`;
      tx.push({
        id: `adj_${adj._id}`,
        date: String(adj.period || dt),
        sortKey: dt,
        type: 'Adjustment',
        reference: adj.period || '—',
        description: adj.label || (adj.type === 'credit' ? 'Payroll Credit' : 'Payroll Deduction'),
        direction: adj.type === 'credit' ? 'Outflow' : 'Recovery',
        amount: Number(adj.amount) || 0,
        paymentMode: 'Payroll',
        status: adj.type === 'credit' ? 'Credit' : 'Deduction'
      });
    }

    const { type, startDate, endDate, sort } = req.query || {};
    const filteredTx = tx.filter((item) => {
      if (type && type !== 'ALL' && item.type !== type) return false;
      if (startDate && item.sortKey < String(startDate)) return false;
      if (endDate && item.sortKey > String(endDate)) return false;
      return true;
    });
    filteredTx.sort((a, b) => (sort === 'asc'
      ? String(a.sortKey).localeCompare(String(b.sortKey))
      : String(b.sortKey).localeCompare(String(a.sortKey))));

    const totalIncrementDelta = increments.reduce((s, r) => s + (Number(r.incrementAmount) || 0), 0);

    return res.status(200).json({
      success: true,
      data: {
        staff: staff.toJSON(),
        canManageSalary: true,
        increments,
        transactions: filteredTx,
        summary: {
          totalPayrollPaid,
          totalExpensesPaid,
          totalTotalPaid: totalPayrollPaid + totalExpensesPaid,
          totalInward,
          totalAdvancesIssued,
          advanceBalance,
          currentGross: Number(staff.salary) || 0,
          currentNet: Number(staff.netSalary) || 0,
          totalIncrementsCount: increments.length,
          totalIncrementDelta
        }
      }
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------------------
// POST /api/staff/:id/increment — Apply & record immutable Salary Increment
// ---------------------------------------------------------------------------
export const applySalaryIncrement = async (req, res, next) => {
  try {
    if (!canManageStaffSalary(req.user)) {
      return res.status(403).json({ success: false, message: 'Salary permission is required to increment compensation' });
    }
    const staff = await resolveStaffDoc(req.params.id);
    if (!staff) return res.status(404).json({ success: false, message: 'Staff member not found' });
    if (!canUserAccessBranch(req.user, staff.branch) || !canUserWriteBranch(req.user, staff.branch)) {
      return denyBranchAccess(res, req, staff.branch, 'staff record');
    }

    const b = req.body || {};
    const mode = ['percentage', 'flat', 'components'].includes(b.mode) ? b.mode : 'percentage';
    const effectiveDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b.effectiveDate || '').trim())
      ? String(b.effectiveDate).trim()
      : todayInTz();
    const reason = String(b.reason || '').trim();

    const prevComp = pickSalaryComponents(staff);
    const prevGross = prevComp.basic + prevComp.hra + prevComp.transportAllowance + prevComp.telephoneAllowance +
      prevComp.foodAllowance + prevComp.specialAllowance + prevComp.otherEarnings;
    const prevNet = Math.max(0, prevGross - prevComp.otherDeductions);

    let nextComp = { ...prevComp };
    const EARNING_KEYS = ['basic', 'hra', 'transportAllowance', 'telephoneAllowance', 'foodAllowance', 'specialAllowance', 'otherEarnings'];
    let targetComponent = String(b.targetComponent || 'basic').trim();

    if (mode === 'percentage') {
      const pct = Number(b.value);
      if (!Number.isFinite(pct) || pct <= 0 || pct > 500) {
        return res.status(400).json({ success: false, message: 'Enter a valid increment percentage (> 0 and <= 500)' });
      }
      if (targetComponent === 'all') {
        for (const k of EARNING_KEYS) {
          nextComp[k] = Math.round(prevComp[k] * (1 + pct / 100));
        }
        if (prevGross === 0) nextComp.basic = Math.round(pct);
      } else {
        if (!EARNING_KEYS.includes(targetComponent)) targetComponent = 'basic';
        const baseVal = prevComp[targetComponent] || prevGross;
        const delta = Math.round(baseVal * (pct / 100));
        if (delta <= 0) {
          return res.status(400).json({ success: false, message: 'Target component is 0; use Flat Amount or Component Revision' });
        }
        nextComp[targetComponent] = prevComp[targetComponent] + delta;
      }
    } else if (mode === 'flat') {
      const amt = Number(b.value);
      if (!Number.isFinite(amt) || amt <= 0) {
        return res.status(400).json({ success: false, message: 'Enter a valid flat increment amount (> 0)' });
      }
      if (!EARNING_KEYS.includes(targetComponent)) targetComponent = 'basic';
      nextComp[targetComponent] = prevComp[targetComponent] + Math.round(amt);
    } else {
      targetComponent = 'components';
      const incoming = pickSalaryComponents(b.components && typeof b.components === 'object' ? b.components : b);
      nextComp = incoming;
    }

    const nextGross = nextComp.basic + nextComp.hra + nextComp.transportAllowance + nextComp.telephoneAllowance +
      nextComp.foodAllowance + nextComp.specialAllowance + nextComp.otherEarnings;
    const nextNet = Math.max(0, nextGross - nextComp.otherDeductions);
    const incrementAmount = nextGross - prevGross;
    const incrementPercent = prevGross > 0 ? Number(((incrementAmount / prevGross) * 100).toFixed(2)) : (incrementAmount > 0 ? 100 : 0);

    if (mode === 'components' && incrementAmount === 0 && nextNet === prevNet && JSON.stringify(nextComp) === JSON.stringify(prevComp)) {
      return res.status(400).json({ success: false, message: 'No compensation changes detected' });
    }

    Object.assign(staff, nextComp);
    await staff.save();
    await syncSalaryStructure(staff);

    const incrementDoc = await SalaryIncrement.create({
      staffRef: staff._id,
      staffId: staff.staffCode || '',
      staffName: staff.name || '',
      branch: staff.branch || '',
      mode,
      targetComponent,
      incrementPercent,
      incrementAmount,
      previousComponents: prevComp,
      previousGross: prevGross,
      previousNet: prevNet,
      newComponents: nextComp,
      newGross: staff.salary,
      newNet: staff.netSalary,
      effectiveDate,
      reason: reason || `Salary increment (${incrementAmount >= 0 ? '+' : ''}₹${incrementAmount.toLocaleString('en-IN')})`,
      appliedById: String(req.user?.id || ''),
      appliedByName: req.user?.name || req.user?.username || 'Admin'
    });

    emitLiveChange({
      scope: 'hr',
      resource: 'staff',
      action: 'update',
      id: String(staff._id),
      branch: staff.branch || '',
      path: `/api/staff/${staff._id}/increment`
    });
    emitLiveChange({
      scope: 'salary',
      resource: 'salary-structures',
      action: 'update',
      id: String(staff._id),
      branch: staff.branch || '',
      path: `/api/staff/${staff._id}/increment`
    });

    await recordAudit(req, {
      action: 'SALARY_INCREMENT',
      entityType: 'Staff',
      entityId: String(staff._id),
      entityLabel: `${staff.name} (${staff.staffCode})`,
      branch: staff.branch,
      details: { mode, effectiveDate, previousGross: prevGross, newGross: staff.salary, incrementAmount, incrementPercent, reason }
    });

    return res.status(200).json({
      success: true,
      message: `Salary updated for ${staff.name}: ₹${prevGross.toLocaleString('en-IN')} → ₹${staff.salary.toLocaleString('en-IN')}`,
      data: {
        staff: staff.toJSON(),
        increment: incrementDoc
      }
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------------------
// POST /api/staff
// ---------------------------------------------------------------------------
export const createStaff = async (req, res, next) => {
  try {
    const body = req.body || {};

    if (!body.firstName || !String(body.firstName).trim()) {
      return res.status(400).json({ success: false, message: 'First name is required' });
    }
    const branchRes = await validateBranchSelection(body.branch, {
      allowAll: false,
      required: true,
      defaultToPrimary: false,
      strictDb: process.env.NODE_ENV !== 'test' || Boolean(req.headers['x-strict-branch'])
    });
    if (!branchRes.ok) {
      return res.status(400).json({ success: false, message: branchRes.message });
    }
    body.branch = branchRes.branch;
    if (!canUserWriteBranch(req.user, body.branch)) {
      return denyBranchAccess(res, req, body.branch, 'staff record');
    }
    if (!body.joiningDate) {
      return res.status(400).json({ success: false, message: 'Joining date is required' });
    }
    if (body.biometricId) {
      const clash = await Staff.findOne({ biometricId: String(body.biometricId) });
      if (clash) {
        return res.status(400).json({
          success: false,
          message: `Biometric ID ${body.biometricId} is already enrolled to ${clash.name}`
        });
      }
    }
    const rawPassword = body.password ? String(body.password) : '';
    const requestedRoleDoc = await findRoleDoc(body.accessLevel || body.role || 'Staff', body.roleId || null);
    const normalizedAccess = requestedRoleDoc ? requestedRoleDoc.name : normalizeRole(body.accessLevel || 'Staff');
    const cleanEmail = String(body.email || '').trim().toLowerCase();
    const cleanUsername = String(body.username || cleanEmail || '').trim().toLowerCase();

    if (body.createLogin) {
      const targetRoleDoc = requestedRoleDoc || (await findRoleDoc(normalizedAccess, body.roleId || null));
      if (targetRoleDoc && !roleSupportsBranch(targetRoleDoc, body.branch)) {
        return res.status(400).json({
          success: false,
          message: `Role '${targetRoleDoc.name}' is restricted to branch(es): ${(targetRoleDoc.branches || []).join(', ')}. It cannot be assigned to '${body.branch}'.`
        });
      }
      const targetPolicy = await resolveRolePolicy(normalizedAccess, targetRoleDoc?._id || body.roleId || null);
      const isAdminTierRole =
        normalizedAccess === ROLES.ADMIN ||
        targetPolicy.isSuperAdmin ||
        targetPolicy.hasFullAccess ||
        targetPolicy.baseRole === ROLES.ADMIN ||
        (Array.isArray(targetPolicy.allowedPages) &&
          (targetPolicy.allowedPages.includes('/hr/roles') || targetPolicy.allowedPages.includes('/settings')));
      if (isAdminTierRole && !isSuperAdminUser(req.user)) {
        return res.status(403).json({
          success: false,
          message: 'Only Super Administrators can assign Admin-tier or full-access login access'
        });
      }
      if (req.user && !isSuperAdminUser(req.user)) {
        const targetRoleDoc = await Role.findOne({ name: new RegExp(`^${escapeRegex(normalizedAccess)}$`, 'i') }).lean();
        const assignErr = targetRoleDoc ? roleAssignDenial(req.user, targetRoleDoc) : null;
        if (assignErr) {
          return res.status(403).json({ success: false, message: assignErr });
        }
        const brErr = roleBranchesDenial(req.user, splitBranchList(body.branch));
        if (brErr) {
          return res.status(403).json({ success: false, message: brErr });
        }
      }
      if (!cleanUsername || !rawPassword) {
        return res.status(400).json({
          success: false,
          message: 'Username and password are required when creating a login account'
        });
      }
      if (cleanUsername.length < 3 || /\s/.test(cleanUsername)) {
        return res.status(400).json({
          success: false,
          message: 'Username must be at least 3 characters without spaces'
        });
      }
      if (rawPassword.length < 6) {
        return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
      }
      const taken = await User.findOne({ username: new RegExp(`^${escapeRegex(cleanUsername)}$`, 'i') });
      if (taken) {
        return res.status(400).json({ success: false, message: `Username ${cleanUsername} is already taken` });
      }
      if (cleanEmail) {
        const emailTaken = await User.findOne({ email: new RegExp(`^${escapeRegex(cleanEmail)}$`, 'i') });
        if (emailTaken) {
          return res.status(400).json({ success: false, message: `Email ${cleanEmail} is already assigned to another login account` });
        }
      }
    }

    const staffCode = body.staffCode || (await nextStaffCode(body.branch));
    const employeeCode = body.employeeCode || (await nextEmployeeCode());

    const staffPayload = {
      ...body,
      staffCode,
      employeeCode,
      password: '',
      roleId: requestedRoleDoc ? requestedRoleDoc._id : null,
      accessLevel: normalizedAccess
    };
    if (body.createLogin) {
      staffPayload.username = cleanUsername;
      staffPayload.accessLevel = normalizedAccess;
      if (cleanEmail) staffPayload.email = cleanEmail;
    }

    const staff = await Staff.create(staffPayload);
    await syncSalaryStructure(staff);
    await syncUserAccount(staff, rawPassword);
    staff.password = '';

    return res.status(201).json({
      success: true,
      message: `Staff member '${staff.name}' registered successfully`,
      data: staff
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------------------
// PUT /api/staff/:id
// ---------------------------------------------------------------------------
export const updateStaff = async (req, res, next) => {
  try {
    let staff = null;
    if (mongoose.Types.ObjectId.isValid(req.params.id)) {
      staff = await Staff.findById(req.params.id);
    }
    if (!staff) {
      staff = await Staff.findOne({
        $or: [
          { staffCode: req.params.id },
          { employeeCode: req.params.id },
          { biometricId: req.params.id }
        ]
      });
    }
    if (!staff) {
      return res.status(404).json({ success: false, message: 'Staff member not found' });
    }
    if (!canUserAccessBranch(req.user, staff.branch)) {
      return denyBranchAccess(res, req, staff.branch, 'staff record');
    }

    const prevPolicy = await resolveRolePolicy(normalizeRole(staff.accessLevel || 'Staff'));
    if (prevPolicy.isSuperAdmin && !isSuperAdminUser(req.user)) {
      return res.status(403).json({ success: false, message: 'Only a Super Admin can delete a Super Admin account.' });
    }

    const body = req.body || {};

    if (body.branch !== undefined) {
      const branchRes = await validateBranchSelection(body.branch, {
        allowAll: false,
        required: true,
        defaultToPrimary: false,
        strictDb: process.env.NODE_ENV !== 'test' || Boolean(req.headers['x-strict-branch'])
      });
      if (!branchRes.ok) {
        return res.status(400).json({ success: false, message: branchRes.message });
      }
      body.branch = branchRes.branch;
      if (!canUserWriteBranch(req.user, body.branch)) {
        return denyBranchAccess(res, req, body.branch, 'staff record');
      }
    }

    if (body.biometricId && body.biometricId !== staff.biometricId) {
      const clash = await Staff.findOne({ biometricId: String(body.biometricId), _id: { $ne: staff._id } });
      if (clash) {
        return res.status(400).json({
          success: false,
          message: `Biometric ID ${body.biometricId} is already enrolled to ${clash.name}`
        });
      }
    }
    const rawPassword = body.password ? String(body.password) : '';
    const effectiveCreateLogin = body.createLogin !== undefined ? Boolean(body.createLogin) : Boolean(staff.createLogin);
    const effectiveEmail = String(body.email !== undefined ? body.email : (staff.email || '')).trim().toLowerCase();
    const effectiveUsername = String(body.username !== undefined ? body.username : (staff.username || effectiveEmail || '')).trim().toLowerCase();
    const nextAccessInput = body.accessLevel !== undefined ? body.accessLevel : (staff.accessLevel || 'Staff');
    const accessChanged = body.accessLevel !== undefined
      && String(body.accessLevel).trim().toLowerCase() !== String(staff.accessLevel || '').trim().toLowerCase();
    const nextRoleIdInput = body.roleId !== undefined
      ? body.roleId
      : (accessChanged ? null : (staff.roleId || null));
    const requestedRoleDoc = await findRoleDoc(nextAccessInput, nextRoleIdInput);
    const effectiveAccess = requestedRoleDoc
      ? requestedRoleDoc.name
      : normalizeRole(nextAccessInput);

    if (effectiveCreateLogin) {
      const effectiveBranch = body.branch || staff.branch;
      const targetRoleDoc = requestedRoleDoc || (await findRoleDoc(effectiveAccess, body.roleId || staff.roleId || null));
      if (targetRoleDoc && effectiveBranch && !roleSupportsBranch(targetRoleDoc, effectiveBranch)) {
        return res.status(400).json({
          success: false,
          message: `Role '${targetRoleDoc.name}' is restricted to branch(es): ${(targetRoleDoc.branches || []).join(', ')}. It cannot be assigned to '${effectiveBranch}'.`
        });
      }
      const targetPolicy = await resolveRolePolicy(effectiveAccess, targetRoleDoc?._id || body.roleId || staff.roleId || null);
      const prevPolicy = await resolveRolePolicy(normalizeRole(staff.accessLevel || 'Staff'), staff.roleId || null);
      const isAdminTier = (roleName, pol) =>
        roleName === ROLES.ADMIN ||
        pol.isSuperAdmin ||
        pol.hasFullAccess ||
        pol.baseRole === ROLES.ADMIN ||
        (Array.isArray(pol.allowedPages) &&
          (pol.allowedPages.includes('/hr/roles') || pol.allowedPages.includes('/settings')));
      if ((isAdminTier(effectiveAccess, targetPolicy) || isAdminTier(normalizeRole(staff.accessLevel), prevPolicy)) && !isSuperAdminUser(req.user)) {
        return res.status(403).json({
          success: false,
          message: 'Only Super Administrators can assign or modify Admin-tier or full-access login accounts'
        });
      }
      if (req.user && !isSuperAdminUser(req.user)) {
        const targetRoleDoc = await Role.findOne({ name: new RegExp(`^${escapeRegex(effectiveAccess)}$`, 'i') }).lean();
        const assignErr = targetRoleDoc ? roleAssignDenial(req.user, targetRoleDoc) : null;
        if (assignErr) {
          return res.status(403).json({ success: false, message: assignErr });
        }
        const brErr = roleBranchesDenial(req.user, [body.branch || staff.branch]);
        if (brErr) {
          return res.status(403).json({ success: false, message: brErr });
        }
      }
      if (!effectiveUsername || effectiveUsername.length < 3 || /\s/.test(effectiveUsername)) {
        return res.status(400).json({
          success: false,
          message: 'Username must be at least 3 characters without spaces when login is enabled'
        });
      }
      if (rawPassword && rawPassword.length < 6) {
        return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
      }
      const linkedUser = await User.findOne({ staffRef: staff._id });
      if (!linkedUser && !rawPassword) {
        return res.status(400).json({
          success: false,
          message: 'Password is required when enabling a login account'
        });
      }
      const userFilter = linkedUser ? { _id: { $ne: linkedUser._id } } : {};
      const taken = await User.findOne({
        ...userFilter,
        username: new RegExp(`^${escapeRegex(effectiveUsername)}$`, 'i')
      });
      if (taken) {
        return res.status(400).json({ success: false, message: `Username ${effectiveUsername} is already taken` });
      }
      if (effectiveEmail) {
        const emailTaken = await User.findOne({
          ...userFilter,
          email: new RegExp(`^${escapeRegex(effectiveEmail)}$`, 'i')
        });
        if (emailTaken) {
          return res.status(400).json({ success: false, message: `Email ${effectiveEmail} is already assigned to another login account` });
        }
      }
    }

    const prevName = staff.name;
    const prevComp = pickSalaryComponents(staff);
    const prevGross = Number(staff.salary) || 0;
    const prevNet = Number(staff.netSalary) || 0;
    const SALARY_COMP_KEYS = ['basic', 'hra', 'transportAllowance', 'telephoneAllowance', 'foodAllowance', 'specialAllowance', 'otherEarnings', 'otherDeductions'];
    const hadSalaryPayload = SALARY_COMP_KEYS.some((k) => body[k] !== undefined);
    const allowed = [
      'salutation', 'firstName', 'middleName', 'lastName', 'email', 'phone', 'dob', 'gender', 'maritalStatus',
      'nationality', 'bloodGroup', 'department', 'role', 'roleId', 'branch', 'branchRef', 'shift', 'shiftName',
      'employmentType', 'joiningDate', 'status', 'basic', 'hra', 'transportAllowance',
      'telephoneAllowance', 'foodAllowance', 'specialAllowance', 'otherEarnings', 'otherDeductions',
      'bankName', 'bankBranch', 'accountNumber', 'ifscCode', 'iban', 'createLogin', 'username', 'accessLevel',
      'biometricId', 'photo'
    ];

    for (const field of allowed) {
      if (body[field] !== undefined) staff[field] = body[field];
    }
    if (body.username !== undefined) staff.username = effectiveUsername;
    if (body.accessLevel !== undefined || body.roleId !== undefined) {
      staff.accessLevel = effectiveAccess;
      staff.roleId = requestedRoleDoc ? requestedRoleDoc._id : null;
    } else if (!staff.roleId && requestedRoleDoc) {
      staff.roleId = requestedRoleDoc._id;
    }
    if (body.documents !== undefined) staff.documents = body.documents;
    staff.password = '';

    await staff.save();
    if (staff.name && staff.name !== prevName) {
      await Client.updateMany(
        { 'projects.leadEngineerId': staff._id },
        { $set: { 'projects.$[p].leadEngineer': staff.name } },
        { arrayFilters: [{ 'p.leadEngineerId': staff._id }] }
      );
    }
    await syncSalaryStructure(staff);
    await syncUserAccount(staff, rawPassword || null);

    // Automatically log an immutable SalaryIncrement entry when an authorized user revises salary components via Edit Employee
    if (canManageStaffSalary(req.user) && hadSalaryPayload) {
      const nextComp = pickSalaryComponents(staff);
      const nextGross = Number(staff.salary) || 0;
      const nextNet = Number(staff.netSalary) || 0;
      const compChanged = SALARY_COMP_KEYS.some((k) => prevComp[k] !== nextComp[k]);
      if (compChanged || nextGross !== prevGross || nextNet !== prevNet) {
        const incrementAmount = nextGross - prevGross;
        const incrementPercent = prevGross > 0
          ? Number(((incrementAmount / prevGross) * 100).toFixed(2))
          : (incrementAmount > 0 ? 100 : 0);
        const effectiveDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.salaryEffectiveDate || '').trim())
          ? String(body.salaryEffectiveDate).trim()
          : todayInTz();
        const reason = String(body.salaryRevisionReason || '').trim()
          || (incrementAmount >= 0
            ? `Salary updated via Edit Employee (+₹${incrementAmount.toLocaleString('en-IN')})`
            : `Salary revised via Edit Employee (-₹${Math.abs(incrementAmount).toLocaleString('en-IN')})`);
        await SalaryIncrement.create({
          staffRef: staff._id,
          staffId: staff.staffCode || '',
          staffName: staff.name || '',
          branch: staff.branch || '',
          mode: 'components',
          targetComponent: 'components',
          incrementPercent,
          incrementAmount,
          previousComponents: prevComp,
          previousGross: prevGross,
          previousNet: prevNet,
          newComponents: nextComp,
          newGross: nextGross,
          newNet: nextNet,
          effectiveDate,
          reason,
          appliedById: String(req.user?.id || ''),
          appliedByName: req.user?.name || req.user?.username || 'Admin'
        });
        emitLiveChange({
          scope: 'salary',
          resource: 'salary-structures',
          action: 'update',
          id: String(staff._id),
          branch: staff.branch || '',
          path: `/api/staff/${staff._id}`
        });
        await recordAudit(req, {
          action: 'SALARY_INCREMENT',
          entityType: 'Staff',
          entityId: String(staff._id),
          entityLabel: `${staff.name} (${staff.staffCode})`,
          branch: staff.branch,
          details: { source: 'edit_employee', mode: 'components', effectiveDate, previousGross: prevGross, newGross: nextGross, incrementAmount, incrementPercent, reason }
        });
      }
    }

    staff.password = '';

    return res.status(200).json({
      success: true,
      message: `Staff member '${staff.name}' updated successfully`,
      data: staff
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------------------
// DELETE /api/staff/:id
// ---------------------------------------------------------------------------
export const deleteStaff = async (req, res, next) => {
  try {
    let staff = null;
    if (mongoose.Types.ObjectId.isValid(req.params.id)) {
      staff = await Staff.findById(req.params.id);
    }
    if (!staff) {
      staff = await Staff.findOne({
        $or: [
          { staffCode: req.params.id },
          { employeeCode: req.params.id },
          { biometricId: req.params.id }
        ]
      });
    }
    if (!staff) {
      return res.status(404).json({ success: false, message: 'Staff member not found' });
    }
    if (!canUserAccessBranch(req.user, staff.branch)) {
      return denyBranchAccess(res, req, staff.branch, 'staff record');
    }

    const prevPolicy = await resolveRolePolicy(normalizeRole(staff.accessLevel || 'Staff'));
    if (prevPolicy.isSuperAdmin && !isSuperAdminUser(req.user)) {
      return res.status(403).json({ success: false, message: 'Only a Super Admin can delete a Super Admin account.' });
    }

    // Cascade integrity — block the delete when financial history still references this person.
    const openAdvances = await SalaryAdvance.find({ staffRef: staff._id, status: 'Active' });
    const paidRuns = await PayrollRun.find({
      'payslips.staffRef': staff._id,
      status: { $in: ['Finalized', 'Paid'] }
    });

    if (openAdvances.length || paidRuns.length) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete '${staff.name}': ${openAdvances.length} open advance(s) and ${paidRuns.length} finalized payroll run(s) still reference this record.`,
        blockers: { openAdvances: openAdvances.length, payrollRuns: paidRuns.length }
      });
    }

    await SalaryIncrement.deleteMany({ staffRef: staff._id });
    await SalaryStructure.deleteMany({ staffRef: staff._id });
    await User.deleteMany({ staffRef: staff._id });
    await Staff.findByIdAndDelete(staff._id);

    return res.status(200).json({
      success: true,
      message: `Staff member '${staff.name}' deleted successfully`,
      data: { id: staff._id }
    });
  } catch (error) {
    return next(error);
  }
};
