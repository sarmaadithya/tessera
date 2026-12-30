// every right-click menu on the graph: click every item with the mouse, note what changed, undo, check it went back
const { TMP, launch, look, diff, start, closeAll, settle } = require('./harness.cjs'); const fs = require('fs');
const title = process.argv[2], type = process.argv[3];
(async () => { const t = await launch({ h: 980 }); const { page } = t; await t.saveTo(TMP + 'out1');
 await start(t, title); await t.menu('Graph and Results Only'); await page.waitForTimeout(500);
 if (type) { await page.click('button:has-text("Graph type")'); for (const tab of await page.locator('.gallery .tabs3 button').all()) { await tab.click(); const b = page.locator(`.thumbs button:has(span:text-is("${type}"))`); if (await b.count()) { await b.click(); break; } } await page.click('.gallery .primary'); await page.waitForTimeout(600); }
 const paper = page.locator('.canvas .paper svg').first();
 // where to click: the middle of each kind of thing
 const getSpots = () => page.evaluate(() => { const out = []; const seen = new Set(); const svg = document.querySelector('.canvas .paper svg');
   const add = (name, el) => { if (!el || seen.has(name)) return; const r = el.getBoundingClientRect(); if (!r.width && !r.height) return; seen.add(name); out.push({ name, x: r.x + r.width / 2, y: r.y + r.height / 2 }); };
   const pt = svg.querySelector('[data-point]'); add('point', pt); const bar = svg.querySelector('[data-bar]'); if (bar) { const r = [...bar.querySelectorAll('rect')].filter((q) => q.getAttribute('fill') !== 'transparent')[0]; if (r) { const b = r.getBoundingClientRect(); out.push({ name: 'bar', x: b.x + 4, y: b.y + b.height - 5 }); } else { const q = [...bar.querySelectorAll('line,path,circle')][0]?.getBoundingClientRect(); if (q) out.push({ name: 'bar', x: q.x + q.width / 2, y: q.y + q.height / 2 }); } }
   add('legend', svg.querySelector('[data-legend] text')); const T = [...svg.querySelectorAll('text')]; const s = T.find((x) => /^[*#]+$|^p[<=]/.test(x.textContent)); add('sig', s);
   const y = T.find((x) => /rotate\(-90/.test(x.getAttribute('transform') || '')); add('ytitle', y); const num = T.find((x) => /^\d+$/.test(x.textContent)); add('axis-number', num); const b = svg.getBoundingClientRect(); out.push({ name: 'background', x: b.x + 6, y: b.y + b.height - 6 }); return out; });
 const spots = await getSpots();
 const res = []; res.push = function (r) { console.log('.', r.filter(Boolean).join(' | ')); return Array.prototype.push.call(this, r); }; page.setDefaultTimeout(4000); console.log(JSON.stringify(spots));
 const open = async (s0) => { await page.keyboard.press('Escape'); if (await page.locator('.format-panel, .modal-bg').count()) await closeAll(page); const s = (await getSpots()).find((q) => q.name === s0.name) ?? s0; await page.mouse.click(s.x, s.y, { button: 'right' }); await page.waitForTimeout(160); return page.locator('.ctx-menu').count(); };
 for (const s of spots) {
   if (!(await open(s))) { res.push([s.name, 'NO MENU']); continue; }
   const items = await page.evaluate(() => [...document.querySelector('.ctx-menu').children].flatMap((e, i) => e.classList.contains('ctx-swatches') ? [{ i, kind: 'swatch', label: e.querySelector('.ctx-sw-label')?.textContent, n: e.querySelectorAll('button').length }] : e.classList.contains('ctx-item') ? [{ i, kind: e.querySelector('.ctx-arrow') ? 'sub' : 'item', label: e.textContent, off: e.disabled }] : []));
   const jobs = [];
   for (const it of items) { if (it.off) continue; if (it.kind === 'sub') { await open(s); await page.locator('.ctx-menu').first().locator('> *').nth(it.i).hover(); await page.waitForTimeout(150); const subs = await page.locator('.ctx-menu').nth(1).locator('.ctx-item').allTextContents().catch(() => []); if (!subs.length) res.push([s.name, it.label, 'SUBMENU EMPTY']); subs.forEach((l, k) => jobs.push({ ...it, sub: k, label: it.label + ' > ' + l })); } else if (it.kind === 'swatch') { jobs.push({ ...it, sw: 2, label: 'swatch ' + it.label }); jobs.push({ ...it, sw: it.n - 1, label: 'last swatch ' + it.label }); } else jobs.push(it); }
   for (const j of jobs) {
     await open(s); const before = await look(page); const m = page.locator('.ctx-menu').first().locator('> *').nth(j.i);
     try { if (j.sub !== undefined) { await m.hover(); await page.waitForTimeout(120); await page.locator('.ctx-menu').nth(1).locator('.ctx-item').nth(j.sub).click({ timeout: 2000 }); } else if (j.sw !== undefined) await m.locator('button').nth(j.sw).click({ timeout: 2000 }); else await m.click({ timeout: 2000 }); } catch (e) { res.push([s.name, j.label, 'CLICK FAILED ' + e.message.split('\n')[0]]); continue; }
     await settle(page, /PDF|PNG|TIFF|SVG|Copy graph/.test(j.label) ? 900 : 120); const after = await look(page); const d = diff(before, after); const left = await page.locator('.ctx-menu').count(); const dl = await t.dlg();
     let undo = ''; await closeAll(page);
     if (d.includes('st')) { await page.waitForTimeout(720); await t.menu('Undo'); await settle(page); const u = await look(page); if (u.st !== before.st) { undo = 'UNDO DID NOT RESTORE'; const A = JSON.parse(before.st), B = JSON.parse(u.st); undo += ' ' + Object.keys(B.g).filter((k) => JSON.stringify(A.g[k]) !== JSON.stringify(B.g[k])); } }
     if (d.includes('st') !== d.includes('g')) undo += d.includes('st') ? ' STATE ONLY' : ' PICTURE ONLY';
     res.push([s.name, j.label, d.length || dl.length ? 'ok ' + d.join(',') + (dl.length ? ' ' + JSON.stringify(dl) : '') : 'NOTHING CHANGED', undo, left ? 'MENU STAYED' : '']);
   } }
 const bad = process.argv[4] === 'all' ? res : res.filter((r) => /NOTHING|ONLY|FAILED|EMPTY|NO MENU|UNDO|STAYED/.test(r.join(' ')));
 console.log(`== ${title} ${type || ''}: ${res.length} items tried on ${spots.map((s) => s.name)}`); bad.forEach((r) => console.log('  ', r.filter(Boolean).join(' | '))); if (t.errs.length) console.log([...new Set(t.errs)].slice(0, 8)); await t.app.close(); process.exit(0); })().catch((e) => { console.log('ERR', title, type, e.message.slice(0, 500)); process.exit(1); });
