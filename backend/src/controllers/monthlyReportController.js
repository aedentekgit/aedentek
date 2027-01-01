import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import MonthlyReport from '../models/MonthlyReport.js';
import Client from '../models/Client.js';
import { branchScopeMongoFilter, canUserAccessBranch, canUserWriteBranch, validateBranchSelection, resolveScopedWriteBranch } from '../utils/branchHelper.js';
import { emitLiveChange } from '../utils/liveEvents.js';
import { recordAudit } from '../utils/auditLogger.js';

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.resolve(process.cwd(), 'uploads');

export function categorizeReportFile(fileName = '', mime = '') {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  const m = String(mime || '').toLowerCase();
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'].includes(ext) || m.startsWith('image/')) return 'Image';
  if (['.mp4', '.mov', '.webm', '.mkv', '.avi'].includes(ext) || m.startsWith('video/')) return 'Video';
  if (ext === '.pdf' || m === 'application/pdf') return 'PDF';
  if (['.xls', '.xlsx', '.csv', '.ods'].includes(ext)) return 'Spreadsheet';
  if (['.doc', '.docx', '.txt', '.rtf', '.odt'].includes(ext)) return 'Document';
  if (['.ppt', '.pptx', '.odp'].includes(ext)) return 'Presentation';
  if (['.zip', '.rar', '.7z', '.tar', '.gz'].includes(ext)) return 'Archive';
  return 'Other';
}

/** GET /api/monthly-reports */
export const listMonthlyReports = async (req, res, next) => {
  try {
    const { clientId, monthKey, branch, category, reportKind, q } = req.query;
    const brCheck = branchScopeMongoFilter(req.user, branch);
    if (brCheck.unauthorized) return res.status(200).json({ success: true, data: [] });

    const filter = {};
    if (brCheck.filter) filter.branch = brCheck.filter;
    if (clientId && clientId !== 'ALL') filter.clientId = String(clientId).trim();
    if (monthKey && /^\d{4}-\d{2}$/.test(monthKey)) filter.monthKey = monthKey;
    if (category && category !== 'ALL') filter['file.category'] = category;
    if (reportKind && reportKind !== 'ALL') filter.reportKind = reportKind;
    if (q && q.trim()) {
      const rx = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: rx }, { clientName: rx }, { 'file.originalName': rx }, { notes: rx }];
    }

    const docs = await MonthlyReport.find(filter).sort({ year: -1, month: -1, createdAt: -1 }).lean();
    return res.status(200).json({
      success: true,
      data: docs.filter((d) => canUserAccessBranch(req.user, d.branch))
    });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/monthly-reports */
export const createMonthlyReport = async (req, res, next) => {
  try {
    const b = req.body || {};
    const cleanCid = String(b.clientId || '').trim();
    if (!cleanCid) return res.status(400).json({ success: false, message: 'Client is required' });
    const q = mongoose.Types.ObjectId.isValid(cleanCid) ? { $or: [{ _id: cleanCid }, { clientId: cleanCid }] } : { clientId: cleanCid };
    const client = await Client.findOne(q).select('_id clientId company name branch').lean();
    if (!client) return res.status(400).json({ success: false, message: 'Selected client not found' });

    const title = String(b.title || '').trim();
    if (!title) return res.status(400).json({ success: false, message: 'Report title is required' });
    const month = Number(b.month || (b.monthKey ? String(b.monthKey).split('-')[1] : 0));
    const year = Number(b.year || (b.monthKey ? String(b.monthKey).split('-')[0] : 0));
    if (!month || month < 1 || month > 12 || !year || year < 2000) {
      return res.status(400).json({ success: false, message: 'Valid month and year are required' });
    }
    const monthKey = `${year}-${String(month).padStart(2, '0')}`;

    const fileUrl = String(b.file?.url || b.fileUrl || '').trim();
    const originalName = String(b.file?.originalName || b.file?.name || b.fileName || path.basename(fileUrl) || '').trim();
    if (!fileUrl || !originalName) {
      return res.status(400).json({ success: false, message: 'Report file upload is required' });
    }

    const reqBr = resolveScopedWriteBranch(req.user, b.branch || client.branch);
    const brRes = await validateBranchSelection(reqBr, { allowAll: true, defaultToPrimary: true, fallbackAll: true });
    if (!brRes.ok) return res.status(400).json({ success: false, message: brRes.message });
    if (!canUserWriteBranch(req.user, brRes.branch)) {
      return res.status(403).json({ success: false, message: 'Branch write access denied' });
    }

    const mimeType = String(b.file?.mimeType || b.file?.contentType || b.contentType || 'application/octet-stream');
    const doc = await MonthlyReport.create({
      clientId: String(client.clientId || client._id),
      clientName: String(client.company || client.name),
      branch: brRes.branch,
      branchId: brRes.branchDoc?._id || null,
      title,
      reportKind: b.reportKind || 'Monthly Report',
      monthKey,
      month,
      year,
      file: {
        originalName,
        storedName: path.basename(fileUrl),
        url: fileUrl,
        mimeType,
        sizeBytes: Number(b.file?.sizeBytes || b.file?.size || b.sizeBytes || 0),
        category: categorizeReportFile(originalName, mimeType)
      },
      notes: String(b.notes || '').trim(),
      uploadedById: String(req.user?.id || ''),
      uploadedByName: req.user?.name || req.user?.username || 'User',
      uploadedByRole: req.user?.role || ''
    });

    emitLiveChange({
      scope: 'monthly-reports',
      resource: 'monthly-reports',
      action: 'create',
      id: String(doc._id),
      branch: doc.branch,
      path: `/api/monthly-reports/${doc._id}`
    });
    await recordAudit(req, {
      action: 'REPORT_UPLOAD',
      entityType: 'MonthlyReport',
      entityId: String(doc._id),
      entityLabel: `${doc.title} (${doc.monthKey})`,
      branch: doc.branch,
      details: { clientName: doc.clientName, fileName: doc.file.originalName, sizeBytes: doc.file.sizeBytes }
    });
    return res.status(201).json({ success: true, message: `Report "${doc.title}" saved`, data: doc });
  } catch (err) {
    return next(err);
  }
};

/** GET /api/monthly-reports/:id/file — Range-aware streaming preview/download */
export const streamMonthlyReportFile = async (req, res, next) => {
  try {
    const doc = await MonthlyReport.findById(req.params.id).lean();
    if (!doc || !canUserAccessBranch(req.user, doc.branch)) {
      return res.status(404).json({ success: false, message: 'Report not found' });
    }
    const safeName = path.basename(doc.file?.storedName || doc.file?.url || '');
    const fullPath = path.join(UPLOAD_DIR, safeName);
    if (!safeName || !fs.existsSync(fullPath)) {
      return res.status(404).json({ success: false, message: 'Report file missing from storage' });
    }
    const stat = fs.statSync(fullPath);
    const forceDownload = req.query?.download === '1';
    const inlineAllowed = ['Image', 'PDF', 'Video'].includes(doc.file?.category);

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', doc.file?.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${forceDownload || !inlineAllowed ? 'attachment' : 'inline'}; filename="${String(doc.file?.originalName || safeName).replace(/"/g, '')}"`
    );

    const range = req.headers.range;
    if (range && /^bytes=\d+-\d*$/.test(range)) {
      const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
      const start = Number(startStr);
      const end = endStr ? Math.min(stat.size - 1, Number(endStr)) : stat.size - 1;
      if (start >= stat.size || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${stat.size}`);
        return res.end();
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', end - start + 1);
      return fs.createReadStream(fullPath, { start, end }).pipe(res);
    }

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', stat.size);
    return fs.createReadStream(fullPath).pipe(res);
  } catch (err) {
    return next(err);
  }
};

/** DELETE /api/monthly-reports/:id */
export const deleteMonthlyReport = async (req, res, next) => {
  try {
    const doc = await MonthlyReport.findById(req.params.id);
    if (!doc || !canUserAccessBranch(req.user, doc.branch)) {
      return res.status(404).json({ success: false, message: 'Report not found' });
    }
    const safeName = path.basename(doc.file?.storedName || '');
    if (safeName) {
      const fullPath = path.join(UPLOAD_DIR, safeName);
      try { if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath); } catch {}
    }
    await MonthlyReport.deleteOne({ _id: doc._id });
    emitLiveChange({
      scope: 'monthly-reports',
      resource: 'monthly-reports',
      action: 'delete',
      id: String(doc._id),
      branch: doc.branch
    });
    await recordAudit(req, {
      action: 'REPORT_DELETE',
      entityType: 'MonthlyReport',
      entityId: String(doc._id),
      entityLabel: doc.title,
      branch: doc.branch
    });
    return res.status(200).json({ success: true, message: 'Report deleted' });
  } catch (err) {
    return next(err);
  }
};
