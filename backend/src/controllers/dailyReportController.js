import DailyWorkReport from '../models/DailyWorkReport.js';
import StaffAttendance from '../models/StaffAttendance.js';
import Staff from '../models/Staff.js';
import User from '../models/User.js';
import TaskItem from '../models/TaskItem.js';
import { isSuperAdminUser, isPageOwnOnly, pageAccess } from '../middleware/rbac.js';
import { branchScopeMongoFilter, canUserAccessBranch } from '../utils/branchHelper.js';
import { resolvePunch, timeToMinutes } from '../utils/hrEngine.js';
import { emitLiveChange } from '../utils/liveEvents.js';
import { APP_TIMEZONE, nowTimeInTz, recordAudit, todayInTz } from '../utils/auditLogger.js';

async function resolveMyStaffContext(user) {
  const uid = String(user?.id || '');
  let dbUser = null;
  if (uid && uid.length === 24) {
    dbUser = await User.findById(uid).select('name username branch staffRef staffId').lean();
  }
  let staff = null;
  if (dbUser?.staffRef) {
    staff = await Staff.findById(dbUser.staffRef).populate('shiftId').lean();
  } else if (uid) {
    staff = await Staff.findOne({ $or: [{ email: user?.email || '' }, { name: user?.name || '' }] }).populate('shiftId').lean();
  }
  return {
    userId: uid,
    staffName: staff?.name || dbUser?.name || user?.name || user?.username || 'Employee',
    staffRef: staff?._id || null,
    staffId: staff?.staffId || dbUser?.staffId || '',
    branch: staff?.branch || dbUser?.branch || user?.allowedBranches?.[0] || 'All Branches',
    shift: staff?.shiftId || null
  };
}

function calcMinutes(checkIn, checkOut) {
  const m1 = timeToMinutes(checkIn);
  const m2 = timeToMinutes(checkOut);
  if (m1 === null || m2 === null || m2 < m1) return 0;
  return m2 - m1;
}

/** GET /api/hr/daily-reports/my-status — today's Asia/Kolkata attendance, report & open assigned tasks */
export const getMyDailyStatus = async (req, res, next) => {
  try {
    const today = todayInTz();
    const ctx = await resolveMyStaffContext(req.user);

    const attFilter = ctx.staffRef
      ? { staffRef: ctx.staffRef, date: today }
      : { staffName: ctx.staffName, date: today };
    const [attendance, report, tasks] = await Promise.all([
      StaffAttendance.findOne(attFilter).lean(),
      DailyWorkReport.findOne({ userId: ctx.userId, date: today }).lean(),
      TaskItem.find({
        deletedAt: null,
        assignedToId: ctx.userId,
        status: { $nin: ['COMPLETED', 'CANCELLED'] }
      }).select('taskCode title status priority dueDate').sort({ dueAt: 1 }).lean()
    ]);

    return res.status(200).json({
      success: true,
      data: {
        date: today,
        timezone: APP_TIMEZONE,
        staffName: ctx.staffName,
        branch: ctx.branch,
        attendance: attendance || null,
        workingMinutes: attendance ? calcMinutes(attendance.checkIn, attendance.checkOut) : 0,
        report: report || null,
        assignedTasks: tasks
      }
    });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/hr/daily-reports/punch — self check-in / check-out in APP_TIMEZONE */
export const punchMyAttendance = async (req, res, next) => {
  try {
    const now = new Date();
    const today = todayInTz(now);
    const time = nowTimeInTz(now);
    const ctx = await resolveMyStaffContext(req.user);
    const mode = req.body?.mode === 'checkout' ? 'checkout' : 'checkin';

    const attFilter = ctx.staffRef
      ? { staffRef: ctx.staffRef, date: today }
      : { staffName: ctx.staffName, date: today };
    let att = await StaffAttendance.findOne(attFilter);

    if (mode === 'checkin') {
      if (att && att.checkIn) {
        return res.status(409).json({ success: false, message: `Already checked in at ${att.checkIn}` });
      }
      const resolved = resolvePunch({ shift: ctx.shift, checkIn: null, time });
      att = await StaffAttendance.create({
        staffRef: ctx.staffRef,
        staffId: ctx.staffId || ctx.userId,
        staffName: ctx.staffName,
        role: req.user?.role || 'Staff',
        branch: ctx.branch,
        date: today,
        checkIn: time,
        status: resolved.status,
        lateMinutes: resolved.lateMinutes,
        lateFine: resolved.lateFine
      });
    } else {
      if (!att || !att.checkIn) {
        return res.status(400).json({ success: false, message: 'Check in first before checking out' });
      }
      const mins = calcMinutes(att.checkIn, time);
      att.checkOut = time;
      att.workingHours = `${Math.floor(mins / 60)}h ${mins % 60}m`;
      await att.save();
    }

    const mins = calcMinutes(att.checkIn, att.checkOut);
    await DailyWorkReport.updateOne(
      { userId: ctx.userId, date: today },
      { $set: { attendanceId: att._id, checkIn: att.checkIn, checkOut: att.checkOut, workingMinutes: mins } }
    );

    emitLiveChange({ scope: 'hr', resource: 'hr', action: 'update', id: String(att._id), branch: ctx.branch });
    await recordAudit(req, {
      action: mode === 'checkin' ? 'DAILY_CHECK_IN' : 'DAILY_CHECK_OUT',
      entityType: 'StaffAttendance',
      entityId: String(att._id),
      entityLabel: `${ctx.staffName} (${today})`,
      branch: ctx.branch,
      details: { time, workingMinutes: mins }
    });

    return res.status(200).json({
      success: true,
      message: mode === 'checkin' ? `Checked in at ${time} (${APP_TIMEZONE})` : `Checked out at ${time} (${mins} min)`,
      data: { attendance: att, workingMinutes: mins }
    });
  } catch (err) {
    return next(err);
  }
};

/** GET /api/hr/daily-reports */
export const listDailyReports = async (req, res, next) => {
  try {
    const { branch, date, userId, status, q } = req.query;
    const brCheck = branchScopeMongoFilter(req.user, branch);
    if (brCheck.unauthorized) return res.status(200).json({ success: true, data: [] });

    const filter = {};
    if (brCheck.filter) filter.branch = brCheck.filter;
    if (date) filter.date = String(date).trim();
    if (status && status !== 'ALL') filter.status = status;

    const uid = String(req.user?.id || '');
    const ownOnly = isPageOwnOnly(req.user, '/hr/daily-reports') || (!isSuperAdminUser(req.user) && String(req.user?.role || '').toLowerCase() === 'staff');
    if (ownOnly) {
      filter.userId = uid;
    } else if (userId && userId !== 'ALL') {
      filter.userId = String(userId).trim();
    }

    if (q && q.trim()) {
      const rx = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ staffName: rx }, { summary: rx }, { blockers: rx }];
    }

    const rows = await DailyWorkReport.find(filter).sort({ date: -1, updatedAt: -1 }).lean();
    return res.status(200).json({
      success: true,
      data: rows.filter((r) => isSuperAdminUser(req.user) || r.userId === uid || canUserAccessBranch(req.user, r.branch))
    });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/hr/daily-reports — submit or update today's daily work report */
export const upsertDailyReport = async (req, res, next) => {
  try {
    const b = req.body || {};
    const summary = String(b.summary || '').trim();
    if (!summary) return res.status(400).json({ success: false, message: 'Work summary is required' });

    const ctx = await resolveMyStaffContext(req.user);
    const date = String(b.date || todayInTz()).trim();
    const attFilter = ctx.staffRef
      ? { staffRef: ctx.staffRef, date }
      : { staffName: ctx.staffName, date };
    const att = await StaffAttendance.findOne(attFilter).lean();
    const mins = att ? calcMinutes(att.checkIn, att.checkOut) : 0;

    const doc = await DailyWorkReport.findOneAndUpdate(
      { userId: ctx.userId, date },
      {
        $set: {
          staffRef: ctx.staffRef,
          staffId: ctx.staffId,
          staffName: ctx.staffName,
          branch: ctx.branch,
          attendanceId: att?._id || null,
          checkIn: att?.checkIn || '',
          checkOut: att?.checkOut || '',
          workingMinutes: mins,
          taskIds: Array.isArray(b.taskIds) ? b.taskIds.map(String) : [],
          taskCodes: Array.isArray(b.taskCodes) ? b.taskCodes.map(String) : [],
          summary,
          blockers: String(b.blockers || '').trim(),
          attachments: Array.isArray(b.attachments) ? b.attachments.filter((a) => a?.url) : []
        }
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    emitLiveChange({ scope: 'hr', resource: 'daily-reports', action: 'update', id: String(doc._id), branch: ctx.branch });
    await recordAudit(req, {
      action: 'DAILY_REPORT_SUBMIT',
      entityType: 'DailyWorkReport',
      entityId: String(doc._id),
      entityLabel: `${ctx.staffName} (${date})`,
      branch: ctx.branch
    });
    return res.status(200).json({ success: true, message: `Daily report saved for ${date}`, data: doc });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/hr/daily-reports/:id/remark — admin/manager remark */
export const addDailyReportRemark = async (req, res, next) => {
  try {
    const doc = await DailyWorkReport.findById(req.params.id);
    if (!doc || (!isSuperAdminUser(req.user) && !canUserAccessBranch(req.user, doc.branch))) {
      return res.status(404).json({ success: false, message: 'Daily report not found' });
    }
    const isAdminOrMgr = isSuperAdminUser(req.user) || ['admin', 'manager', 'branch admin'].includes(String(req.user?.role || '').toLowerCase()) || pageAccess(req.user, '/hr/staff', 'edit');
    if (!isAdminOrMgr) {
      return res.status(403).json({ success: false, message: 'Only Admin or Manager can add review remarks' });
    }
    const text = String(req.body?.text || '').trim();
    if (!text) return res.status(400).json({ success: false, message: 'Remark text is required' });

    doc.adminRemarks.push({
      authorId: String(req.user?.id || ''),
      authorName: req.user?.name || req.user?.username || 'Reviewer',
      authorRole: req.user?.role || '',
      text
    });
    doc.status = 'Reviewed';
    await doc.save();

    emitLiveChange({ scope: 'hr', resource: 'daily-reports', action: 'update', id: String(doc._id), branch: doc.branch });
    return res.status(200).json({ success: true, message: 'Remark added', data: doc });
  } catch (err) {
    return next(err);
  }
};
