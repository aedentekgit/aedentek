import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import express from 'express';
import jwt from 'jsonwebtoken';
import { connectDB } from '../src/config/db.js';
import { authenticateUser, JWT_SECRET } from '../src/middleware/rbac.js';
import teamChatRoutes from '../src/routes/teamChatRoutes.js';
import Branch from '../src/models/Branch.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import TeamChannel from '../src/models/TeamChannel.js';
import TeamMessage from '../src/models/TeamMessage.js';
import { buildAccessFromPages, normalizeAccess } from '../src/config/pages.js';

const app = express();
app.use(express.json());
app.use('/api', authenticateUser);
app.use('/api/team-chat', teamChatRoutes);

let server;
let baseUrl;
const cleanup = { branchIds: [], roleIds: [], userIds: [], channelIds: [] };

async function req(method, urlPath, body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

try {
  await connectDB();
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://localhost:${server.address().port}`;
      resolve();
    });
  });

  const stamp = Date.now();
  const brA = await Branch.create({ name: `TC_BranchA_${stamp}`, status: 'Active', city: 'Chennai' });
  const brB = await Branch.create({ name: `TC_BranchB_${stamp}`, status: 'Active', city: 'Pune' });
  cleanup.branchIds.push(brA._id, brB._id);

  const staffRole = await Role.findOne({ slug: 'staff' }).lean();
  const noChatAccess = normalizeAccess(
    buildAccessFromPages(['/today', '/profile'], { edit: false, del: false, isSuperAdmin: false }),
    { isSuperAdmin: false }
  );
  noChatAccess['/team-chat'] = { view: false, edit: false, delete: false };
  const blockedRole = await Role.create({
    name: `TC_NoChatRole_${stamp}`,
    slug: `tc-nochat-${stamp}`,
    key: `tc_nochat_${stamp}`,
    baseRole: 'Staff',
    isSystem: false,
    isActive: true,
    status: 'Active',
    accessScope: 'global',
    branches: ['All Branches'],
    access: noChatAccess,
    allowedPages: ['/today', '/profile']
  });
  cleanup.roleIds.push(blockedRole._id);

  const adm = await User.findOne({ role: 'Admin', active: { $ne: false } }).lean();
  assert.ok(adm, 'Seeded Admin user required');

  const uA = await User.create({
    username: `tc_ua_${stamp}`,
    name: `TC Alpha ${stamp}`,
    email: `tc_ua_${stamp}@test.local`,
    password: 'password123',
    role: staffRole ? staffRole.name : 'Staff',
    accessLevel: staffRole ? staffRole.name : 'Staff',
    branch: brA.name,
    active: true
  });
  const uA2 = await User.create({
    username: `tc_ua2_${stamp}`,
    name: `TC Beta ${stamp}`,
    email: `tc_ua2_${stamp}@test.local`,
    password: 'password123',
    role: staffRole ? staffRole.name : 'Staff',
    accessLevel: staffRole ? staffRole.name : 'Staff',
    branch: brA.name,
    active: true
  });
  const uB = await User.create({
    username: `tc_ub_${stamp}`,
    name: `TC Gamma ${stamp}`,
    email: `tc_ub_${stamp}@test.local`,
    password: 'password123',
    role: staffRole ? staffRole.name : 'Staff',
    accessLevel: staffRole ? staffRole.name : 'Staff',
    branch: brB.name,
    active: true
  });
  const uBlocked = await User.create({
    username: `tc_no_${stamp}`,
    name: `TC Blocked ${stamp}`,
    email: `tc_no_${stamp}@test.local`,
    password: 'password123',
    role: blockedRole.name,
    accessLevel: blockedRole.name,
    branch: brA.name,
    active: true
  });
  cleanup.userIds.push(uA._id, uA2._id, uB._id, uBlocked._id);

  const sign = (u) => jwt.sign({ id: String(u._id), role: u.role, ak: u.authKey }, JWT_SECRET, { expiresIn: '1h' });
  const tokAdm = sign(adm);
  const tokA = sign(uA);
  const tokA2 = sign(uA2);
  const tokB = sign(uB);
  const tokBlocked = sign(uBlocked);

  // 1. Bootstrap & #general auto-init + directory security
  const boot = await req('GET', '/api/team-chat/bootstrap', null, tokA);
  assert.equal(boot.status, 200);
  const gen = boot.data.data.channels.find((c) => c.slug === 'general');
  assert.ok(gen, '#general default channel missing');
  assert.equal(boot.data.data.members.some((m) => 'password' in m || 'authKey' in m), false, 'Never leak password/authKey');
  console.log('✓ [PASS] 1. Team Chat bootstrap ensures #general and sanitizes teammate directory');

  // 2. Public & Private Channels CRUD + Default Delete Protection
  const dupBad = await req('POST', '/api/team-chat/channels', { name: 'general' }, tokAdm);
  assert.equal(dupBad.status, 409, 'Duplicate channel name should reject with 409');

  const delDef = await req('DELETE', `/api/team-chat/channels/${gen.id}`, null, tokAdm);
  assert.equal(delDef.status, 400, 'Default #general cannot be deleted');

  const pubChRes = await req('POST', '/api/team-chat/channels', {
    name: `tc-ops-${stamp}`,
    type: 'channel',
    branch: brA.name,
    topic: 'Branch A ops'
  }, tokA);
  assert.equal(pubChRes.status, 201);
  const pubCh = pubChRes.data.data;
  cleanup.channelIds.push(pubCh.id);

  const patchRes = await req('PATCH', `/api/team-chat/channels/${pubCh.id}`, { topic: 'Updated Ops Topic' }, tokA);
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.data.data.topic, 'Updated Ops Topic');
  console.log('✓ [PASS] 2. Channel create, duplicate guard (409), topic update & default protect passed');

  // 3. Deterministic 1-on-1 Direct Messages & Private Room Isolation
  const dm1 = await req('POST', '/api/team-chat/dm', { targetUserId: String(uA2._id) }, tokA);
  assert.equal(dm1.status, 200);
  cleanup.channelIds.push(dm1.data.data.id);

  const dm2 = await req('POST', '/api/team-chat/dm', { targetUserId: String(uA._id) }, tokA2);
  assert.equal(dm2.status, 200);
  assert.equal(dm1.data.data.id, dm2.data.data.id, 'Both users opening DM must converge on same channel ID');

  // Unrelated user (even Super Admin!) cannot spy on private DM between uA and uA2
  const spyDm = await req('GET', `/api/team-chat/channels/${dm1.data.data.id}/messages`, null, tokAdm);
  assert.equal(spyDm.status, 403, 'Non-member cannot inspect private 1-on-1 DM');
  console.log('✓ [PASS] 3. Deterministic DM room creation & participant privacy (403) verified');

  // 4. Messages, @mentions, Replies, Unread Count, Reactions, Edit, Search, Delete
  const msg1Res = await req('POST', `/api/team-chat/channels/${dm1.data.data.id}/messages`, {
    text: `Hey @${uA2.name} check the Bandra invoice batch`
  }, tokA);
  assert.equal(msg1Res.status, 201);
  assert.equal(msg1Res.data.data.mentions.some((m) => m.id === String(uA2._id)), true);

  // User A2 checks unread count -> sees 1 unread
  const bootA2 = await req('GET', '/api/team-chat/bootstrap', null, tokA2);
  const dmRowA2 = bootA2.data.data.channels.find((c) => c.id === dm1.data.data.id);
  assert.equal(dmRowA2.unreadCount, 1);

  // User A2 reads messages -> unread clears to 0
  const listA2 = await req('GET', `/api/team-chat/channels/${dm1.data.data.id}/messages`, null, tokA2);
  assert.equal(listA2.status, 200);
  assert.equal(listA2.data.data.length, 1);
  const bootA2After = await req('GET', '/api/team-chat/bootstrap', null, tokA2);
  assert.equal(bootA2After.data.data.channels.find((c) => c.id === dm1.data.data.id).unreadCount, 0);

  // Reaction + Reply + Edit own message + Search
  const reactRes = await req('POST', `/api/team-chat/messages/${msg1Res.data.data.id}/react`, { emoji: '👍' }, tokA2);
  assert.equal(reactRes.status, 200);
  assert.deepEqual(reactRes.data.data.reactions, [{ emoji: '👍', userIds: [String(uA2._id)] }]);

  const editOtherForbidden = await req('PATCH', `/api/team-chat/messages/${msg1Res.data.data.id}`, { text: 'hijack' }, tokA2);
  assert.equal(editOtherForbidden.status, 403, 'Cannot edit another user message');

  const editOwn = await req('PATCH', `/api/team-chat/messages/${msg1Res.data.data.id}`, { text: `Hey @${uA2.name} urgent batch` }, tokA);
  assert.equal(editOwn.status, 200);
  assert.ok(editOwn.data.data.editedAt);

  const replyRes = await req('POST', `/api/team-chat/channels/${dm1.data.data.id}/messages`, {
    text: 'On it right now!',
    replyToId: msg1Res.data.data.id
  }, tokA2);
  assert.equal(replyRes.status, 201);
  assert.equal(replyRes.data.data.replyTo.id, msg1Res.data.data.id);

  const searchRes = await req('GET', `/api/team-chat/channels/${dm1.data.data.id}/messages?q=urgent`, null, tokA2);
  assert.equal(searchRes.data.data.length, 1);

  const delOwn = await req('DELETE', `/api/team-chat/messages/${replyRes.data.data.id}`, null, tokA2);
  assert.equal(delOwn.status, 200);
  console.log('✓ [PASS] 4. @mentions, unread counters, reactions, replies, search, edit & delete verified');

  // 5. Branch RBAC & Page-Level RBAC Enforcement
  const crossBrRead = await req('GET', `/api/team-chat/channels/${pubCh.id}/messages`, null, tokB);
  assert.equal(crossBrRead.status, 403, 'Branch B user cannot read Branch A channel');

  const crossBrDm = await req('POST', '/api/team-chat/dm', { targetUserId: String(uB._id) }, tokA);
  assert.equal(crossBrDm.status, 403, 'Branch A user cannot start DM with Branch B user');

  const noChatBoot = await req('GET', '/api/team-chat/bootstrap', null, tokBlocked);
  assert.equal(noChatBoot.status, 403, 'Role without /team-chat view permission is blocked (403)');
  console.log('✓ [PASS] 5. Branch scoping & /team-chat role RBAC enforcement passed (5/5)');

  console.log('\nALL BACKEND TEAM CHAT TESTS PASSED (5/5)');
} finally {
  for (const cid of cleanup.channelIds) {
    await TeamMessage.deleteMany({ channelId: cid }).catch(() => {});
    await TeamChannel.findByIdAndDelete(cid).catch(() => {});
  }
  await User.deleteMany({ _id: { $in: cleanup.userIds } }).catch(() => {});
  await Role.deleteMany({ _id: { $in: cleanup.roleIds } }).catch(() => {});
  await Branch.deleteMany({ _id: { $in: cleanup.branchIds } }).catch(() => {});
  if (server) await new Promise((r) => server.close(r));
  await mongoose.disconnect().catch(() => {});
}
