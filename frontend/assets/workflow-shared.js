import { apiReq, D as toast, Ft as ReactHooks, yt as jsxRuntime } from './ui-D4_WaMI9.js';

const __rt = jsxRuntime();
export const { useState, useEffect, useMemo, useRef } = ReactHooks();

const normChildren = (children) => (Array.isArray(children) ? children : children !== undefined ? [children] : []);
export const jsx = (type, props, key) => {
  const p = props && typeof props === 'object' ? { ...props } : {};
  const k = key !== undefined ? key : p.key;
  if ('key' in p) delete p.key;
  return __rt.jsx(type, p, k);
};
export const jsxs = (type, props, ...children) => {
  const p = props && typeof props === 'object' ? { ...props } : {};
  const k = p.key;
  if ('key' in p) delete p.key;
  const kids = children.length ? children : normChildren(p.children);
  p.children = kids.length <= 1 ? kids[0] : kids;
  return __rt.jsxs(type, p, k);
};
export const Fragment = __rt.Fragment;

export function getAuthToken() {
  try {
    return (
      sessionStorage.getItem('tessly:authKey') ||
      sessionStorage.getItem('tessly:jwt') ||
      sessionStorage.getItem('tessly:token') ||
      ''
    );
  } catch {
    return '';
  }
}

export function getCurrentSessionUser() {
  try {
    return (
      window.__rbacSession ||
      JSON.parse(sessionStorage.getItem('tessly:rbac') || 'null') ||
      JSON.parse(sessionStorage.getItem('tessly:me') || 'null') ||
      {}
    );
  } catch {
    return {};
  }
}

export async function wfFetch(path, opts = {}) {
  const tok = getAuthToken();
  const headers = { ...(opts.headers || {}) };
  if (tok && !headers.Authorization) headers.Authorization = `Bearer ${tok}`;
  if (!(opts.body instanceof FormData) && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { ...opts, headers });
  let data = null;
  try { data = await res.json(); } catch {}
  return { ok: res.ok && (!data || data.success !== false), status: res.status, data };
}

/** Uploads a File via streaming binary endpoint (/api/uploads/stream) with live progress callback. */
export function streamUploadFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/uploads/stream', true);
    const tok = getAuthToken();
    if (tok) xhr.setRequestHeader('Authorization', `Bearer ${tok}`);
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'file.bin'));
    xhr.setRequestHeader('X-Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      try {
        const res = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && res.success) resolve(res);
        else reject(new Error(res.message || 'Upload failed'));
      } catch {
        reject(new Error('Upload failed'));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(file);
  });
}

export function fmtBytes(bytes = 0) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function fmtDateTime(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function playNotifyChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.11);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {}
}

export function notifyDesktop(title, body) {
  try {
    if (typeof Notification !== 'undefined' && document.hidden && Notification.permission === 'granted') {
      new Notification(title, { body });
    }
  } catch {}
}

export async function fetchClientOptions() {
  const res = await wfFetch('/api/clients?limit=500');
  const rows = Array.isArray(res.data?.data) ? res.data.data : [];
  return rows.map((c) => ({
    id: String(c.clientId || c._id),
    name: String(c.company || c.name || c.clientId),
    branch: String(c.branch || '')
  }));
}

export function downloadUrl(url, label) {
  if (!url) return null;
  return jsx('a', {
    href: url,
    target: '_blank',
    rel: 'noopener noreferrer',
    className: 'btn btn--ghost btn--sm',
    children: label || 'Open file'
  });
}

export { toast, apiReq };
