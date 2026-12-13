// Ghast MV3 Service Worker: right-click saving for images, quotes, links, and pages,
// keyboard quick-save, and shared private sync blob upload for the toolbar popup.

const DEFAULT_HOST = 'https://ghast.eoinfr7.workers.dev';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB limit
const BLOB_CHUNK = 8 * 1024 * 1024;       // 8 MB chunk size (matches service/src/sync.ts CHUNK)
const BADGE_EMERALD = '#0D7A56';
const BADGE_ERR = '#B93815';

let badgeTimer = null;

function isoNow() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID().toUpperCase();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`.toUpperCase();
}

async function sha256Hex(input) {
  const bytes = typeof input === 'string'
    ? new TextEncoder().encode(input)
    : input instanceof Uint8Array
      ? input
      : new Uint8Array(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function cleanText(s, max = 400) {
  return typeof s === 'string' ? s.trim().slice(0, max) : '';
}

function randomDeviceId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  let suffix = '';
  for (const b of bytes) suffix += chars[b % chars.length];
  return 'ext' + suffix;
}

async function getPrefs() {
  const stored = await chrome.storage.local.get(['host', 'token', 'project', 'device', 'handle']);
  let device = typeof stored.device === 'string' && /^[a-z0-9]{4,16}$/.test(stored.device)
    ? stored.device
    : '';
  if (!device) {
    device = randomDeviceId();
    await chrome.storage.local.set({ device });
  }
  const host = (stored.host || DEFAULT_HOST).trim().replace(/\/+$/, '') || DEFAULT_HOST;
  const project = (stored.project || 'Inbox').trim() || 'Inbox';
  return {
    host,
    token: stored.token || '',
    project,
    device,
    handle: stored.handle || '',
  };
}

function makeStamp(device) {
  return `${String(Date.now()).padStart(13, '0')}-${device}`;
}

/** Sniffs raster image type from magic bytes (matches service/src/app.ts pictureType). */
function sniffImage(b) {
  if (b.byteLength < 12) return null;
  const is = (at, ...sig) => sig.every((v, i) => b[at + i] === v);
  if (is(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { mime: 'image/png', ext: 'png' };
  if (is(0, 0xff, 0xd8, 0xff)) return { mime: 'image/jpeg', ext: 'jpg' };
  if (is(0, 0x47, 0x49, 0x46, 0x38) && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) return { mime: 'image/gif', ext: 'gif' };
  if (is(0, 0x52, 0x49, 0x46, 0x46) && is(8, 0x57, 0x45, 0x42, 0x50)) return { mime: 'image/webp', ext: 'webp' };
  return null;
}

/** Best-effort pixel dimensions from PNG / GIF / JPEG / WebP headers for clean grid layout. */
function imageDimensions(b, mime) {
  try {
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (mime === 'image/png' && b.byteLength >= 24) {
      return { width: view.getUint32(16), height: view.getUint32(20) };
    }
    if (mime === 'image/gif' && b.byteLength >= 10) {
      return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
    }
    if (mime === 'image/webp' && b.byteLength >= 30) {
      const chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
      if (chunk === 'VP8X' && b.byteLength >= 30) {
        const w = 1 + (b[24] | (b[25] << 8) | (b[26] << 16));
        const h = 1 + (b[27] | (b[28] << 8) | (b[29] << 16));
        return { width: w, height: h };
      }
      if (chunk === 'VP8 ' && b.byteLength >= 30) {
        return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
      }
      if (chunk === 'VP8L' && b.byteLength >= 25) {
        const bits = view.getUint32(21, true);
        return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
      }
    }
    if (mime === 'image/jpeg') {
      let i = 2;
      while (i + 9 < b.byteLength) {
        if (b[i] !== 0xff) { i++; continue; }
        while (i < b.byteLength && b[i] === 0xff) i++;
        if (i >= b.byteLength) break;
        const marker = b[i++];
        if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        if (i + 2 > b.byteLength) break;
        const len = view.getUint16(i);
        if (len < 2 || i + len > b.byteLength) break;
        const isSof = (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf);
        if (isSof && len >= 7) {
          return { height: view.getUint16(i + 3), width: view.getUint16(i + 5) };
        }
        i += len;
      }
    }
  } catch {
    // Dimensions are optional metadata; ignore malformed headers.
  }
  return null;
}

function flashBadge(text, color = BADGE_EMERALD, durationMs = 2200) {
  if (badgeTimer) clearTimeout(badgeTimer);
  try {
    chrome.action.setBadgeBackgroundColor({ color });
    if (chrome.action.setBadgeTextColor) {
      chrome.action.setBadgeTextColor({ color: '#ffffff' });
    }
    chrome.action.setBadgeText({ text });
    badgeTimer = setTimeout(() => {
      chrome.action.setBadgeText({ text: '' });
      badgeTimer = null;
    }, durationMs);
  } catch {
    // Ignore badge API errors on platforms where unavailable.
  }
}

function openShareFallback(host, { url = '', title = '', text = '' } = {}) {
  const target = new URL('/app/share', host);
  if (url) target.searchParams.set('url', url);
  if (title) target.searchParams.set('title', title);
  if (text) target.searchParams.set('text', text);
  chrome.tabs.create({ url: target.toString() });
}

/**
 * Fetches a raster image URL, validates magic bytes & size (<= 10 MB),
 * computes SHA-256, checks /api/sync/blobs/missing, and uploads private blob chunks.
 */
async function fetchAndUploadImage(host, token, srcUrl) {
  if (!srcUrl || (!/^https?:\/\//i.test(srcUrl) && !/^data:image\//i.test(srcUrl))) {
    throw new Error('Unsupported image URL');
  }
  let res = await fetch(srcUrl, { credentials: 'omit' });
  if (!res.ok && (res.status === 401 || res.status === 403)) {
    res = await fetch(srcUrl, { credentials: 'include' });
  }
  if (!res.ok) throw new Error(`Image fetch failed (${res.status})`);
  const lenHeader = Number(res.headers.get('content-length') || 0);
  if (lenHeader > MAX_IMAGE_BYTES) throw new Error('Image exceeds 10 MB');

  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength < 1 || bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new Error('Image is empty or exceeds 10 MB');
  }

  const info = sniffImage(bytes);
  if (!info) throw new Error('Image must be PNG, JPEG, WebP, or GIF');

  const hash = await sha256Hex(bytes);

  const missingRes = await fetch(`${host}/api/sync/blobs/missing`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ hashes: [hash] }),
  });
  if (missingRes.status === 401) {
    await chrome.storage.local.set({ token: '', handle: '' });
    const err = new Error('Session expired');
    err.status = 401;
    throw err;
  }
  if (!missingRes.ok) throw new Error(`Blob check failed (${missingRes.status})`);

  const missingData = await missingRes.json().catch(() => ({ missing: [hash] }));
  const needsUpload = !Array.isArray(missingData.missing) || missingData.missing.includes(hash);

  if (needsUpload) {
    const parts = Math.max(1, Math.ceil(bytes.byteLength / BLOB_CHUNK));
    for (let n = 0; n < parts; n++) {
      const part = bytes.slice(n * BLOB_CHUNK, Math.min(bytes.byteLength, (n + 1) * BLOB_CHUNK));
      const putRes = await fetch(`${host}/api/sync/blobs/${hash}/${n}?size=${bytes.byteLength}`, {
        method: 'PUT',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/octet-stream',
        },
        body: part,
      });
      if (putRes.status === 401) {
        await chrome.storage.local.set({ token: '', handle: '' });
        const err = new Error('Session expired');
        err.status = 401;
        throw err;
      }
      if (!putRes.ok) {
        const d = await putRes.json().catch(() => ({}));
        throw new Error(d.error || `Upload failed (${putRes.status})`);
      }
    }
  }

  const dims = imageDimensions(bytes, info.mime);
  const imageFile = `${hash}.${info.ext}`;
  return {
    imageFile,
    hash,
    size: bytes.byteLength,
    mime: info.mime,
    ...(dims && dims.width > 0 && dims.height > 0 ? { width: dims.width, height: dims.height } : {}),
  };
}

/** Pushes a project ensure-record + entry record via POST /api/sync/push matching Ghast's exact schema. */
async function pushEntry({ host, token, device, project, fields }) {
  const safeProject = (project || 'Inbox').trim() || 'Inbox';
  const stamp = makeStamp(device);
  const projId = (await sha256Hex('project\n' + safeProject)).slice(0, 32);
  const entryId = uuid();

  const stamps = {};
  for (const k of Object.keys(fields)) stamps[k] = stamp;

  const records = [
    {
      kind: 'project',
      id: projId,
      project: safeProject,
      fields: { name: safeProject },
      stamps: { name: stamp },
    },
    {
      kind: 'entry',
      id: entryId,
      project: safeProject,
      fields,
      stamps,
    },
  ];

  const res = await fetch(`${host}/api/sync/push`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ device, records }),
  });

  if (res.status === 401) {
    await chrome.storage.local.set({ token: '', handle: '' });
    const err = new Error('Session expired');
    err.status = 401;
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Sync failed (${res.status})`);
  if (Array.isArray(data.refused) && data.refused.some(r => r.id === entryId)) {
    throw new Error('Entry was refused by server');
  }
  return { id: entryId, project: safeProject };
}

function registerContextMenus() {
  chrome.contextMenus.removeAll(() => {
    const items = [
      { id: 'ghast-save-image', title: 'Save image to Ghast', contexts: ['image'] },
      { id: 'ghast-save-selection', title: 'Save quote to Ghast', contexts: ['selection'] },
      { id: 'ghast-save-link', title: 'Save link to Ghast', contexts: ['link'] },
      { id: 'ghast-save-page', title: 'Save page to Ghast', contexts: ['page'] },
    ];
    for (const item of items) {
      chrome.contextMenus.create(item, () => {
        void chrome.runtime.lastError;
      });
    }
  });
}

chrome.runtime.onInstalled.addListener(() => {
  registerContextMenus();
});

chrome.runtime.onStartup.addListener(() => {
  registerContextMenus();
});

/** Fetches an image, uploads its private blob, and pushes a capture entry into the user's selected collection. */
async function saveImageEntry(prefs, { srcUrl, pageUrl = '', pageTitle = '', alt = '' }) {
  const uploaded = await fetchAndUploadImage(prefs.host, prefs.token, srcUrl);
  const label = cleanText(alt || pageTitle, 300) || domainOf(pageUrl) || domainOf(srcUrl) || 'Image';
  const fields = {
    kind: 'capture',
    project: prefs.project,
    createdAt: isoNow(),
    title: label,
    label,
    body: '',
    rationale: '',
    alternatives: '',
    link: pageUrl || srcUrl,
    imageFile: uploaded.imageFile,
    tags: [],
    origin: 'manual',
    _files: {
      [uploaded.imageFile]: { hash: uploaded.hash, size: uploaded.size },
    },
    ...(uploaded.width && uploaded.height ? { width: uploaded.width, height: uploaded.height } : {}),
  };
  return pushEntry({ ...prefs, fields });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const prefs = await getPrefs();
  const pageUrl = info.pageUrl || tab?.url || '';
  const pageTitle = cleanText(tab?.title || '', 300);

  if (info.menuItemId === 'ghast-save-image') {
    const srcUrl = info.srcUrl || '';
    if (!prefs.token) {
      openShareFallback(prefs.host, { url: srcUrl || pageUrl, title: pageTitle });
      return;
    }
    try {
      await saveImageEntry(prefs, { srcUrl, pageUrl, pageTitle });
      flashBadge('✓', BADGE_EMERALD, 2200);
    } catch {
      flashBadge('!', BADGE_ERR, 1600);
      openShareFallback(prefs.host, { url: pageUrl || srcUrl, title: pageTitle });
    }
    return;
  }

  if (info.menuItemId === 'ghast-save-selection') {
    const quote = cleanText(info.selectionText || '', 10000);
    if (!quote) return;
    if (!prefs.token) {
      openShareFallback(prefs.host, { url: pageUrl, title: pageTitle, text: quote });
      return;
    }
    try {
      const label = pageTitle || domainOf(pageUrl) || 'Quote';
      const fields = {
        kind: 'text',
        project: prefs.project,
        createdAt: isoNow(),
        title: label,
        label,
        body: quote,
        rationale: '',
        alternatives: '',
        link: pageUrl,
        tags: [],
        origin: 'manual',
      };
      await pushEntry({ ...prefs, fields });
      flashBadge('✓', BADGE_EMERALD, 2200);
    } catch {
      flashBadge('!', BADGE_ERR, 1600);
      openShareFallback(prefs.host, { url: pageUrl, title: pageTitle, text: quote });
    }
    return;
  }

  if (info.menuItemId === 'ghast-save-link') {
    const linkUrl = info.linkUrl || '';
    if (!linkUrl) return;
    const linkTitle = cleanText(info.selectionText || '', 300) || domainOf(linkUrl) || linkUrl;
    if (!prefs.token) {
      openShareFallback(prefs.host, { url: linkUrl, title: linkTitle });
      return;
    }
    try {
      const fields = {
        kind: 'link',
        project: prefs.project,
        createdAt: isoNow(),
        title: linkTitle,
        label: linkTitle || linkUrl.replace(/^https?:\/\//i, ''),
        body: '',
        rationale: '',
        alternatives: '',
        link: linkUrl,
        tags: [],
        origin: 'manual',
      };
      await pushEntry({ ...prefs, fields });
      flashBadge('✓', BADGE_EMERALD, 2200);
    } catch {
      flashBadge('!', BADGE_ERR, 1600);
      openShareFallback(prefs.host, { url: linkUrl, title: linkTitle });
    }
    return;
  }

  if (info.menuItemId === 'ghast-save-page') {
    if (!pageUrl) return;
    if (!prefs.token) {
      openShareFallback(prefs.host, { url: pageUrl, title: pageTitle });
      return;
    }
    try {
      const label = pageTitle || pageUrl.replace(/^https?:\/\//i, '');
      const fields = {
        kind: 'link',
        project: prefs.project,
        createdAt: isoNow(),
        title: pageTitle || pageUrl,
        label,
        body: '',
        rationale: '',
        alternatives: '',
        link: pageUrl,
        tags: [],
        origin: 'manual',
      };
      await pushEntry({ ...prefs, fields });
      flashBadge('✓', BADGE_EMERALD, 2200);
    } catch {
      flashBadge('!', BADGE_ERR, 1600);
      openShareFallback(prefs.host, { url: pageUrl, title: pageTitle });
    }
  }
});

// Shared bridge so popup.js and content.js can save images, upload og:images, and trigger badge confirmation cleanly.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;
  if (msg.type === 'save-image') {
    (async () => {
      const prefs = await getPrefs();
      const srcUrl = typeof msg.srcUrl === 'string' ? msg.srcUrl : '';
      const pageUrl = typeof msg.pageUrl === 'string' && msg.pageUrl ? msg.pageUrl : (sender?.tab?.url || '');
      const pageTitle = cleanText(typeof msg.pageTitle === 'string' && msg.pageTitle ? msg.pageTitle : (sender?.tab?.title || ''), 300);
      const alt = cleanText(typeof msg.alt === 'string' ? msg.alt : '', 300);
      if (!srcUrl) throw new Error('Missing image URL');
      if (!prefs.token) {
        openShareFallback(prefs.host, { url: srcUrl || pageUrl, title: alt || pageTitle });
        sendResponse({ ok: false, fallback: true, error: 'Not signed in' });
        return;
      }
      const saved = await saveImageEntry(prefs, { srcUrl, pageUrl, pageTitle, alt });
      flashBadge('✓', BADGE_EMERALD, 2200);
      sendResponse({ ok: true, id: saved.id, project: saved.project });
    })().catch(err => {
      flashBadge('!', BADGE_ERR, 1600);
      sendResponse({ ok: false, error: err?.message || 'Image save failed', status: err?.status || 0 });
    });
    return true;
  }
  if (msg.type === 'upload-image') {
    (async () => {
      const prefs = await getPrefs();
      if (!prefs.token) throw new Error('Not signed in');
      const uploaded = await fetchAndUploadImage(prefs.host, prefs.token, msg.srcUrl);
      sendResponse({ ok: true, uploaded });
    })().catch(err => {
      sendResponse({ ok: false, error: err?.message || 'Image upload failed', status: err?.status || 0 });
    });
    return true;
  }
  if (msg.type === 'flash-badge') {
    flashBadge(msg.text || '✓', msg.color || BADGE_EMERALD, msg.ms || 2200);
    sendResponse({ ok: true });
    return false;
  }
  return false;
});

if (chrome.commands && chrome.commands.onCommand) {
  chrome.commands.onCommand.addListener(async command => {
    if (command !== 'quick-save-page') return;
    const prefs = await getPrefs();
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const pageUrl = tab?.url || '';
    if (!/^https?:\/\//i.test(pageUrl)) return;
    const pageTitle = cleanText(tab?.title || '', 300);
    if (!prefs.token) {
      openShareFallback(prefs.host, { url: pageUrl, title: pageTitle });
      return;
    }
    try {
      const label = pageTitle || pageUrl.replace(/^https?:\/\//i, '');
      const fields = {
        kind: 'link',
        project: prefs.project,
        createdAt: isoNow(),
        title: pageTitle || pageUrl,
        label,
        body: '',
        rationale: '',
        alternatives: '',
        link: pageUrl,
        tags: [],
        origin: 'manual',
      };
      await pushEntry({ ...prefs, fields });
      flashBadge('✓', BADGE_EMERALD, 2200);
    } catch {
      flashBadge('!', BADGE_ERR, 1600);
      openShareFallback(prefs.host, { url: pageUrl, title: pageTitle });
    }
  });
}
