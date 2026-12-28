// Exposes a small, safe API to the page. The page never gets direct Node access.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tessera', {
  isDesktop: true,
  platform: process.platform,
  rStatus: () => ipcRenderer.invoke('r:status'),
  rCall: (cmd, args) => ipcRenderer.invoke('r:call', cmd, args),
  saveFile: (opts) => ipcRenderer.invoke('file:save', opts),
  openFile: (opts) => ipcRenderer.invoke('file:open', opts),
  exportPdf: (opts) => ipcRenderer.invoke('export:pdf', opts),
  writeBeside: (opts) => ipcRenderer.invoke('file:write-beside', opts),
  readClipboard: () => ipcRenderer.invoke('clipboard:read-text'),
  writeClipboard: (t) => ipcRenderer.invoke('clipboard:write-text', t),
  copyImage: (b64) => ipcRenderer.invoke('clipboard:image', b64),
  readFile: (opts) => ipcRenderer.invoke('file:read-binary', opts),
  recentList: () => ipcRenderer.invoke('recent:list'),
  recentOpen: (p) => ipcRenderer.invoke('recent:open', p),
  recentRemove: (p) => ipcRenderer.invoke('recent:remove', p),
  setTheme: (t) => ipcRenderer.invoke('theme:set', t),
  linkPick: () => ipcRenderer.invoke('link:pick'),
  linkRead: (p) => ipcRenderer.invoke('link:read', p),
  linkWatch: (p) => ipcRenderer.invoke('link:watch', p),
  onLinkChanged: (cb) => ipcRenderer.on('link:changed', (_e, x) => cb(x)),
  setDirty: (d) => ipcRenderer.send('doc:dirty', d),
  updateCheck: () => ipcRenderer.invoke('update:check'),
  updateState: () => ipcRenderer.invoke('update:state'),
  updateSetAuto: (on) => ipcRenderer.invoke('update:set-auto', on),
  updateInstall: () => ipcRenderer.invoke('update:install'),
  updateOpen: () => ipcRenderer.invoke('update:open'),
  onUpdate: (cb) => ipcRenderer.on('update', (_e, u) => cb(u)),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, action) => cb(action)),
  onOpenContent: (cb) => ipcRenderer.on('open-content', (_e, f) => cb(f))
});
