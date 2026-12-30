// Drives win-input.ps1; places are given as elements of the page and turned into places on the screen.
const { spawn } = require('child_process'), path = require('path'), readline = require('readline');
exports.input = async (t) => {
  const p = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'win-input.ps1')], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = readline.createInterface({ input: p.stdout }); const wait = []; lines.on('line', (l) => wait.shift()?.(l)); const next = () => new Promise((r) => wait.push(r));
  await next(); const send = async (l) => { const n = next(); p.stdin.write(l + '\n'); const r = await n; await t.page.waitForTimeout(90); return r; };
  const at = async (sel, fx = 0.5, fy = 0.5) => {
    const loc = typeof sel === 'string' ? t.page.locator(sel).first() : sel; await loc.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {}); const b = await loc.boundingBox({ timeout: 4000 });
    const w = await t.app.evaluate(({ BrowserWindow, screen }) => { const w = BrowserWindow.getAllWindows()[0], b = w.getContentBounds(); return { x: b.x, y: b.y, s: screen.getDisplayMatching(b).scaleFactor, z: w.webContents.getZoomFactor() }; });
    return [Math.round((w.x + (b.x + b.width * fx) * w.z) * w.s), Math.round((w.y + (b.y + b.height * fy) * w.z) * w.s)];
  };
  return { send, at, type: (s) => send('type ' + s), key: (k) => send('key ' + k), front: async () => (await send('front')).slice(3), click: async (s, x, y) => send('click ' + (await at(s, x, y)).join(' ')), dbl: async (s, x, y) => send('dbl ' + (await at(s, x, y)).join(' ')), right: async (s, x, y) => send('right ' + (await at(s, x, y)).join(' ')), drag: async (a, b) => send('drag ' + [...a, ...b].join(' ')), stop: () => p.stdin.end() };
};
