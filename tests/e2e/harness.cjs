// harness: the real app under a virtual display, with file dialogs answered by the test
const { _electron } = require('playwright-core'); const fs = require('fs'), path = require('path');
// TESSERA_EXE: an installed or packed Tessera; otherwise this checkout (after npx vite build) with Electron from node_modules
const os = require('os'), ROOT = path.resolve(__dirname, '..', '..'), EXE = process.env.TESSERA_EXE;
const TMP = exports.TMP = path.join(process.env.TESSERA_TEST_OUT || path.join(os.tmpdir(), 'tessera-e2e')).replace(/\\/g, '/') + '/'; fs.mkdirSync(TMP, { recursive: true });
// a test never listens to the room: a file with nothing in it stands in for the microphone
const silence = () => { const f = require('path').join(require('os').tmpdir(), 'tessera-silence.wav'), n = 32000, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40); require('fs').writeFileSync(f, b); return f; };
exports.launch = async ({ file, w = 1440, h = 900, real = false, args = [], home: keep } = {}) => {
  const home = keep ?? fs.mkdtempSync(path.join(os.tmpdir(), 'tessera-home-')); if (!keep) fs.writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ checkUpdates: false }));
  const app = await _electron.launch({ executablePath: EXE || require('electron'), args: [...(process.platform === 'linux' ? ['--no-sandbox', '--disable-gpu'] : []), '--user-data-dir=' + home, ...(args.some((a) => a.includes('fake-audio')) ? [] : ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + silence()]), ...args, ...(EXE ? [] : [ROOT]), ...(file ? [file] : [])], env: { ...process.env, ...(process.platform === 'linux' ? { HOME: home } : {}), ELECTRON_DISABLE_SECURITY_WARNINGS: '1' } });
  const page = await app.firstWindow(); const errs = [];
  // right after the start the main process can be too busy to answer: ask again
  const ask = app.evaluate.bind(app); app.evaluate = async (...a) => { for (let k = 0; ; k++) { try { return await ask(...a); } catch (e) { if (k > 4 || !/garbage collected/.test(String(e))) throw e; await new Promise((r) => setTimeout(r, 500)); } } };
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + (e.stack || e).toString().slice(0, 400)));
  page.on('console', (m) => { if (m.type() === 'error' || /Warning:/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 300)); });
  await app.evaluate(({ dialog, BrowserWindow }, s) => { BrowserWindow.getAllWindows()[0].setSize(s.w, s.h); if (s.real) return;
    globalThis.saveTo = null; globalThis.openFrom = null; globalThis.dlg = [];
    dialog.showSaveDialog = async (...a) => { const o = a[a.length - 1]; const p = globalThis.saveTo ? globalThis.saveTo + '/' + (o.defaultPath || 'x').split(/[\\/]/).pop() : null; globalThis.dlg.push(['save', o.defaultPath, p]); return p ? { canceled: false, filePath: p } : { canceled: true }; };
    dialog.showOpenDialog = async () => { globalThis.dlg.push(['open', globalThis.openFrom]); return globalThis.openFrom ? { canceled: false, filePaths: [globalThis.openFrom] } : { canceled: true, filePaths: [] }; };
    dialog.showMessageBox = async (...a) => { globalThis.dlg.push(['msg', a[a.length - 1].message]); return { response: globalThis.msgAnswer ?? 0 }; }; dialog.showMessageBoxSync = (...a) => { globalThis.dlg.push(['msgs', a[a.length - 1].message]); return globalThis.msgAnswer ?? 2; };
  }, { w, h, real });
  // what shrinks away after closing is only a picture (data-ghost, src/Look.tsx): the tests look at what is really there
  const noGhosts = () => { const go = () => { const sweep = () => document.querySelectorAll('[data-ghost]').forEach((x) => x.remove()); new MutationObserver(sweep).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-ghost'] }); }; if (document.documentElement) go(); else document.addEventListener('DOMContentLoaded', go); };
  await page.addInitScript(noGhosts); await page.evaluate(noGhosts).catch(() => {});
  await page.addInitScript(() => { window.__tesseraTest = {};
    // Tessera's own questions are answered by the tests: window.__ask is 'go', 'cancel' or 'leave' (someone else answers)
    window.__ask ??= 'go'; const see = () => { const m = document.querySelector('.modal.ask'); if (!m || m.dataset.seen) return; m.dataset.seen = '1'; if (window.__ask === 'leave') return; window.__said?.(m.innerText); const b = [...m.querySelectorAll('button')].find((x) => (window.__ask === 'cancel' ? /^Cancel$/ : /^(Delete|Continue without saving)$/).test(x.textContent)); setTimeout(() => b?.click(), 30); };
    document.addEventListener('DOMContentLoaded', () => new MutationObserver(see).observe(document.body, { childList: true, subtree: true })); localStorage.setItem('tessera.tourSeen', '1'); }); { const v = await app.evaluate(({ app }) => app.getVersion()); await page.addInitScript((v) => localStorage.setItem('tessera.lastVersion', v), v); } if (real) { const { width, height } = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workAreaSize); console.log('screen', width, height); } await page.reload(); await page.waitForTimeout(1500);
  const saveTo = (d) => { fs.mkdirSync(d, { recursive: true }); return app.evaluate((_e, d) => { globalThis.saveTo = d; }, d); };
  const openFrom = (f) => app.evaluate((_e, f) => { globalThis.openFrom = f; }, f);
  const menu = (label) => app.evaluate(({ Menu }, l) => { const f = (m) => { for (const i of m.items) { if (i.label === l && i.click) return i; if (i.submenu) { const r = f(i.submenu); if (r) return r; } } }; const i = f(Menu.getApplicationMenu()); if (!i) return false; i.click(); return true; }, label);
  return { app, page, errs, saveTo, openFrom, menu, home, dlg: () => app.evaluate(() => globalThis.dlg.splice(0)) };
};
const hash = (s) => require('crypto').createHash('md5').update(s).digest('hex').slice(0, 8);
exports.hash = hash;
// what the person sees: the graph (without selection marks), panels, dialogs and messages
exports.look = async (page) => page.evaluate(() => {
  const T = window.__tesseraTest ?? {}, s = T.project?.sheets.find((q) => q.id === T.id) ?? T.project?.sheets[0]; const st = s ? JSON.stringify({ d: s.data, g: s.graph, x: s.excluded, a: s.analysis, e: (s.extra ?? []).map((q) => [q.analysis, q.mark]), m: s.mark, n: s.notes, v: s.viewIndex, name: s.name, ns: T.project.sheets.length, L: T.project.layouts, star: T.project.starScale }) : '';
  const svg = document.querySelector('.canvas .paper svg'); let g = '';
  if (svg) { const c = svg.cloneNode(true); c.querySelectorAll('[stroke="#2f7cf6"],[fill="transparent"]').forEach((n) => n.remove()); g = c.innerHTML.replace(/ style="[^"]*"/g, ''); }
  const vis = (q) => [...document.querySelectorAll(q)].filter((n) => n.offsetParent !== null || n.getClientRects().length).map((n) => n.textContent.slice(0, 60)).join('|');
  return { st, g, toast: vis('.toast'), modal: vis('.modal-bg > *, .cmd-bg > *'), edit: vis('.inline-edit, .note-edit') || (document.activeElement?.tagName === 'TEXTAREA' || document.activeElement?.tagName === 'INPUT' ? 'focus' : ''), fmt: vis('.format-panel h4, .inspector-head'), rows: document.querySelectorAll('.dropmenu').length };
});
// wait until nothing changes any more
exports.settle = async (page, min = 120, max = 3000) => { await page.waitForTimeout(min); let p = ''; for (let t = 0; t < max; t += 80) { const n = JSON.stringify(await exports.look(page)); if (n === p) return; p = n; await page.waitForTimeout(80); } };
exports.diff = (a, b) => Object.keys(a).filter((k) => a[k] !== b[k]);
exports.closeAll = async (page) => { for (let i = 0; i < 4; i++) { await page.keyboard.press('Escape'); for (const q of ['.look-close-none', '.modal-foot button >> nth=0', '.wbtns button >> nth=0', '.format-panel .inspector-head .close, .edit-panel .close', '.format-panel .inspector-head button[title="Close"]']) { const l = page.locator(q); if (await l.count() && await l.first().isVisible()) { await l.first().click({ timeout: 800 }).catch(() => {}); } } if (!(await page.locator('.modal-bg, .format-panel').count())) break; } };
exports.start = async (t, title) => { const { page } = t; await page.keyboard.press('Escape'); await t.menu('Home'); await page.waitForTimeout(500); if (title.startsWith('new:')) { await page.click('.tpl.blank'); await page.click(`.nx-card:has(b:text-is("${title.slice(4)}"))`); await page.click('.nx-chips button:has-text("With example data")'); await page.click('.nx-go .primary'); } else await page.click(`.tpl:has(b:text-is("${title}"))`); await page.waitForTimeout(1200); if (await page.locator('.tour').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
  for (let i = 0; i < 60 && await page.locator('.shimmer, .canvas-note:has-text("Running")').count(); i++) await page.waitForTimeout(250); };
