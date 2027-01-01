import express from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User, { generateAuthKey } from '../models/User.js';
import PasswordResetToken from '../models/PasswordResetToken.js';
import { recordAudit } from '../utils/auditLogger.js';
import { TeamMember } from '../models/Workspace.js';
import { validateBranchSelection, resolveEffectiveAllowedBranches, userAllowedBranches, canUserWriteBranch } from '../utils/branchHelper.js';
import { checkRequestIpPolicy, extractClientIp } from '../utils/ipHelper.js';
import { ROLES, RBAC_PERMISSIONS, ROLE_ALLOWED_PAGES, generateToken, normalizeRole, resolveRolePolicy, isSuperAdminUser, JWT_SECRET, isTokenRevoked, revokeToken, SESSION_MAX_AGE_SECONDS } from '../middleware/rbac.js';

const router = express.Router();

// Secure cookies on every deployed (HTTPS) environment, not only production.
const SESSION_COOKIE = () => ({
  httpOnly: true,
  secure: ['production', 'staging'].includes(process.env.NODE_ENV),
  sameSite: 'lax',
  maxAge: 24 * 60 * 60 * 1000
});

/** Token from Authorization: Bearer, X-Auth-Key, the session cookie, or the body (in that order). */
const extractToken = (req) => {
  const authHeader = req.headers['authorization'];
  const authKeyHeader = req.headers['x-auth-key'];
  if (authHeader && authHeader.startsWith('Bearer ')) return authHeader.slice(7).trim();
  if (authKeyHeader && String(authKeyHeader).trim()) return String(authKeyHeader).trim();
  if (req.headers?.cookie) {
    const match = req.headers.cookie.match(/(?:^|;\s*)tessly_jwt=([^;]+)/);
    if (match) return decodeURIComponent(match[1]);
  }
  if (req.body?.token || req.body?.authKey) return String(req.body.token || req.body.authKey);
  return null;
};

/**
 * POST /api/auth/login
 * Validates username/email + password against MongoDB, returns signed JWT auth key
 */
router.post('/login', async (req, res) => {
  try {
    const { email, username, identifier: rawIdent, password } = req.body || {};
    const identifier = String(rawIdent || email || username || '').trim();

    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        error: 'Bad Request',
        message: 'Username/email and password are required.'
      });
    }

    // Lookup user by email or username (case-insensitive)
    const escaped = identifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`^${escaped}$`, 'i');
    const user = await User.findOne({
      $or: [{ email: rx }, { username: rx }]
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized',
        message: 'Invalid username/email or password.'
      });
    }

    if (user.active === false) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        code: 'ACCOUNT_DEACTIVATED',
        message: 'Account has been deactivated. Please contact administrator.'
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      await recordAudit(req, {
        action: 'LOGIN_FAILED',
        entityType: 'User',
        entityId: String(user._id),
        entityLabel: user.username || user.email,
        branch: user.branch || '',
        actor: user
      });
      return res.status(401).json({
        success: false,
        error: 'Unauthorized',
        message: 'Invalid username/email or password.'
      });
    }

    // Ensure authKey exists and update last login timestamp
    if (!user.authKey) {
      user.authKey = generateAuthKey();
    }
    user.lastLogin = new Date();
    await user.save();

    const roleId = user.roleId || null;
    const role = normalizeRole(user.role || user.accessLevel);
    const policy = await resolveRolePolicy(role, roleId);
    if (policy.inactive) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        code: 'ROLE_INACTIVE',
        message: `Role '${policy.role}' is currently inactive. Contact your administrator.`
      });
    }
    if (policy.roleId && (!user.roleId || String(user.roleId) !== String(policy.roleId))) {
      user.roleId = policy.roleId;
      await user.save().catch(() => {});
    }
    const effectiveBranches = resolveEffectiveAllowedBranches(user, policy);
    const ipCheck = await checkRequestIpPolicy({
      req,
      user: {
        ...user.toObject(),
        isSuperAdmin: Boolean(policy.isSuperAdmin),
        allowedBranches: effectiveBranches
      },
      purpose: 'login'
    });
    if (!ipCheck.allowed) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        code: 'IP_RESTRICTED',
        clientIp: ipCheck.clientIp,
        allowedBranches: ipCheck.branches || [],
        message: ipCheck.message
      });
    }

    const token = generateToken(user);
    const effectiveHasAll = effectiveBranches.some((b) => /^all(\s+branches)?$/i.test(String(b || '')));

    // Set HTTP-only session cookie
    res.cookie('tessly_jwt', token, SESSION_COOKIE());
    await recordAudit(req, {
      action: 'LOGIN_SUCCESS',
      entityType: 'User',
      entityId: String(user._id),
      entityLabel: user.name || user.username,
      branch: user.branch || '',
      actor: user,
      details: { role: policy.role }
    });

    return res.status(200).json({
      success: true,
      message: 'Authentication successful.',
      token: token,
      authKey: token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        name: user.name || user.username,
        phone: user.phone || '',
        branch: user.branch || '',
        branchIds: Array.isArray(user.branchIds) ? user.branchIds.map(String) : [],
        passwordChangedAt: user.passwordChangedAt || null,
        lastLogin: user.lastLogin || null,
        role: policy.role,
        roleId: policy.roleId ? String(policy.roleId) : (user.roleId ? String(user.roleId) : null),
        roleKey: policy.roleKey,
        accessLevel: policy.role,
        isCustomRole: Boolean(policy.isCustom),
        accessScope: effectiveHasAll ? 'global' : 'branch',
        branchUniversalAccess: policy.branchUniversalAccess !== false,
        branchLocked: !policy.isSuperAdmin && !effectiveHasAll && effectiveBranches.length === 1,
        hasFullAccess: Boolean(policy.hasFullAccess),
        isSuperAdmin: Boolean(policy.isSuperAdmin),
        allowRemoteAccess: Boolean(user.allowRemoteAccess),
        clientIp: ipCheck.clientIp || '',
        access: policy.access || {},
        allowedPages: policy.allowedPages,
        allowedClientSections: policy.allowedClientSections || [],
        allowedBranches: effectiveBranches,
        allowedBranchIds: Array.isArray(policy.allowedBranchIds) ? policy.allowedBranchIds.map(String) : [],
        permissions: policy.permissions
      }
    });
  } catch (error) {
    console.error('[Auth Error] /api/auth/login:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal Server Error',
      message: 'Sign-in failed due to a server error.'
    });
  }
});

/**
 * POST /api/auth/logout
 * Clears authentication session cookie
 */
router.post('/logout', async (req, res) => {
  // Revoke the presented token server-side so a copied/stolen token stops working immediately.
  // Signature is still verified (expiry ignored) so nobody can revoke arbitrary ids.
  // Prefer the token the tab itself holds (Authorization / X-Auth-Key): the session cookie is shared by
  // every tab, so a stale tab signing out must not revoke a newer session that now owns the cookie.
  const rawToken = extractToken(req);
  const cookieMatch = req.headers?.cookie?.match(/(?:^|;\s*)tessly_jwt=([^;]+)/);
  const cookieToken = cookieMatch ? decodeURIComponent(cookieMatch[1]) : null;
  if (rawToken) {
    try {
      const decoded = jwt.verify(rawToken, JWT_SECRET, { ignoreExpiration: true });
      if (decoded.jti) {
        await revokeToken(decoded);
      } else if (decoded.id && mongoose.Types.ObjectId.isValid(String(decoded.id))) {
        // Legacy token without a jti: rotate the user's auth key (signs out that user's older sessions).
        await User.updateOne({ _id: decoded.id }, { $set: { authKey: generateAuthKey() } });
      }
    } catch (err) {
      // Invalid token: nothing to revoke. Logout still succeeds and clears the cookie.
    }
  }
  // Clear the cookie only when it belongs to the session being signed out (or nothing else was sent).
  if (!cookieToken || cookieToken === rawToken) res.clearCookie('tessly_jwt');
  await recordAudit(req, {
    action: 'LOGOUT',
    entityType: 'User',
    entityId: req.user?.id ? String(req.user.id) : '',
    entityLabel: req.user?.name || req.user?.username || 'Session'
  });
  return res.status(200).json({
    success: true,
    message: 'Logged out successfully.'
  });
});

/**
 * POST /api/auth/forgot-password
 * Issues a time-limited reset token logged on the server (and emailed when SMTP is configured).
 */
router.post('/forgot-password', async (req, res) => {
  try {
    const rawIdent = String(req.body?.identifier || req.body?.email || req.body?.username || '').trim();
    if (!rawIdent) {
      return res.status(400).json({ success: false, message: 'Email or username is required' });
    }
    const esc = rawIdent.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`^${esc}$`, 'i');
    const user = await User.findOne({ $or: [{ email: rx }, { username: rx }] });
    if (user && user.active !== false) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      await PasswordResetToken.create({
        userId: user._id,
        tokenHash,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000)
      });
      console.info(`[Auth] Password reset link for ${user.username}: /login?resetToken=${rawToken}`);
      await recordAudit(req, {
        action: 'PASSWORD_RESET_REQUEST',
        entityType: 'User',
        entityId: String(user._id),
        entityLabel: user.username,
        actor: user
      });
    }
    return res.status(200).json({
      success: true,
      message: 'If the account exists, password reset instructions have been generated.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Could not process reset request' });
  }
});

/**
 * POST /api/auth/reset-password
 * Resets user password using token and revokes other active sessions via authKey rotation.
 */
router.post('/reset-password', async (req, res) => {
  try {
    const { token, newPassword } = req.body || {};
    const cleanTok = String(token || '').trim();
    const cleanPwd = String(newPassword || '');
    if (!cleanTok || cleanPwd.length < 6) {
      return res.status(400).json({ success: false, message: 'Valid reset token and password (min 6 chars) required' });
    }
    const tokenHash = crypto.createHash('sha256').update(cleanTok).digest('hex');
    const rec = await PasswordResetToken.findOne({ tokenHash, usedAt: null, expiresAt: { $gt: new Date() } });
    if (!rec) {
      return res.status(400).json({ success: false, message: 'Reset token is invalid or expired' });
    }
    const user = await User.findById(rec.userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User account not found' });
    }
    user.password = await bcrypt.hash(cleanPwd, 10);
    user.authKey = generateAuthKey(); // Revoke all other active sessions
    user.passwordChangedAt = new Date();
    await user.save();
    rec.usedAt = new Date();
    await rec.save();

    await recordAudit(req, {
      action: 'PASSWORD_RESET_COMPLETE',
      entityType: 'User',
      entityId: String(user._id),
      entityLabel: user.username,
      actor: user
    });
    return res.status(200).json({ success: true, message: 'Password updated. Please sign in.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Could not reset password' });
  }
});

/**
 * POST /api/auth/refresh
 * Validates current JWT / refresh token and mints renewed access token.
 * If token is expired or missing, returns 401 Unauthorized with REFRESH_TOKEN_EXPIRED code.
 */
router.post('/refresh', async (req, res) => {
  try {
    const rawToken = extractToken(req);

    if (!rawToken) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized',
        code: 'TOKEN_REQUIRED',
        message: 'No token provided for refresh.'
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(rawToken, JWT_SECRET);
    } catch (err) {
      res.clearCookie('tessly_jwt');
      return res.status(401).json({
        success: false,
        error: 'Unauthorized',
        code: 'REFRESH_TOKEN_EXPIRED',
        message: 'Refresh token expired or invalid. Please sign in again.'
      });
    }

    const insecure = process.env.NODE_ENV === 'test' || process.env.ALLOW_INSECURE_DEV_AUTH === 'true';
    if (await isTokenRevoked(decoded.jti)) {
      res.clearCookie('tessly_jwt');
      return res.status(401).json({
        success: false,
        error: 'Unauthorized',
        code: 'TOKEN_REVOKED',
        message: 'This session has been signed out. Please sign in again.'
      });
    }
    // Absolute session cap: refreshing cannot extend a session beyond SESSION_MAX_AGE from sign-in.
    const sessionStart = Number(decoded.sat || decoded.iat || 0);
    if (sessionStart && Math.floor(Date.now() / 1000) - sessionStart > SESSION_MAX_AGE_SECONDS) {
      res.clearCookie('tessly_jwt');
      return res.status(401).json({
        success: false,
        error: 'Unauthorized',
        code: 'SESSION_EXPIRED',
        message: 'Your session has expired. Please sign in again.'
      });
    }
    if (!insecure && !(decoded.id && mongoose.Types.ObjectId.isValid(String(decoded.id)))) {
      res.clearCookie('tessly_jwt');
      return res.status(401).json({
        success: false,
        error: 'Unauthorized',
        code: 'REFRESH_TOKEN_EXPIRED',
        message: 'Refresh token expired or invalid. Please sign in again.'
      });
    }

    // Verify user is active and authKey has not been revoked in database
    let dbUser = null;
    if (decoded.id && mongoose.Types.ObjectId.isValid(String(decoded.id))) {
      try {
        dbUser = await User.findById(decoded.id);
        if (!dbUser && (decoded.ak || !insecure)) {
          res.clearCookie('tessly_jwt');
          return res.status(401).json({
            success: false,
            error: 'Unauthorized',
            code: 'USER_NOT_FOUND',
            message: 'User account no longer exists. Please sign in again.'
          });
        }
        if (dbUser && dbUser.active === false) {
          res.clearCookie('tessly_jwt');
          return res.status(403).json({
            success: false,
            error: 'Forbidden',
            code: 'ACCOUNT_DEACTIVATED',
            message: 'Account has been deactivated. Please contact administrator.'
          });
        }
        if (dbUser && decoded.ak && dbUser.authKey && decoded.ak !== dbUser.authKey) {
          res.clearCookie('tessly_jwt');
          return res.status(401).json({
            success: false,
            error: 'Unauthorized',
            code: 'AUTH_KEY_REVOKED',
            message: 'Authentication key has been revoked. Please sign in again.'
          });
        }
      } catch (err) {}
    }

    const roleId = (dbUser && dbUser.roleId) || decoded.roleId || null;
    const role = normalizeRole((dbUser && (dbUser.role || dbUser.accessLevel)) || decoded.role || decoded.accessLevel);
    const policy = await resolveRolePolicy(role, roleId);
    if (policy.inactive) {
      res.clearCookie('tessly_jwt');
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        code: 'ROLE_INACTIVE',
        message: `Role '${policy.role}' is currently inactive.`
      });
    }
    const renewedUser = {
      _id: (dbUser && dbUser._id) || decoded.id || 'u1',
      username: (dbUser && dbUser.username) || decoded.username || 'user',
      name: (dbUser && dbUser.name) || decoded.name || 'User',
      email: (dbUser && dbUser.email) || decoded.email || '',
      phone: (dbUser && dbUser.phone) || decoded.phone || '',
      branch: (dbUser && dbUser.branch) || decoded.branch || '',
      branchIds: (dbUser && Array.isArray(dbUser.branchIds)) ? dbUser.branchIds : (decoded.branchIds || []),
      role: policy.role,
      roleId: policy.roleId || roleId || null,
      accessLevel: policy.role,
      allowRemoteAccess: Boolean(dbUser && dbUser.allowRemoteAccess),
      authKey: (dbUser && dbUser.authKey) || decoded.ak
    };

    const effectiveBranches = resolveEffectiveAllowedBranches(renewedUser, policy);
    const refreshIpCheck = await checkRequestIpPolicy({
      req,
      user: {
        ...renewedUser,
        isSuperAdmin: Boolean(policy.isSuperAdmin),
        allowedBranches: effectiveBranches
      },
      purpose: 'api'
    });
    if (!refreshIpCheck.allowed) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        code: 'IP_RESTRICTED',
        clientIp: refreshIpCheck.clientIp,
        allowedBranches: refreshIpCheck.branches || [],
        message: refreshIpCheck.message
      });
    }

    const newToken = generateToken(renewedUser, { sessionStart: decoded.sat || decoded.iat });
    const effectiveHasAll = effectiveBranches.some((b) => /^all(\s+branches)?$/i.test(String(b || '')));

    res.cookie('tessly_jwt', newToken, SESSION_COOKIE());

    return res.status(200).json({
      success: true,
      message: 'Token refreshed successfully.',
      token: newToken,
      authKey: newToken,
      expiresIn: 24 * 60 * 60 * 1000,
      user: {
        id: renewedUser._id,
        username: renewedUser.username,
        email: renewedUser.email,
        name: renewedUser.name,
        phone: renewedUser.phone || '',
        branch: renewedUser.branch || '',
        branchIds: Array.isArray(renewedUser.branchIds) ? renewedUser.branchIds.map(String) : [],
        role: policy.role,
        roleId: policy.roleId ? String(policy.roleId) : null,
        roleKey: policy.roleKey,
        accessLevel: policy.role,
        isCustomRole: Boolean(policy.isCustom),
        accessScope: effectiveHasAll ? 'global' : 'branch',
        branchUniversalAccess: policy.branchUniversalAccess !== false,
        branchLocked: !policy.isSuperAdmin && !effectiveHasAll && effectiveBranches.length === 1,
        hasFullAccess: Boolean(policy.hasFullAccess),
        isSuperAdmin: Boolean(policy.isSuperAdmin),
        allowRemoteAccess: Boolean(renewedUser.allowRemoteAccess),
        clientIp: refreshIpCheck.clientIp || '',
        access: policy.access || {},
        allowedPages: policy.allowedPages,
        allowedClientSections: policy.allowedClientSections || [],
        allowedBranches: effectiveBranches,
        allowedBranchIds: Array.isArray(policy.allowedBranchIds) ? policy.allowedBranchIds.map(String) : [],
        permissions: policy.permissions
      }
    });
  } catch (error) {
    console.error('[Auth Error] /api/auth/refresh:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal Server Error',
      message: 'Session refresh failed due to a server error.'
    });
  }
});

/**
 * GET /api/auth/me & GET /api/auth/verify
 * Validates current auth key / JWT and returns authoritative user, role, allowed pages, and permissions
 */
const handleSessionInfo = (req, res) => {
  const user = req.user || {
    id: 'u1',
    username: 'admin',
    name: 'Authenticated User',
    role: ROLES.ADMIN,
    accessLevel: ROLES.ADMIN,
    allowedPages: ROLE_ALLOWED_PAGES[ROLES.ADMIN],
    permissions: RBAC_PERMISSIONS[ROLES.ADMIN]
  };
  const role = normalizeRole(user.role || user.accessLevel);

  res.status(200).json({
    success: true,
    valid: true,
    authenticated: true,
    authKeyValid: !!user.tokenValidated,
    user: {
      id: user.id || user._id,
      username: user.username || '',
      name: user.name,
      email: user.email || '',
      phone: user.phone || '',
      branch: user.branch || '',
      branchIds: Array.isArray(user.branchIds) ? user.branchIds.map(String) : [],
      passwordChangedAt: user.passwordChangedAt || null,
      lastLogin: user.lastLogin || null,
      role: role,
      roleId: user.roleId ? String(user.roleId) : null,
      roleKey: user.roleKey || role.toLowerCase().replace(/[^a-z0-9]/g, ''),
      accessLevel: role,
      isCustomRole: Boolean(user.isCustomRole),
      accessScope: user.accessScope || 'global',
      branchUniversalAccess: user.branchUniversalAccess !== false,
      branchLocked: Boolean(user.branchLocked),
      hasFullAccess: Boolean(user.hasFullAccess),
      isSuperAdmin: Boolean(user.isSuperAdmin),
      allowRemoteAccess: Boolean(user.allowRemoteAccess),
      clientIp: extractClientIp(req) || '',
      access: user.access || {},
      tokenValidated: !!user.tokenValidated,
      authKeyValid: !!user.tokenValidated,
      allowedPages: user.allowedPages || ROLE_ALLOWED_PAGES[role] || ROLE_ALLOWED_PAGES[ROLES.STAFF],
      allowedClientSections: user.allowedClientSections || [],
      allowedBranches: user.allowedBranches || ['All Branches'],
      allowedBranchIds: Array.isArray(user.allowedBranchIds) ? user.allowedBranchIds.map(String) : [],
      permissions: user.permissions || RBAC_PERMISSIONS[role]
    }
  });
};

router.get('/me', handleSessionInfo);
router.get('/verify', handleSessionInfo);

/**
 * PUT/PATCH /api/auth/profile
 * Persists authenticated user profile fields (name, username, email, phone, password) in MongoDB
 * and synchronizes corresponding workspace TeamMember details.
 */
const handleProfileUpdate = async (req, res) => {
  try {
    const authUser = req.user || {};
    const { name, username, email, phone, branch, password } = req.body || {};

    const cleanName = String(name || '').trim();
    const cleanUsername = String(username || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPhone = String(phone || '').trim();

    let resolvedBranch = undefined;
    if (branch !== undefined) {
      const branchRes = await validateBranchSelection(branch, {
        allowAll: false,
        required: true,
        defaultToPrimary: false
      });
      if (!branchRes.ok) {
        return res.status(400).json({ success: false, message: branchRes.message });
      }
      if (!isSuperAdminUser(authUser) && userAllowedBranches(authUser) && !canUserWriteBranch(authUser, branchRes.branch)) {
        return res.status(403).json({
          success: false,
          code: 'BRANCH_ACCESS_DENIED',
          message: `Access restricted: your login branch is locked and cannot be changed to '${branchRes.branch}'.`
        });
      }
      resolvedBranch = branchRes.branch;
    }

    if (!cleanName) {
      return res.status(400).json({ success: false, message: 'Full name is required.' });
    }
    if (!cleanUsername) {
      return res.status(400).json({ success: false, message: 'Username is required.' });
    }
    if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'A valid email is required.' });
    }
    if (cleanPhone && !/^[+()\-\s\d]{7,18}$/.test(cleanPhone)) {
      return res.status(400).json({ success: false, message: 'Enter a valid phone number.' });
    }
    if (password !== undefined && password !== '' && String(password).length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
    }

    let dbUser = null;
    if (authUser.id && mongoose.Types.ObjectId.isValid(String(authUser.id))) {
      dbUser = await User.findById(authUser.id);
    }
    if (!dbUser && authUser.username) {
      const escU = String(authUser.username).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      dbUser = await User.findOne({ username: new RegExp(`^${escU}$`, 'i') });
    }
    if (!dbUser && authUser.email) {
      const escE = String(authUser.email).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      dbUser = await User.findOne({ email: new RegExp(`^${escE}$`, 'i') });
    }

    if (!dbUser) {
      return res.status(404).json({ success: false, message: 'Authenticated user record not found in database.' });
    }

    const escNextUsername = cleanUsername.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const clashUsername = await User.findOne({
      _id: { $ne: dbUser._id },
      username: new RegExp(`^${escNextUsername}$`, 'i')
    }).lean();
    if (clashUsername) {
      return res.status(409).json({ success: false, message: 'That username is already in use by another account.' });
    }

    const escNextEmail = cleanEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const clashEmail = await User.findOne({
      _id: { $ne: dbUser._id },
      email: new RegExp(`^${escNextEmail}$`, 'i')
    }).lean();
    if (clashEmail) {
      return res.status(409).json({ success: false, message: 'That email is already linked to another account.' });
    }

    const prevEmail = String(dbUser.email || '').trim().toLowerCase();
    const prevName = String(dbUser.name || '').trim();

    dbUser.name = cleanName;
    dbUser.username = cleanUsername;
    dbUser.email = cleanEmail;
    dbUser.phone = cleanPhone;
    if (resolvedBranch !== undefined) dbUser.branch = resolvedBranch;
    if (password && String(password).length >= 6) {
      dbUser.password = bcrypt.hashSync(String(password), 10);
      dbUser.passwordChangedAt = new Date();
    }
    await dbUser.save();

    // Sync workspace TeamMember directory record if matched by prior email or name
    const tmFilter = prevEmail
      ? { email: new RegExp(`^${prevEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
      : (prevName ? { name: prevName } : null);
    if (tmFilter) {
      const tmUpdate = { name: cleanName, email: cleanEmail };
      if (resolvedBranch !== undefined) tmUpdate.branch = resolvedBranch;
      await TeamMember.updateOne(tmFilter, { $set: tmUpdate });
    }

    const role = normalizeRole(dbUser.role || dbUser.accessLevel);
    const policy = await resolveRolePolicy(role, dbUser.roleId || null);
    const newToken = generateToken(dbUser);
    const effectiveBranches = resolveEffectiveAllowedBranches(dbUser, policy);
    const effectiveHasAll = effectiveBranches.some((b) => /^all(\s+branches)?$/i.test(String(b || '')));
    res.cookie('tessly_jwt', newToken, SESSION_COOKIE());

    return res.status(200).json({
      success: true,
      message: password ? 'Profile saved and password updated.' : 'Profile saved to MongoDB.',
      token: newToken,
      authKey: newToken,
      user: {
        id: dbUser._id,
        username: dbUser.username,
        name: dbUser.name,
        email: dbUser.email,
        phone: dbUser.phone || '',
        branch: dbUser.branch || '',
        branchIds: Array.isArray(dbUser.branchIds) ? dbUser.branchIds.map(String) : [],
        passwordChangedAt: dbUser.passwordChangedAt || null,
        lastLogin: dbUser.lastLogin || null,
        role: policy.role,
        roleId: policy.roleId ? String(policy.roleId) : (dbUser.roleId ? String(dbUser.roleId) : null),
        accessLevel: policy.role,
        isCustomRole: Boolean(policy.isCustom),
        accessScope: effectiveHasAll ? 'global' : 'branch',
        branchLocked: !policy.isSuperAdmin && !effectiveHasAll && effectiveBranches.length === 1,
        allowRemoteAccess: Boolean(dbUser.allowRemoteAccess),
        clientIp: extractClientIp(req) || '',
        allowedPages: policy.allowedPages,
        allowedBranches: effectiveBranches,
        allowedBranchIds: Array.isArray(policy.allowedBranchIds) ? policy.allowedBranchIds.map(String) : [],
        permissions: policy.permissions
      }
    });
  } catch (error) {
    console.error('[Auth Error] PUT /api/auth/profile:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal Server Error',
      message: 'Failed to update profile.'
    });
  }
};

router.put('/profile', handleProfileUpdate);
router.patch('/profile', handleProfileUpdate);

/**
 * GET /api/auth/roles
 * Returns full RBAC roles, allowed pages, and permissions matrix
 */
router.get('/roles', (req, res) => {
  res.status(200).json({
    success: true,
    roles: Object.values(ROLES),
    matrix: RBAC_PERMISSIONS,
    allowedPages: ROLE_ALLOWED_PAGES,
    descriptions: {
      [ROLES.ADMIN]: 'Super-administrator with full access to all modules, masters, financial records, salary, payroll and platform settings.',
      [ROLES.MANAGER]: 'Operational manager with access to workspace, deals, clients, basic HR (attendance/leaves/shifts), accounts and reports.',
      [ROLES.STAFF]: 'Frontline staff member with access strictly restricted to sales desk workspace (dashboard, deals, clients, calendar, inbox).'
    }
  });
});

export default router;
