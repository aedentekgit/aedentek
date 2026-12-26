import express from 'express';
import { requireRole, ROLES } from '../middleware/rbac.js';
import {
  getWorkspaceBootstrap,
  getWorkspaceDashboard,
  resetWorkspace,
  createWorkspacePerson,
  deleteWorkspacePerson,
  listTouches,
  createTouch,
  listDeals,
  getDeal,
  createDeal,
  updateDeal,
  deleteDeal,
  deleteProject,
  listProjects,
  getProject,
  createProject,
  updateProject,
  listThreads,
  getThread,
  updateThread,
  appendThreadMessage,
  listTasks,
  createTask,
  updateTask,
  deleteTask,
  listSequences,
  createSequence,
  updateSequence,
  deleteSequence,
  listTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  listPlaybooks,
  updatePlaybook,
  listTickets,
  createTicket,
  updateTicket,
  listTeam,
  inviteTeamMember,
  updateTeamMember,
  deleteTeamMember,
  listNotices,
  markNoticeRead,
  markAllNoticesRead
} from '../controllers/workspaceController.js';

const router = express.Router();
const ALL_ROLES = [ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF];

// Global workspace hydration, dashboard analytics & reset
router.get('/workspace/bootstrap', requireRole(ALL_ROLES), getWorkspaceBootstrap);
router.get('/workspace/dashboard', requireRole(ALL_ROLES), getWorkspaceDashboard);
router.post('/workspace/reset', requireRole([ROLES.ADMIN]), resetWorkspace);
router.post('/workspace/people', requireRole(ALL_ROLES), createWorkspacePerson);
router.delete('/workspace/people/:id', requireRole(ALL_ROLES), deleteWorkspacePerson);
router.get('/workspace/touches', requireRole(ALL_ROLES), listTouches);
router.post('/workspace/touches', requireRole(ALL_ROLES), createTouch);

// Deals & Q4 forecast
router.get('/deals', requireRole(ALL_ROLES), listDeals);
router.post('/deals', requireRole(ALL_ROLES), createDeal);
router.get('/deals/:id', requireRole(ALL_ROLES), getDeal);
router.patch('/deals/:id', requireRole(ALL_ROLES), updateDeal);
router.put('/deals/:id', requireRole(ALL_ROLES), updateDeal);
router.delete('/deals/:id', requireRole(ALL_ROLES), deleteDeal);

// Standalone projects
router.get('/projects', requireRole(ALL_ROLES), listProjects);
router.post('/projects', requireRole(ALL_ROLES), createProject);
router.get('/projects/:id', requireRole(ALL_ROLES), getProject);
router.patch('/projects/:id', requireRole(ALL_ROLES), updateProject);
router.put('/projects/:id', requireRole(ALL_ROLES), updateProject);
router.delete('/projects/:id', requireRole(ALL_ROLES), deleteProject);

// Inbox
router.get('/inbox', requireRole(ALL_ROLES), listThreads);
router.get('/inbox/:id', requireRole(ALL_ROLES), getThread);
router.patch('/inbox/:id', requireRole(ALL_ROLES), updateThread);
router.post('/inbox/:id/messages', requireRole(ALL_ROLES), appendThreadMessage);

// Calendar tasks
router.get('/calendar/tasks', requireRole(ALL_ROLES), listTasks);
router.post('/calendar/tasks', requireRole(ALL_ROLES), createTask);
router.patch('/calendar/tasks/:id', requireRole(ALL_ROLES), updateTask);
router.put('/calendar/tasks/:id', requireRole(ALL_ROLES), updateTask);
router.delete('/calendar/tasks/:id', requireRole(ALL_ROLES), deleteTask);

// Outreach sequences & templates
router.get('/outreach/sequences', requireRole(ALL_ROLES), listSequences);
router.post('/outreach/sequences', requireRole(ALL_ROLES), createSequence);
router.patch('/outreach/sequences/:id', requireRole(ALL_ROLES), updateSequence);
router.put('/outreach/sequences/:id', requireRole(ALL_ROLES), updateSequence);
router.delete('/outreach/sequences/:id', requireRole(ALL_ROLES), deleteSequence);

router.get('/outreach/templates', requireRole(ALL_ROLES), listTemplates);
router.post('/outreach/templates', requireRole(ALL_ROLES), createTemplate);
router.patch('/outreach/templates/:id', requireRole(ALL_ROLES), updateTemplate);
router.put('/outreach/templates/:id', requireRole(ALL_ROLES), updateTemplate);
router.delete('/outreach/templates/:id', requireRole(ALL_ROLES), deleteTemplate);

// Playbooks
router.get('/playbooks', requireRole(ALL_ROLES), listPlaybooks);
router.patch('/playbooks/:id', requireRole(ALL_ROLES), updatePlaybook);
router.put('/playbooks/:id', requireRole(ALL_ROLES), updatePlaybook);

// Support tickets
router.get('/support/tickets', requireRole(ALL_ROLES), listTickets);
router.post('/support/tickets', requireRole(ALL_ROLES), createTicket);
router.patch('/support/tickets/:id', requireRole([ROLES.ADMIN, ROLES.MANAGER]), updateTicket);

// Team & Invitations
router.get('/team', requireRole([ROLES.ADMIN, ROLES.MANAGER]), listTeam);
router.post('/team/invite', requireRole([ROLES.ADMIN]), inviteTeamMember);
router.patch('/team/:id', requireRole([ROLES.ADMIN]), updateTeamMember);
router.put('/team/:id', requireRole([ROLES.ADMIN]), updateTeamMember);
router.delete('/team/:id', requireRole([ROLES.ADMIN]), deleteTeamMember);

// Notices
router.get('/notices', requireRole(ALL_ROLES), listNotices);
router.post('/notices/read-all', requireRole(ALL_ROLES), markAllNoticesRead);
router.patch('/notices/:id/read', requireRole(ALL_ROLES), markNoticeRead);

export default router;
