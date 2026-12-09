import { contextBridge, ipcRenderer, webUtils } from 'electron';

// The only door between the windows and the rest of the app.
contextBridge.exposeInMainWorld('ghast', {
  call: (method: string, ...args: unknown[]) => ipcRenderer.invoke('ghast', method, ...args),
  on: (channel: string, fn: (...args: unknown[]) => void) => {
    const allowed = ['state', 'route', 'menu', 'island:state', 'recording:stop', 'arena:progress'];
    if (!allowed.includes(channel)) return () => {};
    const wrapped = (_e: unknown, ...args: unknown[]) => fn(...args);
    ipcRenderer.on(channel, wrapped);
    return () => ipcRenderer.removeListener(channel, wrapped);
  },
  pathOf: (file: File) => webUtils.getPathForFile(file),
  /** Carries one of the archive's files out of the window. Call inside a dragstart. */
  dragOut: (file: string) => ipcRenderer.send('ghast:drag', file),
});
