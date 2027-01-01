import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SOCIAL_API_DEFS,
  SOCIAL_API_PLATFORMS,
  decryptConfigCredentials,
  getMissingRequiredKeys,
  normalizeLinkedInOrgNumericId,
  normalizeLinkedInOrgUrn
} from '../models/ClientSocialConfig.js';

const __publishersDir = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_UPLOAD_DIR = path.resolve(__publishersDir, '../../uploads');

const MEDIA_EXT_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm'
};

export function mapPostPlatformToApiKey(postPlatform) {
  switch (String(postPlatform || '').trim()) {
    case 'X':
    case 'twitter':
      return 'twitter';
    case 'Instagram':
    case 'Facebook':
    case 'meta':
      return 'meta';
    case 'Threads':
    case 'threads':
      return 'threads';
    case 'LinkedIn':
    case 'linkedin':
      return 'linkedin';
    case 'YouTube':
    case 'youtube':
      return 'youtube';
    default:
      return null;
  }
}

export function buildPlatformSummary(platform, configDoc, revealSecrets = false) {
  const def = SOCIAL_API_DEFS[platform];
  const plain = configDoc ? decryptConfigCredentials(platform, configDoc.credentials || {}) : {};
  const missingKeys = getMissingRequiredKeys(platform, plain);
  const simulatorMode = configDoc ? configDoc.simulatorMode !== false : true;
  const effectiveMode = simulatorMode || missingKeys.length > 0 ? 'simulator' : 'live';

  const credentials = {};
  const secretSet = {};
  for (const field of def.fields) {
    const val = String(plain[field.key] || '');
    secretSet[field.key] = Boolean(val);
    if (field.secret && !revealSecrets) {
      credentials[field.key] = val ? `••••${val.slice(-4)}` : '';
    } else {
      credentials[field.key] = val;
    }
  }

  return {
    platform,
    label: def.label,
    authMethod: def.authMethod,
    postPlatformNames: def.postPlatformNames,
    endpointSlug: def.endpointSlug,
    fields: def.fields,
    simulatorMode,
    effectiveMode,
    missingRequiredKeys: missingKeys,
    configured: missingKeys.length === 0,
    credentials,
    secretSet,
    lastTestedAt: configDoc?.lastTestedAt || null,
    lastTestOk: configDoc?.lastTestOk ?? null,
    lastTestMode: configDoc?.lastTestMode || '',
    lastTestMessage: configDoc?.lastTestMessage || '',
    updatedAt: configDoc?.updatedAt || null,
    updatedByName: configDoc?.updatedByName || ''
  };
}

/** OAuth 1.0a RFC-3986 percent encoding */
function pctEncode(str) {
  return encodeURIComponent(String(str)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** Builds an OAuth 1.0a HMAC-SHA1 Authorization header (used by Twitter/X) */
export function buildOAuth1Header({ method, url, queryParams = {}, consumerKey, consumerSecret, token, tokenSecret }) {
  const oauthParams = {
    oauth_consumer_key: consumerKey,
    oauth_nonce: crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: token,
    oauth_version: '1.0'
  };
  const allParams = { ...queryParams, ...oauthParams };
  const paramString = Object.keys(allParams)
    .sort()
    .map((k) => `${pctEncode(k)}=${pctEncode(allParams[k])}`)
    .join('&');
  const parsed = new URL(url);
  const baseUrl = `${parsed.origin}${parsed.pathname}`;
  const signatureBase = [String(method || 'GET').toUpperCase(), pctEncode(baseUrl), pctEncode(paramString)].join('&');
  const signingKey = `${pctEncode(consumerSecret)}&${pctEncode(tokenSecret)}`;
  const signature = crypto.createHmac('sha1', signingKey).update(signatureBase).digest('base64');
  oauthParams.oauth_signature = signature;
  return (
    'OAuth ' +
    Object.keys(oauthParams)
      .sort()
      .map((k) => `${pctEncode(k)}="${pctEncode(oauthParams[k])}"`)
      .join(', ')
  );
}

function resolveLocalUploadPath(mediaUrl) {
  const raw = String(mediaUrl || '').trim();
  if (!raw) return null;
  const uploadDir = process.env.UPLOAD_DIR || DEFAULT_UPLOAD_DIR;
  const match = raw.match(/\/(?:uploads|api\/social-(?:calendar|posts)\/media)\/([^/?#]+)/i);
  if (!match) return null;
  const safeName = path.basename(decodeURIComponent(match[1]));
  const full = path.resolve(uploadDir, safeName);
  if (!full.startsWith(path.resolve(uploadDir)) || !fs.existsSync(full)) return null;
  return { filePath: full, filename: safeName, ext: path.extname(safeName).toLowerCase() };
}

export function resolvePublicMediaUrl(mediaItem, creds = {}, reqBaseUrl = '') {
  const raw = String(mediaItem?.url || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  const base = String(creds.public_base_url || process.env.PUBLIC_APP_URL || reqBaseUrl || '').replace(/\/+$/, '');
  const m = raw.match(/\/(?:uploads|api\/social-(?:calendar|posts)\/media)\/([^/?#]+)/i);
  if (m && base) {
    return `${base}/api/social-calendar/media/${encodeURIComponent(path.basename(m[1]))}`;
  }
  return base ? `${base}${raw.startsWith('/') ? '' : '/'}${raw}` : raw;
}

async function safeFetchJson(url, options = {}, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : {}; } catch {}
    return { ok: res.ok, status: res.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tests credentials for a client + platform.
 * Respects Simulator Mode and automatically falls back to Simulator when any required key is missing.
 */
export async function testPlatformConnection(platform, { simulatorMode = true, credentials = {}, clientName = 'Client' } = {}) {
  const def = SOCIAL_API_DEFS[platform];
  if (!def) {
    return { ok: false, mode: 'simulator', message: `Unsupported platform '${platform}'`, missingKeys: [] };
  }

  const missingKeys = getMissingRequiredKeys(platform, credentials);
  const slug = String(clientName || 'client').toLowerCase().replace(/[^a-z0-9]+/g, '') || 'client';

  if (simulatorMode || missingKeys.length > 0) {
    const reason = simulatorMode
      ? 'Simulator / Test Mode is ON'
      : `Safety fallback to Simulator Mode (missing: ${missingKeys.join(', ')})`;
    return {
      ok: true,
      mode: 'simulator',
      simulated: true,
      missingKeys,
      message: `${def.label} verified in Simulator Mode for ${clientName} (@${slug}). ${reason}.`
    };
  }

  try {
    if (platform === 'twitter') {
      const url = 'https://api.twitter.com/2/users/me';
      const auth = buildOAuth1Header({
        method: 'GET',
        url,
        consumerKey: credentials.api_key,
        consumerSecret: credentials.api_key_secret,
        token: credentials.access_token,
        tokenSecret: credentials.access_token_secret
      });
      const r = await safeFetchJson(url, { headers: { Authorization: auth } });
      if (!r.ok) {
        return { ok: false, mode: 'live', simulated: false, message: `Twitter API HTTP ${r.status}: ${r.json?.detail || r.json?.title || r.text?.slice(0, 140)}` };
      }
      const handle = r.json?.data?.username ? `@${r.json.data.username}` : 'Account';
      return { ok: true, mode: 'live', simulated: false, message: `Live Twitter/X connection verified (${handle})` };
    }

    if (platform === 'meta') {
      const token = encodeURIComponent(credentials.access_token);
      const [fbRes, igRes] = await Promise.all([
        safeFetchJson(`https://graph.facebook.com/v19.0/${encodeURIComponent(credentials.facebook_page_id)}?fields=id,name&access_token=${token}`),
        safeFetchJson(`https://graph.facebook.com/v19.0/${encodeURIComponent(credentials.instagram_account_id)}?fields=id,username&access_token=${token}`)
      ]);
      if (!fbRes.ok || !igRes.ok) {
        const errMsg = fbRes.json?.error?.message || igRes.json?.error?.message || fbRes.text || igRes.text || 'Verification failed';
        return { ok: false, mode: 'live', simulated: false, message: `Meta Graph API error: ${errMsg}` };
      }
      return {
        ok: true,
        mode: 'live',
        simulated: false,
        message: `Live Meta verified: FB Page "${fbRes.json?.name || credentials.facebook_page_id}", IG @${igRes.json?.username || credentials.instagram_account_id}`
      };
    }

    if (platform === 'threads') {
      const uid = encodeURIComponent(credentials.user_id);
      const token = encodeURIComponent(credentials.access_token);
      const r = await safeFetchJson(`https://graph.threads.net/v1.0/${uid}?fields=id,username&access_token=${token}`);
      if (!r.ok) {
        return { ok: false, mode: 'live', simulated: false, message: `Threads API HTTP ${r.status}: ${r.json?.error?.message || r.text?.slice(0, 140)}` };
      }
      return { ok: true, mode: 'live', simulated: false, message: `Live Threads verified (@${r.json?.username || credentials.user_id})` };
    }

    if (platform === 'linkedin') {
      const orgId = normalizeLinkedInOrgNumericId(credentials.organization_id);
      const r = await safeFetchJson(`https://api.linkedin.com/v2/organizations/${encodeURIComponent(orgId)}`, {
        headers: {
          Authorization: `Bearer ${credentials.access_token}`,
          'X-Restli-Protocol-Version': '2.0.0'
        }
      });
      if (!r.ok) {
        return { ok: false, mode: 'live', simulated: false, message: `LinkedIn API HTTP ${r.status}: ${r.json?.message || r.text?.slice(0, 140)}` };
      }
      return { ok: true, mode: 'live', simulated: false, message: `Live LinkedIn organization verified (${r.json?.localizedName || normalizeLinkedInOrgUrn(orgId)})` };
    }

    if (platform === 'youtube') {
      const url = `https://www.googleapis.com/youtube/v3/channels?part=snippet&id=${encodeURIComponent(credentials.channel_id)}&key=${encodeURIComponent(credentials.api_key)}`;
      const r = await safeFetchJson(url, { headers: { Authorization: `Bearer ${credentials.access_token}` } });
      if (!r.ok || !Array.isArray(r.json?.items) || !r.json.items.length) {
        const msg = r.json?.error?.message || (r.ok ? 'Channel ID not found' : `HTTP ${r.status}`);
        return { ok: false, mode: 'live', simulated: false, message: `YouTube API error: ${msg}` };
      }
      const chTitle = r.json.items[0]?.snippet?.title || credentials.channel_id;
      return { ok: true, mode: 'live', simulated: false, message: `Live YouTube channel verified ("${chTitle}")` };
    }
  } catch (err) {
    return { ok: false, mode: 'live', simulated: false, message: `Network/API error: ${err?.message || 'Request failed'}` };
  }

  return { ok: false, mode: 'live', simulated: false, message: 'Unknown platform' };
}

function buildPostText(post) {
  const parts = [post.title, post.caption, post.hashtags].map((s) => String(s || '').trim()).filter(Boolean);
  return parts.join('\n\n');
}

function buildSimulatorPreviewUrl(targetPlatform, post) {
  const slug = String(post.clientName || 'client').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 20) || 'client';
  const shortId = String(post._id).slice(-6);
  const stamp = Date.now().toString().slice(-6);
  switch (targetPlatform) {
    case 'Instagram': return `https://instagram.com/p/${slug}_${shortId}_${stamp}`;
    case 'Facebook': return `https://facebook.com/${slug}/posts/${shortId}_${stamp}`;
    case 'X': return `https://x.com/${slug}/status/${stamp}${shortId}`;
    case 'LinkedIn': return `https://linkedin.com/feed/update/urn:li:activity:${stamp}${shortId}`;
    case 'YouTube': return `https://youtube.com/watch?v=${slug}_${shortId}`;
    case 'Threads': return `https://threads.net/@${slug}/post/${shortId}_${stamp}`;
    default: return `https://social.aedentek.com/${slug}/${shortId}`;
  }
}

async function publishTwitterLive(post, creds) {
  const text = buildPostText(post).slice(0, 280);
  const mediaIds = [];
  const firstMedia = (post.media || [])[0];
  const local = firstMedia ? resolveLocalUploadPath(firstMedia.url) : null;
  if (local && ['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(local.ext)) {
    const uploadUrl = 'https://upload.twitter.com/1.1/media/upload.json';
    const b64 = fs.readFileSync(local.filePath).toString('base64');
    const formBody = new URLSearchParams({ media_data: b64 });
    const auth = buildOAuth1Header({
      method: 'POST',
      url: uploadUrl,
      consumerKey: creds.api_key,
      consumerSecret: creds.api_key_secret,
      token: creds.access_token,
      tokenSecret: creds.access_token_secret
    });
    const up = await safeFetchJson(uploadUrl, {
      method: 'POST',
      headers: { Authorization: auth, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody.toString()
    });
    if (up.ok && up.json?.media_id_string) mediaIds.push(up.json.media_id_string);
  }

  const tweetUrl = 'https://api.twitter.com/2/tweets';
  const auth = buildOAuth1Header({
    method: 'POST',
    url: tweetUrl,
    consumerKey: creds.api_key,
    consumerSecret: creds.api_key_secret,
    token: creds.access_token,
    tokenSecret: creds.access_token_secret
  });
  const payload = mediaIds.length ? { text, media: { media_ids: mediaIds } } : { text };
  const res = await safeFetchJson(tweetUrl, {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok || !res.json?.data?.id) {
    throw new Error(res.json?.detail || res.json?.title || `Twitter publish HTTP ${res.status}`);
  }
  return {
    postUrl: `https://x.com/i/web/status/${res.json.data.id}`,
    message: `[Live] Published tweet ID ${res.json.data.id}`
  };
}

async function publishMetaLive(targetPlatform, post, creds, baseUrl) {
  const message = buildPostText(post);
  const firstMedia = (post.media || [])[0];
  const publicImgUrl = firstMedia ? resolvePublicMediaUrl(firstMedia, creds, baseUrl) : '';

  if (targetPlatform === 'Facebook') {
    const token = creds.access_token;
    if (publicImgUrl && /^https?:\/\//i.test(publicImgUrl) && !/localhost|127\.0\.0\.1/i.test(publicImgUrl)) {
      const r = await safeFetchJson(`https://graph.facebook.com/v19.0/${encodeURIComponent(creds.facebook_page_id)}/photos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: publicImgUrl, caption: message, access_token: token })
      });
      if (!r.ok) throw new Error(r.json?.error?.message || `Facebook photo HTTP ${r.status}`);
      const pid = r.json?.post_id || r.json?.id || '';
      return { postUrl: `https://facebook.com/${pid}`, message: `[Live] Published photo to Facebook Page` };
    }
    const local = firstMedia ? resolveLocalUploadPath(firstMedia.url) : null;
    if (local && ['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(local.ext)) {
      const form = new FormData();
      const buf = fs.readFileSync(local.filePath);
      form.append('source', new Blob([buf], { type: MEDIA_EXT_MIME[local.ext] || 'image/jpeg' }), local.filename);
      form.append('caption', message);
      form.append('access_token', token);
      const r = await safeFetchJson(`https://graph.facebook.com/v19.0/${encodeURIComponent(creds.facebook_page_id)}/photos`, {
        method: 'POST',
        body: form
      });
      if (!r.ok) throw new Error(r.json?.error?.message || `Facebook multipart HTTP ${r.status}`);
      const pid = r.json?.post_id || r.json?.id || '';
      return { postUrl: `https://facebook.com/${pid}`, message: `[Live] Uploaded & published image to Facebook Page` };
    }
    const r = await safeFetchJson(`https://graph.facebook.com/v19.0/${encodeURIComponent(creds.facebook_page_id)}/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, access_token: token })
    });
    if (!r.ok) throw new Error(r.json?.error?.message || `Facebook feed HTTP ${r.status}`);
    return { postUrl: `https://facebook.com/${r.json?.id || creds.facebook_page_id}`, message: `[Live] Published feed post to Facebook Page` };
  }

  // Instagram Business Graph API requires a publicly reachable HTTPS image URL
  if (!publicImgUrl || !/^https?:\/\//i.test(publicImgUrl) || /localhost|127\.0\.0\.1/i.test(publicImgUrl)) {
    throw new Error('Instagram Graph API requires a public HTTPS image URL (set Public Base URL on Meta settings)');
  }
  const createRes = await safeFetchJson(`https://graph.facebook.com/v19.0/${encodeURIComponent(creds.instagram_account_id)}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image_url: publicImgUrl, caption: message, access_token: creds.access_token })
  });
  if (!createRes.ok || !createRes.json?.id) {
    throw new Error(createRes.json?.error?.message || `IG container HTTP ${createRes.status}`);
  }
  const pubRes = await safeFetchJson(`https://graph.facebook.com/v19.0/${encodeURIComponent(creds.instagram_account_id)}/media_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ creation_id: createRes.json.id, access_token: creds.access_token })
  });
  if (!pubRes.ok || !pubRes.json?.id) {
    throw new Error(pubRes.json?.error?.message || `IG publish HTTP ${pubRes.status}`);
  }
  return { postUrl: `https://instagram.com/p/${pubRes.json.id}`, message: `[Live] Published Instagram post ${pubRes.json.id}` };
}

async function publishThreadsLive(post, creds, baseUrl) {
  const text = buildPostText(post).slice(0, 500);
  const firstMedia = (post.media || [])[0];
  const publicImgUrl = firstMedia ? resolvePublicMediaUrl(firstMedia, creds, baseUrl) : '';
  const hasPublicImg = publicImgUrl && /^https?:\/\//i.test(publicImgUrl) && !/localhost|127\.0\.0\.1/i.test(publicImgUrl);

  const createPayload = hasPublicImg
    ? { media_type: 'IMAGE', image_url: publicImgUrl, text, access_token: creds.access_token }
    : { media_type: 'TEXT', text, access_token: creds.access_token };

  const cRes = await safeFetchJson(`https://graph.threads.net/v1.0/${encodeURIComponent(creds.user_id)}/threads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(createPayload)
  });
  if (!cRes.ok || !cRes.json?.id) {
    throw new Error(cRes.json?.error?.message || `Threads container HTTP ${cRes.status}`);
  }
  const pRes = await safeFetchJson(`https://graph.threads.net/v1.0/${encodeURIComponent(creds.user_id)}/threads_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ creation_id: cRes.json.id, access_token: creds.access_token })
  });
  if (!pRes.ok || !pRes.json?.id) {
    throw new Error(pRes.json?.error?.message || `Threads publish HTTP ${pRes.status}`);
  }
  return { postUrl: `https://threads.net/t/${pRes.json.id}`, message: `[Live] Published Threads post ${pRes.json.id}` };
}

async function publishLinkedInLive(post, creds) {
  const authorUrn = normalizeLinkedInOrgUrn(creds.organization_id);
  const text = buildPostText(post);
  let assetUrn = '';

  const firstMedia = (post.media || [])[0];
  const local = firstMedia ? resolveLocalUploadPath(firstMedia.url) : null;
  if (local && ['.png', '.jpg', '.jpeg', '.gif'].includes(local.ext)) {
    const reg = await safeFetchJson('https://api.linkedin.com/v2/assets?action=registerUpload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.access_token}`,
        'Content-Type': 'application/json',
        'X-Restli-Protocol-Version': '2.0.0'
      },
      body: JSON.stringify({
        registerUploadRequest: {
          recipes: ['urn:li:digitalmediaRecipe:feedshare-image'],
          owner: authorUrn,
          serviceRelationships: [{ relationshipType: 'OWNER', identifier: 'urn:li:userGeneratedContent' }]
        }
      })
    });
    const uploadUrl = reg.json?.value?.uploadMechanism?.['com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest']?.uploadUrl;
    const regAsset = reg.json?.value?.asset;
    if (reg.ok && uploadUrl && regAsset) {
      const bin = fs.readFileSync(local.filePath);
      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${creds.access_token}`, 'Content-Type': MEDIA_EXT_MIME[local.ext] || 'image/jpeg' },
        body: bin
      });
      if (putRes.ok) assetUrn = regAsset;
    }
  }

  const body = {
    author: authorUrn,
    lifecycleState: 'PUBLISHED',
    specificContent: {
      'com.linkedin.ugc.ShareContent': assetUrn
        ? {
            shareCommentary: { text },
            shareMediaCategory: 'IMAGE',
            media: [{ status: 'READY', media: assetUrn }]
          }
        : {
            shareCommentary: { text },
            shareMediaCategory: 'NONE'
          }
    },
    visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' }
  };

  const res = await safeFetchJson('https://api.linkedin.com/v2/ugcPosts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${creds.access_token}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0'
    },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    throw new Error(res.json?.message || `LinkedIn publish HTTP ${res.status}`);
  }
  const ugcId = res.json?.id || '';
  return {
    postUrl: ugcId ? `https://www.linkedin.com/feed/update/${ugcId}` : `https://www.linkedin.com`,
    message: `[Live] Published LinkedIn post (${authorUrn})`
  };
}

async function publishYouTubeLive(post, creds) {
  const firstMedia = (post.media || [])[0];
  const local = firstMedia ? resolveLocalUploadPath(firstMedia.url) : null;
  if (!local || !['.mp4', '.mov', '.webm'].includes(local.ext)) {
    throw new Error('YouTube Live upload requires a video attachment (.mp4/.mov/.webm)');
  }
  const meta = JSON.stringify({
    snippet: {
      title: String(post.title || 'Campaign Video').slice(0, 100),
      description: buildPostText(post).slice(0, 4900),
      channelId: creds.channel_id
    },
    status: { privacyStatus: 'public' }
  });
  const boundary = `----aedentekyt${crypto.randomBytes(6).toString('hex')}`;
  const videoBytes = fs.readFileSync(local.filePath);
  const headPart = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${MEDIA_EXT_MIME[local.ext] || 'video/mp4'}\r\n\r\n`,
    'utf8'
  );
  const tailPart = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  const combined = Buffer.concat([headPart, videoBytes, tailPart]);

  const url = `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status&key=${encodeURIComponent(creds.api_key)}`;
  const res = await safeFetchJson(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${creds.access_token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`
    },
    body: combined
  }, 60000);
  if (!res.ok || !res.json?.id) {
    throw new Error(res.json?.error?.message || `YouTube upload HTTP ${res.status}`);
  }
  return {
    postUrl: `https://youtube.com/watch?v=${res.json.id}`,
    message: `[Live] Uploaded YouTube video ${res.json.id}`
  };
}

/**
 * Dispatches publishing for one target platform (`Instagram`, `Facebook`, `X`, `LinkedIn`, `YouTube`, `Threads`)
 * using the client's `ClientSocialConfig` (or Simulator Mode automatically when enabled/missing keys).
 */
export async function dispatchPlatformPublish({ targetPlatform, post, configMap = {}, baseUrl = '' }) {
  const apiKey = mapPostPlatformToApiKey(targetPlatform);
  const configDoc = apiKey ? configMap[apiKey] : null;
  const creds = configDoc ? decryptConfigCredentials(apiKey, configDoc.credentials || {}) : {};
  const missing = apiKey ? getMissingRequiredKeys(apiKey, creds) : [];
  const simulatorMode = configDoc ? configDoc.simulatorMode !== false : true;

  if (!apiKey || simulatorMode || missing.length > 0) {
    const why = simulatorMode
      ? 'Simulator Mode'
      : `Simulator fallback (${missing.join(', ')} missing)`;
    return {
      platform: targetPlatform,
      status: 'Success',
      simulated: true,
      postUrl: buildSimulatorPreviewUrl(targetPlatform, post),
      message: `[Simulator] ${why} · Preview link generated`
    };
  }

  try {
    let result;
    if (apiKey === 'twitter') result = await publishTwitterLive(post, creds);
    else if (apiKey === 'meta') result = await publishMetaLive(targetPlatform, post, creds, baseUrl);
    else if (apiKey === 'threads') result = await publishThreadsLive(post, creds, baseUrl);
    else if (apiKey === 'linkedin') result = await publishLinkedInLive(post, creds);
    else if (apiKey === 'youtube') result = await publishYouTubeLive(post, creds);

    return {
      platform: targetPlatform,
      status: 'Success',
      simulated: false,
      postUrl: result.postUrl,
      message: result.message
    };
  } catch (err) {
    return {
      platform: targetPlatform,
      status: 'Failed',
      simulated: false,
      postUrl: '',
      message: `[Live Error] ${err?.message || 'Publish failed'}`
    };
  }
}

export { SOCIAL_API_DEFS, SOCIAL_API_PLATFORMS };
