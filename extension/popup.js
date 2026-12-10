const $ = id => document.getElementById(id);
const DEFAULT_HOST = 'https://ghast.eoinfr7.workers.dev';
let prefs = { host: DEFAULT_HOST, token: '', project: 'Inbox' };
let currentTab = { url: '', title: '' };

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function uuid() {
  return crypto.randomUUID ? crypto.randomUUID().toUpperCase() : String(Date.now()) + '-' + Math.random().toString(36).slice(2, 10);
}

function render() {
  const signed = !!prefs.token;
  $('auth').classList.toggle('hidden', signed);
  $('save').classList.toggle('hidden', !signed);
  $('signout').classList.toggle('hidden', !signed);
  $('host').value = prefs.host || DEFAULT_HOST;
  $('project').value = prefs.project || 'Inbox';
  $('tab-title').textContent = currentTab.title || currentTab.url || 'Current page';
  $('tab-url').textContent = currentTab.url || '';
}

async function init() {
  try {
    const stored = await chrome.storage.local.get(['host', 'token', 'project']);
    prefs = { host: stored.host || DEFAULT_HOST, token: stored.token || '', project: stored.project || 'Inbox' };
  } catch { /* fallback to defaults */ }
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) currentTab = { url: tab.url || '', title: tab.title || '' };
  } catch { /* no tab permission */ }
  render();
}

$('signin').onclick = async () => {
  const host = $('host').value.trim().replace(/\/+$/, '') || DEFAULT_HOST;
  const who = $('who').value.trim();
  const password = $('pass').value;
  $('auth-err').textContent = '';
  if (!who || !password) { $('auth-err').textContent = 'Enter email/handle and password.'; return; }
  $('signin').disabled = true;
  try {
    const r = await fetch(host + '/api/signin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(who.includes('@') ? { email: who, password } : { handle: who, password }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.token) { $('auth-err').textContent = d.error || 'Could not sign in.'; return; }
    prefs = { ...prefs, host, token: d.token };
    await chrome.storage.local.set(prefs);
    render();
  } catch {
    $('auth-err').textContent = 'Could not reach Ghast server.';
  } finally {
    $('signin').disabled = false;
  }
};

$('signout').onclick = async () => {
  prefs = { ...prefs, token: '' };
  await chrome.storage.local.set({ token: '' });
  render();
};

$('open-share').onclick = () => {
  const host = ($('host').value.trim().replace(/\/+$/, '') || DEFAULT_HOST);
  chrome.tabs.create({ url: `${host}/app/share?url=${encodeURIComponent(currentTab.url)}&title=${encodeURIComponent(currentTab.title)}` });
};

$('open-app').onclick = () => {
  chrome.tabs.create({ url: `${prefs.host || DEFAULT_HOST}/app/` });
};

async function keep() {
  if (!currentTab.url || !prefs.token) return;
  const project = ($('project').value || 'Inbox').trim() || 'Inbox';
  const rationale = $('why').value.trim();
  prefs.project = project;
  await chrome.storage.local.set({ project });
  $('keep').disabled = true;
  $('status').className = 'status';
  $('status').textContent = 'Saving…';
  try {
    const stamp = String(Date.now()).padStart(13, '0') + '-ext00001';
    const projId = (await sha256Hex('project\n' + project)).slice(0, 32);
    const id = uuid();
    const fields = {
      kind: 'link',
      project,
      createdAt: new Date().toISOString(),
      title: currentTab.title || currentTab.url,
      label: currentTab.title || currentTab.url.replace(/^https?:\/\//i, ''),
      link: currentTab.url,
      rationale,
      origin: 'manual',
    };
    const stamps = {};
    for (const k of Object.keys(fields)) stamps[k] = stamp;
    const records = [
      { kind: 'project', id: projId, project, fields: { name: project }, stamps: { name: stamp } },
      { kind: 'entry', id, project, fields, stamps },
    ];
    const r = await fetch(`${prefs.host}/api/sync/push`, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + prefs.token, 'content-type': 'application/json' },
      body: JSON.stringify({ records }),
    });
    if (!r.ok) {
      const e = await r.json().catch(() => ({}));
      throw new Error(e.error || 'Could not save (' + r.status + ')');
    }
    $('status').textContent = rationale ? `Kept in ${project}, with its why.` : `Kept in ${project}.`;
    $('why').value = '';
  } catch (e) {
    $('status').className = 'status err';
    $('status').textContent = e.message || 'Could not save.';
  } finally {
    $('keep').disabled = false;
  }
}

$('keep').onclick = keep;
$('why').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); keep(); }
});

init();
