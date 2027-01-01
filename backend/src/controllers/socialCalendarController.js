import mongoose from 'mongoose';
import SocialPost, { SOCIAL_PLATFORMS, SOCIAL_STATUSES } from '../models/SocialPost.js';
import Client from '../models/Client.js';
import { branchScopeMongoFilter, canUserAccessBranch, canUserWriteBranch, validateBranchSelection, resolveScopedWriteBranch } from '../utils/branchHelper.js';
import { emitLiveChange } from '../utils/liveEvents.js';
import { parseDueDateTime, recordAudit } from '../utils/auditLogger.js';
import { executeSocialPostPublish } from '../utils/schedulers.js';

async function findClient(clientId) {
  const clean = String(clientId || '').trim();
  if (!clean) return null;
  const q = mongoose.Types.ObjectId.isValid(clean) ? { $or: [{ _id: clean }, { clientId: clean }] } : { clientId: clean };
  return Client.findOne(q).select('_id clientId company name branch').lean();
}

function emitSocialEvent(action, post) {
  emitLiveChange({
    scope: 'social',
    resource: 'social',
    action,
    id: String(post._id),
    branch: post.branch || '',
    path: `/api/social-posts/${post._id}`
  });
}

/** GET /api/social-posts */
export const listSocialPosts = async (req, res, next) => {
  try {
    const { clientId, monthKey, branch, status, q } = req.query;
    const brCheck = branchScopeMongoFilter(req.user, branch);
    if (brCheck.unauthorized) return res.status(200).json({ success: true, data: [] });

    const filter = {};
    if (brCheck.filter) filter.branch = brCheck.filter;
    if (clientId && clientId !== 'ALL') filter.clientId = String(clientId).trim();
    if (monthKey && /^\d{4}-\d{2}$/.test(monthKey)) filter.monthKey = monthKey;
    if (status && status !== 'ALL' && SOCIAL_STATUSES.includes(status)) filter.status = status;
    if (q && q.trim()) {
      const esc = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [{ title: new RegExp(esc, 'i') }, { caption: new RegExp(esc, 'i') }, { clientName: new RegExp(esc, 'i') }];
    }

    const posts = await SocialPost.find(filter).sort({ scheduledAt: 1, createdAt: 1 }).lean();
    return res.status(200).json({
      success: true,
      data: posts.filter((p) => canUserAccessBranch(req.user, p.branch)),
      platforms: SOCIAL_PLATFORMS,
      statuses: SOCIAL_STATUSES
    });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/social-posts */
export const createSocialPost = async (req, res, next) => {
  try {
    const b = req.body || {};
    const client = await findClient(b.clientId);
    if (!client) return res.status(400).json({ success: false, message: 'Please select a valid client' });
    const title = String(b.title || '').trim();
    if (!title) return res.status(400).json({ success: false, message: 'Post title is required' });
    const scheduledDate = String(b.scheduledDate || '').trim();
    const scheduledTime = String(b.scheduledTime || '10:00').trim();
    const scheduledAt = parseDueDateTime(scheduledDate, scheduledTime);
    if (!scheduledAt) return res.status(400).json({ success: false, message: 'Valid scheduled date (YYYY-MM-DD) is required' });

    const reqBr = resolveScopedWriteBranch(req.user, b.branch || client.branch);
    const brRes = await validateBranchSelection(reqBr, { allowAll: true, defaultToPrimary: true, fallbackAll: true });
    if (!brRes.ok) return res.status(400).json({ success: false, message: brRes.message });
    if (!canUserWriteBranch(req.user, brRes.branch)) {
      return res.status(403).json({ success: false, message: 'Branch write access denied' });
    }

    const platforms = Array.isArray(b.platforms) && b.platforms.length
      ? b.platforms.filter((p) => SOCIAL_PLATFORMS.includes(p))
      : ['Instagram'];

    const doc = await SocialPost.create({
      clientId: String(client.clientId || client._id),
      clientName: String(client.company || client.name),
      branch: brRes.branch,
      branchId: brRes.branchDoc?._id || null,
      title,
      caption: String(b.caption || '').trim(),
      hashtags: String(b.hashtags || '').trim(),
      platforms: platforms.length ? platforms : ['Instagram'],
      scheduledDate,
      scheduledTime,
      scheduledAt,
      monthKey: scheduledDate.slice(0, 7),
      status: SOCIAL_STATUSES.includes(b.status) ? b.status : 'Pending Approval',
      media: Array.isArray(b.media) ? b.media.filter((m) => m?.url) : [],
      createdById: String(req.user?.id || ''),
      createdByName: req.user?.name || req.user?.username || 'User'
    });

    emitSocialEvent('create', doc);
    await recordAudit(req, {
      action: 'SOCIAL_CREATE',
      entityType: 'SocialPost',
      entityId: String(doc._id),
      entityLabel: doc.title,
      branch: doc.branch,
      details: { clientName: doc.clientName, scheduledDate, platforms: doc.platforms }
    });
    return res.status(201).json({ success: true, message: 'Social post scheduled for approval', data: doc });
  } catch (err) {
    return next(err);
  }
};

/** PUT /api/social-posts/:id */
export const updateSocialPost = async (req, res, next) => {
  try {
    const post = await SocialPost.findById(req.params.id);
    if (!post || !canUserAccessBranch(req.user, post.branch)) {
      return res.status(404).json({ success: false, message: 'Social post not found' });
    }
    const b = req.body || {};
    if (b.title !== undefined && String(b.title).trim()) post.title = String(b.title).trim();
    if (b.caption !== undefined) post.caption = String(b.caption).trim();
    if (b.hashtags !== undefined) post.hashtags = String(b.hashtags).trim();
    if (Array.isArray(b.platforms) && b.platforms.length) {
      post.platforms = b.platforms.filter((p) => SOCIAL_PLATFORMS.includes(p));
    }
    if (b.media !== undefined) post.media = Array.isArray(b.media) ? b.media.filter((m) => m?.url) : [];
    if (b.status && SOCIAL_STATUSES.includes(b.status)) post.status = b.status;
    if (b.scheduledDate !== undefined || b.scheduledTime !== undefined) {
      const nextDate = String(b.scheduledDate !== undefined ? b.scheduledDate : post.scheduledDate).trim();
      const nextTime = String(b.scheduledTime !== undefined ? b.scheduledTime : post.scheduledTime).trim();
      const dt = parseDueDateTime(nextDate, nextTime);
      if (!dt) return res.status(400).json({ success: false, message: 'Invalid schedule date/time' });
      post.scheduledDate = nextDate;
      post.scheduledTime = nextTime;
      post.scheduledAt = dt;
      post.monthKey = nextDate.slice(0, 7);
    }
    await post.save();
    emitSocialEvent('update', post);
    return res.status(200).json({ success: true, message: 'Social post updated', data: post });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/social-posts/:id/remarks */
export const addSocialRemark = async (req, res, next) => {
  try {
    const post = await SocialPost.findById(req.params.id);
    if (!post || !canUserAccessBranch(req.user, post.branch)) {
      return res.status(404).json({ success: false, message: 'Social post not found' });
    }
    const text = String(req.body?.text || '').trim();
    if (!text) return res.status(400).json({ success: false, message: 'Remark text is required' });
    post.remarks.push({
      authorId: String(req.user?.id || ''),
      authorName: req.user?.name || req.user?.username || 'User',
      text
    });
    await post.save();
    emitSocialEvent('update', post);
    return res.status(200).json({ success: true, data: post });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/social-posts/:id/approve */
export const approveSocialPost = async (req, res, next) => {
  try {
    const post = await SocialPost.findById(req.params.id);
    if (!post || !canUserAccessBranch(req.user, post.branch)) {
      return res.status(404).json({ success: false, message: 'Social post not found' });
    }
    post.status = 'Scheduled';
    post.approvedById = String(req.user?.id || '');
    post.approvedByName = req.user?.name || req.user?.username || 'Reviewer';
    post.approvedAt = new Date();
    await post.save();

    emitSocialEvent('update', post);
    await recordAudit(req, {
      action: 'SOCIAL_APPROVE',
      entityType: 'SocialPost',
      entityId: String(post._id),
      entityLabel: post.title,
      branch: post.branch,
      details: { clientName: post.clientName, scheduledAt: post.scheduledAt }
    });
    return res.status(200).json({ success: true, message: `"${post.title}" approved and scheduled`, data: post });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/social-posts/bulk-approve */
export const bulkApproveSocialPosts = async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(Boolean) : [];
    if (!ids.length) return res.status(400).json({ success: false, message: 'Select at least one post' });
    const now = new Date();
    const actorName = req.user?.name || req.user?.username || 'Reviewer';
    const posts = await SocialPost.find({ _id: { $in: ids } });
    let count = 0;
    for (const p of posts) {
      if (!canUserAccessBranch(req.user, p.branch) || p.status === 'Published') continue;
      p.status = 'Scheduled';
      p.approvedById = String(req.user?.id || '');
      p.approvedByName = actorName;
      p.approvedAt = now;
      await p.save();
      count += 1;
      emitSocialEvent('update', p);
    }
    await recordAudit(req, {
      action: 'SOCIAL_BULK_APPROVE',
      entityType: 'SocialPost',
      entityLabel: `${count} post(s)`,
      details: { ids, approvedCount: count }
    });
    return res.status(200).json({ success: true, message: `${count} post(s) approved & scheduled`, count });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/social-posts/:id/publish — manual "Publish Now" */
export const publishSocialPostNow = async (req, res, next) => {
  try {
    const post = await SocialPost.findById(req.params.id);
    if (!post || !canUserAccessBranch(req.user, post.branch)) {
      return res.status(404).json({ success: false, message: 'Social post not found' });
    }
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const updated = await executeSocialPostPublish(post, req.user, baseUrl);
    const okMsg = updated.status === 'Published'
      ? `"${updated.title}" published`
      : `"${updated.title}" publish failed — check Publish Log`;
    return res.status(200).json({ success: updated.status === 'Published', message: okMsg, data: updated });
  } catch (err) {
    return next(err);
  }
};

/** DELETE /api/social-posts/:id */
export const deleteSocialPost = async (req, res, next) => {
  try {
    const post = await SocialPost.findById(req.params.id);
    if (!post || !canUserAccessBranch(req.user, post.branch)) {
      return res.status(404).json({ success: false, message: 'Social post not found' });
    }
    await SocialPost.deleteOne({ _id: post._id });
    emitSocialEvent('delete', post);
    return res.status(200).json({ success: true, message: 'Social post deleted' });
  } catch (err) {
    return next(err);
  }
};
