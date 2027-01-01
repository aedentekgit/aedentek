import AuditLog from '../models/AuditLog.js';

export const listAuditLogs = async (req, res, next) => {
  try {
    const { action, entityType, q, limit = 150 } = req.query;
    const filter = {};
    if (action && action !== 'ALL') filter.action = String(action).trim();
    if (entityType && entityType !== 'ALL') filter.entityType = String(entityType).trim();
    if (q && q.trim()) {
      const rx = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ actorName: rx }, { action: rx }, { entityLabel: rx }, { entityType: rx }, { ip: rx }];
    }

    const lim = Math.min(500, Math.max(10, Number(limit) || 150));
    const [logs, actions, entityTypes] = await Promise.all([
      AuditLog.find(filter).sort({ createdAt: -1 }).limit(lim).lean(),
      AuditLog.distinct('action'),
      AuditLog.distinct('entityType')
    ]);

    return res.status(200).json({
      success: true,
      data: logs,
      actions: actions.sort(),
      entityTypes: entityTypes.sort()
    });
  } catch (err) {
    return next(err);
  }
};
