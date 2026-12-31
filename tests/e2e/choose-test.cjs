// "Choose a test…": all tests are listed, none is picked or run before the user presses Run
const { TMP, launch, start, settle } = require('./harness.cjs');
(async () => { let ok = 0, bad = 0; const is = (n, v, x) => { if (v) ok++; else { bad++; console.log('BAD ', n, x ?? ''); } };
 const t = await launch({ h: 1000, w: 1500 }); const { page } = t; page.setDefaultTimeout(8000);
 const st = () => page.evaluate(() => { const T = window.__tesseraTest, s = T.project.sheets.find((q) => q.id === T.id); return { all: JSON.stringify([s.analysis, (s.extra ?? []).map((e) => e.analysis)]), n: (s.analysis ? 1 : 0) + (s.extra ?? []).length, last: s.extra?.length ? s.extra.at(-1).analysis : s.analysis, err: (s.extra?.length ? s.extra.at(-1).resultError : s.resultError) ?? null, res: !!(s.extra?.length ? s.extra.at(-1).result : s.result) }; });
 const open = async () => { await page.locator('.add-card .quick button', { hasText: 'Choose a test…' }).click(); await page.locator('.test-list').waitFor(); };
 let shot = 0;
 for (const title of ['Compare several groups', 'Two factors', 'Dose–response curve', 'Survival', 'new:Counts of outcomes', 'new:Several samples per animal', 'new:Many measures per animal', 'new:Shares of a whole']) {
  await start(t, title); await t.menu('Graph and Results Only'); await settle(page, 500);
  while (await page.locator('.card-x').count()) { await page.locator('.card-x').first().click(); await page.waitForTimeout(350); }
  const s0 = await st(); is(title + ': starts without an analysis', s0.n === 0, s0.all);
  await open(); await page.waitForTimeout(500); is(title + ': the list runs nothing', (await st()).n === 0, (await st()).all); if (shot < 2) await page.screenshot({ path: `${TMP}/choose${shot++}.png` });
  await page.locator('.add-card button', { hasText: 'Cancel' }).click(); is(title + ': Cancel', (await st()).n === 0 && !(await page.locator('.test-list').count()));
  await open(); const names = await page.locator('.test-list button').allInnerTexts(); await page.locator('.add-card button', { hasText: 'Cancel' }).click();
  for (const name of names) { try {
   await open(); await page.locator('.test-list button').filter({ hasText: name }).and(page.locator(`button:text-is(${JSON.stringify(name)})`)).click(); await page.waitForTimeout(250);
   is(`${title}, ${name}: picking it runs nothing`, (await st()).n === 0, (await st()).all); if (name === 'Paired t test' || name === 'Two-way ANOVA') await page.screenshot({ path: `${TMP}/picked-${name.slice(0, 3)}.png` });
   if (name === names[0]) { await page.locator('.add-card button', { hasText: 'Choose another test' }).click(); is(title + ': back to the list', await page.locator('.test-list').count()); await page.locator(`.test-list button:text-is(${JSON.stringify(name)})`).click(); }
   await page.locator('.add-card button.primary', { hasText: 'Run' }).click(); await page.waitForTimeout(400); for (let i = 0; i < 120; i++) { const s = await st(); if (s.res || s.err) break; await page.waitForTimeout(150); }
   const s = await st(); is(`${title}, ${name}: runs after Run`, s.n === 1 && (s.res || s.err) && !(await page.locator('.test-list').count()), s); if (s.err) console.log('note', title, '|', name, '|', s.err.slice(0, 120)); if (t.errs.length) is(`${title}, ${name}: no errors`, false, t.errs.splice(0).join(' ').slice(0, 200));
   await page.locator('.card-x').first().click(); await page.waitForTimeout(250);
  } catch (e) { is(`${title}, ${name}`, false, e.message.split('\n')[0]); await page.locator('.add-card button', { hasText: 'Cancel' }).click({ timeout: 800 }).catch(() => {}); while (await page.locator('.card-x').count()) { await page.locator('.card-x').first().click(); await page.waitForTimeout(300); } } }
 }
 // settings before running, next to an analysis that is there already, and from the menu
 await start(t, 'Compare several groups'); await t.menu('Graph and Results Only'); await settle(page, 500); while (await page.locator('.card-x').count()) { await page.locator('.card-x').first().click(); await page.waitForTimeout(350); }
 await page.locator('.add-card .quick button').first().click(); await page.waitForTimeout(1500); const before = await st();
 await open(); await page.locator('.test-list button', { hasText: /one.sample t/i }).first().click(); await page.locator('.add-card label', { hasText: 'Hypothetical value' }).locator('input').fill('2'); await page.locator('.add-card label', { hasText: 'Hypothetical value' }).locator('input').press('Tab');
 is('the first analysis stays as it is', (await st()).all === before.all); await page.locator('.add-card button.primary').click(); await page.waitForTimeout(1500); const a = await st(); is('a second analysis with my own setting', a.n === before.n + 1 && a.last.test === 'one_sample' && a.last.mu === 2, a.all);
 // tables for repeated measurements: no test runs by itself, the one that fits is suggested
 for (const [kind, box, want] of [['Compare groups', null, 'Repeated-measures ANOVA'], ['Two factors', 'the same animals', 'Two-way RM ANOVA']]) {
  await t.menu('Home'); await page.waitForTimeout(400); await page.click('.tpl.blank'); await page.locator('.nx-card', { hasText: kind }).first().click(); if (box) await page.locator('.nx-toggle', { hasText: box }).locator('input').check(); else await page.locator('.nx-chips button, .nx button', { hasText: /same (animals|subjects)|paired|before/i }).first().click();
  await page.locator('.nx-go .primary').click(); await page.waitForTimeout(900); const c = await st(); is(kind + ', repeated: nothing runs', c.n === 0, c.all); const sug = await page.locator('.quick .suggested').innerText().catch(() => ''); is(kind + ', repeated: the test that fits is suggested', sug.includes(want), sug);
 }
 // the Analyze button
 for (const [w, h] of [[1500, 1000], [1000, 700]]) { await t.app.evaluate(({ BrowserWindow }, z) => BrowserWindow.getAllWindows()[0].setContentSize(z[0], z[1]), [w, h]); await start(t, 'Compare several groups'); await t.menu('Graph Below the Table').catch(() => {}); await settle(page, 700);
  const seen = () => page.evaluate(() => { const c = document.querySelector('.cards .card'); const b = c.getBoundingClientRect(); return [Math.round(b.top), Math.round(Math.min(b.bottom, innerHeight) - b.top), innerHeight]; }); const b = page.locator('[data-tour="analyze"]'); const v = await b.boundingBox(); is(`${w}: Analyze is in view`, v && v.x >= 0 && v.x + v.width <= w, v); await b.click(); await page.waitForTimeout(900); const q = await seen(); is(`${w}: Analyze shows the results`, q[0] >= 0 && q[1] > 80, q); }
 await page.screenshot({ path: TMP + '/analyze.png' });
 // a second graph of the same data
 await start(t, 'Compare several groups'); await page.locator('.viewtabs .vt-add').first().click(); await page.locator('.canvas-toolbar button', { hasText: 'Graph type' }).click(); await page.waitForTimeout(400); await page.screenshot({ path: TMP + '/type.png' });
 console.log(`== choose a test: ${ok} ok, ${bad} bad`); process.exit(0); })();
