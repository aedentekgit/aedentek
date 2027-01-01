import express from 'express';
import { requireSuperAdmin } from '../middleware/rbac.js';
import { listAuditLogs } from '../controllers/auditLogController.js';

const router = express.Router();

router.get('/', requireSuperAdmin, listAuditLogs);

export default router;
