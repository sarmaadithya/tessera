// Looks for faults that a person sees at once: words cut off, words on top of words, things covered, things crooked in their row. Runs inside the page.
window.__audit = () => {
  const out = [], vis = (n) => n.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) && n.getClientRects().length, W = innerWidth, H = innerHeight;
  const name = (n) => `${n.tagName.toLowerCase()}${n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`, say = (n) => (n.value || n.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 34);
  const where = (n) => name(n.closest('.modal,.inspector,.side-panel,.sidebar,.toolbar,.dropmenu,.ctx-menu,.card,.exp-data,.canvas-toolbar,.cmd,.nx,.rconsole,.con,.voice-cap,.tour-card,.home') ?? document.body);
  const add = (k, n, x = '') => out.push(`${k} | ${where(n)} | ${name(n)} | ${say(n)}${x ? ' | ' + x : ''}`);
  const cv = document.createElement('canvas').getContext('2d'), wide = (n, t) => { const s = getComputedStyle(n); cv.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; cv.letterSpacing = s.letterSpacing; return cv.measureText(t).width; };
  const skip = (n) => n.closest('svg, .paper, table.grid, .exp-thumb, .ground, [aria-hidden=true], pre, .con-out, .cm-editor');
  // 1. fields and drop-downs: does the value fit?
  for (const n of document.querySelectorAll('select, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file])')) {
    if (!vis(n) || skip(n)) continue; const s = getComputedStyle(n), t = n.tagName === 'SELECT' ? n.selectedOptions[0]?.textContent ?? '' : n.value || n.placeholder; if (!t) continue;
    let room = n.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); if (n.type === 'number' && s.appearance !== 'textfield') room -= document.documentElement.classList.contains('not-mac') ? 0 : 14;
    const w = wide(n, t); if (w > room + 1.5 && !(n.tagName === 'INPUT' && n.type !== 'number' && n.value)) add('CUT', n, `${Math.round(w)} in ${Math.round(room)}`);
  }
  // 2. words: cut off, broken buttons, outside their box
  const leaves = [];
  for (const n of document.querySelectorAll('body *')) {
    if (skip(n) || /^(SELECT|OPTION|OPTGROUP|SCRIPT|STYLE|INPUT|TEXTAREA)$/.test(n.tagName) || !vis(n)) continue; const own = [...n.childNodes].filter((c) => c.nodeType === 3 && c.textContent.trim()); if (!own.length) continue;
    const s = getComputedStyle(n), r0 = document.createRange(); r0.setStartBefore(own[0]); r0.setEndAfter(own[own.length - 1]); const rects = [...r0.getClientRects()].filter((q) => q.width > 1); if (!rects.length) continue;
    const L = Math.min(...rects.map((q) => q.left)), R = Math.max(...rects.map((q) => q.right)), T = Math.min(...rects.map((q) => q.top)), B = Math.max(...rects.map((q) => q.bottom));
    if (n.scrollWidth > n.clientWidth + 1 && n.clientWidth && /hidden|clip/.test(s.overflowX) && !n.title && !n.closest('[title]') && !n.closest('.canvas-toolbar > .muted')) add('CUT', n, `${n.scrollWidth} in ${n.clientWidth}`);
    const b = n.closest('button, .chip, .seg'); if (b && b.tagName === 'BUTTON') { const lines = new Set(rects.map((q) => Math.round(q.top / 6))).size; if (lines > 1 && !b.closest('.tpl, .nx-card, .mb-card, .test-list, .look-card, .home-actions, .palette, .exp-item, .cmd-item, .setrow, .recent-item, .ctx-menu')) add('BROKEN BUTTON', b); const q = b.getBoundingClientRect(); if (L < q.left - 1 || R > q.right + 1 || T < q.top - 2 || B > q.bottom + 2) add('OUT OF BUTTON', b); }
    // clipped by a box that does not scroll sideways
    for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p); if (/hidden|clip/.test(o.overflowX) || (/auto|scroll/.test(o.overflowY) && p.scrollWidth <= p.clientWidth + 1)) { const q = p.getBoundingClientRect(); if ((R > q.right + 1.5 || L < q.left - 1.5) && s.textOverflow !== 'ellipsis' && o.textOverflow !== 'ellipsis') { add('CUT BY BOX', n, name(p)); } break; } }
    if ((R > W + 1 || L < -1) && !n.closest('.sidebar')) add('OUTSIDE WINDOW', n);
    if (B > 0 && T < H && R > 0 && L < W) leaves.push({ n, L, R, T, B });
  }
  // 3. words on words: both can be seen at the place where they meet
  const alpha = (c) => { const m = c.match(/[\d.]+/g)?.map(Number) ?? []; return c.startsWith('rgba') || c.includes('/') ? m[m.length - 1] ?? 1 : c === 'transparent' ? 0 : 1; };
  const solid = (n, stop) => { for (let p = n; p && p !== stop; p = p.parentElement) { const s = getComputedStyle(p); if (alpha(s.backgroundColor) > 0.7 || s.backgroundImage.includes('gradient') || (s.backdropFilter && s.backdropFilter !== 'none' && alpha(s.backgroundColor) > 0.3)) return true; } return false; };
  const clip = (l) => { let { L, R, T, B } = l; for (let p = l.n.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p); if (o.overflowY !== 'visible' || o.overflowX !== 'visible') { const q = p.getBoundingClientRect(); L = Math.max(L, q.left); R = Math.min(R, q.right); T = Math.max(T, q.top); B = Math.min(B, q.bottom); } if (o.position === 'fixed') break; } return { ...l, L, R, T, B }; };
  const seen = leaves.map(clip).filter((l) => l.R - l.L > 3 && l.B - l.T > 5).sort((a, b) => a.T - b.T);
  for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length && seen[j].T < seen[i].B; j++) {
    const a = seen[i], b = seen[j], x = Math.min(a.R, b.R) - Math.max(a.L, b.L), y = Math.min(a.B, b.B) - Math.max(a.T, b.T); if (x < 3 || y < 4 || a.n.contains(b.n) || b.n.contains(a.n)) continue; if ([a.n, b.n].every((n) => getComputedStyle(n).display === 'inline') && a.n.closest('p, div, td, li, label') === b.n.closest('p, div, td, li, label')) continue; // words of one paragraph
    let c = a.n; while (!c.contains(b.n)) c = c.parentElement; const at = document.elementFromPoint(Math.max(a.L, b.L) + x / 2, Math.max(a.T, b.T) + y / 2), up = at && b.n.contains(at) || at && b.n.closest('button,div,span') === at ? b : a.n.contains(at) ? a : null;
    if ((up && solid(up.n, c)) || (!up && (solid(a.n, c) || solid(b.n, c)))) continue; add('WORDS ON WORDS', a.n, say(b.n));
  }
  // words that cannot be read: too little difference with what is behind them
  const rgb = (c) => { const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]; const k = c.startsWith('color(') ? 255 : 1; const v = c.startsWith('color(') ? c.match(/ ([\d.]+) ([\d.]+) ([\d.]+)/).slice(1).map(Number) : m; return [v[0] * k, v[1] * k, v[2] * k, alpha(c)]; }, lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  for (const { n } of leaves) { if (n.closest('[disabled], .shimmer, .off, .toast') || getComputedStyle(n).webkitBackgroundClip === 'text' || +getComputedStyle(n).opacity < 0.6) continue; const ls = []; let odd = false; for (let p = n; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.backgroundImage.includes('gradient')) { const c = s.backgroundImage.match(/rgba?\([^)]*\)/)?.[0]; if (c && alpha(c) > 0.7) { ls.push(rgb(c)); break; } } if (getComputedStyle(p, '::before').positionAnchor?.startsWith('--') && n.closest('.on')) { odd = true; break; } const c = rgb(s.backgroundColor); if (c[3] > 0) ls.push(c); if (c[3] > 0.97) break; } if (odd) continue;
    const dark = document.documentElement.dataset.theme === 'dark'; let bg = dark ? [30, 32, 40] : [240, 242, 246]; for (const l of ls.reverse()) bg = [0, 1, 2].map((i) => l[i] * l[3] + bg[i] * (1 - l[3])); const f = rgb(getComputedStyle(n).color), fg = [0, 1, 2].map((i) => f[i] * f[3] + bg[i] * (1 - f[3])), a = lum(fg), b = lum(bg), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (r < 3) add('HARD TO READ', n, r.toFixed(1)); }
  // 4. crooked: things next to each other in a row whose middles differ
  for (const row of document.querySelectorAll('.fp-row, label:not(.agent-switch), .modal-foot, .canvas-toolbar, .fcap, .capsule, .toolbar, .row-btns, .analysis-bar, .quick, .em-tick, .setrow, .con-head, .card-top, .exp-head, .side-head')) {
    if (!vis(row) || skip(row)) continue; const k = [...row.children].filter((n) => vis(n) && !/absolute|fixed/.test(getComputedStyle(n).position)).map((n) => ({ n, r: n.getBoundingClientRect() })).filter((q) => q.r.width > 2 && q.r.height > 4);
    const own = [...row.childNodes].filter((c) => c.nodeType === 3 && c.textContent.trim()).map((c) => { const r = document.createRange(); r.selectNodeContents(c); return { n: row, r: r.getBoundingClientRect() }; });
    const all = [...k, ...own].filter((q) => q.r.height < 46); for (let i = 1; i < all.length; i++) { const p = all[i - 1].r, q = all[i].r; if (Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) < Math.min(p.height, q.height) * 0.4) continue; const d = Math.abs((p.top + p.bottom) / 2 - (q.top + q.bottom) / 2); if (d > 2.6) { add('CROOKED', row, `${name(all[i - 1].n)} / ${name(all[i].n)} ${d.toFixed(1)} px`); break; } if (q.left < p.right - 1.5 && q.left > p.left) { add('TOUCHES', row, `${name(all[i - 1].n)} / ${name(all[i].n)}`); break; } }
  }
  return [...new Set(out)];
};
/** Everything that scrolls, from top to bottom, with the check at every step. */
window.__auditAll = async () => {
  const found = new Set(window.__audit()), box = [...document.querySelectorAll('body *')].filter((n) => /auto|scroll/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 8 && n.clientHeight > 60 && n.checkVisibility() && !n.closest('table, textarea, pre, .con-out') && n.tagName !== 'TEXTAREA');
  for (const b of box.slice(0, 5)) { const was = b.scrollTop; b.style.scrollBehavior = 'auto'; for (let y = 0; y < b.scrollHeight - b.clientHeight + 1 && y < 9000; y += Math.max(80, b.clientHeight * 0.45)) { b.scrollTop = y; await new Promise((r) => requestAnimationFrame(() => r())); window.__audit().forEach((x) => found.add(x)); } b.scrollTop = was; b.style.scrollBehavior = ''; }
  return [...found];
};
