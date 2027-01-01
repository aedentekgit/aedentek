import mongoose from 'mongoose';
import Client from '../models/Client.js';
import ClientSocialConfig, {
  SOCIAL_API_DEFS,
  SOCIAL_API_PLATFORMS,
  decryptConfigCredentials,
  getMissingRequiredKeys,
  mergeAndEncryptCredentials
} from '../models/ClientSocialConfig.js';
import { hasFullAccessGrant, isSuperAdminUser, normalizeRole, ROLES } from '../middleware/rbac.js';
import { canUserAccessBranch, canUserWriteBranch } from '../utils/branchHelper.js';
import { emitLiveChange } from '../utils/liveEvents.js';
import { recordAudit } from '../utils/auditLogger.js';
import { buildPlatformSummary, testPlatformConnection } from '../utils/socialPublishers.js';

const SECRET_VIEWER_ROLES = new Set([ROLES.ADMIN, ROLES.MANAGER, 'Branch Admin']);

function canRevealSocialSecrets(user) {
  if (!user) return false;
  if (isSuperAdminUser(user) || hasFullAccessGrant(user)) return true;
  const norm = normalizeRole(user.role);
  return SECRET_VIEWER_ROLES.has(user.role) || SECRET_VIEWER_ROLES.has(norm);
}

async function resolveClientRecord(clientIdOrRef) {
  const clean = String(clientIdOrRef || '').trim();
  if (!clean) return null;
  const query = mongoose.Types.ObjectId.isValid(clean)
    ? { $or: [{ _id: clean }, { clientId: clean }] }
    : { clientId: clean };
  return Client.findOne(query).select('_id clientId company name branch branchId').lean();
}

function resolvePlatformKey(rawPlatform) {
  const k = String(rawPlatform || '').trim().toLowerCase().replace(/-settings$/, '');
  return SOCIAL_API_PLATFORMS.includes(k) ? k : null;
}

/** GET /api/clients/:id/social-apis */
export const getClientSocialApis = async (req, res, next) => {
  try {
    const client = await resolveClientRecord(req.params.id);
    if (!client || !canUserAccessBranch(req.user, client.branch)) {
      return res.status(404).json({ success: false, message: 'Client not found' });
    }
    const clientKey = String(client.clientId || client._id);
    const docs = await ClientSocialConfig.find({
      $or: [{ clientId: clientKey }, { clientRef: client._id }]
    }).lean();
    const byPlatform = new Map(docs.map((d) => [d.platform, d]));
    const reveal = canRevealSocialSecrets(req.user);

    const platforms = SOCIAL_API_PLATFORMS.map((p) => buildPlatformSummary(p, byPlatform.get(p) || null, reveal));
    return res.status(200).json({
      success: true,
      clientId: clientKey,
      clientName: client.company || client.name,
      platforms
    });
  } catch (err) {
    return next(err);
  }
};

/** PUT /api/clients/:id/social-apis/:platform */
export const saveClientSocialApiConfig = async (req, res, next) => {
  try {
    const client = await resolveClientRecord(req.params.id);
    if (!client || !canUserAccessBranch(req.user, client.branch)) {
      return res.status(404).json({ success: false, message: 'Client not found' });
    }
    if (!canUserWriteBranch(req.user, client.branch)) {
      return res.status(403).json({ success: false, message: 'Branch write access denied' });
    }

    const platform = resolvePlatformKey(req.params.platform);
    if (!platform) {
      return res.status(400).json({ success: false, message: `Unsupported social platform '${req.params.platform}'` });
    }

    const clientKey = String(client.clientId || client._id);
    const b = req.body || {};
    const existing = await ClientSocialConfig.findOne({ clientId: clientKey, platform });

    const incomingCreds = b.credentials && typeof b.credentials === 'object' ? b.credentials : b;
    const encryptedCreds = mergeAndEncryptCredentials(platform, incomingCreds, existing?.credentials || {});
    const plainCreds = decryptConfigCredentials(platform, encryptedCreds);
    const missingKeys = getMissingRequiredKeys(platform, plainCreds);
    const simulatorMode = b.simulatorMode === undefined
      ? (existing ? existing.simulatorMode : true)
      : Boolean(b.simulatorMode);

    const updateDoc = {
      clientId: clientKey,
      clientRef: client._id,
      clientName: client.company || client.name || '',
      branch: client.branch || 'All Branches',
      branchId: client.branchId || null,
      platform,
      simulatorMode,
      credentials: encryptedCreds,
      updatedById: String(req.user?.id || ''),
      updatedByName: req.user?.name || req.user?.username || 'User'
    };

    const saved = await ClientSocialConfig.findOneAndUpdate(
      { clientId: clientKey, platform },
      { $set: updateDoc },
      { upsert: true, new: true }
    ).lean();

    emitLiveChange({
      scope: 'clients',
      resource: 'clients',
      action: 'update',
      id: String(client._id),
      branch: client.branch || '',
      path: `/api/clients/${clientKey}/social-apis/${platform}`
    });
    emitLiveChange({
      scope: 'social',
      resource: 'social',
      action: 'update',
      id: String(saved._id),
      branch: client.branch || '',
      path: `/api/social-posts/${platform}-settings`
    });

    await recordAudit(req, {
      action: 'SOCIAL_API_CONFIG_SAVE',
      entityType: 'ClientSocialConfig',
      entityId: String(saved._id),
      entityLabel: `${updateDoc.clientName} · ${SOCIAL_API_DEFS[platform].label}`,
      branch: updateDoc.branch,
      details: {
        clientId: clientKey,
        platform,
        simulatorMode,
        missingKeysCount: missingKeys.length
      }
    });

    const summary = buildPlatformSummary(platform, saved, canRevealSocialSecrets(req.user));
    return res.status(200).json({
      success: true,
      message: `${SOCIAL_API_DEFS[platform].label} settings saved for ${updateDoc.clientName}`,
      data: summary
    });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/clients/:id/social-apis/:platform/test */
export const testClientSocialApiConfig = async (req, res, next) => {
  try {
    const client = await resolveClientRecord(req.params.id);
    if (!client || !canUserAccessBranch(req.user, client.branch)) {
      return res.status(404).json({ success: false, message: 'Client not found' });
    }
    const platform = resolvePlatformKey(req.params.platform);
    if (!platform) {
      return res.status(400).json({ success: false, message: `Unsupported social platform '${req.params.platform}'` });
    }

    const clientKey = String(client.clientId || client._id);
    const existing = await ClientSocialConfig.findOne({ clientId: clientKey, platform }).lean();
    const b = req.body || {};
    const hasPayloadCreds = Boolean(b.credentials && typeof b.credentials === 'object');
    const incomingCreds = hasPayloadCreds ? b.credentials : b;

    const mergedEncrypted = hasPayloadCreds || Object.keys(incomingCreds).some((k) => SOCIAL_API_DEFS[platform].fields.some((f) => f.key === k))
      ? mergeAndEncryptCredentials(platform, incomingCreds, existing?.credentials || {})
      : (existing?.credentials || {});
    const plainCreds = decryptConfigCredentials(platform, mergedEncrypted);
    const simulatorMode = b.simulatorMode === undefined
      ? (existing ? existing.simulatorMode !== false : true)
      : Boolean(b.simulatorMode);

    const clientName = client.company || client.name || clientKey;
    const testResult = await testPlatformConnection(platform, {
      simulatorMode,
      credentials: plainCreds,
      clientName
    });

    if (existing) {
      await ClientSocialConfig.updateOne(
        { _id: existing._id },
        {
          $set: {
            lastTestedAt: new Date(),
            lastTestOk: Boolean(testResult.ok),
            lastTestMode: testResult.mode,
            lastTestMessage: testResult.message
          }
        }
      );
    }

    await recordAudit(req, {
      action: 'SOCIAL_API_CONFIG_TEST',
      entityType: 'ClientSocialConfig',
      entityId: String(existing?._id || client._id),
      entityLabel: `${clientName} · ${SOCIAL_API_DEFS[platform].label}`,
      branch: client.branch || '',
      details: { clientId: clientKey, platform, ok: testResult.ok, mode: testResult.mode }
    });

    return res.status(200).json({
      success: Boolean(testResult.ok),
      ok: Boolean(testResult.ok),
      mode: testResult.mode,
      simulated: Boolean(testResult.simulated),
      missingKeys: testResult.missingKeys || [],
      message: testResult.message
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * Platform-first aliases matching `/api/social-calendar/:platform-settings` (and `/api/social-posts/:platform-settings`)
 */
export const getPlatformSettingsByQuery = (platform) => async (req, res, next) => {
  try {
    const client = await resolveClientRecord(req.query.clientId || req.query.client);
    if (!client || !canUserAccessBranch(req.user, client.branch)) {
      return res.status(400).json({ success: false, message: 'Valid clientId query parameter is required' });
    }
    const clientKey = String(client.clientId || client._id);
    const doc = await ClientSocialConfig.findOne({
      $or: [{ clientId: clientKey, platform }, { clientRef: client._id, platform }]
    }).lean();
    return res.status(200).json({
      success: true,
      clientId: clientKey,
      clientName: client.company || client.name,
      data: buildPlatformSummary(platform, doc, canRevealSocialSecrets(req.user))
    });
  } catch (err) {
    return next(err);
  }
};

export const savePlatformSettingsByBody = (platform) => async (req, res, next) => {
  req.params.id = req.body?.clientId || req.query?.clientId || '';
  req.params.platform = platform;
  return saveClientSocialApiConfig(req, res, next);
};

export const testPlatformSettingsByBody = (platform) => async (req, res, next) => {
  req.params.id = req.body?.clientId || req.query?.clientId || '';
  req.params.platform = platform;
  return testClientSocialApiConfig(req, res, next);
};
