import express from 'express';
import { checkPage } from '../middleware/rbac.js';
import {
  listMonthlyReports,
  createMonthlyReport,
  streamMonthlyReportFile,
  deleteMonthlyReport
} from '../controllers/monthlyReportController.js';

const router = express.Router();

router.get('/', checkPage('/reports', 'view'), listMonthlyReports);
router.post('/', checkPage('/reports', 'edit'), createMonthlyReport);
router.get('/:id/file', checkPage('/reports', 'view'), streamMonthlyReportFile);
router.delete('/:id', checkPage('/reports', 'delete'), deleteMonthlyReport);

export default router;
