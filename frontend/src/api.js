import { io } from 'socket.io-client';

// Empty = same origin (browser, or dev proxy). For the APK, build with VITE_API_URL=https://your-backend.
const BASE = import.meta.env.VITE_API_URL || '';

let token = null;
try { token = localStorage.getItem('bt_token'); } catch { /* storage can be unavailable */ }

// Public address of the site, used in shared links (inside the APK, location.origin is not the real website)
export const SITE_URL = BASE || (typeof location !== 'undefined' ? location.origin : '');
export const getToken = () => token;
export function setToken(t) {
  token = t;
  try { t ? localStorage.setItem('bt_token', t) : localStorage.removeItem('bt_token'); } catch { /* ignore */ }
}

async function req(method, path, body) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Cannot reach the server. Is it running?');
  }
  let data = null;
  try { data = await res.json(); } catch { /* no body */ }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}
export const api = {
  get: (p) => req('GET', p),
  post: (p, b) => req('POST', p, b || {}),
  put: (p, b) => req('PUT', p, b || {}),
  del: (p) => req('DELETE', p),
};

// Fetches a protected file (needs the login header, so an <audio src> can't do it) and returns a local blob URL, or null.
export async function blobUrl(path) {
  try {
    const res = await fetch(BASE + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) return null;
    return URL.createObjectURL(await res.blob());
  } catch { return null; }
}

let socket = null;
export function connectSocket() {
  if (socket) socket.disconnect();
  socket = io(BASE || undefined, { auth: { token }, transports: ['websocket', 'polling'] });
  return socket;
}
export const getSocket = () => socket;
export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}

// Turn a stored "/uploads/..." path into a full URL (needed inside the APK, where the backend is on another host).
export const mediaUrl = (u) => (u ? (u.startsWith('/') ? BASE + u : u) : null);

let cfg = null;
export async function getConfig() {
  if (cfg) return cfg;
  try { cfg = await api.get('/api/config'); } catch { cfg = { payments: 'simulated', cloudinary: null }; }
  return cfg;
}

export function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Could not load the payment window'));
    document.head.appendChild(s);
  });
}

// Shrink phone photos (often 4-8 MB) to ~1000px JPEG before uploading.
async function shrinkImage(file, max = 1000) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85))) || file;
  } catch { return file; }
}

// Uploads a photo/video and returns { url, type }. Uses Cloudinary if the server has it configured,
// otherwise uploads to the backend's own /uploads folder.
export async function uploadMedia(file) {
  const isVideo = file.type.startsWith('video/');
  if (!isVideo && !file.type.startsWith('image/')) throw new Error('Choose a photo or a video');
  const blob = isVideo ? file : await shrinkImage(file);
  if (blob.size > (isVideo ? 30 : 8) * 1024 * 1024) throw new Error(isVideo ? 'Video is too large (max 30 MB)' : 'Photo is too large');
  const conf = await getConfig();
  if (conf.cloudinary) {
    const fd = new FormData();
    fd.append('file', blob);
    fd.append('upload_preset', conf.cloudinary.preset);
    const r = await fetch(`https://api.cloudinary.com/v1_1/${conf.cloudinary.cloudName}/${isVideo ? 'video' : 'image'}/upload`, { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.secure_url) throw new Error(j?.error?.message || 'Upload failed');
    return { url: j.secure_url, type: isVideo ? 'video' : 'image' };
  }
  let res;
  try {
    res = await fetch(BASE + '/api/upload', { method: 'POST', headers: { 'Content-Type': blob.type, Authorization: `Bearer ${token}` }, body: blob });
  } catch { throw new Error('Cannot reach the server. Is it running?'); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || 'Upload failed');
  return j;
}
