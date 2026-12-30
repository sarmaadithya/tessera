// files: save, save as, open, recover, quit, close the window
const { TMP, launch, start, settle } = require('./harness.cjs'); const fs = require('fs'); const T = TMP + 't5-' + Date.now(); fs.mkdirSync(T);
let ok = 0, bad = 0; const is = (n, c, x = '') => { c ? ok++ : bad++; console.log(c ? 'ok  ' : 'BAD ', n, c ? '' : x); };
(async () => { let t = await launch({}); let { page, app } = t; const dl = []; let answer = true; await page.exposeFunction('__said', (m) => dl.push(m)); const setA = (v) => page.evaluate((v) => { window.__ask = v ? 'go' : 'cancel'; }, v); await setA(true);
 const st = () => page.evaluate(() => ({ n: window.__tesseraTest.project.sheets.length, title: window.__tesseraTest.project.sheets[0].graph.title, names: window.__tesseraTest.project.sheets.map((s) => s.name), res: !!window.__tesseraTest.project.sheets[0].result, file: document.querySelector('.tb-title')?.innerText.replace(/\n/g, ' | '), toast: document.querySelector('.toast')?.innerText }));
 const title = async (v) => { if (!(await page.locator('.format-panel').count())) await page.click('.canvas-toolbar button:has-text("Format")'); await page.click('.fp-tabs button:has-text("Titles")'); await page.locator('.fp-row:has-text("Graph title") input').fill(v); await settle(page); };
 await start(t, 'Compare several groups'); is('fresh template is not dirty', !dl.length); 
 await title('one'); is('edited', /Edited/.test((await st()).file), JSON.stringify(await st()));
 await t.saveTo(T); await t.dlg(); await t.menu('Save'); await page.waitForTimeout(500); let s = await st(); is('first save asks', (await t.dlg()).length === 1); is('saved', !/Edited/.test(s.file), s.file); const f0 = fs.readdirSync(T); console.log(f0, s.file);
 await page.waitForTimeout(800); await title('two'); await t.menu('Save'); await page.waitForTimeout(500); is('second save does not ask', (await t.dlg()).length === 0); is('second save written', JSON.parse(fs.readFileSync(T + '/' + f0[0])).sheets[0].graph.title === 'two');
 await page.evaluate(() => document.activeElement?.blur()); await t.menu('Undo'); await page.waitForTimeout(300); s = await st(); is('undo after save is a change', /Edited/.test(s.file) && s.title === 'one', JSON.stringify(s));
 const T2 = T + '/two'; await t.saveTo(T2); await t.menu('Save As…'); await page.waitForTimeout(500); is('save as asks', (await t.dlg()).length === 1); is('save as wrote', fs.readdirSync(T2).length === 1);
 await title('three'); await t.menu('Save'); await page.waitForTimeout(400); is('save goes to the new file', JSON.parse(fs.readFileSync(T2 + '/' + f0[0])).sheets[0].graph.title === 'three' && JSON.parse(fs.readFileSync(T + '/' + f0[0])).sheets[0].graph.title === 'two');
 // leaving with changes
 await title('four'); await setA(false); await t.openFrom(T + '/' + f0[0]); await t.menu('Open…'); await page.waitForTimeout(600); is('open asks', dl.length === 1, dl.join()); is('no: stays', (await st()).title === 'four');
 await t.menu('Home'); await page.waitForTimeout(500); await page.click('.tpl:not(.blank) >> nth=0'); await page.waitForTimeout(600); is('template asks', dl.length === 2); await t.menu('Home'); await page.waitForTimeout(300); if (await page.locator('.home-actions').count()) await page.click('button:has-text("Back")').catch(() => {}); is('no: project still there', (await st()).title === 'four', JSON.stringify(await st()));
 await setA(true); await t.menu('Open…'); await page.waitForTimeout(900); is('yes: opens', (await st()).title === 'two', JSON.stringify(await st())); await t.menu('Home'); await page.waitForTimeout(600); is('copy offered at once', await page.locator('.recover-card').count() === 1);
 await page.click('.recover-card button'); await page.waitForTimeout(700); is('recovered', (await st()).title === 'four', JSON.stringify(await st()));
 // quit, cancel
 await app.evaluate(() => { globalThis.msgAnswer = 1; }); await app.evaluate(({ app }) => { app.quit(); }); await page.waitForTimeout(1200); is('cancel keeps it open', (await st()).title === 'four');
 await page.evaluate(() => window.tessera.rCall ? 0 : 0); await title('five'); await page.waitForTimeout(16500); const cur = fs.readdirSync(t.home); is('copy written', cur.includes('recovery-current.json'), cur.join());
 await t.menu('New Data Table…'); await page.waitForTimeout(400); await page.keyboard.press('Escape');
 const r = await page.evaluate(async () => { const k = Object.keys(window.tessera).filter((x) => /^r/.test(x)); const f = window.tessera.rCall ?? window.tessera.call; try { return JSON.stringify(await f('palettes', {})).slice(0, 60); } catch (e) { return 'ERR ' + e.message + k; } }); is('R still works after cancel', /ok":true/.test(r), r);
 // don't save
 const home = t.home; await app.evaluate(() => { globalThis.msgAnswer = 2; }); await app.close(); console.log('files', fs.readdirSync(home).filter((x) => /recov/.test(x)));
 console.log(t.errs); console.log(`== files: ${ok} ok, ${bad} bad`); process.exit(0); })().catch((e) => { console.log('ERR', e.message.slice(0, 600), `${ok} ok ${bad} bad`); process.exit(1); });
