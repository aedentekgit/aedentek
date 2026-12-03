/**
 * Field-level encryption for stored third-party secrets (e.g. client login credentials).
 * AES-256-GCM, format: enc:v1:<iv>:<tag>:<ciphertext> (base64url parts).
 *
 * Key: CREDENTIALS_KEY (any long random string; `openssl rand -hex 32`). It must stay stable —
 * changing it makes stored secrets unreadable. If it is unset, JWT_SECRET is used, then a built-in
 * development key. Decryption tries every candidate key, so setting CREDENTIALS_KEY later still
 * reads values written under the fallback (they are re-encrypted with the new key on next save).
 */
import crypto from 'crypto';

const PREFIX = 'enc:v1:';
const DEV_KEY = 'aedentek-crm-dev-credentials-key';

const derive = (s) => crypto.createHash('sha256').update(String(s)).digest();

// Keys are resolved lazily: ES module imports run before dotenv.config(), so reading
// process.env at import time would miss values that come from .env.
let KEYS = null;
const keys = () => {
  if (KEYS) return KEYS;
  const candidates = [process.env.CREDENTIALS_KEY, process.env.JWT_SECRET, DEV_KEY].filter(Boolean);
  KEYS = [...new Set(candidates)].map(derive);
  if (!process.env.CREDENTIALS_KEY && process.env.NODE_ENV !== 'test') {
    console.warn('[Security] CREDENTIALS_KEY is not set — client credentials are encrypted with a fallback key. Set a stable CREDENTIALS_KEY in the environment.');
  }
  return KEYS;
};

export const isEncrypted = (v) => typeof v === 'string' && v.startsWith(PREFIX);

export const encryptSecret = (plain) => {
  if (plain === undefined || plain === null || plain === '') return plain;
  const str = String(plain);
  if (isEncrypted(str)) return str;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keys()[0], iv);
  const ct = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${ct.toString('base64url')}`;
};

export const decryptSecret = (stored) => {
  if (!isEncrypted(stored)) return stored; // legacy plaintext / empty
  const [ivB, tagB, ctB] = stored.slice(PREFIX.length).split(':');
  for (const key of keys()) {
    try {
      const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB, 'base64url'));
      d.setAuthTag(Buffer.from(tagB, 'base64url'));
      return Buffer.concat([d.update(Buffer.from(ctB, 'base64url')), d.final()]).toString('utf8');
    } catch {
      // wrong key — try the next candidate
    }
  }
  console.error('[Security] Unable to decrypt a stored secret (CREDENTIALS_KEY changed?)');
  return '';
};
