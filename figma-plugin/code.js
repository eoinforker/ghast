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
  } else if (msg.type === 'notify') {
    figma.notify(String(msg.text || 'Kept in Ghast'));
  } else if (msg.type === 'close') {
    figma.closePlugin();
  }
};
