import mongoose from 'mongoose';
import TaskItem from '../models/TaskItem.js';
import SocialPost from '../models/SocialPost.js';
import ClientSocialConfig from '../models/ClientSocialConfig.js';
import { Notice } from '../models/Workspace.js';
import { emitLiveChange } from './liveEvents.js';
import { recordAudit, todayInTz, nowTimeInTz } from './auditLogger.js';
import { dispatchPlatformPublish } from './socialPublishers.js';

/**
 * Checks open non-deleted tasks whose dueAt has passed and haven't yet triggered an overdue alert.
 * Keeps real workflow status intact (`OVERDUE` is calculated, never stored).
 */
export async function runOverdueTaskSweep() {
  if (mongoose.connection.readyState !== 1) return { checked: 0, alerted: 0 };
  const now = new Date();
  const candidates = await TaskItem.find({
    deletedAt: null,
    status: { $nin: ['COMPLETED', 'CANCELLED'] },
    dueAt: { $ne: null, $lt: now },
    overdueNotifiedAt: null
  }).limit(100);

  let alerted = 0;
  for (const task of candidates) {
    try {
      const updated = await TaskItem.findOneAndUpdate(
        { _id: task._id, overdueNotifiedAt: null },
        { $set: { overdueNotifiedAt: now } },
        { new: true }
      );
      if (!updated) continue;

      const noticeId = `ntc_overdue_${updated.taskCode}_${Date.now()}`;
      await Notice.create({
        id: noticeId,
        text: `Task ${updated.taskCode} ("${updated.title}") is overdue${updated.assignedToName ? ` · Assigned: ${updated.assignedToName}` : ''}`,
        at: todayInTz(now),
        time: nowTimeInTz(now),
        read: false,
        route: `/tasks?code=${encodeURIComponent(updated.taskCode)}`,
        kind: 'task'
      }).catch(() => {});

      emitLiveChange({
        scope: 'tasks',
        resource: 'tasks',
        action: 'update',
        id: String(updated._id),
        branch: updated.branch || '',
        path: `/api/tasks/${updated._id}/overdue`
      });
      await recordAudit(null, {
        action: 'TASK_OVERDUE_ALERT',
        entityType: 'TaskItem',
        entityId: String(updated._id),
        entityLabel: updated.taskCode,
        branch: updated.branch,
        details: { title: updated.title, assignedTo: updated.assignedToName, dueAt: updated.dueAt }
      });
      alerted += 1;
    } catch {}
  }
  return { checked: candidates.length, alerted };
}

/**
 * Publishes a claimed SocialPost across configured platforms (using per-client API credentials + Simulator fallback).
 */
export async function executeSocialPostPublish(post, actor = null, baseUrl = '') {
  const now = new Date();
  const platforms = Array.isArray(post.platforms) && post.platforms.length ? post.platforms : ['Instagram'];
  const configs = await ClientSocialConfig.find({ clientId: String(post.clientId || '') }).lean();
  const configMap = Object.fromEntries(configs.map((c) => [c.platform, c]));

  const logs = [];
  let successCount = 0;

  for (const platform of platforms) {
    const out = await dispatchPlatformPublish({
      targetPlatform: platform,
      post,
      configMap,
      baseUrl: baseUrl || process.env.PUBLIC_APP_URL || ''
    });
    if (out.status === 'Success') successCount += 1;
    logs.push({
      platform,
      status: out.status,
      postUrl: out.postUrl || '',
      message: `${out.message} (${todayInTz(now)} ${nowTimeInTz(now)})`,
      at: now
    });
  }

  post.publishLog = [...(post.publishLog || []), ...logs];
  if (successCount > 0) {
    post.status = 'Published';
    post.publishedAt = now;
  } else {
    post.status = 'Failed';
  }
  await post.save();

  await Notice.create({
    id: `ntc_soc_${post._id}_${Date.now()}`,
    text: successCount > 0
      ? `Social post "${post.title}" for ${post.clientName} published to ${platforms.join(', ')}`
      : `Social post "${post.title}" for ${post.clientName} failed to publish`,
    at: todayInTz(now),
    time: nowTimeInTz(now),
    read: false,
    route: `/social-calendar?client=${encodeURIComponent(post.clientId)}`,
    kind: 'system'
  }).catch(() => {});

  emitLiveChange({
    scope: 'social',
    resource: 'social',
    action: 'update',
    id: String(post._id),
    branch: post.branch || '',
    path: `/api/social-posts/${post._id}/publish`
  });

  await recordAudit(null, {
    action: successCount > 0 ? 'SOCIAL_PUBLISH' : 'SOCIAL_PUBLISH_FAILED',
    entityType: 'SocialPost',
    entityId: String(post._id),
    entityLabel: post.title,
    branch: post.branch,
    actor,
    details: { clientName: post.clientName, platforms, successCount, trigger: actor ? 'manual' : 'scheduler' }
  });

  return post;
}

/**
 * Atomic 60-second Social Media Auto-Publisher sweep.
 * Claims each due `Scheduled` or `Approved` post via `findOneAndUpdate` -> `Publishing` before publishing.
 */
export async function runSocialPublishSweep() {
  if (mongoose.connection.readyState !== 1) return { published: 0 };
  const now = new Date();
  let published = 0;

  for (let i = 0; i < 25; i += 1) {
    const claimed = await SocialPost.findOneAndUpdate(
      {
        status: { $in: ['Scheduled', 'Approved'] },
        scheduledAt: { $lte: now }
      },
      { $set: { status: 'Publishing', publishingClaimAt: now } },
      { sort: { scheduledAt: 1 }, new: true }
    );
    if (!claimed) break;
    try {
      await executeSocialPostPublish(claimed, null);
      published += 1;
    } catch (err) {
      claimed.status = 'Failed';
      claimed.publishLog.push({
        platform: (claimed.platforms || [])[0] || 'System',
        status: 'Failed',
        postUrl: '',
        message: err?.message || 'Publish failed',
        at: new Date()
      });
      await claimed.save().catch(() => {});
    }
  }
  return { published };
}

let __schedulersStarted = false;

export function startBackgroundSchedulers() {
  if (__schedulersStarted || process.env.NODE_ENV === 'test') return;
  __schedulersStarted = true;
  const timer = setInterval(() => {
    runOverdueTaskSweep().catch(() => {});
    runSocialPublishSweep().catch(() => {});
  }, 60 * 1000);
  if (typeof timer.unref === 'function') timer.unref();
}
