import express from 'express';
import {
  getAllRoles,
  getRoleOptions,
  getRoleById,
  createRole,
  updateRole,
  toggleRoleActive,
  deleteRole
} from '../controllers/roleController.js';
import { requireRole, requireSuperAdmin, ROLES } from '../middleware/rbac.js';

const router = express.Router();

// Dropdown options for HR Employee form (Admin & Branch Admin see non-SuperAdmin; SuperAdmin sees all)
router.get('/options', requireRole([ROLES.ADMIN, ROLES.MANAGER, 'Branch Admin']), getRoleOptions);
router.get('/active', requireRole([ROLES.ADMIN, ROLES.MANAGER, 'Branch Admin']), getRoleOptions);

// Full Role Management CRUD is strictly Super-Admin-only (Branch Admin & custom roles blocked)
router.get('/', requireSuperAdmin, getAllRoles);
router.get('/:id', requireSuperAdmin, getRoleById);
router.post('/', requireSuperAdmin, createRole);
router.put('/:id', requireSuperAdmin, updateRole);
router.patch('/:id', requireSuperAdmin, updateRole);
router.patch('/:id/toggle-active', requireSuperAdmin, toggleRoleActive);
router.delete('/:id', requireSuperAdmin, deleteRole);

export default router;
