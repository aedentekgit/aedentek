/**
 * Baseline security headers (helmet-equivalent, no extra dependency).
 *
 * The SPA's Content-Security-Policy allows only same-origin scripts plus the inline pre-paint
 * <script> blocks in index.html, which are allowed by SHA-256 hash computed from the served file at
 * startup — editing that script automatically updates the hash on the next restart.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const inlineScriptHashes = (publicDir) => {
  try {
    const html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
    const hashes = [];
    const rx = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
    let m;
    while ((m = rx.exec(html))) {
      if (m[1].trim()) hashes.push(`'sha256-${crypto.createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
    }
    return hashes;
  } catch {
    return [];
  }
};

export const securityHeaders = ({ publicDir } = {}) => {
  const isDeployed = ['production', 'staging'].includes(process.env.NODE_ENV);
  const hashes = publicDir ? inlineScriptHashes(publicDir) : [];
  const spaCsp = [
    "default-src 'self'",
    `script-src 'self' ${hashes.join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "frame-src 'self' blob: data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join('; ');
  const apiCsp = "default-src 'none'; frame-ancestors 'none'";

  return (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    if (isDeployed) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    // /uploads sets its own stricter CSP; API responses are JSON and need no active content at all.
    if (!req.path.startsWith('/uploads/')) {
      res.setHeader('Content-Security-Policy', req.path.startsWith('/api') ? apiCsp : spaCsp);
    }
    next();
  };
};
