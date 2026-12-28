import mongoose from 'mongoose';
import TeamChannel from '../models/TeamChannel.js';
import TeamMessage from '../models/TeamMessage.js';
import User from '../models/User.js';
import Staff from '../models/Staff.js';
import {
  validateBranchSelection,
  canUserAccessBranch,
  canUserWriteBranch,
  splitBranchList
} from '../utils/branchHelper.js';
import { pageAccess, isSuperAdminUser } from '../middleware/rbac.js';

const ALL_BR_RX = /^all(\s+branches)?$/i;
const escapeRegex = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const userKey = (req) => String(req.user?.id || '').trim();

const DEFAULT_CHANNEL_SPEC = {
  name: 'general',
  slug: 'general',
  type: 'channel',
  topic: 'Company-wide updates and internal team communication',
  branch: 'All Branches',
  isDefault: true,
  memberIds: []
};

async function ensureDefaultChannel() {
  const count = await TeamChannel.estimatedDocumentCount();
  if (count === 0) {
    await TeamChannel.updateOne(
      { slug: DEFAULT_CHANNEL_SPEC.slug },
      { $setOnInsert: DEFAULT_CHANNEL_SPEC },
      { upsert: true }
    );
  }
}

function channelAccessible(user, ch) {
  if (!ch) return false;
  const uid = String(user?.id || '');
  if (ch.type === 'dm' || ch.type === 'private') {
    if (!uid) return false;
    return Array.isArray(ch.memberIds) && ch.memberIds.map(String).includes(uid);
  }
  return canUserAccessBranch(user, ch.branch || 'All Branches');
}

function readTimestampFor(ch, uid) {
  if (!ch?.readBy || !uid) return new Date(0);
  if (typeof ch.readBy.get === 'function') {
    return ch.readBy.get(uid) || new Date(0);
  }
  return ch.readBy[uid] ? new Date(ch.readBy[uid]) : new Date(0);
}

async function formatChannel(chDoc, uid, userById) {
  const ch = chDoc.toObject ? chDoc.toObject() : chDoc;
  const lastRead = readTimestampFor(chDoc, uid);
  const unreadCount = await TeamMessage.countDocuments({
    channelId: ch._id,
    isDeleted: false,
    senderId: { $ne: uid },
    createdAt: { $gt: lastRead }
  });

  let displayName = ch.name;
  let peer = null;
  if (ch.type === 'dm') {
    const members = Array.isArray(ch.memberIds) ? ch.memberIds.map(String) : [];
    const peerId = members.find((m) => m !== uid) || members[0] || '';
    const peerUser = userById.get(peerId) || null;
    if (peerUser) {
      displayName = peerUser.name || peerUser.username;
      peer = {
        id: String(peerUser._id),
        name: peerUser.name || peerUser.username,
        username: peerUser.username || '',
        role: peerUser.role || 'Staff',
        branch: peerUser.branch || 'All Branches'
      };
    } else {
      displayName = ch.name || 'Direct Message';
    }
  }

  return {
    id: String(ch._id),
    name: displayName,
    slug: ch.slug,
    type: ch.type,
    topic: ch.topic || '',
    branch: ch.branch || 'All Branches',
    memberIds: Array.isArray(ch.memberIds) ? ch.memberIds.map(String) : [],
    createdBy: ch.createdBy || { id: '', name: '' },
    lastMessageText: ch.lastMessageText || '',
    lastMessageBy: ch.lastMessageBy || '',
    lastMessageAt: ch.lastMessageAt || null,
    isDefault: Boolean(ch.isDefault),
    unreadCount,
    peer,
    updatedAt: ch.updatedAt
  };
}

function serializeMessage(mDoc) {
  const m = mDoc.toObject ? mDoc.toObject() : mDoc;
  return {
    id: String(m._id),
    channelId: String(m.channelId),
    senderId: m.senderId,
    senderName: m.senderName,
    senderRole: m.senderRole || '',
    senderBranch: m.senderBranch || '',
    text: m.isDeleted ? '' : (m.text || ''),
    mentions: Array.isArray(m.mentions) ? m.mentions : [],
    attachments: Array.isArray(m.attachments) ? m.attachments : [],
    reactions: Array.isArray(m.reactions) ? m.reactions : [],
    replyTo: m.replyTo || null,
    editedAt: m.editedAt || null,
    isDeleted: Boolean(m.isDeleted),
    createdAt: m.createdAt
  };
}

async function resolveVisibleUsers(req, preloadedUsers = null) {
  const uid = userKey(req);
  const users = preloadedUsers || await User.find({ active: { $ne: false } })
    .select('_id username name email role branch staffRef')
    .sort({ name: 1, username: 1 })
    .lean();
  const visible = [];
  const coveredStaffIds = new Set();
  const coveredEmails = new Set();

  for (const u of users) {
    if (u.staffRef) coveredStaffIds.add(String(u.staffRef));
    const uEmail = String(u.email || '').trim().toLowerCase();
    const uUname = String(u.username || '').trim().toLowerCase();
    if (uEmail) coveredEmails.add(uEmail);
    if (uUname) coveredEmails.add(uUname);

    const br = u.branch || 'All Branches';
    if (!canUserAccessBranch(req.user, br) && String(u._id) !== uid) continue;
    visible.push({
      id: String(u._id),
      userId: String(u._id),
      staffId: u.staffRef ? String(u.staffRef) : '',
      hasLogin: true,
      name: u.name || u.username || 'Teammate',
      username: u.username || '',
      email: u.email || '',
      role: u.role || 'Staff',
      branch: u.branch || 'All Branches',
      isSelf: String(u._id) === uid
    });
  }

  // Include active Staff employees who do not yet have a CRM User login
  const activeStaff = await Staff.find({ status: { $nin: ['Inactive', 'Terminated'] } })
    .select('_id staffCode name email role branch createLogin')
    .sort({ name: 1 })
    .lean();

  for (const s of activeStaff) {
    const sid = String(s._id);
    const sEmail = String(s.email || '').trim().toLowerCase();
    if (coveredStaffIds.has(sid)) continue;
    if (sEmail && coveredEmails.has(sEmail)) continue;
    const br = s.branch || 'All Branches';
    if (!canUserAccessBranch(req.user, br)) continue;
    visible.push({
      id: `staff:${sid}`,
      userId: '',
      staffId: sid,
      hasLogin: false,
      name: s.name || s.staffCode || 'Employee',
      staffCode: s.staffCode || '',
      username: s.email || s.staffCode || '',
      email: s.email || '',
      role: s.role || 'Staff',
      branch: s.branch || 'All Branches',
      isSelf: false
    });
  }

  visible.sort((a, b) => {
    if (Boolean(a.hasLogin) !== Boolean(b.hasLogin)) return a.hasLogin ? -1 : 1;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
  return visible;
}

export const listMembers = async (req, res) => {
  try {
    const members = await resolveVisibleUsers(req);
    return res.status(200).json({ success: true, data: members });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getBootstrap = async (req, res) => {
  try {
    await ensureDefaultChannel();
    const uid = userKey(req);
    const filterBranch = String(req.query?.branch || '').trim();
    const allUsers = await User.find({ active: { $ne: false } })
      .select('_id username name email role branch staffRef')
      .lean();
    const userById = new Map(allUsers.map((u) => [String(u._id), u]));

    const rawChannels = await TeamChannel.find({})
      .sort({ isDefault: -1, lastMessageAt: -1, updatedAt: -1 });

    const channels = [];
    for (const ch of rawChannels) {
      if (!channelAccessible(req.user, ch)) continue;
      if (filterBranch && !ALL_BR_RX.test(filterBranch) && ch.type === 'channel') {
        const tokens = splitBranchList(ch.branch || 'All Branches');
        const matchesFilter = tokens.some((t) => ALL_BR_RX.test(t) || t.toLowerCase() === filterBranch.toLowerCase());
        if (!matchesFilter) continue;
      }
      channels.push(await formatChannel(ch, uid, userById));
    }

    const members = await resolveVisibleUsers(req, allUsers);

    const unreadTotal = channels.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

    return res.status(200).json({
      success: true,
      data: {
        me: {
          id: uid,
          name: req.user?.name || req.user?.username || 'User',
          role: req.user?.role || 'Staff',
          branch: req.user?.branch || 'All Branches'
        },
        channels,
        members,
        unreadTotal
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const createChannel = async (req, res) => {
  try {
    const uid = userKey(req);
    const rawName = String(req.body?.name || '').trim().replace(/^#+/, '');
    if (rawName.length < 2 || rawName.length > 60) {
      return res.status(400).json({ success: false, message: 'Channel name must be between 2 and 60 characters.' });
    }
    const type = req.body?.type === 'private' ? 'private' : 'channel';
    const topic = String(req.body?.topic || '').trim().slice(0, 240);
    const slugBase = rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || `ch-${Date.now()}`;
    const slug = `${type === 'private' ? 'prv-' : ''}${slugBase}`;

    const existing = await TeamChannel.findOne({ slug });
    if (existing) {
      return res.status(409).json({ success: false, message: `Channel '#${rawName}' already exists.` });
    }

    const brRes = await validateBranchSelection(req.body?.branch, {
      allowAll: true,
      defaultToPrimary: false,
      fallbackAll: true
    });
    if (!brRes.ok) {
      return res.status(400).json({ success: false, message: brRes.message });
    }
    const branchVal = brRes.branch || 'All Branches';
    if (!canUserWriteBranch(req.user, branchVal)) {
      return res.status(403).json({
        success: false,
        message: `Access restricted: Your branch policy does not permit creating channels in '${branchVal}'.`
      });
    }

    const inputMembers = Array.isArray(req.body?.memberIds) ? req.body.memberIds.map(String).filter(Boolean) : [];
    const memberIds = Array.from(new Set([uid, ...inputMembers].filter(Boolean)));

    const doc = new TeamChannel({
      name: rawName,
      slug,
      type,
      topic,
      branch: branchVal,
      memberIds,
      createdBy: { id: uid, name: req.user?.name || req.user?.username || 'User' },
      readBy: { [uid]: new Date() }
    });
    await doc.save();

    const allUsers = await User.find({ active: { $ne: false } }).select('_id username name email role branch').lean();
    const userById = new Map(allUsers.map((u) => [String(u._id), u]));
    return res.status(201).json({ success: true, data: await formatChannel(doc, uid, userById) });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const openDirectMessage = async (req, res) => {
  try {
    const uid = userKey(req);
    const targetId = String(req.body?.targetUserId || '').trim();
    if (!targetId || !mongoose.Types.ObjectId.isValid(targetId)) {
      return res.status(400).json({ success: false, message: 'Valid targetUserId is required.' });
    }
    const target = await User.findById(targetId).select('_id username name email role branch active').lean();
    if (!target || target.active === false) {
      return res.status(404).json({ success: false, message: 'Teammate account not found or inactive.' });
    }
    if (!canUserAccessBranch(req.user, target.branch || 'All Branches') && String(target._id) !== uid) {
      return res.status(403).json({
        success: false,
        message: 'Access restricted: Cannot start a direct message outside your branch scope.'
      });
    }

    const pair = Array.from(new Set([uid, String(target._id)])).sort();
    const slug = `dm:${pair.join(':')}`;
    const doc = await TeamChannel.findOneAndUpdate(
      { slug },
      {
        $setOnInsert: {
          name: target.name || target.username || 'Direct Message',
          slug,
          type: 'dm',
          branch: 'All Branches',
          memberIds: pair,
          createdBy: { id: uid, name: req.user?.name || req.user?.username || 'User' },
          readBy: { [uid]: new Date() }
        }
      },
      { upsert: true, new: true }
    );

    const allUsers = await User.find({ _id: { $in: pair.filter((x) => mongoose.Types.ObjectId.isValid(x)) } })
      .select('_id username name email role branch')
      .lean();
    const userById = new Map(allUsers.map((u) => [String(u._id), u]));
    return res.status(200).json({ success: true, data: await formatChannel(doc, uid, userById) });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const updateChannel = async (req, res) => {
  try {
    const uid = userKey(req);
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid channel ID.' });
    }
    const ch = await TeamChannel.findById(id);
    if (!ch || ch.type === 'dm') {
      return res.status(404).json({ success: false, message: 'Channel not found.' });
    }
    if (!channelAccessible(req.user, ch)) {
      return res.status(403).json({ success: false, message: 'Access restricted to this channel.' });
    }

    if (typeof req.body?.topic === 'string') {
      ch.topic = req.body.topic.trim().slice(0, 240);
    }
    if (typeof req.body?.name === 'string' && !ch.isDefault) {
      const nextName = req.body.name.trim().replace(/^#+/, '');
      if (nextName.length >= 2 && nextName.length <= 60) {
        ch.name = nextName;
      }
    }
    if (Array.isArray(req.body?.memberIds)) {
      const nextMembers = Array.from(new Set([uid, ...(ch.createdBy?.id ? [String(ch.createdBy.id)] : []), ...req.body.memberIds.map(String)].filter(Boolean)));
      ch.memberIds = nextMembers;
    }
    if (req.body?.branch !== undefined && !ch.isDefault) {
      const brRes = await validateBranchSelection(req.body.branch, { allowAll: true, defaultToPrimary: false, fallbackAll: true });
      if (!brRes.ok) return res.status(400).json({ success: false, message: brRes.message });
      if (!canUserWriteBranch(req.user, brRes.branch || 'All Branches')) {
        return res.status(403).json({ success: false, message: 'Access restricted for selected branch.' });
      }
      ch.branch = brRes.branch || 'All Branches';
    }

    await ch.save();
    const allUsers = await User.find({ active: { $ne: false } }).select('_id username name email role branch').lean();
    const userById = new Map(allUsers.map((u) => [String(u._id), u]));
    return res.status(200).json({ success: true, data: await formatChannel(ch, uid, userById) });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteChannel = async (req, res) => {
  try {
    const uid = userKey(req);
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid channel ID.' });
    }
    const ch = await TeamChannel.findById(id);
    if (!ch) return res.status(404).json({ success: false, message: 'Channel not found.' });
    if (ch.isDefault) {
      return res.status(400).json({ success: false, message: 'Default #general channel cannot be deleted.' });
    }
    const isCreator = ch.createdBy?.id && String(ch.createdBy.id) === uid;
    const canDel = isSuperAdminUser(req.user) || isCreator || pageAccess(req.user, '/team-chat', 'delete');
    if (!canDel || !channelAccessible(req.user, ch)) {
      return res.status(403).json({ success: false, message: 'Permission denied to delete this channel.' });
    }
    await TeamMessage.deleteMany({ channelId: ch._id });
    await ch.deleteOne();
    return res.status(200).json({ success: true, message: 'Channel deleted.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const listMessages = async (req, res) => {
  try {
    const uid = userKey(req);
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid channel ID.' });
    }
    const ch = await TeamChannel.findById(id);
    if (!ch) return res.status(404).json({ success: false, message: 'Conversation not found.' });
    if (!channelAccessible(req.user, ch)) {
      return res.status(403).json({ success: false, message: 'Access restricted to this conversation.' });
    }

    const filter = { channelId: ch._id, isDeleted: false };
    const q = String(req.query?.q || '').trim();
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ text: rx }, { senderName: rx }];
    }
    const limit = Math.min(200, Math.max(10, parseInt(req.query?.limit, 10) || 100));

    const docs = await TeamMessage.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit);
    const messages = docs.reverse().map(serializeMessage);

    if (req.query?.markRead !== '0' && uid) {
      if (!ch.readBy) ch.readBy = new Map();
      ch.readBy.set(uid, new Date());
      await ch.save();
    }

    return res.status(200).json({ success: true, data: messages });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const sendMessage = async (req, res) => {
  try {
    const uid = userKey(req);
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid channel ID.' });
    }
    const ch = await TeamChannel.findById(id);
    if (!ch) return res.status(404).json({ success: false, message: 'Conversation not found.' });
    if (!channelAccessible(req.user, ch)) {
      return res.status(403).json({ success: false, message: 'Access restricted to this conversation.' });
    }

    const text = String(req.body?.text || '').trim().slice(0, 4000);
    const rawAttachments = Array.isArray(req.body?.attachments) ? req.body.attachments : [];
    const attachments = rawAttachments
      .filter((a) => a && typeof a.url === 'string' && a.url.trim())
      .slice(0, 5)
      .map((a) => ({
        name: String(a.name || 'Attachment').trim().slice(0, 140),
        url: String(a.url).trim(),
        contentType: String(a.contentType || ''),
        size: Number(a.size) || 0
      }));

    if (!text && !attachments.length) {
      return res.status(400).json({ success: false, message: 'Message text or attachment is required.' });
    }

    let replyTo = null;
    if (req.body?.replyToId && mongoose.Types.ObjectId.isValid(String(req.body.replyToId))) {
      const targetMsg = await TeamMessage.findOne({ _id: req.body.replyToId, channelId: ch._id, isDeleted: false }).lean();
      if (targetMsg) {
        replyTo = {
          id: String(targetMsg._id),
          senderName: targetMsg.senderName,
          text: String(targetMsg.text || (targetMsg.attachments?.length ? 'Attachment' : '')).slice(0, 140)
        };
      }
    }

    const mentions = [];
    if (text.includes('@')) {
      const [activeUsers, activeStaff] = await Promise.all([
        User.find({ active: { $ne: false } }).select('_id name username').lean(),
        Staff.find({ status: { $nin: ['Inactive', 'Terminated'] } }).select('_id name staffCode').lean()
      ]);
      const lower = text.toLowerCase();
      const matchedNames = new Set();
      for (const u of activeUsers) {
        const candidates = [u.name, u.username].filter(Boolean);
        if (candidates.some((c) => lower.includes(`@${String(c).toLowerCase()}`))) {
          const disp = u.name || u.username;
          mentions.push({ id: String(u._id), name: disp });
          matchedNames.add(disp.toLowerCase());
        }
      }
      for (const s of activeStaff) {
        if (!s.name || matchedNames.has(s.name.toLowerCase())) continue;
        if (lower.includes(`@${String(s.name).toLowerCase()}`)) {
          mentions.push({ id: `staff:${s._id}`, name: s.name });
          matchedNames.add(s.name.toLowerCase());
        }
      }
    }

    const senderName = req.user?.name || req.user?.username || 'User';
    const msg = await TeamMessage.create({
      channelId: ch._id,
      senderId: uid,
      senderName,
      senderRole: req.user?.role || '',
      senderBranch: req.user?.branch || '',
      text,
      mentions,
      attachments,
      replyTo
    });

    const preview = text || (attachments.length ? `📎 ${attachments[0].name}` : '');
    ch.lastMessageText = preview.slice(0, 160);
    ch.lastMessageBy = senderName;
    ch.lastMessageAt = msg.createdAt;
    if (!ch.readBy) ch.readBy = new Map();
    if (uid) ch.readBy.set(uid, msg.createdAt);
    await ch.save();

    return res.status(201).json({ success: true, data: serializeMessage(msg) });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const editMessage = async (req, res) => {
  try {
    const uid = userKey(req);
    const { msgId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(msgId)) {
      return res.status(400).json({ success: false, message: 'Invalid message ID.' });
    }
    const msg = await TeamMessage.findById(msgId);
    if (!msg || msg.isDeleted) return res.status(404).json({ success: false, message: 'Message not found.' });
    const ch = await TeamChannel.findById(msg.channelId);
    if (!ch || !channelAccessible(req.user, ch)) {
      return res.status(403).json({ success: false, message: 'Access restricted.' });
    }
    if (msg.senderId !== uid && !isSuperAdminUser(req.user)) {
      return res.status(403).json({ success: false, message: 'You can only edit your own messages.' });
    }
    const nextText = String(req.body?.text || '').trim().slice(0, 4000);
    if (!nextText) {
      return res.status(400).json({ success: false, message: 'Message text cannot be empty.' });
    }
    msg.text = nextText;
    msg.editedAt = new Date();
    await msg.save();
    return res.status(200).json({ success: true, data: serializeMessage(msg) });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteMessage = async (req, res) => {
  try {
    const uid = userKey(req);
    const { msgId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(msgId)) {
      return res.status(400).json({ success: false, message: 'Invalid message ID.' });
    }
    const msg = await TeamMessage.findById(msgId);
    if (!msg || msg.isDeleted) return res.status(404).json({ success: false, message: 'Message not found.' });
    const ch = await TeamChannel.findById(msg.channelId);
    if (!ch || !channelAccessible(req.user, ch)) {
      return res.status(403).json({ success: false, message: 'Access restricted.' });
    }
    const canDel = msg.senderId === uid || isSuperAdminUser(req.user) || pageAccess(req.user, '/team-chat', 'delete');
    if (!canDel) {
      return res.status(403).json({ success: false, message: 'You can only delete your own messages.' });
    }
    msg.isDeleted = true;
    msg.text = '';
    msg.attachments = [];
    await msg.save();

    const latest = await TeamMessage.findOne({ channelId: ch._id, isDeleted: false }).sort({ createdAt: -1 }).lean();
    ch.lastMessageText = latest ? (latest.text || (latest.attachments?.length ? `📎 ${latest.attachments[0].name}` : '')).slice(0, 160) : '';
    ch.lastMessageBy = latest ? latest.senderName : '';
    ch.lastMessageAt = latest ? latest.createdAt : null;
    await ch.save();

    return res.status(200).json({ success: true, message: 'Message deleted.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const toggleReaction = async (req, res) => {
  try {
    const uid = userKey(req);
    const { msgId } = req.params;
    const emoji = String(req.body?.emoji || '').trim().slice(0, 8);
    if (!mongoose.Types.ObjectId.isValid(msgId) || !emoji) {
      return res.status(400).json({ success: false, message: 'Valid message ID and emoji are required.' });
    }
    const msg = await TeamMessage.findById(msgId);
    if (!msg || msg.isDeleted) return res.status(404).json({ success: false, message: 'Message not found.' });
    const ch = await TeamChannel.findById(msg.channelId);
    if (!ch || !channelAccessible(req.user, ch)) {
      return res.status(403).json({ success: false, message: 'Access restricted.' });
    }

    const reactions = Array.isArray(msg.reactions) ? msg.reactions.map((r) => ({ emoji: r.emoji, userIds: [...(r.userIds || [])] })) : [];
    const idx = reactions.findIndex((r) => r.emoji === emoji);
    if (idx >= 0) {
      const has = reactions[idx].userIds.includes(uid);
      if (has) {
        reactions[idx].userIds = reactions[idx].userIds.filter((id) => id !== uid);
        if (!reactions[idx].userIds.length) reactions.splice(idx, 1);
      } else {
        reactions[idx].userIds.push(uid);
      }
    } else {
      reactions.push({ emoji, userIds: [uid] });
    }
    msg.reactions = reactions;
    await msg.save();
    return res.status(200).json({ success: true, data: serializeMessage(msg) });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const markChannelRead = async (req, res) => {
  try {
    const uid = userKey(req);
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid channel ID.' });
    }
    const ch = await TeamChannel.findById(id);
    if (!ch) return res.status(404).json({ success: false, message: 'Conversation not found.' });
    if (!channelAccessible(req.user, ch)) {
      return res.status(403).json({ success: false, message: 'Access restricted.' });
    }
    if (uid) {
      if (!ch.readBy) ch.readBy = new Map();
      ch.readBy.set(uid, new Date());
      await ch.save();
    }
    return res.status(200).json({ success: true, unreadCount: 0 });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
