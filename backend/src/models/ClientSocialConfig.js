import mongoose from 'mongoose';
import { encryptSecret, decryptSecret, isEncrypted } from '../utils/secretBox.js';

export const SOCIAL_API_PLATFORMS = ['twitter', 'meta', 'threads', 'linkedin', 'youtube'];

export const SOCIAL_API_DEFS = {
  twitter: {
    key: 'twitter',
    label: 'Twitter (X)',
    postPlatformNames: ['X'],
    authMethod: 'OAuth 1.0a (HMAC-SHA1)',
    endpointSlug: 'twitter-settings',
    fields: [
      { key: 'api_key', label: 'API Key (Consumer Key)', required: true, secret: true, placeholder: 'Consumer API Key' },
      { key: 'api_key_secret', label: 'API Key Secret', required: true, secret: true, placeholder: 'Consumer API Secret' },
      { key: 'access_token', label: 'Access Token', required: true, secret: true, placeholder: 'OAuth 1.0a Access Token' },
      { key: 'access_token_secret', label: 'Access Token Secret', required: true, secret: true, placeholder: 'OAuth 1.0a Access Token Secret' }
    ]
  },
  meta: {
    key: 'meta',
    label: 'Meta (Instagram & Facebook)',
    postPlatformNames: ['Instagram', 'Facebook'],
    authMethod: 'Meta Graph API Token',
    endpointSlug: 'meta-settings',
    fields: [
      { key: 'access_token', label: 'Page / System User Access Token', required: true, secret: true, placeholder: 'EAAG...' },
      { key: 'instagram_account_id', label: 'Instagram Business Account ID', required: true, secret: false, placeholder: '178414...' },
      { key: 'facebook_page_id', label: 'Facebook Page ID', required: true, secret: false, placeholder: '102938...' },
      { key: 'public_base_url', label: 'Public Base URL (optional, for media crawlers)', required: false, secret: false, placeholder: 'https://crm.yourdomain.com' }
    ]
  },
  threads: {
    key: 'threads',
    label: 'Threads',
    postPlatformNames: ['Threads'],
    authMethod: 'Threads API Token',
    endpointSlug: 'threads-settings',
    fields: [
      { key: 'access_token', label: 'Threads Access Token', required: true, secret: true, placeholder: 'THQW...' },
      { key: 'user_id', label: 'Threads User ID', required: true, secret: false, placeholder: '264...' },
      { key: 'app_id', label: 'App ID (optional)', required: false, secret: false, placeholder: 'Meta App ID' },
      { key: 'app_secret', label: 'App Secret (optional)', required: false, secret: true, placeholder: 'Meta App Secret' },
      { key: 'public_base_url', label: 'Public Base URL (optional, for media crawlers)', required: false, secret: false, placeholder: 'https://crm.yourdomain.com' }
    ]
  },
  linkedin: {
    key: 'linkedin',
    label: 'LinkedIn',
    postPlatformNames: ['LinkedIn'],
    authMethod: 'OAuth 2.0 Bearer Token',
    endpointSlug: 'linkedin-settings',
    fields: [
      { key: 'access_token', label: 'OAuth 2.0 Access Token', required: true, secret: true, placeholder: 'AQX...' },
      { key: 'organization_id', label: 'Organization ID / URN', required: true, secret: false, placeholder: '12345678 or urn:li:organization:12345678' },
      { key: 'client_id', label: 'Client ID (optional)', required: false, secret: false, placeholder: 'LinkedIn Client ID' },
      { key: 'client_secret', label: 'Client Secret (optional)', required: false, secret: true, placeholder: 'LinkedIn Client Secret' }
    ]
  },
  youtube: {
    key: 'youtube',
    label: 'YouTube',
    postPlatformNames: ['YouTube'],
    authMethod: 'YouTube Data API v3',
    endpointSlug: 'youtube-settings',
    fields: [
      { key: 'channel_id', label: 'Channel ID', required: true, secret: false, placeholder: 'UC...' },
      { key: 'api_key', label: 'Data API v3 Key', required: true, secret: true, placeholder: 'AIza...' },
      { key: 'access_token', label: 'OAuth 2.0 Access Token', required: true, secret: true, placeholder: 'ya29...' },
      { key: 'client_id', label: 'OAuth Client ID (optional)', required: false, secret: false, placeholder: '...apps.googleusercontent.com' },
      { key: 'client_secret', label: 'OAuth Client Secret (optional)', required: false, secret: true, placeholder: 'GOCSPX-...' }
    ]
  }
};

export function normalizeLinkedInOrgUrn(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^urn:li:organization:/i.test(s)) return `urn:li:organization:${s.split(':').pop().trim()}`;
  return `urn:li:organization:${s}`;
}

export function normalizeLinkedInOrgNumericId(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^urn:li:organization:/i.test(s)) return s.split(':').pop().trim();
  return s;
}

export function getMissingRequiredKeys(platform, credentials = {}) {
  const def = SOCIAL_API_DEFS[platform];
  if (!def) return [];
  return def.fields
    .filter((f) => f.required && !String(credentials[f.key] || '').trim())
    .map((f) => f.key);
}

export function decryptConfigCredentials(platform, storedCreds = {}) {
  const def = SOCIAL_API_DEFS[platform];
  if (!def) return {};
  const out = {};
  for (const field of def.fields) {
    const raw = storedCreds?.[field.key];
    if (raw === undefined || raw === null || raw === '') {
      out[field.key] = '';
    } else {
      out[field.key] = field.secret || isEncrypted(raw) ? decryptSecret(String(raw)) : String(raw);
    }
  }
  return out;
}

export function mergeAndEncryptCredentials(platform, incomingCreds = {}, existingEncrypted = {}) {
  const def = SOCIAL_API_DEFS[platform];
  if (!def) return {};
  const out = {};
  for (const field of def.fields) {
    const hasIncoming = Object.prototype.hasOwnProperty.call(incomingCreds, field.key);
    const val = hasIncoming ? incomingCreds[field.key] : undefined;
    const prev = existingEncrypted?.[field.key];

    if (!hasIncoming) {
      if (prev) out[field.key] = field.secret && !isEncrypted(prev) ? encryptSecret(prev) : prev;
      else out[field.key] = '';
      continue;
    }

    const strVal = String(val ?? '').trim();
    if (field.secret && (/^•{4,}/.test(strVal) || strVal === '__KEEP_SECRET__')) {
      out[field.key] = prev || '';
      continue;
    }

    if (!strVal) {
      out[field.key] = '';
      continue;
    }

    if (field.key === 'organization_id' && platform === 'linkedin') {
      out[field.key] = normalizeLinkedInOrgUrn(strVal);
      continue;
    }

    out[field.key] = field.secret ? encryptSecret(strVal) : strVal;
  }
  return out;
}

const clientSocialConfigSchema = new mongoose.Schema(
  {
    clientId: { type: String, required: true, index: true },
    clientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null, index: true },
    clientName: { type: String, default: '', trim: true },
    branch: { type: String, default: 'All Branches', trim: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    platform: { type: String, enum: SOCIAL_API_PLATFORMS, required: true, index: true },

    simulatorMode: { type: Boolean, default: true },
    credentials: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },

    lastTestedAt: { type: Date, default: null },
    lastTestOk: { type: Boolean, default: null },
    lastTestMode: { type: String, default: '' },
    lastTestMessage: { type: String, default: '' },

    updatedById: { type: String, default: '' },
    updatedByName: { type: String, default: '' }
  },
  { timestamps: true }
);

clientSocialConfigSchema.index({ clientId: 1, platform: 1 }, { unique: true });

export default mongoose.models.ClientSocialConfig ||
  mongoose.model('ClientSocialConfig', clientSocialConfigSchema);
