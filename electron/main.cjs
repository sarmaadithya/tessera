// Electron main process: window, R engine, file dialogs and PDF export.
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, clipboard, nativeImage, nativeTheme, net } = require('electron');
const path = require('path');
const fs = require('fs');

const isDev = !!process.env.VITE_DEV_SERVER_URL;
const engineDir = app.isPackaged ? path.join(process.resourcesPath, 'engine') : path.join(__dirname, '..', 'engine');
const { REngine } = require(path.join(engineDir, 'rbridge.cjs'));

// A copy of R can later be bundled inside the app at Resources/R; until then the system R is used.
const engine = new REngine({ engineDir, bundledRDirs: app.isPackaged ? [path.join(process.resourcesPath, 'R')] : [] });

// Automated smoke test: TESSERA_SMOKE_OUT=/some/dir writes exports there without dialogs, then quits.
const smokeOut = process.env.TESSERA_SMOKE_OUT;
// For filming demos: TESSERA_SAVE_DIR=/some/dir answers save dialogs with that folder (nothing else changes).
const saveDir = smokeOut || process.env.TESSERA_SAVE_DIR;
// files the user chose in a save dialog: R scripts may be written next to these, and nowhere else
const chosenPaths = new Set();
async function askSavePath(opts) {
  const r = saveDir ? { canceled: false, filePath: path.join(saveDir, path.basename(opts.defaultPath)) } : await dialog.showSaveDialog(win, opts);
  if (!r.canceled && r.filePath) chosenPaths.add(r.filePath);
  return r;
}

let win;
let quitting = false; // the user chose Quit (not just closing the window)
let closing = null; // what to do once the project has been saved
// The window opens at 1190 × 775 (Adithya's chosen size), centred; after that, at whatever size and place it was last closed.
const DEFAULT_SIZE = { width: 1190, height: 775 };
const boundsFile = () => path.join(app.getPath('userData'), 'window.json');
function savedBounds() {
  try {
    const b = JSON.parse(fs.readFileSync(boundsFile(), 'utf8'));
    const { screen } = require('electron');
    // only reuse it if it still fits on a connected screen
    const area = screen.getDisplayMatching(b).workArea;
    if (b.width >= 1000 && b.height >= 640 && b.x >= area.x - 50 && b.y >= area.y - 50 && b.x + b.width <= area.x + area.width + 50 && b.y + b.height <= area.y + area.height + 50) return b;
  } catch { /* first start */ }
  return null;
}
/** The corner with Windows' window buttons: see-through, so the toolbar shows behind them. */
const titleButtons = (dark) => ({ color: '#00000000', symbolColor: dark ? '#e8e8ee' : '#33343c', height: 40 });
ipcMain.handle('window:buttons', (_e, dark) => { try { if (process.platform === 'win32') win?.setTitleBarOverlay(titleButtons(!!dark)); } catch { /* older Windows */ } });
ipcMain.handle('window:menu', (_e, at) => { const z = win?.webContents.getZoomFactor() ?? 1; Menu.getApplicationMenu()?.popup({ window: win, x: Math.round((at?.x ?? 8) * z), y: Math.round((at?.y ?? 48) * z) }); });
function createWindow() {
  const sb = smokeOut ? null : savedBounds();
  win = new BrowserWindow({
    ...(sb ?? DEFAULT_SIZE),
    minWidth: 1000,
    minHeight: 640,
    title: 'Tessera',
    // macOS look: content runs under the title bar (traffic lights inset into our toolbar), and the window
    // background is the system's translucent material, which shows through the sidebar and toolbar
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 18 }, vibrancy: 'sidebar', visualEffectState: 'followWindow', backgroundColor: '#00000000', transparent: false }
      : process.platform === 'win32'
        // Windows, the same idea: the toolbar is the title bar, with Windows' own minimise, maximise and close buttons in its corner.
        // The menus open from the menu button (or Alt), and all their shortcuts keep working.
        ? { titleBarStyle: 'hidden', titleBarOverlay: titleButtons(nativeTheme.shouldUseDarkColors), backgroundColor: '#f3f4f7' }
        : { backgroundColor: '#f3f4f7' }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  if (isDev) win.loadURL(process.env.VITE_DEV_SERVER_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.webContents.on('did-finish-load', () => { const z = readSettings().textSize; if (z && !smokeOut) win.webContents.setZoomFactor(z); if (pendingOpen) { win.webContents.send('open-content', pendingOpen); pendingOpen = null; } });
  win.on('close', (e) => {
    try { if (!smokeOut && !win.isFullScreen() && !win.isMinimized()) fs.writeFileSync(boundsFile(), JSON.stringify(win.isMaximized() ? win.getNormalBounds() : win.getBounds())); } catch { /* ignore */ }
    if (!docDirty || smokeOut) return;
    const c = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['Save', 'Cancel', 'Don’t save'], defaultId: 0, cancelId: 1, noLink: true, message: 'Do you want to save your changes?', detail: 'If you don’t save, Tessera keeps a copy that is offered on the Home screen the next time you open it.' });
    if (c === 2) return;
    e.preventDefault();
    if (c === 0) { closing = quitting ? 'quit' : 'close'; win.webContents.send('menu', 'save-and-close'); }
    quitting = false;
  });
  win.on('closed', () => { win = null; docDirty = false; });
  if (smokeOut) win.webContents.once('did-finish-load', () => runSmoke().catch((e) => { console.error('SMOKE FAIL', e); app.exit(1); }));
  // links open in the system browser, web addresses only
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}

// no graphics card draws the window (remote sessions, virtual computers): the interface leaves out its costly effects
ipcMain.handle('graphics:software', () => !/^enabled/.test(app.getGPUFeatureStatus().gpu_compositing || 'enabled'));

ipcMain.handle('r:status', async () => {
  try { return await engine.start(); } catch (e) { return { ready: false, error: e.message, rscript: engine.status.rscript }; }
});
ipcMain.handle('r:call', async (_e, cmd, args) => {
  try { return { ok: true, result: await engine.call(cmd, args) }; } catch (e) { return { ok: false, error: e.message }; }
});

// ---- recent projects, shown on the home screen (kept in the app's own settings folder)
const recentFile = () => path.join(app.getPath('userData'), 'recent.json');
function readRecent() { try { return JSON.parse(fs.readFileSync(recentFile(), 'utf8')).filter((r) => r && typeof r.path === 'string'); } catch { return []; } }
function addRecent(p) {
  try {
    const list = [{ path: p, name: path.basename(p), time: Date.now() }, ...readRecent().filter((r) => r.path !== p)].slice(0, 24);
    fs.writeFileSync(recentFile(), JSON.stringify(list));
    app.addRecentDocument(p);
  } catch { /* not critical */ }
}
ipcMain.handle('recent:list', async () => readRecent().filter((r) => fs.existsSync(r.path)).map((r) => ({ ...r, modified: fs.statSync(r.path).mtimeMs })));
// ---- the recovery copy: 'current' is the open project while it has unsaved changes, 'previous' is what was left unsaved before
const recoveryFile = (which) => path.join(app.getPath('userData'), which === 'previous' ? 'recovery-previous.json' : 'recovery-current.json');
ipcMain.handle('recovery:write', (_e, which, text) => {
  try { const f = recoveryFile(which); fs.writeFileSync(`${f}.tmp`, String(text)); fs.renameSync(`${f}.tmp`, f); return true; } catch { return false; }
});
ipcMain.handle('recovery:read', (_e, which) => { try { return fs.readFileSync(recoveryFile(which), 'utf8'); } catch { return null; } });
ipcMain.handle('recovery:clear', (_e, which) => { try { fs.rmSync(recoveryFile(which), { force: true }); return true; } catch { return false; } });
ipcMain.handle('theme:set', (_e, t) => { nativeTheme.themeSource = t === 'dark' ? 'dark' : t === 'light' ? 'light' : 'system'; return true; });

// live links: re-read a CSV/Excel file whenever it changes on disk
const watchers = new Map();
ipcMain.handle('link:watch', (e, p) => {
  if (!p || watchers.has(p)) return !!p;
  try {
    let timer = null;
    const w = fs.watch(p, () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        try { const buf = fs.readFileSync(p); e.sender.send('link:changed', { path: p, base64: buf.toString('base64'), mtime: fs.statSync(p).mtimeMs }); } catch { /* file being replaced */ }
      }, 400);
    });
    watchers.set(p, w);
    return true;
  } catch { return false; }
});
ipcMain.handle('link:read', (_e, p) => { try { const buf = fs.readFileSync(p); return { base64: buf.toString('base64'), mtime: fs.statSync(p).mtimeMs }; } catch (err) { return { error: String(err.message || err) }; } });
ipcMain.handle('link:pick', async () => {
  const r = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'Data files', extensions: ['csv', 'tsv', 'txt', 'xlsx', 'xls'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0]; const buf = fs.readFileSync(p);
  return { path: p, name: path.basename(p), base64: buf.toString('base64'), mtime: fs.statSync(p).mtimeMs };
});

ipcMain.handle('recent:remove', async (_e, p) => { try { fs.writeFileSync(recentFile(), JSON.stringify(readRecent().filter((r) => r.path !== p))); } catch { /* ignore */ } return true; });
// opens a file from the recent list only (the page cannot ask for arbitrary paths)
ipcMain.handle('recent:open', async (_e, p) => {
  if (!readRecent().some((r) => r.path === p) || !fs.existsSync(p)) return null;
  addRecent(p); if (/\.tessera$/i.test(p)) projectPaths.add(p);
  return { path: p, name: path.basename(p), base64: fs.readFileSync(p).toString('base64') };
});

ipcMain.handle('file:save', async (_e, { defaultName, content, encoding, filters }) => {
  const r = await askSavePath({ defaultPath: defaultName, filters });
  if (r.canceled || !r.filePath) return null;
  safeWrite(r.filePath, encoding === 'base64' ? Buffer.from(content, 'base64') : content);
  if (r.filePath.endsWith('.tessera')) { addRecent(r.filePath); projectPaths.add(r.filePath); }
  return r.filePath;
});
// Save (⌘S) writes to the project's own file; only files opened or saved by the user in this session can be written this way
// Each is kept with a fingerprint of what was last read or written, so a change made elsewhere (another computer, a synced folder) is noticed.
const fingerprint = (data) => require('crypto').createHash('sha1').update(data).digest('hex');
const projectPaths = { known: new Map(), has(p) { return this.known.has(p); }, add(p) { try { this.known.set(p, fingerprint(fs.readFileSync(p))); } catch { this.known.set(p, null); } } };
/** Write a file so that the old one stays whole until the new one is complete, also when the disk is full or the computer stops. */
function safeWrite(p, data) {
  const tmp = `${p}.saving`, full = (e) => ['ENOSPC', 'EDQUOT', 'EIO', 'EFBIG'].includes(e.code);
  try { fs.writeFileSync(tmp, data); fs.renameSync(tmp, p); return; } catch (e) { fs.rmSync(tmp, { force: true }); if (full(e) || e.code === 'ENOENT') throw e; }
  // a folder that takes no new files, or a file that another program holds: write into the file itself, and put the old text back if that fails
  let old = null; try { old = fs.readFileSync(p); } catch { /* a new file */ }
  try { fs.writeFileSync(p, data); } catch (e) { if (old) { try { fs.writeFileSync(p, old); } catch { /* it was not writable at all */ } } throw e; }
}
ipcMain.handle('project:save', (_e, { path: p, content, force }) => {
  if (!projectPaths.has(p) || !fs.existsSync(path.dirname(p))) return null; // the folder is gone: ask where to save
  const was = projectPaths.known.get(p);
  if (!force && was && fs.existsSync(p) && fingerprint(fs.readFileSync(p)) !== was) return { changed: true };
  safeWrite(p, content);
  projectPaths.known.set(p, fingerprint(content));
  addRecent(p);
  return p;
});
ipcMain.on('window:close', () => { const c = closing; closing = null; docDirty = false; if (c === 'install') installUpdate(); else if (c === 'quit') app.quit(); else if (win) win.close(); });

ipcMain.handle('file:read-binary', async (_e, { filters }) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters });
  if (r.canceled || !r.filePaths.length) return null;
  if (/\.tessera$/i.test(r.filePaths[0])) { addRecent(r.filePaths[0]); projectPaths.add(r.filePaths[0]); }
  return { path: r.filePaths[0], name: path.basename(r.filePaths[0]), base64: fs.readFileSync(r.filePaths[0]).toString('base64') };
});

// R code exported with a graph or figure: plain file names, written beside (or in a folder beside) a file the user just saved
ipcMain.handle('file:write-beside', (_e, { basePath, folder, files }) => {
  if (!chosenPaths.has(basePath)) return { error: 'not a saved file' };
  const clean = (n) => String(n).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^\.+/, '').slice(0, 120) || 'file';
  let dir = path.dirname(basePath);
  if (folder) { dir = path.join(dir, clean(folder)); fs.mkdirSync(dir, { recursive: true }); }
  const written = [];
  for (const f of files || []) { const p = path.join(dir, clean(f.name)); fs.writeFileSync(p, String(f.content ?? '')); written.push(p); }
  return { dir, written };
});
// Export of several experiments: the user chooses a place once, and Tessera makes a new folder there. Files go into that folder only.
const exportFolders = new Set();
const plainName = (n) => String(n ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^\.+/, '').replace(/[. ]+$/, '').slice(0, 120) || 'file';
function newExportFolder(parent, name) {
  const base = path.join(parent, plainName(name));
  for (let k = 1; k < 1000; k++) { // never into a folder that is already there
    const dir = k === 1 ? base : `${base} ${k}`;
    try { fs.mkdirSync(dir); exportFolders.add(dir); return dir; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  return null;
}
ipcMain.handle('export:folder', async (_e, { name }) => {
  const r = saveDir ? { canceled: false, filePaths: [saveDir] } : await dialog.showOpenDialog(win, { title: 'Choose where to save the exported folder', buttonLabel: 'Export Here', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths?.[0]) return null;
  return newExportFolder(r.filePaths[0], name);
});
ipcMain.handle('export:folder-write', async (_e, { dir, folder, name, content, base64, svg, widthPx, heightPx }) => {
  if (!exportFolders.has(dir)) throw new Error('not an export folder');
  const to = folder ? path.join(dir, plainName(folder)) : dir;
  fs.mkdirSync(to, { recursive: true });
  fs.writeFileSync(path.join(to, plainName(name)), svg ? await svgToPdf(svg, widthPx, heightPx) : base64 !== undefined ? Buffer.from(base64, 'base64') : String(content ?? ''));
  return true;
});
ipcMain.handle('export:folder-show', (_e, dir) => { if (exportFolders.has(dir)) void shell.openPath(dir); return true; });
ipcMain.handle('clipboard:read-text', () => clipboard.readText());
ipcMain.handle('clipboard:write-text', (_e, t) => { clipboard.writeText(String(t ?? '')); return true; });
ipcMain.handle('clipboard:image', (_e, b64) => { clipboard.writeImage(nativeImage.createFromBuffer(Buffer.from(b64, 'base64'))); return true; });

let docDirty = false;
ipcMain.on('doc:dirty', (_e, d) => { docDirty = !!d; if (win) win.setDocumentEdited(docDirty); });

// Double-clicking a .tessera file in Finder, or choosing one from File ▸ Open Recent
let pendingOpen = null;
function openPath(p) {
  try {
    const f = p.endsWith('.tessera') ? { path: p, name: path.basename(p), content: fs.readFileSync(p, 'utf8') } : { path: p, name: path.basename(p), base64: fs.readFileSync(p).toString('base64') };
    addRecent(p); if (/\.tessera$/i.test(p)) projectPaths.add(p);
    if (win && !win.webContents.isLoading()) win.webContents.send('open-content', f); else { pendingOpen = f; if (!win && app.isReady()) createWindow(); }
  } catch (e) { dialog.showErrorBox('Could not open file', String(e)); }
}
app.on('open-file', (e, p) => { e.preventDefault(); openPath(p); });

// Windows and Linux: double-clicking a project while Tessera is open starts a second copy; hand the file to the first one
if (process.platform !== 'darwin' && !process.env.TESSERA_SMOKE_OUT) {
  if (!app.requestSingleInstanceLock()) app.quit();
  else app.on('second-instance', (_e, argv) => {
    const f = argv.find((a) => /\.tessera$/i.test(a));
    if (f) openPath(f);
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
}

const GUIDE_URL = 'https://github.com/sarmaadithya/tessera/blob/main/docs/USER_GUIDE.md';
function buildMenu() {
  // with the window closed (Mac), a menu command opens it again first
  const send = (a) => () => { if (win) win.webContents.send('menu', a); else { createWindow(); win.webContents.once('did-finish-load', () => setTimeout(() => win && win.webContents.send('menu', a), 600)); } };
  const template = [
    ...(process.platform === 'darwin' ? [{ label: app.name, submenu: [
      { role: 'about', label: 'About Tessera' }, { label: 'Check for Updates…', click: () => checkForUpdates(true) }, { label: 'Acknowledgements…', click: send('acknowledgements') }, { type: 'separator' },
      { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    { label: 'File', submenu: [
      { label: 'New Experiment…', accelerator: 'CmdOrCtrl+N', click: send('new') },
      { label: 'Open…', accelerator: 'CmdOrCtrl+O', click: send('open') },
      { label: 'Home', accelerator: 'CmdOrCtrl+Shift+H', click: send('home') },
      { role: 'recentDocuments', submenu: [{ role: 'clearRecentDocuments' }] },
      { type: 'separator' },
      { label: 'Save', accelerator: 'CmdOrCtrl+S', click: send('save') },
      { label: 'Save As…', accelerator: 'CmdOrCtrl+Shift+S', click: send('save-as') },
      { label: 'Import CSV or Excel…', accelerator: 'CmdOrCtrl+I', click: send('import') },
      { label: 'Export Experiments…', accelerator: 'CmdOrCtrl+Shift+E', click: send('export-many') },
      { label: 'Share as Read-Only Web Page…', click: send('share') },
      { type: 'separator' },
      { label: 'Copy Graph as Picture', accelerator: 'CmdOrCtrl+Shift+C', click: send('copy-graph') },
      { type: 'separator' },
      { role: 'close' },
      ...(process.platform === 'darwin' ? [] : [{ type: 'separator' }, { role: 'about', label: 'About Tessera' }, { role: 'quit', label: 'Exit' }]),
    ] },
    { label: 'Edit', submenu: [
      { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: send('undo') },
      { label: 'Redo', accelerator: 'Shift+CmdOrCtrl+Z', click: send('redo') },
      { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' },
      { label: 'Paste Transposed', accelerator: 'Shift+CmdOrCtrl+V', click: send('paste-transposed') },
      { role: 'selectAll' }
    ] },
    { label: 'Analyze', submenu: [
      { label: 'Analyze This Table…', click: send('analyze') },
      { type: 'separator' },
      { label: 'Transform…', click: send('transform') },
      { label: 'Normalize…', click: send('normalize') },
      { label: 'Identify Outliers…', click: send('outliers') },
      { label: 'Remove Baseline…', click: send('baseline') },
      { label: 'Smooth, Differentiate or Integrate…', click: send('curve') },
      { label: 'Transpose…', click: send('transpose') },
      { type: 'separator' },
      { label: 'Simulate Data / Monte Carlo…', click: send('simulate') },
      { label: 'Power and Sample Size…', click: send('power') },
      { label: 'Correct P Values Across Analyses…', click: send('adjust') },
      { label: 'Write Methods Paragraph', click: send('methods') },
      { type: 'separator' },
      { label: 'R Console', accelerator: 'CmdOrCtrl+Shift+R', click: send('rconsole') },
      { label: 'Connect an AI Agent…', click: send('agent') }
    ] },
    { label: 'Insert', submenu: [
      { label: 'New Layout (Figure)', click: send('layout') }
    ] },
    { label: 'View', submenu: [
      { label: 'Command Bar…', accelerator: 'CmdOrCtrl+K', click: send('command') },
      { label: 'Toggle Sidebar', accelerator: 'CmdOrCtrl+Alt+S', click: send('sidebar') },
      { type: 'separator' },
      { label: 'Data and Graph', accelerator: 'CmdOrCtrl+1', click: send('view-split') },
      { label: 'Data Only', accelerator: 'CmdOrCtrl+2', click: send('view-data') },
      { label: 'Graph and Results Only', accelerator: 'CmdOrCtrl+3', click: send('view-graph') },
      { label: 'Graph Below Data', accelerator: 'CmdOrCtrl+4', click: send('view-stack') },
      { label: 'Experiment Notes', accelerator: 'CmdOrCtrl+Shift+N', click: send('notes') },
      { type: 'separator' },
      { label: 'Appearance', submenu: [
        { label: 'Light', click: send('theme-light') }, { label: 'Dark', click: send('theme-dark') }, { label: process.platform === 'darwin' ? 'Match Mac' : 'Match the System', click: send('theme-auto') },
        { type: 'separator' }, { label: 'Visual Effects On or Off', click: send('effects') }
      ] },
      { type: 'separator' },
      { label: 'Larger Text and Buttons', accelerator: 'CmdOrCtrl+Plus', click: () => textSize(1) },
      { label: 'Smaller Text and Buttons', accelerator: 'CmdOrCtrl+-', click: () => textSize(-1) },
      { label: 'Usual Size', accelerator: 'CmdOrCtrl+0', click: () => textSize(0) },
      { label: 'Larger (=)', accelerator: 'CmdOrCtrl+=', visible: false, acceleratorWorksWhenHidden: true, click: () => textSize(1) },
      { type: 'separator' }, { role: 'togglefullscreen' }, ...(isDev ? [{ role: 'toggleDevTools' }] : [])
    ] },
    { role: 'windowMenu' },
    { role: 'help', submenu: [
      { label: 'User Guide', click: () => shell.openExternal(GUIDE_URL) },
      { label: 'Quick Tour of Tessera', click: send('tour') },
      { label: 'What’s New in Tessera', click: send('whats-new') },
      { label: 'Check for Updates…', click: () => checkForUpdates(true) },
      { label: 'Watch the Intro Video', click: send('video') },
      { label: 'Watch the R Code Video', click: send('video-r') },
      { type: 'separator' },
      { label: 'Acknowledgements…', click: send('acknowledgements') }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

ipcMain.handle('file:open', async (_e, { filters }) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters });
  if (r.canceled || !r.filePaths.length) return null;
  const p = r.filePaths[0];
  return { path: p, name: path.basename(p), content: fs.readFileSync(p, 'utf8') };
});

// Vector PDF export: render the SVG in a hidden window and print it at the exact graph size.
ipcMain.handle('export:pdf', async (_e, { svg, widthPx, heightPx, defaultName }) => {
  const r = await askSavePath({ defaultPath: defaultName, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return null;
  const pdfWin = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  const html = `<!doctype html><html><head><style>@page{size:${widthPx}px ${heightPx}px;margin:0}html,body{margin:0;padding:0}svg{display:block}</style></head><body>${svg}</body></html>`;
  await pdfWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const data = await pdfWin.webContents.printToPDF({
    printBackground: true,
    preferCSSPageSize: true,
    margins: { marginType: 'none' }
  });
  pdfWin.destroy();
  fs.writeFileSync(r.filePath, data);
  return r.filePath;
});

async function runSmoke() {
  const js = (code) => win.webContents.executeJavaScript(code);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(4000);
  // the first-run tour would sit over the window: mark it seen and close it
  await js(`localStorage.setItem('tessera.tourSeen', '1'); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`);
  await wait(500);
  const status = await js('window.tessera.rStatus()');
  await wait(2000); await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`); await wait(300);
  console.log('SMOKE R status:', JSON.stringify(status));
  fs.writeFileSync(path.join(smokeOut, 'window0.png'), (await win.webContents.capturePage()).toPNG());
  console.log('SMOKE view:', await js(`document.querySelector('.segmented .on')?.textContent + ' | ' + document.querySelector('.main')?.innerText.slice(0, 200).replace(/\\n/g, ' / ')`));
  // real mouse clicks (not element.click()), so a menu hidden behind something else fails the test
  const clickReal = async (selector, text) => {
    const r = await js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((b) => !${JSON.stringify(text ?? '')} || b.textContent.trim().startsWith(${JSON.stringify(text ?? '')})); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
    if (!r) { console.log('SMOKE missing', selector, text ?? ''); return false; }
    win.webContents.sendInputEvent({ type: 'mouseMove', x: r.x, y: r.y });
    win.webContents.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    win.webContents.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    return true;
  };
  await clickReal('.exp-head h2, .exp-head'); await wait(300); // first click only focuses the window
  for (const label of ['PDF', 'SVG', 'PNG']) {
    await clickReal('.canvas-toolbar .menuwrap > button', 'Export');
    await wait(400);
    await clickReal('.canvas-toolbar .dropmenu button', label);
    await wait(2500);
  }
  // figure: add this graph, then export the figure in every format
  await clickReal('.exp-head button', 'Add to figure'); await wait(1500);
  for (const label of ['PDF', 'SVG', 'PNG', 'PowerPoint']) { await clickReal('.layout-view .row-btns button', label); await wait(3000); }
  fs.writeFileSync(path.join(smokeOut, 'figure.png'), (await win.webContents.capturePage()).toPNG());
  await js(`document.querySelector('.tb-more')?.click()`); await wait(300);
  await js(`[...document.querySelectorAll('.dropmenu button')].find(b => b.textContent.startsWith('Save'))?.click()`); // Save project
  await wait(1000);
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(smokeOut, 'window.png'), img.toPNG());
  // a second view: the graph of the third table, if there is one (shows marks from several analyses)
  await js(`(() => { document.querySelector('.modal-bg')?.click(); const items = document.querySelectorAll('.exp-item'); (items[2] ?? items[0])?.click(); })()`);
  await wait(3000);
  fs.writeFileSync(path.join(smokeOut, 'window2.png'), (await win.webContents.capturePage()).toPNG());
  console.log('SMOKE files:', fs.readdirSync(smokeOut).join(', '));
  app.exit(0);
}

// ---------------------------------------------------------------- updates
// Tessera looks for a newer release on GitHub when it starts and once a day (it sends nothing about the user or their
// data; it can be switched off). A new version is offered, and downloads and installs only once the user chooses so.
// An unsigned Mac build can't replace itself, so it shows that an update is available and opens the download page.
const REPO = 'sarmaadithya/tessera';
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const readSettings = () => { try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; } };
// the size of the whole interface (View menu); graphs keep their real size in exports
const SIZES = [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6];
const textSize = (step) => { if (!win) return; const now = SIZES.indexOf(readSettings().textSize ?? 1); const z = step ? SIZES[Math.max(0, Math.min(SIZES.length - 1, (now < 0 ? 2 : now) + step))] : 1; win.webContents.setZoomFactor(z); writeSettings({ textSize: z }); };
const writeSettings = (patch) => { try { fs.writeFileSync(settingsFile(), JSON.stringify({ ...readSettings(), ...patch })); } catch { /* ignore */ } };
const updatesOn = () => readSettings().checkUpdates !== false;
let update = { state: 'idle' };
let manualCheck = false; // the person asked for this check, so its outcome is always shown
const tellUpdate = (u) => { update = u; win && !win.isDestroyed() && win.webContents.send('update', u); };
const newer = (a, b) => { const pa = String(a).replace(/^v/, '').split(/[.-]/).map(Number), pb = String(b).replace(/^v/, '').split(/[.-]/).map(Number); for (let i = 0; i < 3; i++) { if ((pa[i] || 0) > (pb[i] || 0)) return true; if ((pa[i] || 0) < (pb[i] || 0)) return false; } return false; };
// Updating from inside the app (download, then install on restart) need a properly signed app:
// on Windows always, on a Mac only when it is signed with a Developer ID (ad hoc builds get the notice instead).
let autoUpd = null;
let macSigned = null;
function macDeveloperSigned() {
  if (macSigned !== null) return macSigned;
  try {
    const appPath = path.resolve(process.execPath, '..', '..', '..');
    const out = require('child_process').spawnSync('codesign', ['-dv', '--verbose=2', appPath], { encoding: 'utf8' });
    macSigned = /Authority=Developer ID Application/.test(String(out.stderr || '') + String(out.stdout || ''));
  } catch { macSigned = false; }
  return macSigned;
}
// Linux: the AppImage replaces its own file, the .deb asks for the password and installs the new package
const linuxPackage = () => !!process.env.APPIMAGE || fs.existsSync(path.join(process.resourcesPath, 'package-type'));
function getAutoUpdater() {
  if (autoUpd) return autoUpd;
  if (process.platform === 'linux' ? !linuxPackage() : process.platform !== 'win32' && !macDeveloperSigned()) return null;
  try {
    autoUpd = require('electron-updater').autoUpdater;
    autoUpd.autoDownload = false; autoUpd.autoInstallOnAppQuit = true;
    autoUpd.on('update-available', (i) => offer({ version: i.version, full: true, notes: String(i.releaseNotes || '').slice(0, 60000) }));
    autoUpd.on('download-progress', (p) => { const percent = Math.floor(p.percent || 0); if (update.state === 'downloading' && percent !== update.percent) tellUpdate({ ...update, percent }); });
    autoUpd.on('update-downloaded', (i) => tellUpdate({ state: 'ready', version: i.version }));
    autoUpd.on('update-not-available', () => { if (manualCheck) tellUpdate({ state: 'none', version: app.getVersion() }); });
    autoUpd.on('error', (e) => { if (manualCheck || update.state === 'downloading') tellUpdate({ state: 'error', error: String(e && e.message || e) }); });
  } catch { autoUpd = null; }
  return autoUpd;
}
// a version the user skipped is not mentioned again, unless they check themselves
function offer(u) { if (manualCheck || readSettings().skipVersion !== u.version) tellUpdate({ state: 'available', manual: manualCheck, ...u }); }
async function checkForUpdates(manual = false) {
  if (!app.isPackaged || smokeOut) { if (manual) tellUpdate({ state: 'none', version: app.getVersion(), dev: true }); return; }
  // already downloaded or on its way: nothing to look for (asked for, it is shown again)
  if (update.state === 'ready' || update.state === 'downloading') { if (manual) tellUpdate({ ...update, manual: true }); return; }
  manualCheck = manual;
  if (manual) tellUpdate({ state: 'checking', manual: true });
  const u = getAutoUpdater();
  if (u) { try { await u.checkForUpdates(); } catch { /* the 'error' event above reports it */ } return; }
  try {
    const r = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'Tessera', Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    const rel = await r.json();
    if (rel.tag_name && newer(rel.tag_name, app.getVersion())) offer({ version: String(rel.tag_name).replace(/^v/, ''), url: rel.html_url, notes: String(rel.body || '').slice(0, 60000) });
    else if (manual) tellUpdate({ state: 'none', version: app.getVersion() });
  } catch (e) { if (manual) tellUpdate({ state: 'error', error: String(e.message || e) }); }
}
function startUpdateChecks() {
  if (!updatesOn()) return;
  setTimeout(() => checkForUpdates(false), 2000);
  setInterval(() => { if (updatesOn()) checkForUpdates(false); }, 24 * 3600 * 1000);
}
ipcMain.handle('update:check', () => checkForUpdates(true));
ipcMain.handle('update:state', () => ({ ...update, auto: updatesOn(), version: app.getVersion(), platform: process.platform, full: !!getAutoUpdater() }));
ipcMain.handle('update:set-auto', (_e, on) => { writeSettings({ checkUpdates: !!on }); if (on) checkForUpdates(false); return true; });
ipcMain.handle('update:install', () => {
  if (!getAutoUpdater() || update.state !== 'ready') return false;
  if (docDirty) {
    const c = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['Save and restart', 'Cancel', 'Don’t save'], defaultId: 0, cancelId: 1, noLink: true, message: 'Do you want to save your changes before Tessera restarts?', detail: 'If you don’t save, Tessera keeps a copy that is offered on the Home screen after the update.' });
    if (c === 1) return false;
    if (c === 0) { closing = 'install'; win.webContents.send('menu', 'save-and-close'); return true; }
    docDirty = false;
  }
  setImmediate(installUpdate);
  return true;
});
const installUpdate = () => getAutoUpdater().quitAndInstall();
ipcMain.handle('update:download', () => {
  const u = getAutoUpdater(); if (!u || update.state !== 'available') return false;
  writeSettings({ skipVersion: null });
  tellUpdate({ state: 'downloading', version: update.version, percent: 0 });
  u.downloadUpdate().catch(() => { /* the 'error' event reports it */ });
  return true;
});
ipcMain.handle('update:skip', (_e, v) => { writeSettings({ skipVersion: String(v) }); if (update.state === 'available') update = { state: 'idle' }; return true; });
ipcMain.handle('update:open', () => { const url = update.url && update.url.startsWith(`https://github.com/${REPO}/`) ? update.url : `https://github.com/${REPO}/releases/latest`; shell.openExternal(url); return true; });

// ---------------------------------------------------------------- R console
// A second R process for the console, so long or broken code there never holds up the analyses. It starts in the
// user's home folder, so relative paths in their code mean what they would in R.
const consoleEngine = new REngine({ engineDir, script: 'console_engine.R', timeoutMs: 60 * 60 * 1000, cwd: require('os').homedir(),
  bundledRDirs: app.isPackaged ? [path.join(process.resourcesPath, 'R')] : [] });
ipcMain.handle('console:call', async (_e, cmd, args) => {
  try { return { ok: true, result: await consoleEngine.call(cmd, args) }; } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('console:restart', async () => { try { await consoleEngine.restart(); return true; } catch { return false; } });
async function svgToPdf(svg, widthPx, heightPx) {
  const pdfWin = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  const html = `<!doctype html><html><head><style>@page{size:${widthPx}px ${heightPx}px;margin:0}html,body{margin:0;padding:0}svg{display:block}</style></head><body>${svg}</body></html>`;
  await pdfWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const data = await pdfWin.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { marginType: 'none' } });
  pdfWin.destroy();
  return data;
}
// tessera_export() in the console and export_graph for agents: graph files only, to a full path
ipcMain.handle('console:write-export', async (_e, { path: p, base64, svg, widthPx, heightPx }) => {
  try {
    if (typeof p !== 'string' || !path.isAbsolute(p) || !/\.(pdf|svg|png|tiff?)$/i.test(p)) return { ok: false, error: 'Give a full path ending in .pdf, .svg, .png or .tiff' };
    if (!fs.existsSync(path.dirname(p))) return { ok: false, error: `The folder ${path.dirname(p)} does not exist` };
    fs.writeFileSync(p, /\.pdf$/i.test(p) ? await svgToPdf(svg, widthPx, heightPx) : Buffer.from(base64 || '', 'base64'));
    return { ok: true };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});

// tessera_export_all(), tessera_save() and tessera_open(): full paths given in the console
ipcMain.handle('console:export-folder', (_e, { parent, name }) => {
  if (typeof parent !== 'string' || !path.isAbsolute(parent) || !fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) return { error: `The folder ${parent} does not exist` };
  try { const dir = newExportFolder(parent, name); return dir ? { dir } : { error: 'Tessera could not make a folder there' }; } catch (e) { return { error: String(e.message || e) }; }
});
ipcMain.handle('console:save-project', (_e, { path: p, content, over }) => {
  if (typeof p !== 'string' || !path.isAbsolute(p) || !/\.tessera$/i.test(p)) return { error: 'Give a full path ending in .tessera' };
  if (!fs.existsSync(path.dirname(p))) return { error: `The folder ${path.dirname(p)} does not exist` };
  if (!over && fs.existsSync(p)) return { exists: true };
  try { safeWrite(p, content); addRecent(p); projectPaths.add(p); return { path: p }; } catch (e) { return { error: String(e.message || e) }; }
});
ipcMain.handle('console:open-project', (_e, { path: p }) => {
  if (typeof p !== 'string' || !path.isAbsolute(p) || !/\.tessera$/i.test(p)) return { error: 'Give a full path ending in .tessera' };
  if (!fs.existsSync(p)) return { error: `There is no file ${p}` };
  try { const base64 = fs.readFileSync(p).toString('base64'); addRecent(p); projectPaths.add(p); return { path: p, name: path.basename(p), base64 }; } catch (e) { return { error: String(e.message || e) }; }
});

// ---------------------------------------------------------------- agent connection (optional, off by default)
const { createAgentServer } = require('./agent.cjs');
const { codexBlock, withCodexBlock } = require('./codex-config.cjs');
const agentTools = require(path.join(engineDir, 'agent-tools.cjs'));
const pendingAgent = new Map();
let agentSeq = 0;
const agentServer = createAgentServer({
  version: app.getVersion(),
  toolsModule: agentTools,
  onActivity: () => sendAgentState(),
  call: (tool, args) => new Promise((resolve, reject) => {
    if (!win || win.isDestroyed()) return reject(new Error('Tessera has no window open'));
    const id = ++agentSeq;
    const timer = setTimeout(() => { pendingAgent.delete(id); reject(new Error('Tessera took too long to answer')); }, 30 * 60 * 1000);
    pendingAgent.set(id, { resolve, reject, timer });
    win.webContents.send('agent:call', { id, tool, args });
  })
});
ipcMain.on('agent:reply', (_e, id, r) => {
  const p = pendingAgent.get(id); if (!p) return;
  pendingAgent.delete(id); clearTimeout(p.timer);
  if (r && r.ok) p.resolve(r.content || []); else p.reject(new Error((r && r.error) || 'Failed'));
});
const AGENT_PORT = 47815;
let agentError = null;
const newKey = () => require('crypto').randomBytes(24).toString('base64url');
const bridgePath = () => path.join(engineDir, 'mcp-stdio.cjs');
const claudeConfigPath = () => process.platform === 'linux' ? path.join(process.env.XDG_CONFIG_HOME || path.join(app.getPath('home'), '.config'), 'Claude', 'claude_desktop_config.json') : process.platform === 'win32' ? path.join(process.env.APPDATA || '', 'Claude', 'claude_desktop_config.json') : path.join(app.getPath('home'), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
function agentState() {
  const s = readSettings();
  const on = !!s.agentOn && agentServer.running();
  const port = agentServer.port || s.agentPort || AGENT_PORT;
  const url = `http://127.0.0.1:${port}/mcp`;
  const token = s.agentToken || '';
  // an AppImage is unpacked to another place each time it runs, so agents start the AppImage itself (linux-start.sh)
  const desktopEntry = { command: process.env.APPIMAGE || process.execPath, args: process.env.APPIMAGE ? ['--tessera-mcp'] : [bridgePath()], env: { ELECTRON_RUN_AS_NODE: '1', TESSERA_MCP_URL: url, TESSERA_MCP_TOKEN: token } };
  const q = (x) => (process.platform === 'win32' ? `"${x}"` : `'${x}'`);
  return {
    on, port, url, token, clients: on ? agentServer.clients() : 0, error: agentError || undefined,
    claudeDesktop: JSON.stringify({ mcpServers: { tessera: desktopEntry } }, null, 2),
    claudeCode: `claude mcp add --scope user --transport http tessera ${url} --header ${q(`Authorization: Bearer ${token}`)}`,
    codex: codexBlock(desktopEntry),
    stdio: { command: desktopEntry.command, args: desktopEntry.args, env: desktopEntry.env },
    generic: `Address: ${url}\nTransport: Streamable HTTP (JSON-RPC over POST)\nHeader: Authorization: Bearer ${token}\n\nFor agents that start tools as a program:\n${JSON.stringify(desktopEntry, null, 2)}`,
    configPath: claudeConfigPath()
  };
}
function sendAgentState() { if (win && !win.isDestroyed()) win.webContents.send('agent:state', agentState()); }
async function startAgent() {
  const s = readSettings();
  agentError = null;
  try {
    if (!s.agentToken) writeSettings({ agentToken: newKey() });
    const port = await agentServer.start(s.agentPort || AGENT_PORT, readSettings().agentToken);
    if (port !== s.agentPort) writeSettings({ agentPort: port });
  } catch (e) { agentError = String(e.message || e); }
}
ipcMain.handle('agent:state', () => agentState());
ipcMain.handle('agent:set', async (_e, { on, newToken }) => {
  if (newToken) { writeSettings({ agentToken: newKey() }); agentServer.setToken(readSettings().agentToken); }
  writeSettings({ agentOn: !!on });
  if (on) await startAgent(); else agentServer.stop();
  const st = agentState(); sendAgentState(); return st;
});
// "Add Tessera to ChatGPT": the settings file shared by the ChatGPT desktop app and Codex (keeping a copy of the old one)
ipcMain.handle('agent:add-chatgpt', async () => {
  try {
    const dir = process.env.CODEX_HOME || path.join(app.getPath('home'), '.codex'), f = path.join(dir, 'config.toml');
    if (!fs.existsSync(dir)) return { ok: false, error: 'No ChatGPT or Codex settings were found on this computer. Open the ChatGPT desktop app once and try again, or add Tessera by hand with the steps below.' };
    const old = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    if (old) fs.writeFileSync(f + '.before-tessera', old);
    fs.writeFileSync(f, withCodexBlock(old, agentState().codex));
    return { ok: true, path: f };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});
// "Add Tessera to Claude Desktop": put Tessera into Claude Desktop's own settings file (keeping a copy of the old one)
ipcMain.handle('agent:add-claude', async () => {
  try {
    const f = claudeConfigPath();
    let cfg = {};
    if (fs.existsSync(f)) {
      const raw = fs.readFileSync(f, 'utf8');
      try { cfg = raw.trim() ? JSON.parse(raw) : {}; } catch { return { ok: false, error: `Claude Desktop’s settings file could not be read (${f}). Copy the settings by hand instead.` }; }
      fs.writeFileSync(f + '.before-tessera', raw);
    } else if (!fs.existsSync(path.dirname(f))) return { ok: false, error: 'Claude Desktop does not seem to be installed on this computer (its settings folder is missing).' };
    const entry = JSON.parse(agentState().claudeDesktop).mcpServers.tessera;
    cfg.mcpServers = { ...(cfg.mcpServers || {}), tessera: entry };
    fs.writeFileSync(f, JSON.stringify(cfg, null, 2));
    return { ok: true, path: f };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});

app.whenReady().then(() => {
  app.setAboutPanelOptions({ applicationName: 'Tessera', applicationVersion: app.getVersion(), copyright: 'Made by Adithya Sarma. Free software under the GPL-3.0-or-later. We collect no data: no accounts, no tracking.', credits: 'Statistics by R (R Core Team) and its packages, with Electron, React and other open-source software. Full list: Acknowledgements in the Tessera menu.' });
  engine.start().catch(() => {}); // warm up R in the background
  buildMenu();
  createWindow();
  const arg = process.argv.find((a) => /\.tessera$/i.test(a));
  if (arg) openPath(arg);
  startUpdateChecks();
  if (readSettings().agentOn && !smokeOut) startAgent().then(sendAgentState);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { engine.stop(); consoleEngine.stop(); agentServer.stop(); });


// ---- voice control (trial): sound comes in, words go back to the window; neither is kept. Only there when the listening parts are inside the app (or TESSERA_VOICE names their folder)
const voiceDir = () => { const d = process.env.TESSERA_VOICE || path.join(process.resourcesPath || '', 'voice'); return fs.existsSync(path.join(d, 'model', 'tokens.txt')) ? d : null; };
let voice = null, voiceReady = null;
ipcMain.handle('voice:here', () => !!voiceDir());
ipcMain.handle('voice:start', async () => {
  const d = voiceDir(); if (!d) return { error: 'The listening parts are missing.' };
  if (process.platform === 'darwin' && !process.env.TESSERA_VOICE_TEST) { const ok = await require('electron').systemPreferences.askForMediaAccess('microphone'); if (!ok) return { error: 'mic' }; }
  if (!voice) {
    const p = voice = require('electron').utilityProcess.fork(path.join(__dirname, 'voice.cjs'), [d], { serviceName: 'Tessera listening', stdio: 'ignore' });
    voiceReady = new Promise((done) => {
      p.on('message', (x) => { if (x.ready) done({ ok: true }); else if (x.error) done({ error: x.error }); else win?.webContents.send('voice', x); });
      p.on('exit', () => { if (voice === p) voice = null; done({ error: 'Listening stopped.' }); win?.webContents.send('voice', { ended: true }); });
    });
  }
  const r = await voiceReady; if (r.ok) voice?.postMessage({ reset: true }); return r;
});
ipcMain.handle('voice:stop', () => { voice?.postMessage({ reset: true }); });
ipcMain.on('voice:sound', (_e, x) => { voice?.postMessage({ sound: x }); });
app.on('will-quit', () => voice?.kill());
