import './config/env.js'; // must stay first: loads .env before any module reads process.env
import './config/idPlugin.js'; // must load before models to attach canonical ObjectId branch sync hooks
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { getCached } from './utils/responseCache.js';
import { connectDB } from './config/db.js';
import settingsProfileRoutes from './routes/settingsProfileRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import { getOrInitSettings } from './controllers/settingsController.js';
import gstTaxRateRoutes from './routes/gstTaxRateRoutes.js';
import invoiceRoutes from './routes/invoiceRoutes.js';
import propagationRoutes from './routes/propagationRoutes.js';
import clientRoutes from './routes/clientRoutes.js';
import serviceTypeRoutes from './routes/serviceTypeRoutes.js';
import projectStageRoutes from './routes/projectStageRoutes.js';
import { paginateResponses } from './middleware/paginate.js';
import { authenticateUser } from './middleware/rbac.js';
import authRoutes from './routes/authRoutes.js';
import roleRoutes from './routes/roleRoutes.js';
import hrRoutes from './routes/hrRoutes.js';
import accountsRoutes from './routes/accountsRoutes.js';
import workspaceRoutes from './routes/workspaceRoutes.js';
import teamChatRoutes from './routes/teamChatRoutes.js';
import taskWorkflowRoutes from './routes/taskWorkflowRoutes.js';
import socialCalendarRoutes from './routes/socialCalendarRoutes.js';
import monthlyReportRoutes from './routes/monthlyReportRoutes.js';
import auditLogRoutes from './routes/auditLogRoutes.js';
import { startBackgroundSchedulers } from './utils/schedulers.js';
import { seedFinanceData } from './utils/seedFinance.js';
import { seedHrData } from './utils/seedHr.js';
import { seedAccountsData } from './utils/seedAccounts.js';
import { seedUserData } from './utils/seedUsers.js';
import { seedWorkspaceData } from './utils/seedWorkspace.js';
import { demoSeedEnabled } from './utils/demoSeed.js';
import { seedRoles } from './controllers/roleController.js';
import { removeServiceTypeCodeField } from './models/ServiceType.js';
import { encryptLegacyClientCredentials } from './models/Client.js';
import { migrateExpenseTitleToName } from './models/accounts/Expense.js';
import { backfillMissingBranches } from './utils/branchHelper.js';
import { backfillIdReferences } from './utils/idBackfill.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import { sanitizeRequest } from './middleware/sanitize.js';
import { resolveIncomingIdReferences } from './middleware/idResolver.js';
import { securityHeaders } from './middleware/securityHeaders.js';
import { sseHandler, liveMutationBroadcaster, getLiveClientCount } from './utils/liveEvents.js';

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5001;

// Per-environment static/paths (defined early so the root route can use them).
// In Docker the built SPA is at ../public and uploads are bind-mounted at UPLOAD_DIR.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = process.env.PUBLIC_DIR || path.resolve(__dirname, '../public');
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.resolve(__dirname, '../uploads');
const HAS_SPA = fs.existsSync(PUBLIC_DIR);
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const SERVER_BOOT_TIME = Date.now();
const DEV_FRONTEND_DIR = path.resolve(__dirname, '../../frontend');
const scanBuildMtime = (dir) => {
  let maxMtime = 0;
  try {
    const idxStat = fs.statSync(path.join(dir, 'index.html'));
    maxMtime = Math.max(maxMtime, idxStat.mtimeMs || 0);
  } catch {}
  try {
    const assetsDir = path.join(dir, 'assets');
    if (fs.existsSync(assetsDir)) {
      for (const f of fs.readdirSync(assetsDir)) {
        if (/\.(js|mjs|css)$/i.test(f)) {
          try { maxMtime = Math.max(maxMtime, fs.statSync(path.join(assetsDir, f)).mtimeMs || 0); } catch {}
        }
      }
    }
  } catch {}
  return maxMtime;
};
let __cachedBuildInfo = null;
const getBuildInfo = () => {
  if (__cachedBuildInfo && HAS_SPA) return __cachedBuildInfo;
  const targetDir = HAS_SPA ? PUBLIC_DIR : (fs.existsSync(DEV_FRONTEND_DIR) ? DEV_FRONTEND_DIR : '');
  const maxMtime = targetDir ? scanBuildMtime(targetDir) : 0;
  const buildTime = maxMtime > 0 ? Math.floor(maxMtime) : SERVER_BOOT_TIME;
  const info = {
    version: buildTime.toString(36),
    buildTime,
    buildDate: new Date(buildTime).toISOString(),
  };
  if (HAS_SPA) __cachedBuildInfo = info;
  return info;
};
const BUILD_INFO = getBuildInfo();
const BUILD_VERSION = BUILD_INFO.version;

app.disable('x-powered-by');
app.set('etag', false);
// Behind a reverse proxy set TRUST_PROXY (e.g. "1") so req.ip is the real client address.
if (process.env.TRUST_PROXY) {
  const tp = process.env.TRUST_PROXY;
  app.set('trust proxy', /^\d+$/.test(tp) ? Number(tp) : tp === 'true' ? true : tp);
}

// CORS: explicit allow-list only. CLIENT_ORIGIN may hold several comma-separated origins.
// Outside production, any http(s)://localhost|127.0.0.1:<port> origin is also allowed for dev tooling.
// A disallowed origin gets no CORS headers (the browser blocks the read); same-origin SPA calls are unaffected.
const allowedOrigins = new Set(
  String(process.env.CLIENT_ORIGIN || 'http://localhost:1234').split(',').map((o) => o.trim()).filter(Boolean)
);
const isLocalDevOrigin = (origin) => {
  if (process.env.NODE_ENV === 'production') return false;
  try {
    const { protocol, hostname } = new URL(origin);
    return (protocol === 'http:' || protocol === 'https:') && (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]');
  } catch {
    return false;
  }
};
app.use(
  cors({
    origin: (origin, callback) => {
      // No Origin header: same-origin navigation, curl, server-to-server.
      if (!origin) return callback(null, true);
      return callback(null, allowedOrigins.has(origin) || isLocalDevOrigin(origin));
    },
    credentials: true,
  })
);

app.use(securityHeaders({ publicDir: HAS_SPA ? PUBLIC_DIR : null }));

// Lightweight built-in gzip compression for API JSON/text responses >= 1024 bytes.
// Strictly skips SSE streams (/api/events, /api/realtime) and binary uploads.
app.use((req, res, next) => {
  if (req.method === 'HEAD') return next();
  const ae = String(req.headers['accept-encoding'] || '');
  if (!ae.includes('gzip')) return next();
  const url = String(req.originalUrl || req.url || '');
  if (url.startsWith('/api/events') || url.startsWith('/api/realtime') || url.startsWith('/api/uploads')) {
    return next();
  }
  const origSend = res.send.bind(res);
  res.send = function compressedSend(body) {
    try {
      if (
        res.headersSent ||
        res.statusCode === 204 ||
        res.statusCode === 304 ||
        res.getHeader('Content-Encoding') ||
        !body
      ) {
        return origSend(body);
      }
      const ctype = String(res.getHeader('Content-Type') || '');
      const isCompressible = ctype.includes('json') || ctype.startsWith('text/') || typeof body === 'string';
      if (!isCompressible) return origSend(body);
      const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
      if (buf.length < 1024) return origSend(body);
      const gz = zlib.gzipSync(buf, { level: 6 });
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.removeHeader('Content-Length');
      return origSend(gz);
    } catch {
      return origSend(body);
    }
  };
  return next();
});

// Streaming large upload endpoint (e.g. Monthly & Review Reports up to MAX_REPORT_UPLOAD_GB)
// Must sit before express.json() so raw binary streams pipe directly to disk without buffering in memory.
const MAX_REPORT_UPLOAD_BYTES = (Number(process.env.MAX_REPORT_UPLOAD_GB) || 500) * 1024 * 1024 * 1024;
const STREAM_ALLOWED_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico',
  '.pdf', '.txt', '.csv', '.rtf',
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.odt', '.ods', '.odp',
  '.mp4', '.mov', '.webm', '.mkv', '.avi',
  '.zip', '.rar', '.7z', '.tar', '.gz'
]);
app.post('/api/uploads/stream', authenticateUser, (req, res) => {
  if (typeof req.setTimeout === 'function') req.setTimeout(0);
  if (typeof res.setTimeout === 'function') res.setTimeout(0);
  const rawName = decodeURIComponent(String(req.headers['x-file-name'] || 'upload.bin'));
  const safeName = rawName.replace(/[^a-zA-Z0-9.\-_]/g, '_').slice(-80);
  const ext = path.extname(safeName).toLowerCase();
  if (!STREAM_ALLOWED_EXT.has(ext)) {
    return res.status(415).json({ success: false, message: `File type '${ext || 'none'}' is not allowed` });
  }
  const declaredLen = Number(req.headers['content-length'] || 0);
  if (declaredLen > MAX_REPORT_UPLOAD_BYTES) {
    return res.status(413).json({ success: false, message: 'File exceeds configured upload limit' });
  }
  const storedName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
  const destPath = path.join(UPLOAD_DIR, storedName);
  const ws = fs.createWriteStream(destPath);
  let received = 0;
  let aborted = false;

  req.on('data', (chunk) => {
    received += chunk.length;
    if (received > MAX_REPORT_UPLOAD_BYTES && !aborted) {
      aborted = true;
      req.unpipe(ws);
      ws.destroy();
      try { if (fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch {}
      res.status(413).json({ success: false, message: 'File exceeds configured upload limit' });
    }
  });
  ws.on('finish', () => {
    if (aborted) return;
    res.status(200).json({
      success: true,
      url: `/uploads/${storedName}`,
      storedName,
      originalName: safeName,
      contentType: String(req.headers['x-content-type'] || req.headers['content-type'] || 'application/octet-stream'),
      sizeBytes: received
    });
  });
  ws.on('error', () => {
    if (aborted || res.headersSent) return;
    res.status(500).json({ success: false, message: 'Streaming upload failed' });
  });
  req.pipe(ws);
});

// Body parsing with 10MB limit for base64 logos, seals, and QR assets
app.use(express.json({ limit: '40mb' }));
app.use(express.urlencoded({ extended: true, limit: '40mb' }));

// Strip Mongo operator / prototype-pollution keys from every request body and query string
app.use(sanitizeRequest);
// Resolve ID-based references (`branchIds`, `branchId`, `roleId`, `categoryId`) alongside snapshot names
app.use(resolveIncomingIdReferences);

// Logging
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Root: serve the built SPA when present (production/Docker); otherwise the
// JSON API overview. The full JSON overview stays available at GET /api.
const apiOverview = (res) => res.status(200).json({
    name: 'Aedentek CRM Backend API',
    status: 'online',
    version: '1.0.0',
    screensLocation: 'frontend/ folder',
    database: {
      status: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      name: mongoose.connection.name || 'none',
    },
    endpoints: {
      health: 'GET /api/health',
      settings: 'GET, PUT /api/settings',
      settingsSection: 'GET, PUT, PATCH /api/settings/:section',
      resetSettings: 'POST /api/settings/reset',
      gstRates: 'GET, POST /api/gst-rates',
      gstRateById: 'GET, PUT, DELETE /api/gst-rates/:id',
      invoices: 'GET, POST /api/invoices',
      invoiceById: 'GET, PUT, DELETE /api/invoices/:id',
      invoicePayment: 'POST /api/invoices/:id/payment',
      propagations: 'GET, POST /api/propagations',
      propagationById: 'GET, PUT, DELETE /api/propagations/:id',
      convertPropagation: 'POST /api/propagations/:id/convert',
      clients: 'GET, POST /api/clients',
      clientById: 'GET, PUT, DELETE /api/clients/:id',
      clientWebsites: 'POST, DELETE /api/clients/:id/websites',
      clientCredentials: 'POST, DELETE /api/clients/:id/credentials',
      resetClients: 'POST /api/clients/reset',
      hrStaff: 'GET, POST /api/staff',
      hrAttendance: 'GET, POST /api/hr/staff-attendance',
      hrPunch: 'POST /api/hr/staff-attendance/punch',
      hrLeave: 'GET, POST /api/hr/leave',
      hrLeaveBalance: 'GET /api/hr/leave/balance/:staffRef',
      hrLeaveTypes: 'GET, POST /api/hr/leave-types',
      hrBranches: 'GET, POST /api/hr/branches',
      hrShifts: 'GET, POST /api/hr/shifts',
      hrSalaryStructures: 'GET, POST /api/salary-structures',
      hrAdvances: 'GET, POST /api/hr/advances',
      hrAdjustments: 'GET, POST /api/hr/adjustments',
      hrPayroll: 'GET, POST /api/hr/payroll/run',
      accountsChart: 'GET /api/accounts/chart-of-accounts',
      accountsJournal: 'GET /api/accounts/journal',
      accountsDashboard: 'GET /api/accounts/dashboard',
      accountsSales: 'GET, POST /api/accounts/sales',
      accountsExpenses: 'GET, POST /api/accounts/expenses',
      accountsInwardExpenses: 'GET /api/accounts/inward-expenses',
      accountsEmi: 'GET, POST /api/accounts/emi',
      accountsStockInward: 'GET, POST /api/accounts/stock-inward',
      accountsCreditNotes: 'GET, POST /api/accounts/credit-notes',
      accountsAssets: 'GET, POST /api/accounts/assets',
      accountsAdjustment: 'GET, POST /api/accounts/adjustment-entry',
      accountsBanking: 'GET /api/accounts/banking/transactions',
      accountsReports: 'GET /api/accounts/reports/trial-balance',
    },
  });

let __cachedSpaHtml = null;
const getSpaHtml = () => {
  if (__cachedSpaHtml) return __cachedSpaHtml;
  let html = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  html = html.replace(
    /((?:href|src)="\/assets\/[^"?]+\.(?:css|js))(?:\?v=[^"]*)?(")/gi,
    (_, p1, p2) => (p1.endsWith('index-DG0_cRQu.js') || p1.endsWith('ui-D4_WaMI9.js') ? `${p1}${p2}` : `${p1}?v=${BUILD_VERSION}${p2}`)
  );
  if (!html.includes('name="app-build"')) {
    html = html.replace('</head>', `  <meta name="app-build" content="${BUILD_VERSION}" />\n  <meta name="app-build-time" content="${BUILD_INFO.buildTime}" />\n</head>`);
  }
  __cachedSpaHtml = html;
  return __cachedSpaHtml;
};

const sendSpaIndex = (res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  if (HAS_SPA) {
    try { return res.type('html').send(getSpaHtml()); } catch {}
  }
  return res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
};

app.get('/', (req, res) => {
  if (HAS_SPA) return sendSpaIndex(res);
  apiOverview(res);
});

const sendVersionJson = (req, res) => {
  const info = getBuildInfo();
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  return res.status(200).json(info);
};

app.get('/version.json', sendVersionJson);
app.get('/api/version', sendVersionJson);

app.get('/api/health', (req, res) => {
  const dbStateMap = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };

  const dbState = dbStateMap[mongoose.connection.readyState] || 'unknown';
  const info = getBuildInfo();

  res.status(200).json({
    status: 'healthy',
    buildVersion: info.version,
    buildTime: info.buildTime,
    buildDate: info.buildDate,
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    database: {
      connection: dbState,
      name: mongoose.connection.name || null,
    },
  });
});

// Public non-secret platform branding (Site Name, Company Tagline, Logo, Regional Display & Social)
app.get('/api/branding', async (req, res) => {
  try {
    const brandingData = await getCached('settings:branding', 15000, async () => {
      const settings = await getOrInitSettings();
      const g = settings?.general || {};
      const s = settings?.social || {};
      const sender = settings?.invoiceSender || {};
      const siteName = String(g.siteName || '').trim();
      const companyName = String(sender.companyName || '').trim();
      const companyTagline = String(sender.companyTagline || '').trim();
      const logo = String(g.logo || sender.companyLogo || '').trim();
      const country = String(g.country || settings?.preferences?.country || '').trim().toUpperCase();
      return {
        siteName,
        companyName,
        companyTagline,
        logo,
        currency: String(g.currency || '').trim(),
        country,
        timeFormat: String(g.timeFormat || '').trim(),
        dateFormat: String(g.dateFormat || '').trim(),
        timezone: String(g.timezone || '').trim(),
        language: String(g.language || '').trim(),
        siteEmail: String(g.siteEmail || '').trim(),
        sitePhone: String(g.sitePhone || '').trim(),
        showContactForm: Boolean(g.showContactForm),
        androidAppUrl: String(g.androidAppUrl || '').trim(),
        iosAppUrl: String(g.iosAppUrl || '').trim(),
        macAppUrl: String(g.macAppUrl || '').trim(),
        windowsAppUrl: String(g.windowsAppUrl || '').trim(),
        social: {
          instagramUrl: String(s.instagramUrl || '').trim(),
          facebookUrl: String(s.facebookUrl || '').trim(),
          linkedinUrl: String(s.linkedinUrl || '').trim(),
          twitterUrl: String(s.twitterUrl || '').trim(),
          whatsappNumber: String(s.whatsappNumber || '').trim(),
          youtubeUrl: String(s.youtubeUrl || '').trim(),
        },
      };
    });
    res.status(200).json({ success: true, data: brandingData });
  } catch (err) {
    res.status(200).json({
      success: true,
      data: {
        siteName: '', companyName: '', companyTagline: '', logo: '', currency: '',
        country: '', timeFormat: '', dateFormat: '', timezone: '', language: '',
        siteEmail: '', sitePhone: '', showContactForm: false,
        androidAppUrl: '', iosAppUrl: '', macAppUrl: '', windowsAppUrl: '',
        social: {},
      },
    });
  }
});

// ---------------------------------------------------------------
// Static assets & uploads (per-environment, isolated via UPLOAD_DIR mount)
// ---------------------------------------------------------------
// Uploaded files are user-controlled: only passive document/image types are accepted, and they are
// always served with nosniff + a locked-down CSP, and non-images as downloads, so an upload can never
// run script on the CRM origin (stored XSS).
const UPLOAD_ALLOWED_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico',
  '.pdf', '.txt', '.csv', '.rtf',
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.odt', '.ods', '.odp',
  '.zip',
]);
const UPLOAD_INLINE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.pdf']);
const UPLOAD_MAX_BYTES = Number(process.env.UPLOAD_MAX_BYTES) || 15 * 1024 * 1024;

if (HAS_SPA) {
  app.use(express.static(PUBLIC_DIR, {
    index: false,
    etag: false,
    lastModified: false,
    setHeaders: (res, filePath) => {
      if (/\.(html|js|mjs|css|webmanifest)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }
    }
  }));
  app.use('/uploads', express.static(UPLOAD_DIR, {
    dotfiles: 'deny',
    setHeaders: (res, filePath) => {
      const ext = path.extname(filePath).toLowerCase();
      res.setHeader('X-Content-Type-Options', 'nosniff');
      // (PDFs are exempt: a CSP sandbox stops the browser's built-in PDF viewer from rendering them.)
      if (ext !== '.pdf') res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
      if (!UPLOAD_INLINE_EXT.has(ext)) {
        res.setHeader('Content-Disposition', 'attachment');
      }
    },
  }));
}

// Minimal upload endpoint: store base64 file, return a /uploads/<name> URL
app.post('/api/uploads', authenticateUser, (req, res) => {
  const { filename, data, contentType } = req.body || {};
  if (!filename || !data) return res.status(400).json({ success: false, message: 'filename and base64 data are required' });
  const safeName = String(filename).replace(/[^a-zA-Z0-9.\-_]/g, '_').slice(-80);
  const ext = path.extname(safeName).toLowerCase();
  if (!UPLOAD_ALLOWED_EXT.has(ext)) {
    return res.status(415).json({ success: false, message: `File type '${ext || 'none'}' is not allowed` });
  }
  if (Buffer.byteLength(String(data), 'base64') > UPLOAD_MAX_BYTES) {
    return res.status(413).json({ success: false, message: 'File is too large' });
  }
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
  try {
    fs.writeFileSync(path.join(UPLOAD_DIR, name), Buffer.from(String(data), 'base64'));
    res.status(200).json({ success: true, url: `/uploads/${name}`, contentType: contentType || 'application/octet-stream' });
  } catch (err) {
    console.error('[Upload] write failed:', err.message);
    res.status(500).json({ success: false, message: 'Upload failed' });
  }
});

// SPA fallback: any unknown GET path returns the built index.html
if (HAS_SPA) {
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    if (req.path === '/') return next(); // handled by the root route above
    if (req.path.startsWith('/api/') || req.path === '/api') return next();
    if (req.path.startsWith('/uploads/')) return next();
    return sendSpaIndex(res);
  });
}

// Mount API routes
app.use('/api', (req, res, next) => {
  if (req.path !== '/events' && !req.path.startsWith('/uploads')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  return next();
});
const PUBLIC_SOCIAL_MEDIA_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm'
};

// Public media streaming route for external social crawlers (Meta/Instagram/Threads) mounted BEFORE auth
const servePublicSocialMedia = (req, res) => {
  const raw = path.basename(decodeURIComponent(String(req.params.filename || '')));
  if (!raw || raw.includes('..') || raw.includes('/') || raw.includes('\\')) {
    return res.status(400).json({ success: false, message: 'Invalid filename' });
  }
  const ext = path.extname(raw).toLowerCase();
  const mime = PUBLIC_SOCIAL_MEDIA_MIME[ext];
  if (!mime) {
    return res.status(415).json({ success: false, message: 'Unsupported media type' });
  }
  const fullPath = path.resolve(UPLOAD_DIR, raw);
  if (!fullPath.startsWith(path.resolve(UPLOAD_DIR)) || !fs.existsSync(fullPath)) {
    return res.status(404).json({ success: false, message: 'Media not found' });
  }
  res.setHeader('Content-Type', mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.sendFile(fullPath);
};
app.get('/api/social-calendar/media/:filename', servePublicSocialMedia);
app.get('/api/social-posts/media/:filename', servePublicSocialMedia);

app.use('/api', authenticateUser);
app.get('/api/events', sseHandler);
app.get('/api/realtime', sseHandler);
const sendLiveStatus = (req, res) =>
  res.status(200).json({
    ok: true,
    status: 'online',
    activeClients: getLiveClientCount(),
    timestamp: new Date().toISOString(),
  });
app.get('/api/events/status', sendLiveStatus);
app.get('/api/realtime/status', sendLiveStatus);
app.use('/api', liveMutationBroadcaster);
app.use('/api', paginateResponses);
app.use('/api/auth', authRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/settings-profiles', settingsProfileRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/gst-rates', gstTaxRateRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/propagations', propagationRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/service-types', serviceTypeRoutes);
app.use('/api/project-stages', projectStageRoutes);
app.use('/api', hrRoutes);
app.use('/api/accounts', accountsRoutes);
app.use('/api/team-chat', teamChatRoutes);
app.use('/api/tasks', taskWorkflowRoutes);
app.use('/api/social-posts', socialCalendarRoutes);
app.use('/api/social-calendar', socialCalendarRoutes);
app.use('/api/monthly-reports', monthlyReportRoutes);
app.use('/api/audit-logs', auditLogRoutes);
app.use('/api', workspaceRoutes);

// Fallback error and 404 handlers (JSON only)
app.use(notFound);
app.use(errorHandler);

// Start server function
export const startServer = async () => {
  try {
    await connectDB();
    if (demoSeedEnabled()) {
      await seedFinanceData();
    }
    await seedHrData();
    await migrateExpenseTitleToName();
    await removeServiceTypeCodeField();
    await seedAccountsData();
    await seedRoles();
    await seedUserData();
    if (demoSeedEnabled()) {
      await seedWorkspaceData();
    }
    await backfillMissingBranches();
    await backfillIdReferences();
    await encryptLegacyClientCredentials();
    startBackgroundSchedulers();
    const server = app.listen(PORT, () => {
      console.log(`[Server] Aedentek CRM Backend running on http://localhost:${PORT}`);
      console.log(`[Server] API Health check available at http://localhost:${PORT}/api/health`);
    });
    return server;
  } catch (err) {
    console.error(`[Server] Startup error: ${err.message}`);
    process.exit(1);
  }
};

// Auto start if executed directly
if (process.env.NODE_ENV !== 'test') {
  startServer();
}

export default app;
