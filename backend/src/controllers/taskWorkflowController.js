import crypto from 'crypto';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import TaskItem, { TASK_PRIORITIES, TASK_STATUSES } from '../models/TaskItem.js';
import Client from '../models/Client.js';
import User from '../models/User.js';
import { Notice } from '../models/Workspace.js';
import { isSuperAdminUser, isPageOwnOnly, pageAccess } from '../middleware/rbac.js';
import { branchScopeMongoFilter, canUserAccessBranch, canUserWriteBranch, validateBranchSelection, resolveScopedWriteBranch } from '../utils/branchHelper.js';
import { emitLiveChange } from '../utils/liveEvents.js';
import { APP_TIMEZONE, nowTimeInTz, parseDueDateTime, recordAudit, todayInTz } from '../utils/auditLogger.js';

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.resolve(process.cwd(), 'uploads');

function escapeRx(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function nextYearlyTaskCode() {
  const year = todayInTz().slice(0, 4) || String(new Date().getFullYear());
  const prefix = `TSK-${year}-`;
  const rx = new RegExp(`^TSK-${year}-(\\d+)$`);
  const latest = await TaskItem.find({ taskCode: rx }).sort({ taskCode: -1 }).limit(1).lean();
  const lastSeq = latest[0] ? Number(String(latest[0].taskCode).slice(prefix.length)) || 0 : 0;
  return `${prefix}${String(lastSeq + 1).padStart(4, '0')}`;
}

function decorateTask(doc, viewerId = '') {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const now = new Date();
  const dueMs = obj.dueAt ? new Date(obj.dueAt).getTime() : 0;
  const open = !obj.deletedAt && !['COMPLETED', 'CANCELLED'].includes(obj.status);
  obj.isOverdue = Boolean(open && dueMs && dueMs < now.getTime());
  obj.latestVersion = (obj.revisions || []).length;
  obj.unreadComments = viewerId
    ? (obj.comments || []).filter((c) => c.authorId !== viewerId && !(c.readBy || []).includes(viewerId)).length
    : 0;
  return obj;
}

function canSeeTask(user, task) {
  if (!task) return false;
  if (isSuperAdminUser(user)) return true;
  if (!canUserAccessBranch(user, task.branch)) return false;
  if (isPageOwnOnly(user, '/tasks')) {
    const uid = String(user?.id || '');
    return task.assignedToId === uid || task.createdById === uid;
  }
  return true;
}

async function pushNotice({ text, route = '/tasks' }) {
  const now = new Date();
  return Notice.create({
    id: `ntc_tsk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    text,
    at: todayInTz(now),
    time: nowTimeInTz(now),
    read: false,
    route,
    kind: 'task'
  }).catch(() => {});
}

function emitTaskEvent(action, task) {
  emitLiveChange({
    scope: 'tasks',
    resource: 'tasks',
    action,
    id: String(task._id),
    branch: task.branch || '',
    path: `/api/tasks/${task._id}`
  });
}

function sanitizeFiles(arr = []) {
  return (Array.isArray(arr) ? arr : [])
    .filter((f) => f && f.url)
    .map((f) => ({
      name: String(f.name || path.basename(String(f.url)) || 'attachment').slice(0, 180),
      url: String(f.url),
      contentType: String(f.contentType || ''),
      size: Number(f.size || 0)
    }));
}

async function resolveClientSnapshot(clientId) {
  const clean = String(clientId || '').trim();
  if (!clean) return { clientId: '', clientName: '' };
  const q = mongoose.Types.ObjectId.isValid(clean) ? { $or: [{ _id: clean }, { clientId: clean }] } : { clientId: clean };
  const c = await Client.findOne(q).select('_id clientId company name branch').lean();
  if (!c) return { clientId: clean, clientName: '' };
  return {
    clientId: String(c.clientId || c._id),
    clientName: String(c.company || c.name || ''),
    clientBranch: String(c.branch || '')
  };
}

/** GET /api/tasks */
export const listTasks = async (req, res, next) => {
  try {
    const { status, clientId, branch, priority, assignedToId, q, overdue, includeDeleted } = req.query;
    const brCheck = branchScopeMongoFilter(req.user, branch);
    if (brCheck.unauthorized) {
      return res.status(200).json({ success: true, data: [], counts: {} });
    }
    const filter = includeDeleted === '1' ? { deletedAt: { $ne: null } } : { deletedAt: null };
    if (brCheck.filter) filter.branch = brCheck.filter;
    if (status && status !== 'ALL' && TASK_STATUSES.includes(status)) filter.status = status;
    if (priority && priority !== 'ALL' && TASK_PRIORITIES.includes(priority)) filter.priority = priority;
    if (clientId && clientId !== 'ALL') filter.clientId = String(clientId).trim();
    if (assignedToId === 'ME') filter.assignedToId = String(req.user?.id || '');
    else if (assignedToId && assignedToId !== 'ALL') filter.assignedToId = String(assignedToId).trim();
    if (q && q.trim()) {
      const rx = new RegExp(escapeRx(q.trim()), 'i');
      filter.$or = [{ taskCode: rx }, { title: rx }, { description: rx }, { clientName: rx }, { assignedToName: rx }];
    }

    const docs = await TaskItem.find(filter).sort({ createdAt: -1 }).lean();
    const uid = String(req.user?.id || '');
    let items = docs.filter((t) => canSeeTask(req.user, t)).map((t) => decorateTask(t, uid));
    if (overdue === '1') items = items.filter((t) => t.isOverdue);

    const counts = { total: items.length, overdue: items.filter((t) => t.isOverdue).length };
    for (const s of TASK_STATUSES) counts[s] = items.filter((t) => t.status === s).length;

    return res.status(200).json({ success: true, data: items, counts, timezone: APP_TIMEZONE });
  } catch (err) {
    return next(err);
  }
};

/** GET /api/tasks/assignees — active users available for task assignment */
export const listTaskAssignees = async (req, res, next) => {
  try {
    const users = await User.find({ active: { $ne: false } })
      .select('name username email role branch branchIds allBranches')
      .sort({ name: 1 })
      .lean();
    const filtered = isSuperAdminUser(req.user)
      ? users
      : users.filter((u) => !u.branch || canUserAccessBranch(req.user, u.branch));
    return res.status(200).json({
      success: true,
      data: filtered.map((u) => ({
        id: String(u._id),
        name: u.name || u.username || u.email,
        role: u.role || 'Staff',
        branch: u.branch || 'All Branches'
      }))
    });
  } catch (err) {
    return next(err);
  }
};

/** GET /api/tasks/:id — returns 404 when outside isolated scope */
export const getTaskById = async (req, res, next) => {
  try {
    const task = await TaskItem.findById(req.params.id);
    if (!task || !canSeeTask(req.user, task)) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }
    return res.status(200).json({ success: true, data: decorateTask(task, String(req.user?.id || '')) });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/tasks */
export const createTask = async (req, res, next) => {
  try {
    const b = req.body || {};
    const title = String(b.title || '').trim();
    if (!title) return res.status(400).json({ success: false, message: 'Task title is required' });

    const clientSnap = await resolveClientSnapshot(b.clientId);
    const reqBranch = resolveScopedWriteBranch(req.user, b.branch || clientSnap.clientBranch);
    const brRes = await validateBranchSelection(reqBranch, { allowAll: true, defaultToPrimary: true, fallbackAll: true });
    if (!brRes.ok) return res.status(400).json({ success: false, message: brRes.message });
    if (!canUserWriteBranch(req.user, brRes.branch)) {
      return res.status(403).json({ success: false, message: 'Branch write access denied' });
    }

    const dueDate = String(b.dueDate || '').trim();
    const dueTime = String(b.dueTime || '18:00').trim();
    const dueAt = dueDate ? parseDueDateTime(dueDate, dueTime) : null;
    const taskCode = await nextYearlyTaskCode();

    let status = 'NEW';
    let assigneeFields = {};
    if (b.assignedToId) {
      const target = await User.findById(b.assignedToId).select('name username role').lean();
      if (!target) return res.status(400).json({ success: false, message: 'Selected assignee was not found' });
      status = 'ASSIGNED';
      assigneeFields = {
        assignedToId: String(target._id),
        assignedToName: target.name || target.username,
        assignedToRole: target.role || 'Staff',
        assignedById: String(req.user?.id || ''),
        assignedByName: req.user?.name || req.user?.username || 'System',
        assignedAt: new Date()
      };
    }

    const doc = await TaskItem.create({
      taskCode,
      title,
      description: String(b.description || '').trim(),
      category: String(b.category || 'General').trim(),
      priority: TASK_PRIORITIES.includes(b.priority) ? b.priority : 'MEDIUM',
      status,
      clientId: clientSnap.clientId,
      clientName: clientSnap.clientName || String(b.clientName || '').trim(),
      branch: brRes.branch,
      branchId: brRes.branchDoc?._id || null,
      dueDate,
      dueTime,
      dueAt,
      requiresMgmtApproval: Boolean(b.requiresMgmtApproval),
      referenceFiles: sanitizeFiles(b.referenceFiles),
      createdById: String(req.user?.id || ''),
      createdByName: req.user?.name || req.user?.username || 'User',
      createdByRole: req.user?.role || '',
      ...assigneeFields,
      history: [{
        action: 'CREATE',
        fromStatus: '',
        toStatus: status,
        byId: String(req.user?.id || ''),
        byName: req.user?.name || req.user?.username || 'User',
        note: assigneeFields.assignedToName ? `Created and assigned to ${assigneeFields.assignedToName}` : 'Task created'
      }]
    });

    await pushNotice({
      text: `New task ${doc.taskCode}: "${doc.title}"${doc.clientName ? ` (${doc.clientName})` : ''}`,
      route: `/tasks?code=${encodeURIComponent(doc.taskCode)}`
    });
    emitTaskEvent('create', doc);
    await recordAudit(req, {
      action: 'TASK_CREATE',
      entityType: 'TaskItem',
      entityId: String(doc._id),
      entityLabel: doc.taskCode,
      branch: doc.branch,
      details: { title: doc.title, priority: doc.priority, status: doc.status, clientName: doc.clientName }
    });

    return res.status(201).json({ success: true, message: `Task ${doc.taskCode} created`, data: decorateTask(doc, String(req.user?.id || '')) });
  } catch (err) {
    return next(err);
  }
};

/** PATCH / PUT /api/tasks/:id — edits metadata/deadline or updates branch/priority */
export const updateTask = async (req, res, next) => {
  try {
    const task = await TaskItem.findById(req.params.id);
    if (!task || !canSeeTask(req.user, task)) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }
    const b = req.body || {};
    let deadlineChanged = false;
    if (b.title !== undefined && String(b.title).trim()) task.title = String(b.title).trim();
    if (b.description !== undefined) task.description = String(b.description).trim();
    if (b.category !== undefined) task.category = String(b.category).trim() || 'General';
    if (b.priority && TASK_PRIORITIES.includes(b.priority)) task.priority = b.priority;
    if (b.requiresMgmtApproval !== undefined) task.requiresMgmtApproval = Boolean(b.requiresMgmtApproval);
    if (b.referenceFiles !== undefined) task.referenceFiles = sanitizeFiles(b.referenceFiles);
    if (b.clientId !== undefined) {
      const snap = await resolveClientSnapshot(b.clientId);
      task.clientId = snap.clientId;
      task.clientName = snap.clientName || String(b.clientName || '').trim();
    }
    if (b.dueDate !== undefined || b.dueTime !== undefined) {
      if (b.dueDate !== undefined) task.dueDate = String(b.dueDate || '').trim();
      if (b.dueTime !== undefined) task.dueTime = String(b.dueTime || '18:00').trim();
      task.dueAt = task.dueDate ? parseDueDateTime(task.dueDate, task.dueTime || '18:00') : null;
      task.overdueNotifiedAt = null; // re-arm overdue notifications on deadline change
      deadlineChanged = true;
    }

    task.history.push({
      action: 'EDIT',
      fromStatus: task.status,
      toStatus: task.status,
      byId: String(req.user?.id || ''),
      byName: req.user?.name || req.user?.username || 'User',
      note: deadlineChanged ? `Updated deadline (${task.dueDate} ${task.dueTime})` : 'Updated task details'
    });
    await task.save();

    emitTaskEvent('update', task);
    await recordAudit(req, {
      action: 'TASK_UPDATE',
      entityType: 'TaskItem',
      entityId: String(task._id),
      entityLabel: task.taskCode,
      branch: task.branch,
      details: { deadlineChanged }
    });
    return res.status(200).json({ success: true, message: `Task ${task.taskCode} updated`, data: decorateTask(task, String(req.user?.id || '')) });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/tasks/:id/transition — acknowledge, assign, accept, start, pause, cancel */
export const transitionTask = async (req, res, next) => {
  try {
    const task = await TaskItem.findById(req.params.id);
    if (!task || task.deletedAt || !canSeeTask(req.user, task)) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }
    const { action, assignedToId, internalPriority, internalDueDate, internalInstructions, internalFiles, reason } = req.body || {};
    const actorId = String(req.user?.id || '');
    const actorName = req.user?.name || req.user?.username || 'User';
    const prevStatus = task.status;

    if (action === 'acknowledge') {
      if (task.status !== 'NEW') return res.status(400).json({ success: false, message: 'Only NEW tasks can be acknowledged' });
      task.status = 'PENDING_ASSIGNMENT';
    } else if (action === 'assign' || action === 'reassign') {
      if (!assignedToId) return res.status(400).json({ success: false, message: 'Assignee is required' });
      const target = await User.findById(assignedToId).select('name username role').lean();
      if (!target) return res.status(400).json({ success: false, message: 'Selected assignee not found' });
      task.assignedToId = String(target._id);
      task.assignedToName = target.name || target.username;
      task.assignedToRole = target.role || 'Staff';
      task.assignedById = actorId;
      task.assignedByName = actorName;
      task.assignedAt = new Date();
      if (internalPriority !== undefined && ['', ...TASK_PRIORITIES].includes(internalPriority)) task.internalPriority = internalPriority;
      if (internalDueDate !== undefined) task.internalDueDate = String(internalDueDate || '');
      if (internalInstructions !== undefined) task.internalInstructions = String(internalInstructions || '').trim();
      if (internalFiles !== undefined) task.internalFiles = sanitizeFiles(internalFiles);
      task.status = 'ASSIGNED';
      await pushNotice({
        text: `${task.taskCode} assigned to ${task.assignedToName} ("${task.title}")`,
        route: `/tasks?code=${encodeURIComponent(task.taskCode)}`
      });
    } else if (action === 'accept') {
      if (!['NEW', 'PENDING_ASSIGNMENT', 'ASSIGNED'].includes(task.status)) {
        return res.status(400).json({ success: false, message: `Cannot accept task in ${task.status} status` });
      }
      if (!task.assignedToId) {
        task.assignedToId = actorId;
        task.assignedToName = actorName;
        task.assignedToRole = req.user?.role || 'Staff';
        task.assignedAt = new Date();
      }
      task.status = 'ACCEPTED';
    } else if (action === 'start') {
      if (!['NEW', 'PENDING_ASSIGNMENT', 'ASSIGNED', 'ACCEPTED', 'PAUSED', 'REVISION_REQUIRED'].includes(task.status)) {
        return res.status(400).json({ success: false, message: `Cannot start task in ${task.status} status` });
      }
      if (!task.assignedToId) {
        task.assignedToId = actorId;
        task.assignedToName = actorName;
        task.assignedToRole = req.user?.role || 'Staff';
        task.assignedAt = new Date();
      }
      task.pauseReason = '';
      task.status = 'IN_PROGRESS';
    } else if (action === 'pause') {
      if (task.status !== 'IN_PROGRESS') {
        return res.status(400).json({ success: false, message: 'Only IN_PROGRESS tasks can be paused' });
      }
      const cleanReason = String(reason || '').trim();
      if (!cleanReason) return res.status(400).json({ success: false, message: 'A pause reason is required' });
      task.pauseReason = cleanReason;
      task.status = 'PAUSED';
      await pushNotice({
        text: `Task ${task.taskCode} paused by ${actorName}: ${cleanReason}`,
        route: `/tasks?code=${encodeURIComponent(task.taskCode)}`
      });
    } else if (action === 'cancel') {
      if (['COMPLETED', 'CANCELLED'].includes(task.status)) {
        return res.status(400).json({ success: false, message: `Task is already ${task.status}` });
      }
      const cleanReason = String(reason || '').trim();
      if (!cleanReason) return res.status(400).json({ success: false, message: 'A cancellation reason is required' });
      task.cancelReason = cleanReason;
      task.status = 'CANCELLED';
    } else {
      return res.status(400).json({ success: false, message: 'Unsupported workflow action' });
    }

    task.history.push({
      action: action.toUpperCase(),
      fromStatus: prevStatus,
      toStatus: task.status,
      byId: actorId,
      byName: actorName,
      note: reason ? String(reason).trim() : (task.assignedToName && action.includes('assign') ? `Assigned to ${task.assignedToName}` : '')
    });
    await task.save();

    emitTaskEvent('update', task);
    await recordAudit(req, {
      action: `TASK_${action.toUpperCase()}`,
      entityType: 'TaskItem',
      entityId: String(task._id),
      entityLabel: task.taskCode,
      branch: task.branch,
      details: { fromStatus: prevStatus, toStatus: task.status, assignedTo: task.assignedToName }
    });
    return res.status(200).json({ success: true, message: `${task.taskCode} → ${task.status}`, data: decorateTask(task, actorId) });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/tasks/:id/submit — creates version v1, v2... deliverable */
export const submitTaskDeliverable = async (req, res, next) => {
  try {
    const task = await TaskItem.findById(req.params.id);
    if (!task || task.deletedAt || !canSeeTask(req.user, task)) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }
    if (!['IN_PROGRESS', 'ACCEPTED', 'ASSIGNED', 'REVISION_REQUIRED'].includes(task.status)) {
      return res.status(400).json({ success: false, message: `Cannot submit deliverables while task is ${task.status}` });
    }

    const { notes, files } = req.body || {};
    const cleanFiles = sanitizeFiles(files);
    if (!String(notes || '').trim() && !cleanFiles.length) {
      return res.status(400).json({ success: false, message: 'Add deliverable notes or attach at least one file' });
    }

    const isResubmit = task.status === 'REVISION_REQUIRED' || (task.revisions || []).length > 0;
    const version = (task.revisions || []).length + 1;
    const actorId = String(req.user?.id || '');
    const actorName = req.user?.name || req.user?.username || 'User';
    const prevStatus = task.status;

    task.revisions.push({
      version,
      submittedById: actorId,
      submittedByName: actorName,
      notes: String(notes || '').trim(),
      files: cleanFiles,
      outcome: 'Pending Review',
      submittedAt: new Date()
    });
    task.status = isResubmit ? 'RESUBMITTED' : 'SUBMITTED_FOR_REVIEW';
    task.history.push({
      action: isResubmit ? 'RESUBMIT' : 'SUBMIT',
      fromStatus: prevStatus,
      toStatus: task.status,
      byId: actorId,
      byName: actorName,
      note: `Submitted deliverable v${version}`
    });
    await task.save();

    await pushNotice({
      text: `${task.taskCode} deliverable v${version} ${isResubmit ? 'resubmitted' : 'submitted'} for review by ${actorName}`,
      route: `/tasks?code=${encodeURIComponent(task.taskCode)}`
    });
    emitTaskEvent('update', task);
    await recordAudit(req, {
      action: 'TASK_SUBMIT',
      entityType: 'TaskItem',
      entityId: String(task._id),
      entityLabel: task.taskCode,
      branch: task.branch,
      details: { version, status: task.status }
    });
    return res.status(200).json({ success: true, message: `Deliverable v${version} submitted`, data: decorateTask(task, actorId) });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/tasks/:id/review — approve, final_approve, or request_revision */
export const reviewTaskDeliverable = async (req, res, next) => {
  try {
    const task = await TaskItem.findById(req.params.id);
    if (!task || task.deletedAt || !canSeeTask(req.user, task)) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }
    const { decision, feedback, files } = req.body || {};
    const actorId = String(req.user?.id || '');
    const actorName = req.user?.name || req.user?.username || 'Reviewer';
    const isSA = isSuperAdminUser(req.user);
    const prevStatus = task.status;
    const latest = task.revisions && task.revisions.length ? task.revisions[task.revisions.length - 1] : null;

    if (decision === 'approve') {
      if (!['SUBMITTED_FOR_REVIEW', 'RESUBMITTED'].includes(task.status)) {
        return res.status(400).json({ success: false, message: 'Task is not waiting for deliverable review' });
      }
      const needsFinal = Boolean(task.requiresMgmtApproval) && !isSA && task.createdById !== actorId;
      task.approvedById = actorId;
      task.approvedByName = actorName;
      task.approvedAt = new Date();
      if (latest) {
        latest.outcome = needsFinal ? 'Approved' : 'Final Approved';
        latest.reviewerId = actorId;
        latest.reviewerName = actorName;
        latest.reviewerNotes = String(feedback || '').trim();
        latest.reviewedAt = new Date();
      }
      if (needsFinal) {
        task.status = 'APPROVED';
      } else {
        task.status = 'COMPLETED';
        task.finalApprovedById = actorId;
        task.finalApprovedByName = actorName;
        task.finalApprovedAt = new Date();
        task.completedAt = new Date();
      }
    } else if (decision === 'final_approve') {
      if (task.status !== 'APPROVED') {
        return res.status(400).json({ success: false, message: 'Only APPROVED tasks await final approval' });
      }
      if (!isSA && task.createdById !== actorId && !pageAccess(req.user, '/tasks', 'edit')) {
        return res.status(403).json({ success: false, message: 'Only task creator or Super Admin can give final approval' });
      }
      if (latest) {
        latest.outcome = 'Final Approved';
        latest.reviewerId = actorId;
        latest.reviewerName = actorName;
        latest.reviewerNotes = String(feedback || latest.reviewerNotes || '').trim();
        latest.reviewedAt = new Date();
      }
      task.status = 'COMPLETED';
      task.finalApprovedById = actorId;
      task.finalApprovedByName = actorName;
      task.finalApprovedAt = new Date();
      task.completedAt = new Date();
    } else if (decision === 'request_revision') {
      if (!['SUBMITTED_FOR_REVIEW', 'RESUBMITTED', 'APPROVED'].includes(task.status)) {
        return res.status(400).json({ success: false, message: 'Task must be submitted or approved to request revision' });
      }
      const cleanFeedback = String(feedback || '').trim();
      if (!cleanFeedback) {
        return res.status(400).json({ success: false, message: 'Revision feedback notes are required' });
      }
      if (latest) {
        latest.outcome = 'Revision Required';
        latest.reviewerId = actorId;
        latest.reviewerName = actorName;
        latest.reviewerNotes = cleanFeedback;
        latest.reviewFiles = sanitizeFiles(files);
        latest.reviewedAt = new Date();
      }
      task.status = 'REVISION_REQUIRED';
    } else {
      return res.status(400).json({ success: false, message: 'Invalid review decision' });
    }

    task.history.push({
      action: `REVIEW_${decision.toUpperCase()}`,
      fromStatus: prevStatus,
      toStatus: task.status,
      byId: actorId,
      byName: actorName,
      note: String(feedback || '').trim()
    });
    await task.save();

    await pushNotice({
      text: `${task.taskCode} ${decision === 'request_revision' ? 'needs revision' : `marked ${task.status}`} by ${actorName}`,
      route: `/tasks?code=${encodeURIComponent(task.taskCode)}`
    });
    emitTaskEvent('update', task);
    await recordAudit(req, {
      action: `TASK_REVIEW_${decision.toUpperCase()}`,
      entityType: 'TaskItem',
      entityId: String(task._id),
      entityLabel: task.taskCode,
      branch: task.branch,
      details: { fromStatus: prevStatus, toStatus: task.status }
    });
    return res.status(200).json({ success: true, message: `${task.taskCode} → ${task.status}`, data: decorateTask(task, actorId) });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/tasks/:id/comments — threaded comments + @mentions + attachments */
export const addTaskComment = async (req, res, next) => {
  try {
    const task = await TaskItem.findById(req.params.id);
    if (!task || task.deletedAt || !canSeeTask(req.user, task)) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }
    const { text, parentId, files } = req.body || {};
    const cleanText = String(text || '').trim();
    const cleanFiles = sanitizeFiles(files);
    if (!cleanText && !cleanFiles.length) {
      return res.status(400).json({ success: false, message: 'Comment text or attachment is required' });
    }

    const actorId = String(req.user?.id || '');
    const actorName = req.user?.name || req.user?.username || 'User';

    // Resolve @Name mentions
    const mentionMatches = [...cleanText.matchAll(/@([a-zA-Z0-9._-]{2,32})/g)].map((m) => m[1]);
    let mentions = [];
    if (mentionMatches.length) {
      const users = await User.find({ active: { $ne: false } }).select('name username').lean();
      mentions = users
        .filter((u) => {
          const uname = String(u.username || '').toLowerCase();
          const nm = String(u.name || '').toLowerCase().replace(/\s+/g, '');
          return mentionMatches.some((tok) => {
            const t = tok.toLowerCase();
            return uname === t || nm.includes(t);
          });
        })
        .map((u) => ({ id: String(u._id), name: u.name || u.username }));
    }

    task.comments.push({
      id: `cmt_${crypto.randomBytes(5).toString('hex')}`,
      parentId: String(parentId || ''),
      authorId: actorId,
      authorName: actorName,
      authorRole: req.user?.role || '',
      text: cleanText || '(Attachment)',
      mentions,
      files: cleanFiles,
      readBy: actorId ? [actorId] : [],
      createdAt: new Date()
    });
    await task.save();

    if (mentions.length) {
      await pushNotice({
        text: `${actorName} mentioned ${mentions.map((m) => `@${m.name}`).join(', ')} on ${task.taskCode}`,
        route: `/tasks?code=${encodeURIComponent(task.taskCode)}`
      });
    }
    emitTaskEvent('update', task);
    await recordAudit(req, {
      action: 'TASK_COMMENT',
      entityType: 'TaskItem',
      entityId: String(task._id),
      entityLabel: task.taskCode,
      branch: task.branch,
      details: { mentions: mentions.map((m) => m.name) }
    });
    return res.status(201).json({ success: true, data: decorateTask(task, actorId) });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/tasks/:id/comments/read */
export const markTaskCommentsRead = async (req, res, next) => {
  try {
    const task = await TaskItem.findById(req.params.id);
    if (!task || !canSeeTask(req.user, task)) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }
    const uid = String(req.user?.id || '');
    if (uid) {
      let dirty = false;
      for (const c of task.comments || []) {
        if (!c.readBy.includes(uid)) {
          c.readBy.push(uid);
          dirty = true;
        }
      }
      if (dirty) await task.save();
    }
    return res.status(200).json({ success: true, data: decorateTask(task, uid) });
  } catch (err) {
    return next(err);
  }
};

/** DELETE /api/tasks/:id (?permanent=true hard deletes task + local files) */
export const deleteTask = async (req, res, next) => {
  try {
    const task = await TaskItem.findById(req.params.id);
    if (!task || !canSeeTask(req.user, task)) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }
    if (req.query?.permanent === 'true') {
      const fileUrls = [
        ...(task.referenceFiles || []),
        ...(task.internalFiles || []),
        ...(task.revisions || []).flatMap((r) => [...(r.files || []), ...(r.reviewFiles || [])]),
        ...(task.comments || []).flatMap((c) => c.files || [])
      ].map((f) => String(f?.url || ''));
      for (const u of fileUrls) {
        if (u.startsWith('/uploads/')) {
          const fp = path.join(UPLOAD_DIR, path.basename(u));
          try { if (fs.existsSync(fp)) fs.unlinkSync(fp); } catch {}
        }
      }
      await TaskItem.deleteOne({ _id: task._id });
      emitTaskEvent('delete', task);
      await recordAudit(req, {
        action: 'TASK_DELETE_PERMANENT',
        entityType: 'TaskItem',
        entityId: String(task._id),
        entityLabel: task.taskCode,
        branch: task.branch
      });
      return res.status(200).json({ success: true, message: `Task ${task.taskCode} permanently deleted` });
    }

    task.deletedAt = new Date();
    task.deletedBy = req.user?.name || req.user?.username || 'User';
    await task.save();
    emitTaskEvent('delete', task);
    await recordAudit(req, {
      action: 'TASK_DELETE_SOFT',
      entityType: 'TaskItem',
      entityId: String(task._id),
      entityLabel: task.taskCode,
      branch: task.branch
    });
    return res.status(200).json({ success: true, message: `Task ${task.taskCode} moved to trash`, data: decorateTask(task, String(req.user?.id || '')) });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/tasks/:id/restore */
export const restoreTask = async (req, res, next) => {
  try {
    const task = await TaskItem.findById(req.params.id);
    if (!task || !canSeeTask(req.user, task)) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }
    task.deletedAt = null;
    task.deletedBy = '';
    task.history.push({
      action: 'RESTORE',
      fromStatus: task.status,
      toStatus: task.status,
      byId: String(req.user?.id || ''),
      byName: req.user?.name || req.user?.username || 'User',
      note: 'Restored from trash'
    });
    await task.save();
    emitTaskEvent('update', task);
    await recordAudit(req, {
      action: 'TASK_RESTORE',
      entityType: 'TaskItem',
      entityId: String(task._id),
      entityLabel: task.taskCode,
      branch: task.branch
    });
    return res.status(200).json({ success: true, message: `Task ${task.taskCode} restored`, data: decorateTask(task, String(req.user?.id || '')) });
  } catch (err) {
    return next(err);
  }
};
