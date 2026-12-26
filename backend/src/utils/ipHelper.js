import net from 'net';
import Branch from '../models/Branch.js';
import { splitBranchList } from './branchHelper.js';

export const IP_RESTRICTION_MODES = ['disabled', 'attendance_only', 'strict'];

/** Strips IPv4-mapped IPv6 prefix (`::ffff:1.2.3.4` -> `1.2.3.4`) and whitespace. */
export function cleanIp(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  // Handle bracketed IPv6 with optional port ([::1]:1234) or IPv4:port
  if (s.startsWith('[') && s.includes(']')) {
    s = s.slice(1, s.indexOf(']'));
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(s)) {
    s = s.replace(/:\d+$/, '');
  }
  if (s.toLowerCase().startsWith('::ffff:')) {
    const v4 = s.slice(7);
    if (net.isIPv4(v4)) s = v4;
  }
  return s;
}

/** Extracts the client public IP seen by Express (respecting TRUST_PROXY behind Nginx). */
export function extractClientIp(req) {
  if (!req) return '';
  const candidate = req.ip || req.socket?.remoteAddress || '';
  return cleanIp(candidate);
}

/** Splits array or comma/newline/semicolon-separated string into unique clean entries. */
export function parseAllowedIpEntries(raw) {
  const arr = Array.isArray(raw)
    ? raw
    : (typeof raw === 'string' ? raw.split(/[\n,;]+/) : []);
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const trimmed = cleanIp(item);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

/** Validates a single IPv4/IPv6 address or CIDR block using Node's net.BlockList. */
export function validateIpOrCidr(entry) {
  const val = cleanIp(entry);
  if (!val) return { ok: false, message: 'IP address cannot be empty.' };
  const bl = new net.BlockList();
  try {
    if (val.includes('/')) {
      const parts = val.split('/');
      if (parts.length !== 2) return { ok: false, message: `Invalid CIDR format: "${val}".` };
      const ip = cleanIp(parts[0]);
      const prefix = Number(parts[1]);
      if (!Number.isInteger(prefix) || parts[1].trim() === '') {
        return { ok: false, message: `Invalid CIDR prefix in "${val}".` };
      }
      if (net.isIPv4(ip)) {
        if (prefix < 0 || prefix > 32) return { ok: false, message: `IPv4 CIDR prefix must be 0–32 in "${val}".` };
        bl.addSubnet(ip, prefix, 'ipv4');
        return { ok: true, value: `${ip}/${prefix}` };
      }
      if (net.isIPv6(ip)) {
        if (prefix < 0 || prefix > 128) return { ok: false, message: `IPv6 CIDR prefix must be 0–128 in "${val}".` };
        bl.addSubnet(ip, prefix, 'ipv6');
        return { ok: true, value: `${ip}/${prefix}` };
      }
      return { ok: false, message: `Invalid IP address in CIDR "${val}".` };
    }
    if (net.isIPv4(val)) {
      bl.addAddress(val, 'ipv4');
      return { ok: true, value: val };
    }
    if (net.isIPv6(val)) {
      bl.addAddress(val, 'ipv6');
      return { ok: true, value: val };
    }
    return { ok: false, message: `Invalid public IP or CIDR: "${val}". Example: 49.205.12.34 or 49.205.12.0/24` };
  } catch {
    return { ok: false, message: `Invalid public IP or CIDR: "${val}".` };
  }
}

/** Validates and normalizes a list of allowed IPs/CIDRs. */
export function normalizeAndValidateAllowedIps(raw) {
  const entries = parseAllowedIpEntries(raw);
  const normalized = [];
  for (const e of entries) {
    const check = validateIpOrCidr(e);
    if (!check.ok) return check;
    normalized.push(check.value);
  }
  return { ok: true, allowedIps: normalized };
}

/** Returns true if clientIp matches any IPv4/IPv6/CIDR entry in allowedIps. */
export function ipMatchesAllowedList(clientIp, allowedIps) {
  const ip = cleanIp(clientIp);
  if (!ip || !Array.isArray(allowedIps) || !allowedIps.length) return false;
  const family = net.isIPv4(ip) ? 'ipv4' : (net.isIPv6(ip) ? 'ipv6' : null);
  if (!family) return false;

  const bl = new net.BlockList();
  for (const entry of allowedIps) {
    const clean = cleanIp(entry);
    try {
      if (clean.includes('/')) {
        const [netIp, prefStr] = clean.split('/');
        const prefix = Number(prefStr);
        const addr = cleanIp(netIp);
        if (net.isIPv4(addr) && prefix >= 0 && prefix <= 32) bl.addSubnet(addr, prefix, 'ipv4');
        else if (net.isIPv6(addr) && prefix >= 0 && prefix <= 128) bl.addSubnet(addr, prefix, 'ipv6');
      } else if (net.isIPv4(clean)) {
        bl.addAddress(clean, 'ipv4');
      } else if (net.isIPv6(clean)) {
        bl.addAddress(clean, 'ipv6');
      }
    } catch {
      // ignore invalid legacy entry
    }
  }
  try {
    return bl.check(ip, family);
  } catch {
    return false;
  }
}

/** Finds active branches whose configured allowedIps match clientIp. */
export function detectBranchesForIp(clientIp, branchDocs = []) {
  if (!clientIp || !Array.isArray(branchDocs)) return [];
  return branchDocs.filter(
    (b) => b && b.status !== 'Inactive' && Array.isArray(b.allowedIps) && b.allowedIps.length > 0 && ipMatchesAllowedList(clientIp, b.allowedIps)
  );
}

/** Resolves Branch documents assigned to a user (via branchIds, branch names, or allowedBranches). */
export function resolveAssignedBranches(user, branchDocs = []) {
  if (!user || !Array.isArray(branchDocs) || !branchDocs.length) return [];
  const activeDocs = branchDocs.filter((b) => b.status !== 'Inactive');
  const idSet = new Set(Array.isArray(user.branchIds) ? user.branchIds.map(String) : []);
  const nameTokens = new Set([
    ...splitBranchList(user.branch).map((n) => n.toLowerCase()),
    ...((Array.isArray(user.allowedBranches) ? user.allowedBranches : [])
      .filter((b) => !/^all(\s+branches)?$/i.test(String(b || '')))
      .map((n) => String(n).trim().toLowerCase()))
  ]);

  if (!idSet.size && !nameTokens.size) return [];
  return activeDocs.filter(
    (b) => idSet.has(String(b._id)) || nameTokens.has(String(b.name || '').trim().toLowerCase())
  );
}

/**
 * Evaluates whether `req` satisfies branch office public IP rules for `user` / `targetBranches`.
 * - purpose: 'login' | 'api' | 'attendance'
 * - Exempts Super Admins and accounts with allowRemoteAccess === true.
 */
export function evaluateIpAccess({ req, user, branchDocs = [], targetBranches = null, purpose = 'api' }) {
  const clientIp = extractClientIp(req);
  if (!user) return { allowed: true, clientIp, reason: 'no_user' };

  const roleLower = String(user.role || user.accessLevel || '').trim().toLowerCase();
  const isSuper = Boolean(user.isSuperAdmin) || roleLower === 'super admin' || roleLower === 'superadmin' || roleLower === 'admin';
  // Note: custom non-SuperAdmin roles or Admin with explicit flag still check isSuperAdmin first.
  const exactSuper = typeof user.isSuperAdmin === 'boolean'
    ? user.isSuperAdmin
    : (roleLower === 'super admin' || roleLower === 'superadmin');

  if (exactSuper || user.allowRemoteAccess === true) {
    return { allowed: true, clientIp, reason: exactSuper ? 'super_admin' : 'remote_exempt' };
  }

  // Fallback for built-in Admin only when policy didn't explicitly mark isSuperAdmin=false
  if (user.isSuperAdmin === undefined && isSuper) {
    return { allowed: true, clientIp, reason: 'admin_exempt' };
  }

  const scopedDocs = Array.isArray(targetBranches) && targetBranches.length
    ? targetBranches.filter((b) => b && b.status !== 'Inactive')
    : resolveAssignedBranches(user, branchDocs);

  if (!scopedDocs.length) {
    return { allowed: true, clientIp, reason: 'no_branch_ip_policy' };
  }

  if (purpose === 'attendance') {
    const enforcing = scopedDocs.filter(
      (b) => (b.ipRestrictionMode === 'attendance_only' || b.ipRestrictionMode === 'strict') && Array.isArray(b.allowedIps) && b.allowedIps.length > 0
    );
    if (!enforcing.length) return { allowed: true, clientIp, reason: 'attendance_open' };
    const matched = enforcing.some((b) => ipMatchesAllowedList(clientIp, b.allowedIps));
    if (matched) return { allowed: true, clientIp, reason: 'ip_matched' };
    const names = enforcing.map((b) => b.name).join(', ');
    return {
      allowed: false,
      code: 'IP_RESTRICTED',
      clientIp,
      branches: enforcing.map((b) => b.name),
      message: `Attendance punch restricted to ${names} office Wi-Fi public IP. Your current IP (${clientIp || 'unknown'}) is not authorized.`
    };
  }

  // 'login' or 'api': enforce when all assigned branches require 'strict' office IP
  const strictBranches = scopedDocs.filter(
    (b) => b.ipRestrictionMode === 'strict' && Array.isArray(b.allowedIps) && b.allowedIps.length > 0
  );
  if (!strictBranches.length || strictBranches.length < scopedDocs.length) {
    return { allowed: true, clientIp, reason: 'not_strict' };
  }

  const matched = strictBranches.some((b) => ipMatchesAllowedList(clientIp, b.allowedIps));
  if (matched) return { allowed: true, clientIp, reason: 'ip_matched' };

  const names = strictBranches.map((b) => b.name).join(', ');
  return {
    allowed: false,
    code: 'IP_RESTRICTED',
    clientIp,
    branches: strictBranches.map((b) => b.name),
    message: `Access restricted: connect to ${names} office Wi-Fi to sign in or use the CRM (detected IP: ${clientIp || 'unknown'}).`
  };
}

/** Convenience wrapper loading active branches from MongoDB when needed. */
export async function checkRequestIpPolicy({ req, user, targetBranchNames = null, targetBranchIds = null, purpose = 'api' }) {
  const branchDocs = await Branch.find({ status: 'Active' })
    .select('name allowedIps ipRestrictionMode')
    .lean();

  let targetBranches = null;
  if ((Array.isArray(targetBranchIds) && targetBranchIds.length) || (targetBranchNames && String(targetBranchNames).trim())) {
    const idSet = new Set(Array.isArray(targetBranchIds) ? targetBranchIds.map(String) : []);
    const nameSet = new Set(splitBranchList(targetBranchNames).map((n) => n.toLowerCase()));
    const matched = branchDocs.filter(
      (b) => idSet.has(String(b._id)) || nameSet.has(String(b.name || '').trim().toLowerCase())
    );
    if (matched.length) targetBranches = matched;
  }

  return {
    ...evaluateIpAccess({ req, user, branchDocs, targetBranches, purpose }),
    detectedBranches: detectBranchesForIp(extractClientIp(req), branchDocs).map((b) => ({ _id: String(b._id), name: b.name }))
  };
}
