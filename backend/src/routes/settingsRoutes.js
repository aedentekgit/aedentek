import { Router } from 'express';
import {
  getSettings,
  updateSettings,
  getSection,
  updateSection,
  resetSettings,
} from '../controllers/settingsController.js';
import { requireRole, requireSuperAdmin, isSuperAdminUser, ROLES } from '../middleware/rbac.js';

const router = Router();

// Sections every signed-in role needs to render the app: theme & general identity/formatting
// on every page, social contact info, and issuer / bank / GST details printed on invoices.
// SMTP, MSG91, OTP, Firebase and mobile-app sections hold credentials and stay Super-Admin-only.
export const SHARED_SETTINGS_SECTIONS = ['theme', 'general', 'social', 'invoiceSender', 'bankDetails', 'gstSettings'];

const isAdmin = (req) => isSuperAdminUser(req.user);

// Non-admin reads: return only the shared sections from the full settings payload.
const readSettings = (req, res, next) => {
  if (isAdmin(req)) return getSettings(req, res, next);
  const json = res.json.bind(res);
  res.json = (body) => {
    if (body && body.success && body.data) {
      const src = typeof body.data.toObject === 'function' ? body.data.toObject() : body.data;
      const data = {};
      for (const key of SHARED_SETTINGS_SECTIONS) if (src[key] !== undefined) data[key] = src[key];
      return json({ ...body, data });
    }
    return json(body);
  };
  return getSettings(req, res, next);
};

const readSection = (req, res, next) => {
  if (isAdmin(req) || SHARED_SETTINGS_SECTIONS.includes(req.params.section)) return getSection(req, res, next);
  return requireSuperAdmin(req, res, next);
};

router.get('/', readSettings);

// UI preferences (country, themeMode, formMode, dateRange, template customization)
// can be persisted by any authenticated CRM user in their workspace session.
router.route('/preferences')
  .get((req, res, next) => {
    req.params.section = 'preferences';
    return getSection(req, res, next);
  })
  .put((req, res, next) => {
    req.params.section = 'preferences';
    return requireRole([ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF])(req, res, () => updateSection(req, res, next));
  })
  .patch((req, res, next) => {
    req.params.section = 'preferences';
    return requireRole([ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF])(req, res, () => updateSection(req, res, next));
  });

// Everything else (writes, reset, credential sections) is restricted to Super Administrator
router.get('/:section', readSection);
router.use(requireSuperAdmin);

router.put('/', updateSettings);

// Reset to clean non-static defaults
router.post('/reset', resetSettings);

// Single section endpoints (e.g. /api/settings/theme, /api/settings/invoiceSender)
router.route('/:section')
  .put(updateSection)
  .patch(updateSection);

export default router;

