import mongoose from 'mongoose';
import User, { generateAuthKey } from '../models/User.js';
import Role from '../models/Role.js';
import Staff from '../models/Staff.js';
import Branch from '../models/Branch.js';
import { hashBcrypt } from '../utils/password.js';
import { escapeRegex, qstr } from '../middleware/sanitize.js';
import {
  validateBranchSelection,
  branchMatchFilter,
  resolveUserBranchScope,
  canUserAccessBranch,
  canUserWriteBranch,
  userAllowedBranches
} from '../utils/branchHelper.js';
import {
  ROLES,
  isSuperAdminUser,
  isPageOwnOnly,
  hasFullAccessGrant,
  normalizeRole
} from '../middleware/rbac.js';
import { roleAssignDenial, roleBranchesDenial, roleSupportsBranch } from './roleController.js';

const toBranchCode = (name) => {
  const clean = String(name || '').trim().replace(/[^a-zA-Z0-9\s]/g, ' ');
  const parts = clean.split(/\s+/).filter(Boolean);
  if (!parts.length) return 'BR';
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
};

const isTargetAdminTier = (userDoc) => {
  if (!userDoc) return false;
  const r = String(userDoc.accessLevel || userDoc.role || '').trim().toLowerCase();
  return r === 'admin' || r === 'super admin' || r === 'superadmin' || r === 'branch admin' || r === 'branchadmin';
};

const isOwnUserDoc = (doc, actor) => {
  if (!doc || !actor) return false;
  if (actor.id && String(doc._id) === String(actor.id)) return true;
  if (actor.username && doc.username && String(doc.username).toLowerCase() === String(actor.username).toLowerCase()) {
    return true;
  }
  return false;
};

async function findRoleByNameOrKey(roleName) {
  const clean = String(roleName || '').trim();
  if (!clean) return null;
  const rx = new RegExp(`^${escapeRegex(clean)}$`, 'i');
  return Role.findOne({ $or: [{ name: rx }, { slug: clean.toLowerCase() }, { key: clean.toLowerCase() }] }).lean();
}

// GET /api/hr/logins
export const getAllLogins = async (req, res, next) => {
  try {
    const q = qstr(req.query.q);
    const roleFilter = qstr(req.query.role);
    const statusFilter = qstr(req.query.status);
    const brScope = resolveUserBranchScope(req.user, req.query.branch);

    const activeBranchDocs = await Branch.find({ status: 'Active' }).sort({ isDefault: -1, name: 1 }).lean();
    const actorAllowed = userAllowedBranches(req.user);
    const visibleBranches = actorAllowed
      ? activeBranchDocs.filter((b) => actorAllowed.some((ab) => ab.toLowerCase() === b.name.toLowerCase()))
      : activeBranchDocs;
    const branchCatalog = visibleBranches.map((b) => ({
      _id: String(b._id),
      id: String(b._id),
      name: b.name,
      code: (b.code || toBranchCode(b.name)).toUpperCase().slice(0, 3),
      themeColor: String(b.themeColor || '').trim(),
      secondaryColor: String(b.secondaryColor || '').trim()
    }));

    const actorIsSuper = isSuperAdminUser(req.user);
    const allRoles = await Role.find({ isActive: { $ne: false } }).sort({ isSystem: -1, name: 1 }).lean();
    const rolesCatalog = allRoles
      .filter((r) => actorIsSuper || (!hasFullAccessGrant(r) && r.key !== 'admin' && r.slug !== 'admin'))
      .map((r) => ({
        _id: String(r._id),
        id: String(r._id),
        name: r.name,
        slug: r.slug,
        key: r.key,
        color: r.color || 'primary',
        accessScope: r.accessScope || 'global',
        branches: r.branches || ['All Branches'],
        branchIds: Array.isArray(r.branchIds) ? r.branchIds.map(String) : []
      }));

    const ownOnly = isPageOwnOnly(req.user, '/hr/logins');

    if (brScope.unauthorized) {
      return res.status(200).json({
        success: true,
        data: [],
        kpis: { total: 0, active: 0, inactive: 0, admins: 0 },
        branchCatalog,
        rolesCatalog,
        isOwnOnly: ownOnly
      });
    }

    const filter = {};
    if (brScope.filterBranch) {
      const bf = branchMatchFilter(brScope.filterBranch);
      if (bf) filter.branch = bf;
    }
    const roleIdFilter = qstr(req.query.roleId);
    if (roleIdFilter && mongoose.Types.ObjectId.isValid(roleIdFilter)) {
      const orClauses = [{ roleId: roleIdFilter }];
      if (roleFilter && roleFilter !== 'All') {
        orClauses.push(
          { role: new RegExp(`^${escapeRegex(roleFilter)}$`, 'i') },
          { accessLevel: new RegExp(`^${escapeRegex(roleFilter)}$`, 'i') }
        );
      }
      filter.$or = orClauses;
    } else if (roleFilter && roleFilter !== 'All') {
      filter.$or = [
        { role: new RegExp(`^${escapeRegex(roleFilter)}$`, 'i') },
        { accessLevel: new RegExp(`^${escapeRegex(roleFilter)}$`, 'i') }
      ];
    }
    if (statusFilter === 'Active') filter.active = true;
    else if (statusFilter === 'Inactive') filter.active = false;

    if (q && q.trim()) {
      const rx = new RegExp(escapeRegex(q.trim()), 'i');
      const searchOr = [{ name: rx }, { username: rx }, { email: rx }, { role: rx }, { accessLevel: rx }, { branch: rx }];
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
        delete filter.$or;
      } else {
        filter.$or = searchOr;
      }
    }

    let users = await User.find(filter).sort({ createdAt: -1 }).lean();
    users = users.filter((u) => canUserAccessBranch(req.user, u.branch));
    if (ownOnly) {
      users = users.filter((u) => isOwnUserDoc(u, req.user));
    }

    const sanitized = users.map((u) => ({
      _id: u._id,
      id: String(u._id),
      username: u.username,
      name: u.name || u.username,
      email: u.email || '',
      phone: u.phone || '',
      role: u.role || u.accessLevel || 'Staff',
      accessLevel: u.accessLevel || u.role || 'Staff',
      branch: u.branch || '',
      active: u.active !== false,
      allowRemoteAccess: Boolean(u.allowRemoteAccess),
      status: u.active !== false ? 'Active' : 'Inactive',
      staffRef: u.staffRef || null,
      staffId: u.staffId || '',
      lastLogin: u.lastLogin || null,
      passwordChangedAt: u.passwordChangedAt || null,
      createdAt: u.createdAt || null
    }));

    const kpis = {
      total: sanitized.length,
      active: sanitized.filter((u) => u.active).length,
      inactive: sanitized.filter((u) => !u.active).length,
      admins: sanitized.filter((u) => isTargetAdminTier(u)).length
    };

    return res.status(200).json({
      success: true,
      data: sanitized,
      kpis,
      branchCatalog,
      rolesCatalog,
      isOwnOnly: ownOnly
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/hr/logins
export const createLogin = async (req, res, next) => {
  try {
    if (isPageOwnOnly(req.user, '/hr/logins')) {
      return res.status(403).json({
        success: false,
        message: 'Own-Only login permission cannot create additional login accounts.'
      });
    }

    const body = req.body || {};
    const name = String(body.name || '').trim();
    const username = String(body.username || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');
    const requestedRole = normalizeRole(body.accessLevel || body.role || ROLES.STAFF);
    const active = body.active !== undefined ? Boolean(body.active) : body.status !== 'Inactive';

    if (!name || name.length < 2) {
      return res.status(400).json({ success: false, message: 'Full name must be at least 2 characters.' });
    }
    if (!username || username.length < 3 || /\s/.test(username)) {
      return res.status(400).json({ success: false, message: 'Username must be at least 3 characters without spaces.' });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    let roleDoc = null;
    if (body.roleId && mongoose.Types.ObjectId.isValid(String(body.roleId))) {
      roleDoc = await Role.findById(body.roleId).lean();
    }
    if (!roleDoc) {
      roleDoc = await findRoleByNameOrKey(requestedRole);
    }
    const finalRoleName = roleDoc ? roleDoc.name : requestedRole;
    const roleErr = roleAssignDenial(req.user, finalRoleName);
    if (roleErr) {
      return res.status(403).json({ success: false, message: roleErr });
    }
    if (roleDoc) {
      const brDenial = roleBranchesDenial(req.user, roleDoc.branches || ['All Branches']);
      if (brDenial) {
        return res.status(403).json({ success: false, message: brDenial });
      }
    }

    const branchRes = await validateBranchSelection(body.branch, { allowAll: false, defaultToPrimary: true });
    if (!branchRes.ok) {
      return res.status(400).json({ success: false, message: branchRes.message });
    }
    if (roleDoc && !roleSupportsBranch(roleDoc, branchRes.branch)) {
      return res.status(400).json({
        success: false,
        message: `Role '${roleDoc.name}' is restricted to branch(es): ${(roleDoc.branches || []).join(', ')}. It cannot be assigned to '${branchRes.branch}'.`
      });
    }
    if (!canUserWriteBranch(req.user, branchRes.branch)) {
      return res.status(403).json({
        success: false,
        message: `Access restricted: cannot create login account in branch '${branchRes.branch}'.`
      });
    }

    const takenUser = await User.findOne({ username: new RegExp(`^${escapeRegex(username)}$`, 'i') });
    if (takenUser) {
      return res.status(400).json({ success: false, message: `Username '${username}' is already taken.` });
    }
    if (email) {
      const takenEmail = await User.findOne({ email: new RegExp(`^${escapeRegex(email)}$`, 'i') });
      if (takenEmail) {
        return res.status(400).json({ success: false, message: `Email '${email}' is already registered.` });
      }
    }

    const created = await User.create({
      username,
      name,
      email,
      phone,
      password: hashBcrypt(password),
      roleId: roleDoc ? roleDoc._id : null,
      role: finalRoleName,
      accessLevel: finalRoleName,
      branch: branchRes.branch,
      active,
      allowRemoteAccess: isPageOwnOnly(req.user, '/hr/logins') ? false : Boolean(body.allowRemoteAccess),
      ...(body.staffRef ? { staffRef: body.staffRef } : {}),
      ...(body.staffId ? { staffId: String(body.staffId).trim() } : {}),
      passwordChangedAt: new Date()
    });

    return res.status(201).json({
      success: true,
      message: `Login account '${created.username}' created successfully.`,
      data: created
    });
  } catch (err) {
    return next(err);
  }
};

// PUT /api/hr/logins/:id
export const updateLogin = async (req, res, next) => {
  try {
    const id = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ success: false, message: 'Login account not found.' });
    }

    const target = await User.findById(id);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Login account not found.' });
    }

    if (!canUserAccessBranch(req.user, target.branch)) {
      return res.status(403).json({ success: false, message: 'Access restricted: user belongs to another branch.' });
    }

    const ownOnly = isPageOwnOnly(req.user, '/hr/logins');
    if (ownOnly && !isOwnUserDoc(target, req.user)) {
      return res.status(403).json({ success: false, message: 'Own-Only permission allows editing only your own account.' });
    }

    const actorIsSuper = isSuperAdminUser(req.user);
    if (!actorIsSuper && isTargetAdminTier(target) && !isOwnUserDoc(target, req.user)) {
      return res.status(403).json({ success: false, message: 'Only a Super Admin can modify Admin-tier login accounts.' });
    }

    const body = req.body || {};

    if (body.name !== undefined) {
      const n = String(body.name || '').trim();
      if (n.length < 2) {
        return res.status(400).json({ success: false, message: 'Full name must be at least 2 characters.' });
      }
      target.name = n;
    }

    if (body.username !== undefined && String(body.username).trim() !== target.username) {
      const nextU = String(body.username || '').trim();
      if (nextU.length < 3 || /\s/.test(nextU)) {
        return res.status(400).json({ success: false, message: 'Username must be at least 3 characters without spaces.' });
      }
      const clash = await User.findOne({
        _id: { $ne: target._id },
        username: new RegExp(`^${escapeRegex(nextU)}$`, 'i')
      });
      if (clash) {
        return res.status(400).json({ success: false, message: `Username '${nextU}' is already taken.` });
      }
      target.username = nextU;
    }

    if (body.email !== undefined) {
      const nextE = String(body.email || '').trim().toLowerCase();
      if (nextE && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextE)) {
        return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
      }
      if (nextE) {
        const clashE = await User.findOne({
          _id: { $ne: target._id },
          email: new RegExp(`^${escapeRegex(nextE)}$`, 'i')
        });
        if (clashE) {
          return res.status(400).json({ success: false, message: `Email '${nextE}' is already registered.` });
        }
      }
      target.email = nextE;
    }

    if (body.phone !== undefined) {
      target.phone = String(body.phone || '').trim();
    }

    if (body.roleId !== undefined || body.accessLevel !== undefined || body.role !== undefined) {
      let roleDoc = null;
      if (body.roleId && mongoose.Types.ObjectId.isValid(String(body.roleId))) {
        roleDoc = await Role.findById(body.roleId).lean();
      }
      const requestedRole = roleDoc
        ? roleDoc.name
        : normalizeRole(body.accessLevel || body.role);
      if (ownOnly && requestedRole.toLowerCase() !== String(target.role || '').toLowerCase()) {
        return res.status(403).json({ success: false, message: 'You cannot change your own role assignment.' });
      }
      if (!roleDoc) {
        roleDoc = await findRoleByNameOrKey(requestedRole);
      }
      const finalRoleName = roleDoc ? roleDoc.name : requestedRole;
      const roleErr = roleAssignDenial(req.user, finalRoleName);
      if (roleErr) {
        return res.status(403).json({ success: false, message: roleErr });
      }
      if (roleDoc) {
        const brDenial = roleBranchesDenial(req.user, roleDoc.branches || ['All Branches']);
        if (brDenial) {
          return res.status(403).json({ success: false, message: brDenial });
        }
      }
      target.roleId = roleDoc ? roleDoc._id : null;
      target.role = finalRoleName;
      target.accessLevel = finalRoleName;
    }

    if (body.branch !== undefined) {
      const branchRes = await validateBranchSelection(body.branch, { allowAll: false, defaultToPrimary: false });
      if (!branchRes.ok) {
        return res.status(400).json({ success: false, message: branchRes.message });
      }
      if (ownOnly && branchRes.branch.toLowerCase() !== String(target.branch || '').toLowerCase()) {
        return res.status(403).json({ success: false, message: 'You cannot reassign your own branch.' });
      }
      if (!canUserWriteBranch(req.user, branchRes.branch)) {
        return res.status(403).json({
          success: false,
          message: `Access restricted: cannot move user to branch '${branchRes.branch}'.`
        });
      }
      target.branch = branchRes.branch;
    }

    const effectiveRoleDoc = target.roleId
      ? (await Role.findById(target.roleId).lean()) || (await findRoleByNameOrKey(normalizeRole(target.accessLevel || target.role)))
      : await findRoleByNameOrKey(normalizeRole(target.accessLevel || target.role));
    if (effectiveRoleDoc && !target.roleId) {
      target.roleId = effectiveRoleDoc._id;
    }
    if (effectiveRoleDoc && target.branch && !roleSupportsBranch(effectiveRoleDoc, target.branch)) {
      return res.status(400).json({
        success: false,
        message: `Role '${effectiveRoleDoc.name}' is restricted to branch(es): ${(effectiveRoleDoc.branches || []).join(', ')}. It cannot be assigned to '${target.branch}'.`
      });
    }

    if (body.active !== undefined || body.status !== undefined) {
      const nextActive = body.active !== undefined ? Boolean(body.active) : body.status !== 'Inactive';
      if (!nextActive && isOwnUserDoc(target, req.user)) {
        return res.status(400).json({ success: false, message: 'You cannot deactivate your own active login account.' });
      }
      if (!nextActive) {
        target.authKey = generateAuthKey(); // revoke active tokens immediately
      }
      target.active = nextActive;
    }

    if (body.allowRemoteAccess !== undefined && !ownOnly) {
      target.allowRemoteAccess = Boolean(body.allowRemoteAccess);
    }

    if (body.password !== undefined && String(body.password).length > 0) {
      const nextPwd = String(body.password);
      if (nextPwd.length < 6) {
        return res.status(400).json({ success: false, message: 'New password must be at least 6 characters.' });
      }
      target.password = hashBcrypt(nextPwd);
      target.authKey = generateAuthKey();
      target.passwordChangedAt = new Date();
    }

    await target.save();

    if (target.staffRef) {
      await Staff.updateOne(
        { _id: target.staffRef },
        {
          $set: {
            username: target.username,
            roleId: target.roleId || null,
            accessLevel: target.accessLevel || target.role,
            branch: target.branch,
            createLogin: target.active !== false
          }
        }
      ).catch(() => {});
    }

    return res.status(200).json({
      success: true,
      message: `Login account '${target.username}' updated successfully.`,
      data: target
    });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/hr/logins/:id/toggle-active
export const toggleLoginActive = async (req, res, next) => {
  try {
    if (isPageOwnOnly(req.user, '/hr/logins')) {
      return res.status(403).json({ success: false, message: 'Own-Only login permission cannot toggle account status.' });
    }
    const id = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ success: false, message: 'Login account not found.' });
    }
    const target = await User.findById(id);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Login account not found.' });
    }
    if (isOwnUserDoc(target, req.user)) {
      return res.status(400).json({ success: false, message: 'You cannot deactivate your own active login account.' });
    }
    if (!canUserAccessBranch(req.user, target.branch)) {
      return res.status(403).json({ success: false, message: 'Access restricted: user belongs to another branch.' });
    }
    if (!isSuperAdminUser(req.user) && isTargetAdminTier(target)) {
      return res.status(403).json({ success: false, message: 'Only a Super Admin can toggle Admin-tier login accounts.' });
    }

    target.active = target.active === false;
    if (!target.active) {
      target.authKey = generateAuthKey();
    }
    await target.save();

    if (target.staffRef) {
      await Staff.updateOne({ _id: target.staffRef }, { $set: { createLogin: target.active } }).catch(() => {});
    }

    return res.status(200).json({
      success: true,
      message: `Login account '${target.username}' marked ${target.active ? 'Active' : 'Inactive'}.`,
      data: target
    });
  } catch (err) {
    return next(err);
  }
};

// DELETE /api/hr/logins/:id
export const deleteLogin = async (req, res, next) => {
  try {
    if (isPageOwnOnly(req.user, '/hr/logins')) {
      return res.status(403).json({ success: false, message: 'Own-Only login permission cannot delete accounts.' });
    }
    const id = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ success: false, message: 'Login account not found.' });
    }
    const target = await User.findById(id);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Login account not found.' });
    }
    if (isOwnUserDoc(target, req.user)) {
      return res.status(400).json({ success: false, message: 'You cannot delete your own active login account.' });
    }
    if (!canUserAccessBranch(req.user, target.branch)) {
      return res.status(403).json({ success: false, message: 'Access restricted: user belongs to another branch.' });
    }
    if (!isSuperAdminUser(req.user) && isTargetAdminTier(target)) {
      return res.status(403).json({ success: false, message: 'Only a Super Admin can delete Admin-tier login accounts.' });
    }

    const staffRef = target.staffRef;
    const uname = target.username;
    await User.deleteOne({ _id: target._id });

    if (staffRef) {
      await Staff.updateOne(
        { _id: staffRef },
        { $set: { createLogin: false, username: '' } }
      ).catch(() => {});
    }

    return res.status(200).json({
      success: true,
      message: `Login account '${uname}' deleted successfully.`
    });
  } catch (err) {
    return next(err);
  }
};
