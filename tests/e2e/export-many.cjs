// several experiments exported at once: ways in, what is written, names, the R scripts run on their own, stopping, and nothing overwritten
const { TMP, launch, settle } = require('./harness.cjs'); const fs = require('fs'), path = require('path'); const { spawnSync } = require('child_process');
const T = TMP + 'many-' + Date.now(); fs.mkdirSync(T); const PLACE = path.join(T, 'My place'); fs.mkdirSync(PLACE);
let ok = 0, bad = 0; const is = (n, c, x = '') => { c ? ok++ : bad++; if (!c) console.log('BAD ', n, (typeof x === 'string' ? x : JSON.stringify(x) ?? '').slice(0, 700)); };
const tree = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tree(path.join(d, e.name)).map((x) => e.name + '/' + x) : [e.name])).sort();
(async () => {
  const src = JSON.parse(fs.readFileSync(path.join(__dirname, 'all-kinds.tessera'), 'utf8'));
  // two graphs in one table, two experiments with the same name, a name with signs Windows does not allow, and an empty table
  const [a, b] = src.sheets; a.views = [{ name: 'Graph 1', graph: a.graph }, { name: 'Box/plot', graph: { ...a.graph, type: 'box' } }]; a.viewIndex = 0; b.name = 'Dose: 5 µg / kg?';
  src.sheets.push({ ...JSON.parse(JSON.stringify(b)), id: 'twin' }); src.sheets.push({ ...JSON.parse(JSON.stringify(a)), id: 'empty', name: 'Nothing yet', views: undefined, analysis: null, result: null, data: { kind: 'column', groups: ['A', 'B'], values: [[], []] } });
  const file = path.join(T, 'Big project.tessera'); fs.writeFileSync(file, JSON.stringify(src));
  const t = await launch({ w: 1440, h: 950 }); const { page } = t; page.setDefaultTimeout(8000); await page.waitForSelector('.tpl, .home'); await t.openFrom(file); await t.menu('Open…'); await page.waitForSelector('.exp-item'); await settle(page, 1500);
  const N = src.sheets.length, dlg = page.locator('.export-many'), items = page.locator('.exp-item'), go = dlg.locator('button.primary'), sum = () => dlg.locator('.em-sum').innerText();
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  // ---- ways in
  await items.nth(0).click(); await items.nth(1).click({ modifiers: [mod] }); is('two are selected', /2 selected/.test(await page.locator('.pick-bar').innerText()));
  await page.screenshot({ path: T + '/picked.png' });
  await page.click('.pick-bar button:has-text("Export")'); is('the window opens with the two', /^2 experiments/.test(await sum()), await sum()); await page.keyboard.press('Escape'); is('Escape closes it and keeps the selection', !(await dlg.count()) && /2 selected/.test(await page.locator('.pick-bar').innerText()));
  await page.click('.pick-bar button:has-text("Select all")'); is('Select all', new RegExp(`^${N} selected`).test(await page.locator('.pick-bar').innerText())); await page.click('.pick-bar button:has-text("Clear")');
  await items.nth(1).click({ button: 'right' }); await page.locator('.ctx-item', { hasText: /^Export…/ }).click(); is('right-click on one', /^1 experiment,/.test(await sum()), await sum()); await dlg.locator('button:has-text("Cancel")').click();
  await page.click('.side-export'); is('the button in the sidebar takes all with numbers', new RegExp(`^${N - 1} experiments`).test(await sum()), await sum()); is('an empty table cannot be ticked', await dlg.locator('.em-row.off input:disabled').count() === 1); await dlg.locator('button:has-text("Cancel")').click();
  await t.menu('Command Bar…'); await page.waitForTimeout(300); await page.keyboard.type('export several'); await page.waitForTimeout(250); await page.keyboard.press('Enter'); await page.waitForTimeout(200); is('command bar', await dlg.count() === 1); await page.keyboard.press('Escape');
  await page.waitForTimeout(250); await t.menu('Export Experiments…'); await dlg.waitFor({ timeout: 3000 }).catch(() => {}); is('the File menu', await dlg.count() === 1);
  // ---- choices
  await dlg.locator('button:has-text("Select none")').click(); is('nothing ticked: no export', await go.isDisabled()); await dlg.locator('button:has-text("Select all")').click();
  is('R code keeps the data table', await dlg.locator('.em-tick:has-text("Data tables") input').isDisabled() && await dlg.locator('.em-tick:has-text("Data tables") input').isChecked());
  for (const f of ['SVG', 'PNG', 'TIFF']) await dlg.locator(`.em-formats label:has-text("${f}")`).click(); await dlg.locator('.em-dpi select').selectOption('150'); await page.waitForTimeout(150); await page.screenshot({ path: T + '/window.png' });
  const inside = await dlg.evaluate((n) => { const r = n.getBoundingClientRect(); return n.scrollWidth <= n.clientWidth + 1 && r.top >= 0 && r.bottom <= innerHeight; }); is('everything fits in the window', inside);
  // ---- export
  await t.openFrom(null); await go.click(); await page.waitForTimeout(300); is('no place chosen: the choices stay', await go.count() === 1 && !fs.readdirSync(PLACE).length);
  await t.openFrom(PLACE); await go.click(); const seen = await page.waitForSelector('.em-bar', { timeout: 4000 }).then(() => true, () => false); is('shows how far it is', seen); await page.waitForSelector('.export-many h3:text-is("Exported")', { timeout: 120000 }); await page.screenshot({ path: T + '/done.png' });
  is('no problems', !(await dlg.locator('.error-box').count()), await dlg.innerText()); const dir = path.join(PLACE, 'Big project - export'); is('a new folder named after the project', fs.readdirSync(PLACE).join() === 'Big project - export', fs.readdirSync(PLACE));
  const files = tree(dir); console.log(files.length, 'files'); is('one folder for each experiment', fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).length === N - 1);
  const A = a.name; for (const x of ['.pdf', '.svg', '.png', '.tif', '.R']) for (const g of ['Graph 1', 'Box-plot']) is(`${g}${x}`, files.includes(`${A}/${A} - ${g}${x}`), files.filter((f) => f.startsWith(A + '/')));
  is('one data table for the two graphs', files.filter((f) => f.startsWith(A + '/') && f.endsWith('.csv')).length === 1);
  const twins = fs.readdirSync(dir).filter((f) => f.startsWith('Dose- 5 µg - kg-')); is('same name: two folders', twins.length === 2, fs.readdirSync(dir));
  is('no empty file', files.every((f) => fs.statSync(path.join(dir, f)).size > 60)); const sig = (f) => fs.readFileSync(path.join(dir, f)).subarray(0, 4).toString('latin1');
  is('real pictures', files.every((f) => !/\.(pdf|png|tif)$/.test(f) || (f.endsWith('pdf') ? sig(f) === '%PDF' : f.endsWith('png') ? sig(f) === '\x89PNG' : /^(II|MM)/.test(sig(f)))));
  is('the two graphs differ', fs.readFileSync(path.join(dir, A, `${A} - Graph 1.svg`), 'utf8') !== fs.readFileSync(path.join(dir, A, `${A} - Box-plot.svg`), 'utf8'));
  const st = fs.readFileSync(path.join(dir, 'Statistics.csv'), 'utf8').split('\r\n'); console.log(st.length - 2, 'rows of statistics'); is('statistics of every analysis', st.length > 10 && !st.some((l) => /Running|Waiting/.test(l)), st.slice(0, 3));
  is('the project is as it was', (await page.evaluate(() => window.__tesseraTest.project.sheets[0].viewIndex ?? 0)) === 0);
  await go.click(); is('Done closes it', !(await dlg.count()));
  // ---- again: nothing overwritten; only what was asked for; the choices are remembered
  const before = fs.statSync(path.join(dir, 'Statistics.csv')).mtimeMs; await page.click('.side-export'); is('choices remembered', await dlg.locator('.em-formats input:checked').count() === 4);
  for (const f of ['SVG', 'PNG', 'TIFF']) await dlg.locator(`.em-formats label:has-text("${f}")`).click(); await dlg.locator('.em-tick:has-text("one script")').click(); await dlg.locator('.em-tick:has-text("Statistics")').click(); await go.click(); await page.waitForSelector('.export-many h3:text-is("Exported")', { timeout: 60000 }); await go.click();
  const two = path.join(PLACE, 'Big project - export 2'); is('a second folder', fs.existsSync(two) && fs.statSync(path.join(dir, 'Statistics.csv')).mtimeMs === before); if (fs.existsSync(two)) is('only PDF and data', tree(two).every((f) => /\.(pdf|csv)$/.test(f) && f !== 'Statistics.csv'), tree(two));
  // ---- stop
  await page.click('.side-export'); await dlg.locator('.em-formats label:has-text("TIFF")').click(); await dlg.locator('.em-dpi select').selectOption('600'); await go.click(); await page.waitForSelector('.em-bar'); await dlg.locator('button:has-text("Stop")').click(); await page.waitForSelector('.export-many h3:text-is("Export stopped")', { timeout: 60000 }); is('stopping says so', /The rest was not exported/.test(await dlg.innerText())); await go.click();
  // ---- the scripts on their own, in plain R
  const r = process.env.TESSERA_R || (process.platform === 'win32' ? null : spawnSync('which', ['Rscript'], { encoding: 'utf8' }).stdout.trim());
  if (r && spawnSync(r, ['-e', 'library(ggplot2)']).status === 0) { let n = 0; for (const f of files.filter((x) => x.endsWith('.R'))) { const q = spawnSync(r, ['--vanilla', path.basename(f)], { cwd: path.dirname(path.join(dir, f)), encoding: 'utf8', timeout: 90000 }); const made = path.join(dir, f.replace(/\.R$/, ' (drawn by R).pdf')); if (q.status === 0 && fs.existsSync(made)) n++; else is('runs in R: ' + f, false, (q.stderr || '').slice(-300)); } console.log(n, 'scripts ran in R'); is('scripts ran', n === files.filter((x) => x.endsWith('.R')).length); } else console.log('no R with ggplot2 here: scripts not run');
  is('no errors', !t.errs.length, t.errs); console.log(`== export-many: ${ok} ok, ${bad} bad`); console.log(T); process.exit(0);
})().catch((e) => { console.log('BAD  stopped', String(e.stack || e).slice(0, 900)); console.log(`== export-many: ${ok} ok, ${bad + 1} bad`, T); process.exit(1); });
