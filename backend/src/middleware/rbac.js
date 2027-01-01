/**
 * Role-Based Access Control (RBAC) Middleware & Permission Enforcement
 * Aedentek CRM — Platform Security Layer
 */

import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Role from '../models/Role.js';
import RevokedToken from '../models/RevokedToken.js';
import {
  ADMIN_ONLY_PAGES,
  READ_ONLY_PAGES,
  SHARED_MASTER_PAGES,
  OWN_SCOPABLE_PAGES,
  ALL_CATALOG_PATHS,
  CLIENT_SECTION_IDS,
  normalizeClientSections
} from '../config/pages.js';
import { resolveEffectiveAllowedBranches } from '../utils/branchHelper.js';
import { checkRequestIpPolicy } from '../utils/ipHelper.js';

// Deployed environments must provide their own secret: the fallback below is public (it is in this file).
if (!process.env.JWT_SECRET && ['production', 'staging'].includes(process.env.NODE_ENV)) {
  throw new Error('[Security] JWT_SECRET must be set when NODE_ENV is production or staging. Refusing to start.');
}
export const JWT_SECRET = process.env.JWT_SECRET || 'aedentek-crm-secure-jwt-secret-key-2026';

if (!process.env.JWT_SECRET && process.env.NODE_ENV !== 'test') {
  console.warn('[Security] JWT_SECRET is not set — tokens are signed with the built-in development secret. Set JWT_SECRET in the environment before deploying.');
}

// Absolute session lifetime: a session can be refreshed until this long after the original sign-in.
export const SESSION_MAX_AGE_SECONDS = Number(process.env.SESSION_MAX_AGE_SECONDS) || 7 * 24 * 60 * 60;

/** True when this token id was signed out. DB errors fail open only for availability of reads. */
export const isTokenRevoked = async (jti) => {
  if (!jti || mongoose.connection.readyState !== 1) return false;
  return Boolean(await RevokedToken.exists({ jti }));
};

/** Records a signed-out token until its natural expiry. */
export const revokeToken = async (decoded) => {
  if (!decoded?.jti) return false;
  const expiresAt = new Date((decoded.exp ? decoded.exp * 1000 : Date.now() + 24 * 60 * 60 * 1000));
  await RevokedToken.updateOne(
    { jti: decoded.jti },
    { $setOnInsert: { jti: decoded.jti, userId: String(decoded.id || ''), expiresAt } },
    { upsert: true }
  );
  return true;
};

export const ROLES = {
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  STAFF: 'Staff'
};

// Role hierarchy rank (higher number = greater privileges)
export const ROLE_HIERARCHY = {
  [ROLES.ADMIN]: 3,
  [ROLES.MANAGER]: 2,
  [ROLES.STAFF]: 1
};

// Comprehensive module permissions matrix
export const RBAC_PERMISSIONS = {
  [ROLES.ADMIN]: {
    workspace: { read: true, write: true, delete: true },
    finance: { read: true, write: true, delete: true, settings: true },
    accounts: { read: true, write: true, delete: true, reports: true },
    hr: { read: true, write: true, delete: true, payroll: true, salary: true },
    masters: { read: true, write: true, delete: true },
    settings: { read: true, write: true, reset: true },
    team: { read: true, write: true }
  },
  [ROLES.MANAGER]: {
    workspace: { read: true, write: true, delete: true },
    finance: { read: true, write: true, delete: false, settings: false },
    accounts: { read: true, write: true, delete: false, reports: true },
    hr: { read: true, write: true, delete: false, payroll: false, salary: false },
    masters: { read: false, write: false, delete: false },
    settings: { read: false, write: false, reset: false },
    team: { read: true, write: false }
  },
  [ROLES.STAFF]: {
    workspace: { read: true, write: true, delete: false },
    finance: { read: false, write: false, delete: false, settings: false },
    accounts: { read: false, write: false, delete: false, reports: false },
    hr: { read: false, write: false, delete: false, payroll: false, salary: false },
    masters: { read: false, write: false, delete: false },
    settings: { read: false, write: false, reset: false },
    team: { read: false, write: false }
  }
};

// Explicit page/route access matrix per role (mirrors frontend route guard)
export const ROLE_ALLOWED_PAGES = {
  [ROLES.ADMIN]: [
    '/today', '/clients', '/tasks', '/projects', '/deals', '/reports', '/inbox', '/team-chat', '/social-calendar', '/calendar', '/outreach',
    '/finance', '/finance/settings', '/accounts', '/hr', '/hr/staff', '/hr/offer-letters',
    '/hr/attendance', '/hr/daily-reports', '/hr/leave', '/hr/salary', '/hr/advances', '/hr/adjustments', '/hr/payroll',
    '/masters', '/hr/branches', '/hr/shifts', '/hr/leave-types', '/hr/roles', '/hr/offer-letter-templates',
    '/clients/service-types', '/clients/project-stages', '/accounts/expense-categories', '/accounts/expense-types', '/accounts/asset-categories',
    '/team', '/hr/logins', '/library', '/settings', '/audit-log', '/profile', '/support'
  ],
  [ROLES.MANAGER]: [
    '/today', '/clients', '/tasks', '/projects', '/deals', '/reports', '/inbox', '/team-chat', '/social-calendar', '/calendar', '/outreach',
    '/finance', '/accounts', '/hr', '/hr/staff', '/hr/offer-letters', '/hr/attendance', '/hr/daily-reports', '/hr/leave',
    '/team', '/library', '/profile', '/support'
  ],
  [ROLES.STAFF]: [
    '/today', '/clients', '/tasks', '/projects', '/deals', '/reports', '/inbox', '/team-chat', '/social-calendar', '/calendar', '/outreach',
    '/hr', '/hr/attendance', '/hr/daily-reports', '/library', '/profile', '/support'
  ]
};

/**
 * Normalizes built-in role inputs while preserving Branch Admin & custom role names verbatim
 */
export const normalizeRole = (rawRole) => {
  if (!rawRole || typeof rawRole !== 'string') return ROLES.STAFF;
  const trimmed = rawRole.trim();
  if (!trimmed) return ROLES.STAFF;
  const lower = trimmed.toLowerCase();
  if (lower === 'branch admin' || lower === 'branchadmin') return 'Branch Admin';
  if (lower === 'admin' || lower === 'administrator' || lower === 'superadmin' || lower === 'super admin') return ROLES.ADMIN;
  if (lower === 'manager' || lower === 'branch manager' || lower === 'coordinator') return ROLES.MANAGER;
  if (lower === 'staff') return ROLES.STAFF;
  return trimmed;
};

export const hasFullAccessGrant = (subject) => {
  if (!subject) return false;
  if (subject.hasFullAccess === true) return true;
  if (Array.isArray(subject.permissionTokens) && subject.permissionTokens.includes('*')) return true;
  const r = String(subject.role || subject.name || '').trim().toLowerCase();
  const k = String(subject.roleKey || subject.key || subject.slug || '').trim().toLowerCase();
  return r === 'admin' || r === 'super admin' || k === 'admin' || k === 'branchadmin';
};

export const isSuperAdminUser = (user) => {
  if (!user) return false;
  if (!hasFullAccessGrant(user)) return false;
  const k = String(user.roleKey || user.key || user.slug || '').trim().toLowerCase();
  const r = String(user.role || user.name || '').trim().toLowerCase();
  if (k === 'branchadmin' || r === 'branch admin') return false;
  if (k && k !== 'admin') return false;
  if (!k && r !== 'admin' && r !== 'super admin' && r !== 'superadmin') return false;
  if (user.isCustomRole) return false;
  if (user.accessScope === 'branch') return false;
  const brs = Array.isArray(user.allowedBranches) ? user.allowedBranches : (Array.isArray(user.branches) ? user.branches : []);
  if (brs.length > 0 && !brs.some((b) => /^all(\s+branches)?$/i.test(String(b || '')))) return false;
  return true;
};

/**
 * Authoritative Page-Wise Action Resolution Order:
 * 1. Inactive user or inactive role -> Deny
 * 2. Admin-only pages (/settings, /hr/roles) -> Super Admin only
 * 3. Shared master pages -> non-Super Admins only view (when granted), never edit/delete
 * 4. Read-only pages (/today) -> edit/delete always denied
 * 5. Explicit role.access[page] entry (Always wins, even when hasFullAccess === true)
 * 6. Universal full access fallback (hasFullAccess / Super Admin)
 * 7. Legacy allowedPages fallback
 */
export const pageAccess = (user, page, action = 'view') => {
  if (!user || user.active === false || user.roleInactive) return false;
  const p = String(page || '').trim();
  if (!p) return false;

  const isSA = isSuperAdminUser(user);
  if (ADMIN_ONLY_PAGES.has(p)) return isSA;
  if (READ_ONLY_PAGES.has(p) && (action === 'edit' || action === 'delete')) return false;
  if (SHARED_MASTER_PAGES.has(p) && action !== 'view' && !isSA) return false;

  const accessMap = user.access && typeof user.access === 'object' ? user.access : null;
  const entry = accessMap ? accessMap[p] : null;
  if (entry && typeof entry === 'object') {
    if (action !== 'view' && !entry.view) return false;
    if (action === 'own') return OWN_SCOPABLE_PAGES.has(p) ? Boolean(entry.own) : false;
    return Boolean(entry[action]);
  }

  if (isSA || hasFullAccessGrant(user)) {
    return action !== 'own';
  }

  const pages = Array.isArray(user.allowedPages) ? user.allowedPages : [];
  if (!pages.includes(p)) return false;
  if (action === 'view') return true;
  if (action === 'own') {
    return OWN_SCOPABLE_PAGES.has(p) && user.accessScope === 'branch' && user.branchUniversalAccess === false;
  }
  if (action === 'edit') return true;
  if (action === 'delete') {
    const r = String(user.role || '').toLowerCase();
    if (r === 'manager') {
      return ['/clients', '/projects', '/deals', '/inbox', '/calendar', '/outreach'].includes(p);
    }
    return false;
  }
  return false;
};

export const isPageOwnOnly = (user, page) => {
  if (!user || isSuperAdminUser(user)) return false;
  if (!OWN_SCOPABLE_PAGES.has(page)) return false;
  const entry = user.access && typeof user.access === 'object' ? user.access[page] : null;
  if (entry && typeof entry.own === 'boolean') return entry.own;
  return user.accessScope === 'branch' && user.branchUniversalAccess === false;
};

/**
 * Resolves live policy (allowedPages, access matrix, branch scope, full-access flags) from MongoDB,
 * falling back to static defaults when DB is unavailable or no role doc exists.
 */
export const resolveRolePolicy = async (roleName, roleId = null) => {
  const role = normalizeRole(roleName);
  const fallbackPages = ROLE_ALLOWED_PAGES[role] || ROLE_ALLOWED_PAGES[ROLES.STAFF];
  const fallbackPerms = RBAC_PERMISSIONS[role] || RBAC_PERMISSIONS[ROLES.STAFF];
  const defaultKey = role.toLowerCase().replace(/[^a-z0-9]/g, '') || 'staff';
  const defaultFull = role === ROLES.ADMIN;

  if (mongoose.connection.readyState !== 1) {
    return {
      roleId: '',
      role,
      roleKey: defaultKey,
      allowedPages: fallbackPages,
      allowedBranches: ['All Branches'],
      allowedBranchIds: [],
      accessScope: 'global',
      branchUniversalAccess: true,
      hasFullAccess: defaultFull,
      isSuperAdmin: defaultFull,
      access: {},
      allowedClientSections: [...CLIENT_SECTION_IDS],
      permissions: fallbackPerms,
      isCustom: !ROLE_ALLOWED_PAGES[role],
      inactive: false
    };
  }
  try {
    let doc = null;
    if (roleId && mongoose.Types.ObjectId.isValid(String(roleId))) {
      doc = await Role.findById(roleId).lean();
    }
    if (!doc) {
      const escaped = role.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      doc = await Role.findOne({
        $or: [{ name: new RegExp(`^${escaped}$`, 'i') }, { key: role.toLowerCase() }]
      }).lean();
    }
    if (doc) {
      const inactive = doc.isActive === false || doc.status === 'Inactive';
      const branches = Array.isArray(doc.branches) && doc.branches.length ? doc.branches : ['All Branches'];
      const scope = doc.accessScope || (branches.some((b) => /^all(\s+branches)?$/i.test(String(b))) ? 'global' : 'branch');
      const full = Boolean(doc.hasFullAccess || (Array.isArray(doc.permissionTokens) && doc.permissionTokens.includes('*')) || doc.slug === 'admin');
      const sa = full && scope === 'global' && doc.key !== 'branchadmin' && String(doc.name).toLowerCase() !== 'branch admin';
      const hasClientsInDoc = full || (Array.isArray(doc.allowedPages) && doc.allowedPages.includes('/clients'));
      const hasExplicitSections = Array.isArray(doc.allowedClientSections) && doc.allowedClientSections.length > 0;
      const clientSections = full
        ? [...CLIENT_SECTION_IDS]
        : (hasExplicitSections
            ? normalizeClientSections(doc.allowedClientSections)
            : (hasClientsInDoc ? [...CLIENT_SECTION_IDS] : []));
      return {
        roleId: doc._id ? String(doc._id) : '',
        role: doc.name,
        roleKey: doc.key || doc.slug || defaultKey,
        allowedPages: Array.isArray(doc.allowedPages) && doc.allowedPages.length ? doc.allowedPages : fallbackPages,
        allowedClientSections: clientSections,
        allowedBranches: branches,
        allowedBranchIds: Array.isArray(doc.branchIds) ? doc.branchIds.map(String) : [],
        accessScope: scope,
        branchUniversalAccess: doc.branchUniversalAccess !== false,
        hasFullAccess: full,
        permissionTokens: Array.isArray(doc.permissionTokens) ? doc.permissionTokens : (full ? ['*'] : []),
        isSuperAdmin: sa,
        access: doc.access && typeof doc.access === 'object' ? doc.access : {},
        permissions: doc.permissions || fallbackPerms,
        isCustom: !doc.isSystem,
        baseRole: doc.baseRole || ROLES.STAFF,
        inactive
      };
    }
  } catch {}
  return {
    roleId: '',
    role,
    roleKey: defaultKey,
    allowedPages: fallbackPages,
    allowedBranches: ['All Branches'],
    allowedBranchIds: [],
    accessScope: 'global',
    branchUniversalAccess: true,
    hasFullAccess: defaultFull,
    permissionTokens: defaultFull ? ['*'] : [],
    isSuperAdmin: defaultFull,
    access: {},
    allowedClientSections: [...CLIENT_SECTION_IDS],
    permissions: fallbackPerms,
    isCustom: !ROLE_ALLOWED_PAGES[role],
    inactive: false
  };
};

/**
 * Generates a signed JWT auth key for an authenticated user
 */
export const generateToken = (user, { sessionStart } = {}) => {
  const role = normalizeRole(user.role || user.accessLevel);
  const payload = {
    jti: crypto.randomUUID(),
    // Original sign-in time; carried through refreshes to cap the total session lifetime.
    sat: Number(sessionStart) || Math.floor(Date.now() / 1000),
    id: user._id ? String(user._id) : (user.id || 'u1'),
    username: user.username || user.email || 'user',
    name: user.name || 'User',
    email: user.email || '',
    roleId: user.roleId ? String(user.roleId) : '',
    role: role,
    accessLevel: role
  };
  if (user.authKey) {
    payload.ak = user.authKey;
  }
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '24h' });
};

/**
 * Extracts and validates auth key (Authorization Bearer, X-Auth-Key header, or HTTP-only Cookie)
 * and sets authoritative user role & permissions on req.user.
 */
export const authenticateUser = async (req, res, next) => {
  // Public endpoints (login, logout, refresh, health) never reject on stale or expired tokens.
  // Match the exact request path (query string excluded) so "?x=/api/auth/login" cannot skip auth.
  const reqPath = String(req.originalUrl || req.url || '').split('?')[0].replace(/\/+$/, '');
  const PUBLIC_PATHS = ['/api/auth/login', '/api/auth/logout', '/api/auth/refresh', '/api/auth/forgot-password', '/api/auth/reset-password', '/api/health'];
  if (PUBLIC_PATHS.includes(reqPath)) {
    return next();
  }

  // Header/query role hints, mock tokens and the implicit Admin fallback exist only for the
  // automated test suites. Outside NODE_ENV=test the role always comes from a verified JWT auth key.
  const allowInsecureAuth = process.env.NODE_ENV === 'test' || process.env.ALLOW_INSECURE_DEV_AUTH === 'true';

  const roleHeader = req.headers['x-user-role'] || req.headers['x-access-level'];
  const authHeader = req.headers['authorization'];
  const authKeyHeader = req.headers['x-auth-key'];
  const queryRole = req.query?.role;
  let userId = allowInsecureAuth ? (req.headers['x-user-id'] || 'u1') : null;
  let userName = allowInsecureAuth ? (req.headers['x-user-name'] || 'Authenticated User') : 'Authenticated User';
  let userUsername = '';
  let userEmail = '';
  let userPhone = '';
  let passwordChangedAt = null;
  let lastLogin = null;

  let detectedRole = null;
  let tokenValidated = false;

  let rawToken = null;
  const isBearerHeader = !!(authHeader && authHeader.startsWith('Bearer '));
  const isAuthKeyHeader = !!(authKeyHeader && String(authKeyHeader).trim());
  const isSsePath = reqPath === '/api/events' || reqPath === '/api/realtime';
  const isExplicitHeader = isBearerHeader || isAuthKeyHeader;

  if (isBearerHeader) {
    rawToken = authHeader.slice(7).trim();
  } else if (isAuthKeyHeader) {
    rawToken = String(authKeyHeader).trim();
  } else if (isSsePath && typeof req.query?.token === 'string' && req.query.token.trim()) {
    rawToken = req.query.token.trim();
  } else if (req.headers?.cookie) {
    const match = req.headers.cookie.match(/(?:^|;\s*)tessly_jwt=([^;]+)/);
    if (match) rawToken = decodeURIComponent(match[1]);
  }

  // 1. Bearer header, X-Auth-Key header, or cookie token
  if (rawToken) {
    const lowerTok = rawToken.toLowerCase();
    if (allowInsecureAuth && (rawToken === 'admin-token' || lowerTok.includes('admin-mock'))) {
      detectedRole = ROLES.ADMIN;
    } else if (allowInsecureAuth && (rawToken === 'manager-token' || lowerTok.includes('manager-mock'))) {
      detectedRole = ROLES.MANAGER;
    } else if (allowInsecureAuth && (rawToken === 'staff-token' || lowerTok.includes('staff-mock'))) {
      detectedRole = ROLES.STAFF;
    } else {
      // Cryptographically verify signed JWT auth key. The signed + DB-backed role is authoritative:
      // client-supplied X-User-Role / X-Access-Level headers can never raise it.
      try {
        const decoded = jwt.verify(rawToken, JWT_SECRET);
        if (await isTokenRevoked(decoded.jti)) {
          res.clearCookie('tessly_jwt');
          return res.status(401).json({
            success: false,
            error: 'Unauthorized',
            code: 'TOKEN_REVOKED',
            message: 'This session has been signed out. Please sign in again.'
          });
        }
        // Outside the test harness every token must belong to a real, persisted user.
        if (!allowInsecureAuth && mongoose.connection.readyState === 1 &&
            !(decoded.id && mongoose.Types.ObjectId.isValid(String(decoded.id)))) {
          return res.status(401).json({
            success: false,
            error: 'Unauthorized',
            code: 'INVALID_TOKEN',
            message: 'Authentication key is invalid or expired.'
          });
        }
        detectedRole = normalizeRole(
          allowInsecureAuth ? (roleHeader || decoded.role || decoded.accessLevel) : (decoded.role || decoded.accessLevel)
        );
        var detectedRoleId = decoded.roleId || null;
        userId = decoded.id || decoded.userId || userId;
        userUsername = decoded.username || '';
        userName = decoded.name || decoded.username || userName;
        userEmail = decoded.email || '';
        tokenValidated = true;

        // Live database verification for real persisted users (checks active status, authKey revocation, and role sync)
        if (userId && mongoose.Types.ObjectId.isValid(String(userId)) && mongoose.connection.readyState === 1) {
          const dbUser = await User.findById(userId).select('username name email phone branch branchIds allBranches roleId role accessLevel active authKey allowRemoteAccess passwordChangedAt lastLogin');
          if (!dbUser) {
            if (decoded.ak || !allowInsecureAuth) {
              res.clearCookie('tessly_jwt');
              return res.status(401).json({
                success: false,
                error: 'Unauthorized',
                code: 'USER_NOT_FOUND',
                message: 'User account no longer exists. Please sign in again.'
              });
            }
          } else {
            if (dbUser.active === false) {
              res.clearCookie('tessly_jwt');
              return res.status(401).json({
                success: false,
                error: 'Unauthorized',
                code: 'ACCOUNT_DEACTIVATED',
                message: 'Account has been deactivated. Please contact administrator.'
              });
            }
            if (decoded.ak && dbUser.authKey && decoded.ak !== dbUser.authKey) {
              res.clearCookie('tessly_jwt');
              return res.status(401).json({
                success: false,
                error: 'Unauthorized',
                code: 'AUTH_KEY_REVOKED',
                message: 'Authentication key has been revoked or rotated. Please sign in again.'
              });
            }
            if (!allowInsecureAuth || !roleHeader) {
              detectedRole = normalizeRole(dbUser.role || dbUser.accessLevel);
              if (dbUser.roleId) detectedRoleId = String(dbUser.roleId);
            }
            userUsername = dbUser.username || userUsername;
            userName = dbUser.name || dbUser.username || userName;
            userEmail = dbUser.email || userEmail;
            userPhone = dbUser.phone || '';
            var userBranch = dbUser.branch || '';
            var userBranchIds = Array.isArray(dbUser.branchIds) ? dbUser.branchIds.map(String) : [];
            var userAllowRemoteAccess = Boolean(dbUser.allowRemoteAccess);
            passwordChangedAt = dbUser.passwordChangedAt || null;
            lastLogin = dbUser.lastLogin || null;
          }
        }
      } catch (err) {
        // If an explicit Authorization or X-Auth-Key header with invalid JWT was sent, reject with 401
        if (isExplicitHeader) {
          return res.status(401).json({
            success: false,
            error: 'Unauthorized',
            code: 'INVALID_TOKEN',
            message: 'Authentication key is invalid or expired.'
          });
        }
        // If from cookie, clear stale cookie and continue
        res.clearCookie('tessly_jwt');
      }
    }
  }

  if (!detectedRole) {
    if (!allowInsecureAuth) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized',
        code: 'AUTH_REQUIRED',
        message: 'Authentication required. Please sign in.'
      });
    }
    // Test-only fallbacks: role header, ?role= query, then Admin.
    if (roleHeader) detectedRole = normalizeRole(roleHeader);
    else if (queryRole) detectedRole = normalizeRole(queryRole);
    else detectedRole = ROLES.ADMIN;
  }

  const policy = await resolveRolePolicy(detectedRole, (allowInsecureAuth && roleHeader) ? null : (typeof detectedRoleId !== 'undefined' ? detectedRoleId : null));

  if (policy.inactive) {
    res.clearCookie('tessly_jwt');
    return res.status(403).json({
      success: false,
      error: 'Forbidden',
      code: 'ROLE_INACTIVE',
      message: `Access denied: Role '${policy.role}' is currently inactive.`
    });
  }

  const cleanUserBranch = typeof userBranch === 'string' ? userBranch : '';
  const effectiveBranches = resolveEffectiveAllowedBranches(
    { branch: cleanUserBranch, isSuperAdmin: Boolean(policy.isSuperAdmin) },
    policy
  );
  const effectiveHasAll = effectiveBranches.some((b) => /^all(\s+branches)?$/i.test(String(b || '')));
  const effectiveScope = effectiveHasAll ? 'global' : 'branch';

  req.user = {
    id: userId,
    username: userUsername,
    name: userName,
    email: userEmail,
    phone: typeof userPhone === 'string' ? userPhone : '',
    branch: cleanUserBranch,
    branchIds: typeof userBranchIds !== 'undefined' ? userBranchIds : [],
    passwordChangedAt: typeof passwordChangedAt !== 'undefined' ? passwordChangedAt : null,
    lastLogin: typeof lastLogin !== 'undefined' ? lastLogin : null,
    roleId: policy.roleId || '',
    role: policy.role,
    roleKey: policy.roleKey,
    accessLevel: policy.role,
    isCustomRole: Boolean(policy.isCustom),
    accessScope: effectiveScope,
    branchUniversalAccess: policy.branchUniversalAccess !== false,
    branchLocked: !policy.isSuperAdmin && !effectiveHasAll && effectiveBranches.length === 1,
    hasFullAccess: Boolean(policy.hasFullAccess),
    permissionTokens: policy.permissionTokens || [],
    isSuperAdmin: Boolean(policy.isSuperAdmin),
    allowRemoteAccess: typeof userAllowRemoteAccess !== 'undefined' ? userAllowRemoteAccess : false,
    access: policy.access || {},
    tokenValidated: tokenValidated,
    authKeyValid: tokenValidated,
    allowedPages: policy.allowedPages,
    allowedClientSections: Array.isArray(policy.allowedClientSections) ? policy.allowedClientSections : [...CLIENT_SECTION_IDS],
    allowedBranches: effectiveBranches,
    allowedBranchIds: Array.isArray(policy.allowedBranchIds) ? policy.allowedBranchIds : [],
    permissions: policy.permissions
  };

  if (req.user.tokenValidated && !req.user.isSuperAdmin && !req.user.allowRemoteAccess && mongoose.connection.readyState === 1) {
    const reqPath = String(req.originalUrl || req.url || '').split('?')[0].toLowerCase();
    const skipStrictIp = reqPath === '/api/auth/logout' || reqPath === '/api/hr/branches/my-ip';
    if (!skipStrictIp) {
      const ipCheck = await checkRequestIpPolicy({ req, user: req.user, purpose: 'api' });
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
    }
  }

  next();
};

/**
 * Maps an incoming API request to `{ page, action }` for page/action-level RBAC checks.
 */
export function resolveEndpointPageAction(req) {
  const path = String(req.originalUrl || req.url || '').split('?')[0].toLowerCase();
  const method = String(req.method || 'GET').toUpperCase();
  const action = method === 'DELETE' ? 'delete' : (method === 'GET' || method === 'HEAD' ? 'view' : 'edit');

  if (path.startsWith('/api/roles/options') || path.startsWith('/api/roles/active')) {
    return { page: null, action: 'view' };
  }
  if (path.startsWith('/api/roles')) return { page: '/hr/roles', action };
  if (path.startsWith('/api/settings/preferences')) return { page: null, action: 'view' };
  if (path.startsWith('/api/settings')) {
    if (method === 'GET' && !path.includes('smtp') && !path.includes('msg91') && !path.includes('otp') && !path.includes('firebase')) {
      return { page: null, action: 'view' };
    }
    return { page: '/settings', action };
  }
  if (path.startsWith('/api/gst-rates')) return { page: '/finance/settings', action };
  if (path.startsWith('/api/invoices') || path.startsWith('/api/propagations')) return { page: '/finance', action };
  if (path.startsWith('/api/accounts/expense-categories')) return { page: '/accounts/expense-categories', action };
  if (path.startsWith('/api/accounts/expense-types/options')) return { page: '/accounts', action: 'view' };
  if (path.startsWith('/api/accounts/expense-types')) return { page: '/accounts/expense-types', action };
  if (path.startsWith('/api/accounts/asset-categories')) return { page: '/accounts/asset-categories', action };
  if (path.startsWith('/api/accounts')) return { page: '/accounts', action };
  if (path.startsWith('/api/service-types')) return { page: '/clients/service-types', action };
  if (path.startsWith('/api/project-stages')) return { page: '/clients/project-stages', action };
  if (path.startsWith('/api/clients')) return { page: '/clients', action };
  if (path.startsWith('/api/staff')) return { page: '/hr/staff', action };
  if (path.startsWith('/api/hr/offer-letter-templates')) return { page: '/hr/offer-letter-templates', action };
  if (path.startsWith('/api/hr/offer-letters')) return { page: '/hr/offer-letters', action };
  if (path.startsWith('/api/hr/logins')) return { page: '/hr/logins', action };
  if (path.startsWith('/api/hr/daily-reports')) return { page: '/hr/daily-reports', action };
  if (path.startsWith('/api/hr/staff-attendance')) return { page: '/hr/attendance', action };
  if (path.startsWith('/api/tasks')) return { page: '/tasks', action };
  if (path.startsWith('/api/social-posts') || path.startsWith('/api/social-calendar')) return { page: '/social-calendar', action };
  if (path.startsWith('/api/monthly-reports')) return { page: '/reports', action };
  if (path.startsWith('/api/audit-logs')) return { page: '/audit-log', action: 'view' };
  if (path.startsWith('/api/hr/leave-types')) return { page: '/hr/leave-types', action };
  if (path.startsWith('/api/hr/leave')) return { page: '/hr/leave', action };
  if (path.startsWith('/api/hr/branches/options')) return { page: null, action: 'view' };
  if (path.startsWith('/api/hr/branches')) return { page: '/hr/branches', action };
  if (path.startsWith('/api/hr/shifts')) return { page: '/hr/shifts', action };
  if (path.startsWith('/api/salary-structures')) return { page: '/hr/salary', action };
  if (path.startsWith('/api/hr/advances')) return { page: '/hr/advances', action };
  if (path.startsWith('/api/hr/adjustments')) return { page: '/hr/adjustments', action };
  if (path.startsWith('/api/hr/payroll')) return { page: '/hr/payroll', action };
  if (path.startsWith('/api/workspace/dashboard')) return { page: '/today', action: 'view' };
  if (path.startsWith('/api/deals')) return { page: '/deals', action };
  if (path.startsWith('/api/projects')) return { page: '/projects', action };
  if (path.startsWith('/api/inbox')) return { page: '/inbox', action };
  if (path.startsWith('/api/team-chat')) return { page: '/team-chat', action };
  if (path.startsWith('/api/calendar/tasks')) return { page: '/calendar', action };
  if (path.startsWith('/api/outreach')) return { page: '/outreach', action };
  if (path.startsWith('/api/playbooks')) return { page: '/library', action };
  if (path.startsWith('/api/support')) return { page: '/support', action };
  if (path.startsWith('/api/team')) return { page: '/team', action };
  return { page: null, action };
}

/**
 * Checks whether a custom role's DB-configured access / allowedPages authorize a given API path & method.
 */
function customRoleAllowsEndpoint(req, user) {
  const { page, action } = resolveEndpointPageAction(req);
  const path = String(req.originalUrl || req.url || '').split('?')[0].toLowerCase();

  if (path.startsWith('/api/roles/options') || path.startsWith('/api/roles/active')) {
    return pageAccess(user, '/hr/staff', 'view') || pageAccess(user, '/hr/roles', 'view');
  }
  if (path.startsWith('/api/settings/preferences')) return (user.allowedPages || []).length > 0;
  if (path.startsWith('/api/hr/offer-letter-templates')) {
    return pageAccess(user, '/hr/offer-letter-templates', action) ||
      (action === 'view' && pageAccess(user, '/hr/offer-letters', 'view'));
  }
  if (path.startsWith('/api/hr/leave-types') && action === 'view' && pageAccess(user, '/hr/leave', 'view')) {
    return true;
  }
  if (path.startsWith('/api/workspace/reset')) return isSuperAdminUser(user);
  if (path.startsWith('/api/workspace/bootstrap') || path.startsWith('/api/notices')) {
    return (user.allowedPages || []).length > 0;
  }
  if (path.startsWith('/api/workspace/')) {
    return pageAccess(user, '/clients', action) || pageAccess(user, '/today', 'view') || pageAccess(user, '/deals', action);
  }
  if (page) {
    return pageAccess(user, page, action);
  }
  return false;
}

export const requireSuperAdmin = async (req, res, next) => {
  if (!req.user) {
    await authenticateUser(req, res, () => {});
    if (res.headersSent) return;
  }
  if (isSuperAdminUser(req.user)) return next();
  return res.status(403).json({
    success: false,
    error: 'Forbidden',
    code: 'SUPER_ADMIN_REQUIRED',
    message: 'Super Admin privileges are required for this action.'
  });
};

export const clientSectionAllowed = (user, sectionId) => {
  if (!user) return false;
  if (!pageAccess(user, '/clients', 'view')) return false;
  if (isSuperAdminUser(user) || hasFullAccessGrant(user)) return true;
  const list = Array.isArray(user.allowedClientSections)
    ? user.allowedClientSections
    : CLIENT_SECTION_IDS;
  const target = String(sectionId || '').trim().toLowerCase();
  return list.some((s) => String(s || '').trim().toLowerCase() === target);
};

export const checkClientSection = (sectionId) => async (req, res, next) => {
  if (!req.user) {
    await authenticateUser(req, res, () => {});
    if (res.headersSent) return;
  }
  if (clientSectionAllowed(req.user, sectionId)) return next();
  return res.status(403).json({
    success: false,
    error: 'Forbidden',
    code: 'CLIENT_SECTION_RESTRICTED',
    section: sectionId,
    message: `Access restricted: Role '${req.user?.role}' does not have access to the '${sectionId}' Client section.`
  });
};

export const checkPage = (page, forcedAction = null) => {
  return async (req, res, next) => {
    if (!req.user) {
      await authenticateUser(req, res, () => {});
      if (res.headersSent) return;
    }
    const method = String(req.method || 'GET').toUpperCase();
    const action = forcedAction || (method === 'DELETE' ? 'delete' : (method === 'GET' || method === 'HEAD' ? 'view' : 'edit'));
    if (pageAccess(req.user, page, action)) return next();
    return res.status(403).json({
      success: false,
      error: 'Forbidden',
      code: 'RBAC_ACCESS_RESTRICTED',
      message: `Access restricted: Role '${req.user?.role}' lacks '${action}' permission for ${page}.`,
      requiredPage: page,
      requiredAction: action,
      currentRole: req.user?.role
    });
  };
};

/**
 * Role-Based Access Control middleware generator
 * @param {Array<string>} allowedRoles List of roles permitted to access endpoint
 */
export const requireRole = (allowedRoles = []) => {
  return async (req, res, next) => {
    // Ensure req.user is populated
    if (!req.user) {
      await authenticateUser(req, res, () => {});
      if (res.headersSent) return;
    }

    const currentRole = req.user?.role || ROLES.STAFF;
    const { page, action } = resolveEndpointPageAction(req);

    // True Super Admin has unrestricted access across all modules
    if (isSuperAdminUser(req.user)) {
      return next();
    }

    // Admin-only & shared-master write gates block Branch Admin and all non-Super Admins
    if (page && ADMIN_ONLY_PAGES.has(page)) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        code: 'RBAC_ACCESS_RESTRICTED',
        message: `Access restricted: '${currentRole}' cannot access ${page} (Super Admin only).`,
        currentRole
      });
    }
    if (page && SHARED_MASTER_PAGES.has(page) && action !== 'view') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        code: 'SHARED_MASTER_READ_ONLY',
        message: `Access restricted: Shared master '${page}' can only be modified by a Super Admin.`,
        currentRole
      });
    }

    // If the role has an explicit per-page matrix entry for this endpoint, it ALWAYS wins
    if (page && req.user?.access && req.user.access[page]) {
      if (pageAccess(req.user, page, action)) return next();
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        code: 'RBAC_ACCESS_RESTRICTED',
        message: `Access restricted: Role '${currentRole}' lacks '${action}' permission for ${page}.`,
        currentRole,
        endpoint: req.originalUrl || req.url,
        method: req.method
      });
    }

    // Full-access non-super-admin (e.g. Branch Admin) passes non-admin-only endpoints
    if (hasFullAccessGrant(req.user)) {
      if (page && READ_ONLY_PAGES.has(page) && action !== 'view') {
        return res.status(403).json({
          success: false,
          error: 'Forbidden',
          code: 'READ_ONLY_PAGE',
          message: `Page ${page} is read-only.`
        });
      }
      return next();
    }

    // Built-in role explicitly in allowed list
    if (allowedRoles.includes(currentRole)) {
      if (action === 'delete' && page && !hasFullAccessGrant(req.user) && !pageAccess(req.user, page, 'delete')) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden',
          code: 'RBAC_ACCESS_RESTRICTED',
          message: `Access restricted: Role '${currentRole}' lacks 'delete' permission for ${page}.`,
          currentRole
        });
      }
      return next();
    }

    // Dynamic permission check for custom DB-defined roles
    if (req.user?.isCustomRole && customRoleAllowsEndpoint(req, req.user)) {
      return next();
    }

    // Role does not satisfy requirement -> Return standard HTTP 403 Forbidden
    return res.status(403).json({
      success: false,
      error: 'Forbidden',
      code: 'RBAC_ACCESS_RESTRICTED',
      message: `Access restricted: Role '${currentRole}' is not authorized to access this resource.`,
      requiredRoles: allowedRoles,
      currentRole: currentRole,
      endpoint: req.originalUrl || req.url,
      method: req.method
    });
  };
};
