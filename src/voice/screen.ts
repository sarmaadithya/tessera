// Everything that can be seen can be spoken: buttons, tabs, menus, tick boxes, lists and fields are found by the name that stands on them or beside them.
import { apart, sounds } from './sound';

export interface OnScreen { label: string; run: () => void }
const seen = (n: Element) => (n as HTMLElement).checkVisibility?.({ opacityProperty: true, visibilityProperty: true } as never) !== false && n.getClientRects().length > 0;
const plain = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}%°.\- ]/gu, ' ').replace(/\s+/g, ' ').trim();
/** What lies on top: a window or an open menu, else everything. */
const LAYERS = '.dropmenu, .ctx-menu, .sym-pick, .tour-card, .modal, .nx, .gallery, .cmd, .video-box';
export const topLayer = (): HTMLElement | null => [...document.querySelectorAll<HTMLElement>(LAYERS)].filter((n) => seen(n) && !n.closest('[data-ghost]')).pop() ?? null;

/** The names a control goes by: what is written on it, beside it, its explanation. */
export function namesOf(n: HTMLElement): string[] {
  const out: string[] = [], add = (x?: string | null) => { const p = plain(x ?? ''); if (p && p.length < 60) out.push(p); }, field = /^(INPUT|SELECT|TEXTAREA)$/.test(n.tagName);
  add(n.getAttribute('aria-label')); if (!field) { const c = n.cloneNode(true) as HTMLElement; c.querySelectorAll('kbd, svg, .tip-q, small').forEach((x) => x.remove()); add(c.querySelector('b')?.textContent); add(c.textContent); }
  const row = n.closest('.fp-row, .field, .tool-form label, label, .em-tick'); if (field && row) { const own = [...row.childNodes].some((x) => x.nodeType === 3 && x.textContent!.trim().length > 1), first = own ? row : row.querySelector(':scope > span, :scope > b') ?? row, t = [...first.childNodes].filter((x) => x.nodeType === 3 || (x as HTMLElement).tagName === 'B').map((x) => x.textContent).join(' ') || (row.textContent ?? ''); const parts = plain(t); const same = [...row.querySelectorAll('input:not([type=hidden]), select')].filter((x) => !(x as HTMLElement).classList.contains('munit')); if (same.length < 2 || same[0] === n) add(parts); const each = (t ?? '').split('/').map(plain); if (each.length > 1 && each.length === same.length) add(each[same.indexOf(n)]); }
  // a field in a table: its column and its row, "mean of Control"
  const cell = n.closest('td, th'), tr = cell?.closest('tr'); if (cell && tr) { const k = [...tr.children].indexOf(cell), head = tr.closest('table')?.querySelector('tr')?.children[k]?.textContent ?? '', first = tr.children[0] === cell ? null : tr.children[0], name = (first?.querySelector('input') as HTMLInputElement | null)?.value || [...tr.children].map((x) => x.textContent?.trim()).find((x) => x) || ''; const r = [...(tr.parentElement?.children ?? [])].indexOf(tr) + 1; if (field) { if (name && head) { add(`${head} of ${name}`); add(`${name} ${head}`); } if (head) add(`${head} ${r}`); if (!out.length) add(name || `row ${r}`); } }
  if (field) add((n as HTMLInputElement).placeholder); const title = n.getAttribute('title'); if (title) { add(title.replace(/\s*[(—].*$/, '')); add(title); } if (n.closest('.seg') && !field) { const r = n.closest('.fp-row')?.querySelector(':scope > span')?.textContent; if (r) { add(`${r} ${n.textContent}`); add(`${n.textContent} ${r}`); } }
  return [...new Set(out)];
}
const CONTROLS = 'button, [role=button], select, input:not([type=file]):not([type=hidden]), textarea, summary, a[href], .exp-item, .palette, .cmd-item, .ctx-item';
export function controls(root: HTMLElement | Document = topLayer() ?? document): HTMLElement[] { return [...root.querySelectorAll<HTMLElement>(CONTROLS)].filter((n) => seen(n) && !n.closest('[data-ghost]') && !(n as HTMLButtonElement).disabled && !n.closest('.voice-cap, .voice-top, .voice-spot, table.grid, .cm-editor') && !n.classList.contains('munit')); }

/** The control that is meant. `loose`: also when it only sounds alike. */
function find(say: string, loose: boolean, kind?: (n: HTMLElement) => boolean): HTMLElement | null {
  if (/ tab$/i.test(say.trim())) { const b = say.trim().replace(/ tab$/i, ''), only = kind; const x = find(b, loose, (n) => !!n.closest('.fp-tabs, .seg, .viewtabs, .graph-tabs, .pane-switch') && (!only || only(n))); if (x) return x; }
  const want = plain(say).replace(/^(?:the|a|an|on|to) /, '').replace(/ (?:button|tab|box|menu|icon|field|option|switch|check ?box|tick ?box|slider|list)$/, ''); if (!want) return null; const s = sounds(want); let best: { n: HTMLElement; c: number } | null = null;
  for (const n of controls()) {
    if (kind && !kind(n)) continue;
    for (const x of namesOf(n)) { const y = x.replace(/ ?\.+$/, ''); const c = y === want ? 0 : y.replace(/[- ]/g, '') === want.replace(/[- ]/g, '') ? 0.01 : want.length > 3 && y.startsWith(`${want} `) ? 0.05 + y.length / 1000 : want.length > 4 && ` ${y} `.includes(` ${want} `) ? 0.09 + y.length / 1000 : loose && want.length > 3 && Math.abs(y.length - want.length) < 7 ? 0.1 + apart(s, sounds(y)) : 1; if (c < (loose ? 0.32 : 0.15) && (!best || c < best.c - 0.0005)) best = { n, c }; }
  }
  return best?.n ?? null;
}
export const findNamed = (x: string) => find(x, false);
const setter = (n: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, v: string) => { const p = n.tagName === 'SELECT' ? HTMLSelectElement : n.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(p.prototype, 'value')!.set!.call(n, v); n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); if (n.tagName !== 'SELECT') { n.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); } };
const nice = (n: HTMLElement) => { const t = (n.getAttribute('aria-label') || n.textContent || namesOf(n)[0] || '').replace(/\s+/g, ' ').trim(); return t.length > 1 && t.length < 44 ? t : (namesOf(n)[0] ?? 'it'); };
const press = (n: HTMLElement) => { n.scrollIntoView({ block: 'nearest' }); if (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) && !/checkbox|radio/.test((n as HTMLInputElement).type)) n.focus(); else n.click(); };

/** Finds and describes what to do on the screen. `strict`: only when the name is clear, for words that could also be an ordinary wish. */
export function onScreen(said: string, strict: boolean): OnScreen | null {
  const t = said.replace(/[?!.]+$/, '').replace(/^(?:please |can you |could you |now |then |okay |ok,? )+/i, '').trim(), low = plain(t), layer = topLayer(); if (!low) return null;
  // the window itself
  if (/^(?:close|dismiss|leave|exit)(?: (?:it|this|that|the|window|menu|panel|dialog|box|tour))*$|^go away$|^never mind$/.test(low)) {
    const x = layer?.querySelector<HTMLElement>('.close, [aria-label="Close"], .card-x') ?? (layer ? null : document.querySelector<HTMLElement>('.inspector .close, .rconsole .close, .con-head button[aria-label*="lose"]')); if (x) return { label: 'Closed', run: () => x.click() };
    if (layer) { const c = find('cancel', false) ?? find('close', false) ?? find('done', false) ?? find('continue', false); return { label: 'Closed', run: () => (c ? c.click() : document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))) }; }
  }
  const scroll = /^(?:scroll|page|move|go) (up|down)(?: (?:a (?:bit|little)|more|further))?$|^scroll to the (top|bottom|end)$/.exec(low); if (scroll) { const box = [...(layer ?? document).querySelectorAll<HTMLElement>('.exp-right, .modal, .inspector-body, .side-panel, .con-out, .home, .canvas, *')].find((n) => n.scrollHeight > n.clientHeight + 30 && n.clientHeight > 120 && /auto|scroll/.test(getComputedStyle(n).overflowY) && seen(n)); if (box) return { label: `Scrolled ${scroll[1] ?? `to the ${scroll[2]}`}`, run: () => box.scrollTo({ top: scroll[2] ? (scroll[2] === 'top' ? 0 : box.scrollHeight) : box.scrollTop + (scroll[1] === 'up' ? -1 : 1) * box.clientHeight * 0.7, behavior: 'smooth' }) }; }
  const zoom = /^zoom (in|out)$|^make it (?:easier to see)$/.exec(low); if (zoom) { const b = [...document.querySelectorAll<HTMLElement>('.zoom button')].filter(seen).find((n) => (zoom[1] === 'out' ? /[−-]/ : /[+＋]/).test(n.textContent ?? '')); if (b) return { label: zoom[1] === 'out' ? 'Zoomed out' : 'Zoomed in', run: () => b.click() }; }
  // tick and untick
  const tick = /^(tick|check|switch on|turn on|enable|untick|uncheck|switch off|turn off|disable) (.+)$/.exec(low); if (tick) { const n = find(tick[2], !strict, (x) => (x as HTMLInputElement).type === 'checkbox') as HTMLInputElement | null, on = !/^un|off|dis/.test(tick[1]); if (n) return { label: `${nice(n)} ${on ? 'on' : 'off'}`, run: () => { if (n.checked !== on) n.click(); } }; }
  // choose in a list, fill in a field: "set the design to paired", "power 0.9", "type Saline in name"
  const set = /^(?:set|change|put|make|choose|select|pick|use|switch) (.+?) (?:to|as|into|=) (.+)$/i.exec(t) ?? (/^(?:type|enter|write|fill in) (.+?) (?:in|into|as|for) (.+)$/i.exec(t)?.slice(0, 3).map((x, i, a) => (i === 1 ? a[2] : i === 2 ? a[1] : x)) as RegExpExecArray | undefined) ?? (layer ? /^(.+?) (-?\d+(?:[.,]\d+)?)$/.exec(t) : null);
  if (set) { const n = find(set[1], !strict, (x) => /^(INPUT|SELECT|TEXTAREA)$/.test(x.tagName) && !/checkbox|radio/.test((x as HTMLInputElement).type)) as HTMLInputElement | null; if (n) { if (n.tagName === 'SELECT') { const o = optionOf(n as unknown as HTMLSelectElement, set[2]); if (o) return { label: `${namesOf(n)[0] ?? ''}: ${o.text}`.replace(/^./, (c) => c.toUpperCase()), run: () => setter(n as unknown as HTMLSelectElement, o.value) }; } else { const v = n.type === 'number' || n.inputMode === 'decimal' ? set[2].replace(',', '.').replace(/[^\d.\-e]/g, '') : set[2]; if (v) return { label: `${(namesOf(n)[0] ?? 'Field').replace(/^./, (c) => c.toUpperCase())}: ${v}`, run: () => { n.focus(); setter(n, v); n.blur(); } }; } } const b = find(`${set[1]} ${set[2]}`, false); if (b) return { label: nice(b), run: () => press(b) }; }
  const go = /^(?:press|click(?: on)?|tap(?: on)?|hit|push|select|choose|pick|open|go to|switch to|show(?: me)?|use|start)(?: the)? (.+)$/.exec(low);
  if (go) { const n = find(go[1], !strict || /^(?:press|click|tap|hit|push)/.test(low)); if (n) return { label: nice(n), run: () => press(n) }; const o = optionAnywhere(go[1]); if (o) return o; }
  if (layer || !strict) { const n = find(low, false); if (n) return { label: nice(n), run: () => press(n) }; const o = layer ? optionAnywhere(low) : null; if (o) return o; const yes = layer && /^(?:yes|ok|okay|do it|go ahead|confirm|accept)$/.test(low) ? layer.querySelector<HTMLElement>('button.primary, button.danger') : null; if (yes) return { label: nice(yes), run: () => yes.click() }; }
  return null;
}
function optionOf(n: HTMLSelectElement, say: string) { const w = plain(say), s = sounds(w), all = [...n.options].filter((o) => !o.disabled).map((o) => { const x = plain(o.text); return { value: o.value, text: o.text, c: x === w ? 0 : x.startsWith(w) ? 0.05 : ` ${x} `.includes(` ${w} `) ? 0.1 : Math.min(1, 0.12 + apart(s, sounds(x.slice(0, Math.max(w.length + 4, 8))))) }; }).sort((a, b) => a.c - b.c); return all[0] && all[0].c < 0.4 ? all[0] : null; }
function optionAnywhere(say: string): OnScreen | null { const w = plain(say); if (w.length < 3) return null; for (const n of controls().filter((x) => x.tagName === 'SELECT') as HTMLSelectElement[]) { const o = [...n.options].find((x) => plain(x.text) === w || (w.length > 5 && plain(x.text).startsWith(w))); if (o && !o.disabled) return { label: o.text, run: () => setter(n, o.value) }; } return null; }
