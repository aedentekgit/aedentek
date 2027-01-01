import express from 'express';
import { checkPage } from '../middleware/rbac.js';
import {
  listTasks,
  listTaskAssignees,
  getTaskById,
  createTask,
  updateTask,
  transitionTask,
  submitTaskDeliverable,
  reviewTaskDeliverable,
  addTaskComment,
  markTaskCommentsRead,
  deleteTask,
  restoreTask
} from '../controllers/taskWorkflowController.js';

const router = express.Router();

router.get('/', checkPage('/tasks', 'view'), listTasks);
router.get('/assignees', checkPage('/tasks', 'view'), listTaskAssignees);
router.get('/:id', checkPage('/tasks', 'view'), getTaskById);
router.post('/', checkPage('/tasks', 'edit'), createTask);
router.put('/:id', checkPage('/tasks', 'edit'), updateTask);
router.patch('/:id', checkPage('/tasks', 'edit'), updateTask);
router.post('/:id/transition', checkPage('/tasks', 'view'), transitionTask);
router.post('/:id/submit', checkPage('/tasks', 'view'), submitTaskDeliverable);
router.post('/:id/review', checkPage('/tasks', 'edit'), reviewTaskDeliverable);
router.post('/:id/comments', checkPage('/tasks', 'view'), addTaskComment);
router.post('/:id/comments/read', checkPage('/tasks', 'view'), markTaskCommentsRead);
router.delete('/:id', checkPage('/tasks', 'delete'), deleteTask);
router.post('/:id/restore', checkPage('/tasks', 'delete'), restoreTask);

export default router;
