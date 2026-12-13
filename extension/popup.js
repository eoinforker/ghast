const $ = id => document.getElementById(id);
const DEFAULT_HOST = 'https://ghast.eoinfr7.workers.dev';

let prefs = { host: DEFAULT_HOST, token: '', handle: '', project: 'Inbox', device: '' };
let collections = ['Inbox'];
let creatingCollection = false;
let currentTab = { id: null, url: '', title: '', imageUrl: '' };

function isoNow() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID().toUpperCase();
  return String(Date.now()) + '-' + Math.random().toString(36).slice(2, 10);
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function randomDeviceId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  let suffix = '';
  for (const b of bytes) suffix += chars[b % chars.length];
  return 'ext' + suffix;
}

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url || '';
  }
}

function validCollectionName(raw) {
  const name = (raw || '').trim();
  return !!name && !name.startsWith('@') && !(name in Object.prototype);
}

function renderCollections(selected) {
  const list = [...new Set(['Inbox', ...collections.filter(validCollectionName)])];
  const rest = list.filter(n => n !== 'Inbox').sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  const ordered = ['Inbox', ...rest];
  if (selected && validCollectionName(selected) && !ordered.includes(selected)) {
    ordered.push(selected);
  }
  const select = $('project-select');
  select.replaceChildren();
  for (const name of ordered) {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    select.appendChild(opt);
  }
  select.value = ordered.includes(selected) ? selected : 'Inbox';
}

function setCreatingMode(on) {
  creatingCollection = on;
  $('col-select-row').classList.toggle('hidden', on);
  $('col-new-row').classList.toggle('hidden', !on);
  if (on) {
    $('project-new').value = '';
    $('project-new').focus();
  }
}

function renderPreview() {
  $('tab-title').textContent = currentTab.title || currentTab.url || 'Current page';
  $('tab-url').textContent = currentTab.url ? domainOf(currentTab.url) : 'No page URL';

  const hasImg = !!currentTab.imageUrl && /^https?:\/\//i.test(currentTab.imageUrl);
  $('preview').classList.toggle('has-thumb', hasImg);
  $('thumb-wrap').classList.toggle('hidden', !hasImg);
  $('img-toggle-wrap').classList.toggle('hidden', !hasImg);

  if (hasImg) {
    const img = $('thumb');
    img.onerror = () => {
      currentTab.imageUrl = '';
      renderPreview();
    };
    img.src = currentTab.imageUrl;
  }
}

function render() {
  const signed = !!prefs.token;
  $('auth').classList.toggle('hidden', signed);
  $('save').classList.toggle('hidden', !signed);
  $('acct').classList.toggle('hidden', !signed);
  $('handle').textContent = prefs.handle ? `@${prefs.handle}` : '';
  $('host').value = prefs.host || DEFAULT_HOST;
  renderCollections(prefs.project || 'Inbox');
  renderPreview();
  if (signed && !creatingCollection) {
    setTimeout(() => $('why').focus(), 20);
  }
}

/** Pulls the user's real collections from GET /api/sync/pull?since=0. */
async function loadCollections() {
  if (!prefs.token) return;
  try {
    const projects = new Set(['Inbox']);
    const archived = new Set();
    let cursor = '0';
    for (let page = 0; page < 20; page++) {
      const r = await fetch(`${prefs.host}/api/sync/pull?since=${encodeURIComponent(cursor)}&limit=500`, {
        headers: { authorization: 'Bearer ' + prefs.token },
      });
      if (r.status === 401) {
        prefs = { ...prefs, token: '', handle: '' };
        await chrome.storage.local.set({ token: '', handle: '' });
        render();
        return;
      }
      if (!r.ok) return;
      const data = await r.json().catch(() => null);
      if (!data || !Array.isArray(data.records)) break;
      for (const rec of data.records) {
        const f = rec.fields || {};
        if (f._gone === true) continue;
        if (rec.kind === 'project') {
          const name = (typeof f.name === 'string' ? f.name : rec.project || '').trim();
          if (!validCollectionName(name)) continue;
          if (f.archived === true) archived.add(name);
          else if (!f.example) projects.add(name);
        } else if (rec.kind === 'entry') {
          if (f.example === true) continue;
          const proj = (typeof f.project === 'string' ? f.project : rec.project || '').trim();
          if (validCollectionName(proj)) projects.add(proj);
        }
      }
      if (!data.more || !data.cursor || data.cursor === cursor) break;
      cursor = data.cursor;
    }
    for (const name of archived) {
      if (name !== 'Inbox') projects.delete(name);
    }
    collections = [...projects];
    await chrome.storage.local.set({ collections });
    renderCollections(prefs.project || 'Inbox');
  } catch {
    // Keep cached collections if offline.
  }
}

/** Inspects the active tab for og:image / featured image (fallback-safe on restricted tabs). */
async function inspectActiveTab(tab) {
  if (!tab || !tab.id || !/^https?:\/\//i.test(tab.url || '')) return;
  if (!chrome.scripting || !chrome.scripting.executeScript) return;
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const abs = raw => {
          if (!raw) return '';
          try {
            const u = new URL(raw, location.href);
            return /^https?:$/i.test(u.protocol) ? u.href : '';
          } catch {
            return '';
          }
        };
        const meta = sel => document.querySelector(sel)?.getAttribute('content')?.trim() || '';
        const ogImage = abs(
          meta('meta[property="og:image:secure_url"]') ||
          meta('meta[property="og:image"]') ||
          meta('meta[name="twitter:image"]') ||
          meta('meta[name="twitter:image:src"]')
        );
        let imageUrl = ogImage;
        if (!imageUrl) {
          let bestArea = 0;
          for (const img of document.querySelectorAll('img')) {
            const w = img.naturalWidth || 0;
            const h = img.naturalHeight || 0;
            if (w < 240 || h < 160) continue;
            const src = abs(img.currentSrc || img.getAttribute('src'));
            if (!src) continue;
            const area = w * h;
            if (area > bestArea) {
              bestArea = area;
              imageUrl = src;
            }
          }
        }
        const ogTitle = meta('meta[property="og:title"]') || meta('meta[name="twitter:title"]');
        return {
          imageUrl,
          title: ogTitle || document.title || '',
        };
      },
    });
    const info = results?.[0]?.result;
    if (info) {
      if (info.imageUrl) currentTab.imageUrl = info.imageUrl;
      if (info.title && !currentTab.title) currentTab.title = info.title;
      renderPreview();
    }
  } catch {
    // Restricted pages (chrome://, Chrome Web Store, PDFs) silently skip inspection.
  }
}

async function init() {
  try {
    const stored = await chrome.storage.local.get(['host', 'token', 'handle', 'project', 'device', 'collections', 'hoverSave']);
    let device = typeof stored.device === 'string' && /^[a-z0-9]{4,16}$/.test(stored.device) ? stored.device : '';
    if (!device) {
      device = randomDeviceId();
      await chrome.storage.local.set({ device });
    }
    prefs = {
      host: (stored.host || DEFAULT_HOST).trim().replace(/\/+$/, '') || DEFAULT_HOST,
      token: stored.token || '',
      handle: stored.handle || '',
      project: (stored.project || 'Inbox').trim() || 'Inbox',
      device,
    };
    if (Array.isArray(stored.collections) && stored.collections.length) {
      collections = stored.collections;
    }
    const hoverToggle = $('hover-save-toggle');
    if (hoverToggle) hoverToggle.checked = stored.hoverSave !== false;
  } catch {
    // Fallback to defaults.
  }

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      currentTab = { id: tab.id ?? null, url: tab.url || '', title: tab.title || '', imageUrl: '' };
      render();
      inspectActiveTab(tab);
    } else {
      render();
    }
  } catch {
    render();
  }

  if (prefs.token) {
    loadCollections();
  }
}

async function signIn() {
  const host = $('host').value.trim().replace(/\/+$/, '') || DEFAULT_HOST;
  const who = $('who').value.trim();
  const password = $('pass').value;
  $('auth-err').textContent = '';
  if (!who || !password) {
    $('auth-err').textContent = 'Enter email or handle, and password.';
    return;
  }
  $('signin').disabled = true;
  try {
    const r = await fetch(host + '/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: who, password }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.token) {
      $('auth-err').textContent = d.error || 'Could not sign in.';
      return;
    }
    prefs = { ...prefs, host, token: d.token, handle: d.handle || '' };
    await chrome.storage.local.set({ host: prefs.host, token: prefs.token, handle: prefs.handle });
    $('pass').value = '';
    render();
    loadCollections();
  } catch {
    $('auth-err').textContent = 'Could not reach Ghast server.';
  } finally {
    $('signin').disabled = false;
  }
}

$('signin').onclick = signIn;
$('pass').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); signIn(); }
});

$('signout').onclick = async () => {
  const { host, token } = prefs;
  if (token) {
    fetch(host + '/api/logout', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: '{}',
    }).catch(() => {});
  }
  prefs = { ...prefs, token: '', handle: '' };
  collections = ['Inbox'];
  await chrome.storage.local.set({ token: '', handle: '', collections: ['Inbox'] });
  setCreatingMode(false);
  render();
};

$('open-share').onclick = () => {
  const host = $('host').value.trim().replace(/\/+$/, '') || DEFAULT_HOST;
  chrome.tabs.create({
    url: `${host}/app/share?url=${encodeURIComponent(currentTab.url)}&title=${encodeURIComponent(currentTab.title)}`,
  });
};

$('open-app').onclick = () => {
  chrome.tabs.create({ url: `${prefs.host || DEFAULT_HOST}/app/` });
};

$('new-col-btn').onclick = () => setCreatingMode(true);
$('cancel-new-btn').onclick = () => setCreatingMode(false);
$('project-new').addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.preventDefault(); setCreatingMode(false); }
  if (e.key === 'Enter') { e.preventDefault(); $('why').focus(); }
});

$('project-select').addEventListener('change', async () => {
  const next = $('project-select').value || 'Inbox';
  prefs.project = next;
  await chrome.storage.local.set({ project: next });
});

async function keep() {
  if (!currentTab.url || !prefs.token) return;
  const rawProject = creatingCollection ? $('project-new').value : $('project-select').value;
  const project = validCollectionName(rawProject) ? rawProject.trim() : 'Inbox';
  const rationale = $('why').value.trim();
  const wantImage = !!currentTab.imageUrl && $('include-image').checked;

  prefs.project = project;
  if (!collections.includes(project)) collections = [...collections, project];
  await chrome.storage.local.set({ project, collections });
  if (creatingCollection) {
    renderCollections(project);
    setCreatingMode(false);
  }

  $('keep').disabled = true;
  $('status').className = 'status';
  $('status').textContent = wantImage ? 'Saving image & page…' : 'Saving…';

  try {
    let uploaded = null;
    if (wantImage) {
      const resp = await chrome.runtime.sendMessage({ type: 'upload-image', srcUrl: currentTab.imageUrl });
      if (resp?.ok && resp.uploaded) {
        uploaded = resp.uploaded;
      } else if (resp?.status === 401) {
        throw new Error('Session expired. Please sign in again.');
      }
      // If remote image fetch failed (hotlink/format), gracefully fall back to saving the link.
    }

    const device = prefs.device || randomDeviceId();
    const stamp = `${String(Date.now()).padStart(13, '0')}-${device}`;
    const projId = (await sha256Hex('project\n' + project)).slice(0, 32);
    const id = uuid();
    const title = (currentTab.title || currentTab.url).trim().slice(0, 300);
    const fields = {
      kind: 'link',
      project,
      createdAt: isoNow(),
      title,
      label: title || currentTab.url.replace(/^https?:\/\//i, ''),
      body: '',
      rationale,
      alternatives: '',
      link: currentTab.url,
      tags: [],
      origin: 'manual',
      ...(uploaded ? {
        imageFile: uploaded.imageFile,
        _files: { [uploaded.imageFile]: { hash: uploaded.hash, size: uploaded.size } },
        ...(uploaded.width && uploaded.height ? { width: uploaded.width, height: uploaded.height } : {}),
      } : {}),
    };
    const stamps = {};
    for (const k of Object.keys(fields)) stamps[k] = stamp;

    const records = [
      { kind: 'project', id: projId, project, fields: { name: project }, stamps: { name: stamp } },
      { kind: 'entry', id, project, fields, stamps },
    ];

    const r = await fetch(`${prefs.host}/api/sync/push`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + prefs.token,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ device, records }),
    });

    if (r.status === 401) {
      prefs = { ...prefs, token: '', handle: '' };
      await chrome.storage.local.set({ token: '', handle: '' });
      render();
      $('auth-err').textContent = 'Session expired. Please sign in again.';
      return;
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `Could not save (${r.status})`);

    $('status').className = 'status ok';
    $('status').textContent = rationale
      ? `Kept in ${project}, with its why.`
      : `Kept in ${project}.`;
    $('why').value = '';
    chrome.runtime.sendMessage({ type: 'flash-badge', text: '✓', color: '#0D7A56', ms: 2200 }).catch(() => {});
  } catch (e) {
    $('status').className = 'status err';
    $('status').textContent = e.message || 'Could not save.';
  } finally {
    $('keep').disabled = false;
  }
}

$('keep').onclick = keep;
$('why').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    keep();
  }
});
$('hover-save-toggle')?.addEventListener('change', async e => {
  await chrome.storage.local.set({ hoverSave: !!e.target.checked });
});

const shortcutKbd = $('shortcut-kbd');
if (shortcutKbd && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '')) {
  shortcutKbd.textContent = 'Ctrl+Shift+S';
}

init();
