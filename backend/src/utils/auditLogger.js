import AuditLog from '../models/AuditLog.js';
import { extractClientIp } from './ipHelper.js';

export const APP_TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Kolkata';

/** Current YYYY-MM-DD in APP_TIMEZONE (default Asia/Kolkata). */
export function todayInTz(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: APP_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** Current HH:mm (24h) in APP_TIMEZONE. */
export function nowTimeInTz(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: APP_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(date);
    const h = parts.find((p) => p.type === 'hour')?.value || '00';
    const m = parts.find((p) => p.type === 'minute')?.value || '00';
    return `${h === '24' ? '00' : h}:${m}`;
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

/** Converts YYYY-MM-DD + optional HH:mm (interpreted as APP_TIMEZONE, +05:30 for Asia/Kolkata) into Date. */
export function parseDueDateTime(dueDate, dueTime = '23:59') {
  const cleanDate = String(dueDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return null;
  const cleanTime = /^\d{1,2}:\d{2}$/.test(String(dueTime || '').trim())
    ? String(dueTime).trim().padStart(5, '0')
    : '23:59';
  const offset = APP_TIMEZONE === 'Asia/Kolkata' ? '+05:30' : 'Z';
  const d = new Date(`${cleanDate}T${cleanTime}:00${offset}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Non-blocking persistent audit trail logger. */
export async function recordAudit(req, {
  action,
  entityType = 'System',
  entityId = '',
  entityLabel = '',
  branch = '',
  details = {},
  actor = null
} = {}) {
  try {
    if (!action) return null;
    const u = actor || req?.user || null;
    const ip = req ? extractClientIp(req) : '';
    return await AuditLog.create({
      actorId: u?.id ? String(u.id) : (u?._id ? String(u._id) : ''),
      actorName: String(u?.name || u?.username || 'System'),
      actorRole: String(u?.role || ''),
      action: String(action),
      entityType: String(entityType || 'System'),
      entityId: String(entityId || ''),
      entityLabel: String(entityLabel || ''),
      branch: String(branch || ''),
      ip: String(ip || ''),
      details: details && typeof details === 'object' ? details : {}
    });
  } catch {
    return null;
  }
}
