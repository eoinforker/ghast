// Ghast Figma plugin: exports the selected frame(s) at 2x PNG with their
// frame name, page name, and dimensions, then sends them privately to your
// Ghast account with an optional one-line why.

figma.showUI(__html__, { width: 340, height: 470, themeColors: true });

async function readSelection() {
  const nodes = figma.currentPage.selection.slice(0, 4);
  const items = [];
  for (const node of nodes) {
    if (!('exportAsync' in node)) continue;
    try {
      const bytes = await node.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: 2 } });
      items.push({
        name: node.name || 'Figma frame',
        page: figma.currentPage.name || '',
        file: figma.root.name || '',
        width: Math.round(node.width * 2),
        height: Math.round(node.height * 2),
        bytes: Array.from(bytes),
      });
    } catch (_) {
      // Skip nodes that cannot be rasterized
    }
  }
  figma.ui.postMessage({ type: 'selection', items });
}

figma.on('selectionchange', readSelection);

function hexToRgba(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a: 1 };
}

async function syncStandardsToVariables(payload) {
  if (!figma.variables || !figma.variables.createVariableCollection) {
    figma.notify('Figma Variables API is not available in this file.');
    return { ok: false, error: 'Variables API unavailable' };
  }
  const colName = payload.project ? `Ghast · ${payload.project}` : 'Ghast Standards';
  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  let col = collections.find(c => c.name === colName);
  if (!col) col = figma.variables.createVariableCollection(colName);
  const modeId = col.defaultModeId;
  const existing = new Map();
  for (const vid of col.variableIds) {
    const v = await figma.variables.getVariableByIdAsync(vid);
    if (v) existing.set(v.name, v);
  }
  const upsert = (name, type, value, desc) => {
    let v = existing.get(name);
    if (!v || v.resolvedType !== type) {
      v = figma.variables.createVariable(name, col, type);
      existing.set(name, v);
    }
    v.setValueForMode(modeId, value);
    if (desc) v.description = String(desc).slice(0, 200);
  };
  let count = 0;
  const colours = Array.isArray(payload.colours) ? payload.colours : [];
  for (const c of colours) {
    const rgba = hexToRgba(c.hex);
    if (!rgba) continue;
    const key = `color/${String(c.name || c.hex).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'swatch'}`;
    upsert(key, 'COLOR', rgba, c.note || c.role || '');
    count++;
  }
  const typeScale = Array.isArray(payload.typeScale) ? payload.typeScale : [];
  for (const t of typeScale) {
    if (!t.family) continue;
    const key = `type/${String(t.role || 'body').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    upsert(key, 'STRING', `${t.family}${t.size ? ` · ${t.size}` : ''}`, t.note || '');
    count++;
  }
  figma.notify(`Synced ${count} Ghast variable${count === 1 ? '' : 's'} into "${colName}"`);
  return { ok: true, count, collection: colName };
}

figma.ui.onmessage = async msg => {
  if (msg.type === 'init') {
    const saved = {
      host: (await figma.clientStorage.getAsync('ghast.host')) || 'https://ghast.eoinfr7.workers.dev',
      token: (await figma.clientStorage.getAsync('ghast.token')) || '',
      handle: (await figma.clientStorage.getAsync('ghast.handle')) || '',
      project: (await figma.clientStorage.getAsync('ghast.project')) || 'Inbox',
    };
    figma.ui.postMessage({ type: 'prefs', saved });
    await readSelection();
  } else if (msg.type === 'savePrefs') {
    if (typeof msg.host === 'string') await figma.clientStorage.setAsync('ghast.host', msg.host);
    if (typeof msg.token === 'string') await figma.clientStorage.setAsync('ghast.token', msg.token);
    if (typeof msg.handle === 'string') await figma.clientStorage.setAsync('ghast.handle', msg.handle);
    if (typeof msg.project === 'string') await figma.clientStorage.setAsync('ghast.project', msg.project);
  } else if (msg.type === 'syncStandards') {
    const res = await syncStandardsToVariables(msg.payload || {});
    figma.ui.postMessage({ type: 'syncedStandards', ...res });
  } else if (msg.type === 'notify') {
    figma.notify(String(msg.text || 'Kept in Ghast'));
  } else if (msg.type === 'close') {
    figma.closePlugin();
  }
};
