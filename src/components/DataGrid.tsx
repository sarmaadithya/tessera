import { createPortal } from 'react-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Cell, ColumnData, ContingencyData, GroupedData, MultiVarData, NestedData, PartsData, SurvivalData, TableData, XYData } from '../types';
import { cellKey } from '../model/extract';
import Tip from './Tip';
import { openContextMenu, key } from './ContextMenu';
import { moveFormula, recalc } from '../model/formula';
import { swapped, without, type TableChange } from '../model/tableChange';
import { parseNumber, detectXFormat, firstDateIso, formatX, looksLikeDate, originMs, parseDate, parseX, xUnit, type XFormat } from '../model/xdates';
import NumInput from './NumInput';

export { parseNumber };

/** What a cell can do for a range selection: paste a block starting at it, and its exclusion key. */
const cellApi = new WeakMap<HTMLInputElement, { paste: (text: string) => void; exKey?: string }>();

interface CellProps {
  exKey?: string;
  value: Cell;
  onCommit: (v: Cell) => void;
  onPaste: (text: string) => void;
  onNav: (dr: number, dc: number) => void;
  id: string;
  excluded?: boolean;
  onToggleExclude?: () => void;
}

function NumCell({ value, onCommit, onPaste, onNav, id, excluded, onToggleExclude, exKey, parse = parseNumber, fmt }: CellProps & { parse?: (t: string) => Cell | undefined; fmt?: (v: Cell) => string }) {
  const api = useRef({ paste: onPaste, exKey });
  api.current.paste = onPaste; api.current.exKey = exKey;
  const show = (v: Cell | undefined) => (v === null || v === undefined ? '' : fmt ? fmt(v) : String(v));
  const [text, setText] = useState(show(value));
  // 'dirty' = the user has typed in this cell since it was last synced with the table
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) setText(show(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, dirty, fmt]);
  const bad = parse(text) === undefined;
  return (
    <input
      id={id}
      ref={(el) => { if (el) cellApi.set(el, { paste: (t) => api.current.paste(t), get exKey() { return api.current.exKey; } }); }}
      className={`cell${bad ? ' bad' : ''}${excluded ? ' excluded' : ''}`}
      title={excluded ? 'Excluded from graphs and analyses (⌘E to include)' : undefined}
      value={text}
      spellCheck={false}
      onFocus={(e) => e.currentTarget.select()}
      inputMode={fmt ? 'text' : 'decimal'}
      onBlur={() => { if (dirty) { const v = parse(text); if (v !== undefined) onCommit(v); } setDirty(false); }}
      onChange={(e) => { setDirty(true); setText(e.target.value); if (!fmt) { const v = parse(e.target.value); if (v !== undefined) onCommit(v); } }}
      onPaste={(e) => {
        const t = e.clipboardData.getData('text');
        if (isBlock(t) || transposeOnce) { e.preventDefault(); setDirty(false); onPaste(t); return; }
        // one value: put the number in, whatever language Excel wrote it in (1.234,5 → 1234.5)
        const v = parseNumber(t);
        if (v !== undefined && v !== null && !fmt) { e.preventDefault(); setDirty(false); setText(String(v)); onCommit(v); }
      }}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e' && onToggleExclude) { e.preventDefault(); onToggleExclude(); }
        else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'v') { e.preventDefault(); setDirty(false); pasteAt(e.currentTarget, true); }
        else if (e.key === 'Enter') { e.preventDefault(); onNav(e.shiftKey ? -1 : 1, 0); }
        else if (e.key === 'Tab') { e.preventDefault(); onNav(0, e.shiftKey ? -1 : 1); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); onNav(1, 0); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); onNav(-1, 0); }
        else if (e.key === 'ArrowRight' && e.currentTarget.selectionStart === text.length) { onNav(0, 1); }
        else if (e.key === 'ArrowLeft' && e.currentTarget.selectionStart === 0) { onNav(0, -1); }
        else if ((e.key === 'Backspace' || e.key === 'Delete') && e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === text.length) { setText(''); setDirty(false); onCommit(null); e.preventDefault(); }
      }}
    />
  );
}

function TextCell({ value, onChange, className, placeholder }: { value: string; onChange: (v: string) => void; className?: string; placeholder?: string }) {
  return <input className={className ?? 'head'} aria-label={className === 'rowtitle-in' ? 'Name of the row' : 'Name'} value={value} placeholder={placeholder} spellCheck={false} onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.currentTarget.select()} />;
}

/** Long tables are drawn in portions: more rows appear before you reach the end while scrolling. All values are used from the start. */
const PORTION = 400;
function usePortion(rows: number) {
  const [upTo, setUpTo] = useState(PORTION);
  const end = useRef<HTMLTableRowElement>(null);
  const more = rows > upTo + 60;
  useEffect(() => {
    if (!more || !end.current) return;
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setUpTo((n) => n + PORTION); }, { root: null, rootMargin: '1500px 0px' });
    o.observe(end.current); return () => o.disconnect();
  }, [more, upTo]);
  const rest = more ? <tr ref={end} className="more-rows"><td className="rownum" /><td colSpan={99}>{(rows - upTo).toLocaleString('en')} more rows appear while you scroll</td></tr> : null;
  return { drawn: more ? upTo : rows, rest };
}
const focusCell = (id: string) => setTimeout(() => (document.getElementById(id) as HTMLInputElement | null)?.focus(), 0);

/** "Transpose when pasting": rows of the copied block become columns (kept for this computer) */
const PT_KEY = 'tessera.pasteTranspose';
const pasteTransposed = () => { try { return localStorage.getItem(PT_KEY) === '1'; } catch { return false; } };

/** set while "Paste transposed" (⇧⌘V or the right-click menu) is pasting, whatever the checkbox says */
let transposeOnce = false;
/** set while Tessera itself writes a block into the table (Clear, Cut, Fill): never transposed */
let asIs = false;

/** cells that mean “no value”, which are left empty without a word */
const MISSING = /^(na|n\/?a|nan|null|none|missing|excluded|#n\/a|#div\/0!|#value!|[-–—.?]+)?$/i;
const isWord = (t: string | undefined) => { const x = (t ?? '').trim(); return !MISSING.test(x) && parseNumber(x) === undefined; };
const isNum = (t: string | undefined) => { const v = parseNumber(t ?? ''); return typeof v === 'number'; };
/** does the first row hold names? Mostly words, or a word in its first cell above numbers */
function hasNames(rows: string[][], atTop: boolean) {
  const filled = rows[0].filter((x) => x.trim() !== ''), words = filled.filter(isWord);
  if (!words.length) return false;
  return words.length * 2 >= filled.length || (atTop && isWord(rows[0][0]) && rows.length > 1 && isNum(rows[1][0]));
}
/** names above the columns: replicates share one name (repeated, numbered name_1 name_2, or blank after the first) */
function groupNames(head: string[]): { names: string[]; counts: number[] } {
  const base = head.map((h) => h.trim().replace(/[_:]\d+$/, ''));
  const numbered = head.some((h, i) => /[_:]\d+$/.test(h.trim()) && base.filter((b) => b === base[i]).length > 1);
  const names: string[] = [], counts: number[] = [];
  head.forEach((h, i) => { const n = numbered ? base[i] : h.trim(); if (names.length && (n === '' || n === names[names.length - 1])) counts[counts.length - 1]++; else { names.push(n || `Group ${letters(names.length)}`); counts.push(1); } });
  return { names, counts };
}
const tell = (m: string) => window.dispatchEvent(new CustomEvent('tessera-notify', { detail: m }));
/** say how many pasted cells were neither numbers nor a usual sign for a missing value */
const tellSkipped = (cells: string[]) => { const w = cells.filter(isWord); if (w.length) tell(`${w.length} pasted cell${w.length === 1 ? ' was' : 's were'} not a number and stayed empty (${w.slice(0, 2).map((x) => `“${x.trim().slice(0, 20)}”`).join(', ')}${w.length > 2 ? '…' : ''})`); };
const MAXREPS = 200;

/** Text copied from Excel, Numbers, Google Sheets or a CSV file, as rows of cells. Excel on a Mac may end lines
 *  with \r only; a CSV saved in a decimal-comma language separates cells with ';'. */
export function parseClipboard(text: string, transpose = !asIs && (pasteTransposed() || transposeOnce)): string[][] {
  const t = text.replace(/\r\n?/g, '\n').replace(/\n$/, ''); // one line end closes the last row; more are empty rows
  const sep = t.includes('\t') ? '\t' : /;/.test(t) && !/;\s*$/.test(t.split('\n')[0]) ? ';' : '\t';
  const rows = t.split('\n').map((l) => l.split(sep));
  if (!transpose || rows.length < 1) return rows;
  const w = Math.max(...rows.map((r) => r.length));
  return Array.from({ length: w }, (_, c) => rows.map((r) => r[c] ?? ''));
}

/** does this clipboard text hold more than one cell? */
const isBlock = (t: string) => /[\t\n\r;]/.test(t.replace(/[\r\n]+$/, '').trim());

async function readClipboardText(): Promise<string> {
  const w = window as unknown as { tessera?: { readClipboard?: () => Promise<string> } };
  if (w.tessera?.readClipboard) return w.tessera.readClipboard();
  return navigator.clipboard.readText();
}
function writeClipboardText(t: string) {
  const w = window as unknown as { tessera?: { writeClipboard?: (t: string) => Promise<unknown> } };
  if (w.tessera?.writeClipboard) w.tessera.writeClipboard(t); else navigator.clipboard?.writeText(t);
}

/** Paste the clipboard into the table at a cell (the focused one if none is given), optionally transposed. */
export async function pasteAt(input: HTMLInputElement | null, transpose: boolean): Promise<boolean> {
  const el = input ?? (document.activeElement as HTMLInputElement | null);
  if (!el || !cellApi.has(el)) return false;
  let text = '';
  try { text = await readClipboardText(); } catch { return false; }
  if (!text) return false;
  transposeOnce = transpose;
  try { cellApi.get(el)!.paste(text.endsWith('\n') || isBlock(text) ? text : text + '\n'); } finally { transposeOnce = false; }
  return true;
}

const setPasteTransposed = (v: boolean) => { try { localStorage.setItem(PT_KEY, v ? '1' : '0'); } catch { /* ignore */ } window.dispatchEvent(new Event('tessera-pt')); };
function PasteTransposeToggle() {
  const [on, setOn] = useState(pasteTransposed());
  useEffect(() => { const f = () => setOn(pasteTransposed()); window.addEventListener('tessera-pt', f); return () => window.removeEventListener('tessera-pt', f); }, []);
  return (
    <label className="check paste-t" title="Rows of what you copied become columns here, and columns become rows">
      <input type="checkbox" checked={on} onChange={(e) => setPasteTransposed(e.target.checked)} /> Transpose when pasting
    </label>
  );
}

const letters = (i: number) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

interface Ex { has: (k: string) => boolean; toggle: (k: string) => void }

// ------------------------------------------------------------ column table

/** Column table entered as mean, SD (or SEM) and N — one column per group, three rows. */
function SummaryGrid({ data, onChange }: { data: ColumnData; onChange: (d: ColumnData) => void }) {
  const sm = data.summary!;
  const k = data.groups.length;
  const rows: { label: string; get: (i: number) => Cell; set: (i: number, v: Cell) => ColumnData }[] = [
    { label: 'Mean', get: (i) => data.values[i]?.[0] ?? null, set: (i, v) => ({ ...data, values: data.groups.map((_, j) => (j === i ? [v] : data.values[j] ?? [null])) }) },
    { label: sm.error === 'sd' ? 'SD' : 'SEM', get: (i) => sm.err[i] ?? null, set: (i, v) => ({ ...data, summary: { ...sm, err: data.groups.map((_, j) => (j === i ? v : sm.err[j] ?? null)) } }) },
    { label: 'N', get: (i) => sm.n[i] ?? null, set: (i, v) => ({ ...data, summary: { ...sm, n: data.groups.map((_, j) => (j === i ? v : sm.n[j] ?? null)) } }) }
  ];
  return (
    <div>
      <p className="grid-help">Each column is a group; enter its mean, {sm.error === 'sd' ? 'standard deviation' : 'standard error'} and number of values. t tests and ANOVA work from these numbers.
        <button className="link" onClick={() => onChange({ ...data, summary: { ...sm, error: sm.error === 'sd' ? 'sem' : 'sd' } })}>Switch to {sm.error === 'sd' ? 'SEM' : 'SD'}</button></p>
      <table className="grid">
        <thead><tr><th className="rownum" />{data.groups.map((g, i) => <th key={i}><input className="head" aria-label="Name of the data set" value={g} onChange={(e) => onChange({ ...data, groups: data.groups.map((x, j) => (j === i ? e.target.value : x)) })} /></th>)}
          <th><button className="addcol" onClick={() => onChange({ ...data, groups: [...data.groups, `Group ${k + 1}`], values: [...data.values, [null]], summary: { ...sm, err: [...sm.err, null], n: [...sm.n, null] } })}>＋ Column</button></th></tr></thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}><td className="rownum">{row.label}</td>
              {data.groups.map((_, i) => <td key={i}><NumCell id={`sm-${r}-${i}`} value={row.get(i)} onCommit={(v) => onChange(row.set(i, v))} onPaste={() => {}} onNav={(dr, dc) => document.getElementById(`sm-${r + dr}-${i + dc}`)?.focus()} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Labels = { name: string; values: (string | null)[] }[];

function ColumnGrid({ data, onChange, ex, labels, onLabels }: { data: ColumnData; onChange: (d: ColumnData, labels?: Labels, change?: TableChange) => void; ex: Ex; labels?: Labels; onLabels?: (l: Labels, rename?: { from: string; to: string }) => void }) {
  const nRows = Math.max(12, ...data.values.map((v) => v.length + 4), ...(labels ?? []).map((l) => l.values.length + 4));
  const { drawn, rest } = usePortion(nRows);
  const set = (c: number, r: number, v: Cell) => {
    const values = data.values.map((col) => [...col]);
    while (values[c].length <= r) values[c].push(null);
    values[c][r] = v;
    // trim trailing empty cells
    while (values[c].length && values[c][values[c].length - 1] === null) values[c].pop();
    onChange({ ...data, values });
  };
  const paste = (c0: number, r0: number, text: string) => {
    let rows = parseClipboard(text);
    if (labels && onLabels) {
      // long-format paste into a multiple-variables table: columns that are text become label (factor) columns
      const body = rows.slice(rows[0].every((x) => x.trim() === '' || isWord(x)) && rows.length > 1 && rows[1].some(isNum) ? 1 : 0);
      const width = Math.max(...rows.map((r) => r.length));
      const isText = Array.from({ length: width }, (_, j) => body.some((r) => isWord(r[j])));
      if (isText.some(Boolean) && c0 === 0 && r0 === 0) {
        const head = body === rows ? null : rows[0];
        const newLabels: Labels = [];
        const groups: string[] = []; const values: Cell[][] = [];
        for (let j = 0; j < width; j++) {
          const name = (head?.[j] ?? '').trim() || (isText[j] ? `Label ${newLabels.length + 1}` : `Variable ${groups.length + 1}`);
          if (isText[j]) newLabels.push({ name, values: body.map((r) => ((r[j] ?? '').trim() || null)) });
          else { groups.push(name); values.push(body.map((r) => { const v = parseNumber(r[j] ?? ''); return v === undefined ? null : v; })); }
        }
        onChange({ ...data, groups, values }, newLabels);
        return;
      }
    }
    const groups = [...data.groups];
    const values = data.values.map((col) => [...col]);
    const firstIsHeader = hasNames(rows, r0 === 0);
    if (firstIsHeader) {
      rows[0].forEach((h, j) => { if (c0 + j < groups.length) groups[c0 + j] = h.trim(); else groups.push(h.trim()); });
      rows = rows.slice(1);
    }
    tellSkipped(rows.flat());
    rows.forEach((line, i) => line.forEach((cell, j) => {
      const c = c0 + j;
      while (groups.length <= c) groups.push(`Group ${letters(groups.length)}`);
      while (values.length <= c) values.push([]);
      while (values[c].length <= r0 + i) values[c].push(null);
      const v = parseNumber(cell);
      values[c][r0 + i] = v === undefined ? null : v;
    }));
    values.forEach((col) => { while (col.length && col[col.length - 1] === null) col.pop(); });
    onChange({ ...data, groups, values });
  };
  const fx = data.formulas ?? [];
  const withF = (f: (string | null)[]) => (f.some(Boolean) ? f : undefined);
  const addCol = () => onChange({ ...data, groups: [...data.groups, `${labels ? 'Variable' : 'Group'} ${letters(data.groups.length)}`], values: [...data.values, []], formulas: data.formulas ? [...fx, null] : undefined });
  const addCalc = () => {
    const c = data.groups.length;
    const f = c >= 2 ? `= ${letters(c - 1)} / ${letters(c - 2)}` : c === 1 ? '= A * 100' : '= ROW()';
    onChange({ ...data, groups: [...data.groups, 'Calculated'], values: [...data.values, []], formulas: [...data.groups.map((_, i) => fx[i] ?? null), f] });
    setEditing(c);
  };
  const moveAll = (f: (string | null)[], m: number[]) => f.map((x) => x && moveFormula(x, data.groups, (i) => { const k = m.indexOf(i); return k < 0 ? null : k; }));
  const removeCol = (c: number) => { const m = without(data.groups.length, c); onChange({ ...data, groups: data.groups.filter((_, i) => i !== c), values: data.values.filter((_, i) => i !== c), formulas: data.formulas ? withF(moveAll(fx.filter((_, i) => i !== c), m)) : undefined }, undefined, { sets: m }); };
  const move = (c: number, dir: number) => {
    const j = c + dir; if (j < 0 || j >= data.groups.length) return;
    const g = [...data.groups]; const v = [...data.values]; const f = data.groups.map((_, i) => fx[i] ?? null);
    [g[c], g[j]] = [g[j], g[c]]; [v[c], v[j]] = [v[j], v[c]]; [f[c], f[j]] = [f[j], f[c]];
    onChange({ ...data, groups: g, values: v, formulas: data.formulas ? withF(moveAll(f, swapped(data.groups.length, c, j))) : undefined }, undefined, { sets: swapped(data.groups.length, c, j) });
  };
  const [editing, setEditing] = useState<number | null>(null);
  const setFormula = (c: number, f: string | null) => { const all = data.groups.map((_, i) => fx[i] ?? null); all[c] = f && f.trim() ? f : null; onChange({ ...data, formulas: withF(all), values: f ? data.values : data.values }); };
  const errs = (labels ? recalc({ kind: 'multivar', vars: data.groups, values: data.values, labels, formulas: data.formulas }) : recalc(data)).errors;
  return (
    <div className="grid-wrap">
      <table className="grid">
        <thead>
          <tr>
            <th className="rownum"></th>
            {labels?.map((l, j) => (
              <th key={`l${j}`} className="labelcol">
                <div className="colletter">text
                  <span className="colbtns"><button title="Delete column" onClick={() => onLabels!(labels.filter((_, i) => i !== j))}>×</button></span>
                </div>
                <TextCell value={l.name} onChange={(v) => onLabels!(labels.map((x, i) => (i === j ? { ...x, name: v } : x)), { from: l.name, to: v })} />
              </th>
            ))}
            {data.groups.map((g, c) => (
              <th key={c} className={fx[c] ? 'calccol' : undefined}>
                <div className="colletter">{letters(c)}
                  <span className="colbtns">
                    <button title={fx[c] ? 'Edit the formula' : 'Calculate this column from a formula'} className={fx[c] ? 'on' : undefined} onClick={() => setEditing(editing === c ? null : c)}>ƒ</button>
                    <button title="Move left" onClick={() => move(c, -1)}>‹</button>
                    <button title="Move right" onClick={() => move(c, 1)}>›</button>
                    <button title="Delete column" onClick={() => removeCol(c)}>×</button>
                  </span>
                </div>
                <TextCell value={g} onChange={(v) => onChange({ ...data, groups: data.groups.map((x, i) => (i === c ? v : x)), formulas: data.formulas && data.groups.filter((x) => x === g).length === 1 ? data.formulas.map((f) => f && moveFormula(f, data.groups, (i) => i, { from: g, to: v })) : data.formulas })} />
                {(editing === c || fx[c]) && (
                  <FormulaInput value={fx[c] ?? ''} error={errs[c]} open={editing === c} onOpen={() => setEditing(c)} onDone={(f) => { setFormula(c, f); setEditing(null); }} />
                )}
              </th>
            ))}
            <th className="addcol"><button onClick={addCol} title="Add a column">＋ Column</button>
              <button onClick={addCalc} title="A column calculated from the others with a formula">＋ Calculated</button>
              {onLabels && <button onClick={() => onLabels([...(labels ?? []), { name: `Label ${(labels?.length ?? 0) + 1}`, values: [] }])} title="Add a text column (subject, group, batch…) for mixed models">＋ Text column</button>}</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: drawn }, (_, r) => (
            <tr key={r}>
              <td className="rownum">{r + 1}</td>
              {labels?.map((l, j) => (
                <td key={`l${j}`} className="labelcol">
                  <input className="cell text" value={l.values[r] ?? ''} onChange={(e) => {
                    const vals = [...l.values]; while (vals.length <= r) vals.push(null); vals[r] = e.target.value === '' ? null : e.target.value;
                    while (vals.length && vals[vals.length - 1] === null) vals.pop();
                    onLabels!(labels.map((x, i) => (i === j ? { ...x, values: vals } : x)));
                  }} />
                </td>
              ))}
              {data.groups.map((_, c) => fx[c] ? (
                <td key={c} className="calc">{fmtCalc(data.values[c]?.[r])}</td>
              ) : (
                <td key={c}>
                  <NumCell id={`c-${r}-${c}`} value={data.values[c]?.[r] ?? null} onCommit={(v) => set(c, r, v)} onPaste={(t) => paste(c, r, t)}
                    exKey={cellKey(c, r)} excluded={ex.has(cellKey(c, r))} onToggleExclude={() => ex.toggle(cellKey(c, r))}
                    onNav={(dr, dc) => focusCell(`c-${Math.max(0, r + dr)}-${Math.min(data.groups.length - 1, Math.max(0, c + dc))}`)} />
                </td>
              ))}
              <td></td>
            </tr>
          ))}
          {rest}
        </tbody>
      </table>
    </div>
  );
}

const fmtCalc = (v: Cell | undefined) => (typeof v === 'number' ? String(Number(v.toPrecision(6))) : '');

/** formula box under a calculated column's name; Enter or a click away applies it, Esc cancels */
function FormulaInput({ value, error, open, onOpen, onDone }: { value: string; error: string | null; open: boolean; onOpen: () => void; onDone: (f: string | null) => void }) {
  const [text, setText] = useState(value || '= ');
  useEffect(() => setText(value || '= '), [value]);
  if (!open) return <div className={`formula-chip${error ? ' bad' : ''}`} onClick={onOpen} title={error ?? 'Click to edit the formula'}>{value}</div>;
  return (
    <div className="formula-edit">
      <input autoFocus className="mono" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => onDone(text.replace(/^=\s*$/, ''))}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setText(value); onDone(value || null); } }} />
      <div className="formula-help">Columns by letter (B) or [name]. + − × ÷ ^, LOG, LN, EXP, SQRT, IF(…), COLMEAN(B), MEANIF(B, [Group], "Vehicle"), LAG(B), CUMSUM(B), ROW(). Empty the box to type values again.</div>
    </div>
  );
}

// ------------------------------------------------------------ grouped table

function GroupedGrid({ data, onChange, ex, mode = 'grouped' }: { data: GroupedData; onChange: (d: GroupedData, change?: TableChange) => void; ex?: Ex; mode?: 'grouped' | 'contingency' | 'parts' }) {
  const { rows, cols, reps } = data;
  const get = (r: number, c: number, k: number) => data.values[r]?.[c]?.[k] ?? null;
  const clone = () => rows.map((_, r) => cols.map((_, c) => Array.from({ length: reps }, (_, k) => get(r, c, k))));
  const set = (r: number, c: number, k: number, v: Cell) => { const values = clone(); values[r][c][k] = v; onChange({ ...data, values }); };
  const paste = (r0: number, c0: number, k0: number, text: string) => {
    let lines = parseClipboard(text);
    const top = c0 === 0 && k0 === 0;
    // names of the rows in the first column, and of the groups in the first row, as in most spreadsheets
    const body0 = lines.slice(lines.length > 1 && lines[0].slice(1).some(isWord) ? 1 : 0);
    const named = top && lines.some((l) => l.length > 1) && body0.some((l) => isWord(l[0])) && body0.every((l) => (l[0] ?? '').trim() === '' || isWord(l[0])) && body0.some((l) => l.slice(1).some(isNum));
    const headed = top && lines.length > 1 && lines[0].slice(named ? 1 : 0).some(isWord) && lines[0].slice(named ? 1 : 0).every((x) => x.trim() === '' || isWord(x));
    const head = headed ? groupNames(lines[0].slice(named ? 1 : 0)) : null;
    if (headed) lines = lines.slice(1);
    const rowNames = named ? lines.map((l) => l[0].trim()) : null;
    if (named) lines = lines.map((l) => l.slice(1));
    while (lines.length > 1 && lines[lines.length - 1].every((x) => x.trim() === '') && !rowNames?.[lines.length - 1] && r0 + lines.length > rows.length) lines.pop();
    // make room: more replicates when there is one group (or the names say so), otherwise more groups
    const empty = data.values.every((row) => row.every((c) => c.every((v) => v === null)));
    const width = Math.max(...lines.map((l) => l.length));
    const single = mode !== 'grouped';
    let n = reps; const newCols = [...cols];
    if (head) {
      if (!single) n = Math.min(MAXREPS, Math.max(...head.counts, empty ? 1 : reps));
      if (empty && !single) newCols.length = 0;
      head.names.forEach((h, i) => { newCols[i] = h; });
    } else if (cols.length === 1 && !single) n = Math.min(MAXREPS, Math.max(reps, k0 + width));
    while (newCols.length * n < c0 * n + k0 + (head ? 0 : width)) newCols.push(`Group ${letters(newCols.length)}`);
    // where each pasted column goes
    const place = head ? head.counts.flatMap((k, c) => Array.from({ length: k }, (_, j) => (single ? [c, 0] : [c, j]))) : Array.from({ length: width }, (_, j) => { const f = c0 * n + k0 + j; return [Math.floor(f / n), f % n]; });
    const newRows = [...rows];
    const values = Array.from({ length: Math.max(rows.length, r0 + lines.length) }, (_, r) => newCols.map((_, c) => Array.from({ length: n }, (_, k) => get(r, c, k))));
    lines.forEach((line, i) => {
      const r = r0 + i;
      if (r >= newRows.length) newRows.push(`Row ${r + 1}`);
      if (rowNames?.[i]) newRows[r] = rowNames[i];
      line.forEach((cell, j) => { const p = place[j]; if (!p || p[1] >= n || p[0] >= newCols.length) return; const v = parseNumber(cell); values[r][p[0]][p[1]] = v === undefined ? null : v; });
    });
    tellSkipped(lines.flat());
    onChange({ ...data, rows: newRows, cols: newCols, reps: n, values });
  };
  const setReps = (n: number) => {
    n = Math.max(1, Math.min(MAXREPS, Math.round(n) || 1));
    const values = rows.map((_, r) => cols.map((_, c) => Array.from({ length: n }, (_, k) => get(r, c, k))));
    onChange({ ...data, reps: n, values });
  };
  const addCol = () => onChange({ ...data, cols: [...cols, `Group ${letters(cols.length)}`], values: clone().map((row) => [...row, Array(reps).fill(null)]) });
  const addRow = () => onChange({ ...data, rows: [...rows, `Row ${rows.length + 1}`], values: [...clone(), cols.map(() => Array(reps).fill(null))] });
  const removeCol = (c: number) => onChange({ ...data, cols: cols.filter((_, i) => i !== c), values: clone().map((row) => row.filter((_, i) => i !== c)) }, { sets: without(cols.length, c) });
  const removeRow = (r: number) => onChange({ ...data, rows: rows.filter((_, i) => i !== r), values: clone().filter((_, i) => i !== r) }, { rows: without(rows.length, r) });
  const nav = (r: number, c: number, k: number, dr: number, dc: number) => {
    let flat = c * reps + k + dc;
    flat = Math.max(0, Math.min(cols.length * reps - 1, flat));
    focusCell(`g-${Math.max(0, Math.min(rows.length - 1, r + dr))}-${Math.floor(flat / reps)}-${flat % reps}`);
  };
  return (
    <div className="grid-wrap">
      {mode === 'grouped' && <div className="grid-toolbar">
        <label>Replicates per cell <NumInput late min={1} max={MAXREPS} value={reps} onChange={(e) => setReps(Number(e.target.value))} /></label>
        <label>Row factor <input value={data.rowFactor} onChange={(e) => onChange({ ...data, rowFactor: e.target.value })} /></label>
        <label>Column factor <input value={data.colFactor} onChange={(e) => onChange({ ...data, colFactor: e.target.value })} /></label>
      </div>}
      <table className="grid">
        <thead>
          <tr>
            <th className="rowtitle-h" rowSpan={mode === 'grouped' ? 2 : 1}>{data.rowFactor}</th>
            {cols.map((g, c) => (
              <th key={c} colSpan={reps} className="groupcol">
                {mode === 'parts' ? <div className="colletter">{g}</div> : <>
                <div className="colletter">{letters(c)}<span className="colbtns"><button title={mode === 'contingency' ? 'Delete outcome' : 'Delete group'} onClick={() => removeCol(c)}>×</button></span></div>
                <TextCell value={g} onChange={(v) => onChange({ ...data, cols: cols.map((x, i) => (i === c ? v : x)) })} /></>}
              </th>
            ))}
            {mode !== 'parts' && <th className="addcol" rowSpan={mode === 'grouped' ? 2 : 1}><button onClick={addCol}>＋ {mode === 'grouped' ? 'Group' : 'Outcome'}</button></th>}
          </tr>
          {mode === 'grouped' && <tr>{cols.map((_, c) => Array.from({ length: reps }, (_, k) => <th key={`${c}-${k}`} className={`rep${k === 0 ? ' first' : ''}`}>{letters(c)}:{k + 1}</th>))}</tr>}
        </thead>
        <tbody>
          {rows.map((rn, r) => (
            <tr key={r}>
              <td className="rowtitle">
                <TextCell className="rowtitle-in" value={rn} onChange={(v) => onChange({ ...data, rows: rows.map((x, i) => (i === r ? v : x)) })} />
                <button className="rowdel" title="Delete row" onClick={() => removeRow(r)}>×</button>
              </td>
              {cols.map((_, c) => Array.from({ length: reps }, (_, k) => (
                <td key={`${c}-${k}`} className={k === 0 ? 'first' : ''}>
                  <NumCell id={`g-${r}-${c}-${k}`} value={get(r, c, k)} onCommit={(v) => set(r, c, k, v)} onPaste={(t) => paste(r, c, k, t)} onNav={(dr, dc) => nav(r, c, k, dr, dc)}
                    exKey={ex ? cellKey(r, c, k) : undefined} excluded={ex?.has(cellKey(r, c, k))} onToggleExclude={ex ? () => ex.toggle(cellKey(r, c, k)) : undefined} />
                </td>
              )))}
              <td></td>
            </tr>
          ))}
          <tr><td className="rowtitle"><button className="addrow" onClick={addRow}>＋ Row</button></td></tr>
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------ XY and survival tables (numeric X column)

function XYGrid({ data, onChange, ex, mode }: { data: XYData; onChange: (d: XYData, change?: TableChange) => void; ex?: Ex; mode: 'xy' | 'survival' }) {
  const { series, reps } = data;
  const nRows = Math.max(data.x.length + 4, 12);
  const { drawn, rest } = usePortion(nRows);
  const get = (r: number, s: number, k: number) => data.values[r]?.[s]?.[k] ?? null;
  const grow = (n: number) => {
    const x = [...data.x]; const values = data.values.map((row) => row.map((c) => [...c]));
    while (x.length < n) { x.push(null); values.push(series.map(() => Array(reps).fill(null))); }
    return { x, values };
  };
  const trim = (x: Cell[], values: Cell[][][]) => {
    while (x.length && x[x.length - 1] === null && values[x.length - 1].every((c) => c.every((v) => v === null))) { x.pop(); values.pop(); }
    return { ...data, x, values };
  };
  const setX = (r: number, v: Cell) => { const g = grow(r + 1); g.x[r] = v; onChange(trim(g.x, g.values)); };
  const set = (r: number, s: number, k: number, v: Cell) => { const g = grow(r + 1); g.values[r][s][k] = v; onChange(trim(g.x, g.values)); };
  const paste = (r0: number, flat0: number, text: string) => {
    let lines = parseClipboard(text);
    // pasting dates or times into X switches the table to that kind of X
    let xd = data;
    if (mode === 'xy' && flat0 === 0 && (data.xFormat ?? 'number') === 'number') {
      const col = lines.map((l) => l[0] ?? '');
      const f = detectXFormat(col.filter((c, i) => i > 0 || !/[a-z]/i.test(c) || looksLikeDate(c)));
      if (f) xd = { ...data, xFormat: f, xOrigin: f === 'date' ? firstDateIso(col) ?? undefined : undefined };
    }
    // a first row with names: the X title and the data sets
    const ys = lines[0].slice(flat0 === 0 ? 1 : 0), firstX = flat0 === 0 ? (lines[0][0] ?? '') : '';
    const headed = lines.length > 1 && (ys.length ? ys.some(isWord) && ys.every((x) => x.trim() === '' || isWord(x)) : isWord(firstX) && parseX(firstX, xd) === undefined);
    const empty = data.values.every((row) => row.every((c) => c.every((v) => v === null)));
    const atStart = flat0 <= 1;
    const head = headed && ys.length && atStart ? groupNames(ys) : null;
    if (headed) lines = lines.slice(1);
    const width = Math.max(...lines.map((l) => l.length)) - (flat0 === 0 ? 1 : 0), f0 = Math.max(0, flat0 - 1);
    let n = reps; const names = [...series];
    if (head) { if (mode === 'xy') n = Math.min(MAXREPS, Math.max(...head.counts, empty ? 1 : reps)); if (empty) names.length = 0; head.names.forEach((h, i) => { names[i] = h; }); }
    else if (series.length === 1 && mode === 'xy') n = Math.min(MAXREPS, Math.max(reps, f0 + width));
    while (names.length * n < f0 + (head ? 0 : width)) names.push(`${mode === 'xy' ? 'Data set' : 'Group'} ${letters(names.length)}`);
    const place = head ? head.counts.flatMap((k, c) => Array.from({ length: k }, (_, j) => [c, j])) : Array.from({ length: Math.max(0, width) }, (_, j) => [Math.floor((f0 + j) / n), (f0 + j) % n]);
    const L = Math.max(data.x.length, r0 + lines.length);
    const x: Cell[] = Array.from({ length: L }, (_, r) => data.x[r] ?? null);
    const values: Cell[][][] = Array.from({ length: L }, (_, r) => names.map((_, s) => Array.from({ length: n }, (_, k) => get(r, s, k))));
    lines.forEach((line, i) => line.forEach((cell, j) => {
      if (flat0 === 0 && j === 0) { const v = mode === 'xy' ? parseX(cell, xd) : parseNumber(cell); x[r0 + i] = v === undefined ? null : v; return; }
      const p = place[j - (flat0 === 0 ? 1 : 0)]; if (!p || p[0] >= names.length || p[1] >= n) return;
      const v = parseNumber(cell); values[r0 + i][p[0]][p[1]] = v === undefined ? null : v;
    }));
    tellSkipped(lines.flatMap((l) => l.slice(flat0 === 0 ? 1 : 0)));
    const out = { ...trim(x, values), series: names, reps: n, ...(headed && firstX.trim() ? { xName: firstX.trim() } : {}) };
    onChange(mode === 'xy' ? { ...out, xFormat: xd.xFormat, xOrigin: xd.xOrigin } : out);
  };
  const xParse = useCallback((t: string) => parseX(t, data), [data]);
  const xFmt = useCallback((v: Cell) => formatX(v, data), [data]);
  const setXFormat = (f: XFormat) => {
    // keep what each X cell shows meaningful: dates start counting from the first date (or today)
    const origin = f === 'date' ? data.xOrigin ?? new Date().toISOString().slice(0, 10) : data.xOrigin;
    onChange({ ...data, xFormat: f, xOrigin: origin });
  };
  const setReps = (n: number) => {
    n = Math.max(1, Math.min(MAXREPS, Math.round(n) || 1));
    onChange({ ...data, reps: n, values: data.values.map((row) => row.map((c) => Array.from({ length: n }, (_, k) => c[k] ?? null))) });
  };
  const addSeries = () => onChange({ ...data, series: [...series, `${mode === 'xy' ? 'Data set' : 'Group'} ${letters(series.length)}`], values: data.values.map((row) => [...row, Array(reps).fill(null)]) });
  const removeSeries = (s: number) => onChange({ ...data, series: series.filter((_, i) => i !== s), values: data.values.map((row) => row.filter((_, i) => i !== s)) }, { sets: without(series.length, s) });
  const nav = (r: number, flat: number, dr: number, dc: number) => {
    const f = Math.max(0, Math.min(series.length * reps, flat + dc));
    const rr = Math.max(0, r + dr);
    focusCell(f === 0 ? `x-${rr}` : `xy-${rr}-${Math.floor((f - 1) / reps)}-${(f - 1) % reps}`);
  };
  return (
    <div className="grid-wrap">
      {mode === 'xy' && <div className="grid-toolbar"><label>Replicates per X <NumInput late min={1} max={MAXREPS} value={reps} onChange={(e) => setReps(Number(e.target.value))} /></label>
        <label>X is <select value={data.xFormat ?? 'number'} onChange={(e) => setXFormat(e.target.value as XFormat)}><option value="number">numbers</option><option value="date">dates</option><option value="time">times of day</option><option value="elapsed">durations (h:mm:ss)</option></select></label>
        {data.xFormat === 'date' && <label>Day 0 <input type="date" value={data.xOrigin ?? ''} onChange={(e) => e.target.value && onChange({ ...data, xOrigin: e.target.value, x: data.x.map((x) => (typeof x === 'number' ? Number((x - ((parseDate(e.target.value)! - originMs(data)) / 86400000)).toPrecision(12)) : x)) })} /></label>}
        {data.xFormat && data.xFormat !== 'number' && <Tip line={`Analyses use ${xUnit(data.xFormat)}`}>{data.xFormat === 'date' ? 'Dates are analysed as days since Day 0, so a fitted rate constant is per day and a half-life is in days.' : 'Times and durations are analysed as hours (1:30 = 1.5), so rates are per hour.'}</Tip>}
      </div>}
      <table className="grid">
        <thead>
          <tr>
            <th className="rownum" rowSpan={mode === 'xy' ? 2 : 1}></th>
            <th className="xcol" rowSpan={mode === 'xy' ? 2 : 1}>
              <div className="colletter">X</div>
              <TextCell value={data.xName} onChange={(v) => onChange({ ...data, xName: v })} />
            </th>
            {series.map((g, s) => (
              <th key={s} colSpan={reps} className="groupcol">
                <div className="colletter">{letters(s)}<span className="colbtns"><button title="Delete" onClick={() => removeSeries(s)}>×</button></span></div>
                <TextCell value={g} onChange={(v) => onChange({ ...data, series: series.map((x, i) => (i === s ? v : x)) })} />
              </th>
            ))}
            <th className="addcol" rowSpan={mode === 'xy' ? 2 : 1}><button onClick={addSeries}>＋ {mode === 'xy' ? 'Data set' : 'Group'}</button></th>
          </tr>
          {mode === 'xy' && <tr>{series.map((_, s) => Array.from({ length: reps }, (_, k) => <th key={`${s}-${k}`} className={`rep${k === 0 ? ' first' : ''}`}>{letters(s)}:Y{k + 1}</th>))}</tr>}
        </thead>
        <tbody>
          {Array.from({ length: drawn }, (_, r) => (
            <tr key={r}>
              <td className="rownum">{r + 1}</td>
              <td className={`xcell${data.xFormat && data.xFormat !== 'number' ? ' wide' : ''}`}><NumCell id={`x-${r}`} value={data.x[r] ?? null} parse={mode === 'xy' && data.xFormat && data.xFormat !== 'number' ? xParse : undefined} fmt={mode === 'xy' && data.xFormat && data.xFormat !== 'number' ? xFmt : undefined} onCommit={(v) => setX(r, v)} onPaste={(t) => paste(r, 0, t)} onNav={(dr, dc) => nav(r, 0, dr, dc)} /></td>
              {series.map((_, s) => Array.from({ length: reps }, (_, k) => (
                <td key={`${s}-${k}`} className={k === 0 ? 'first' : ''}>
                  <NumCell id={`xy-${r}-${s}-${k}`} value={get(r, s, k)} onCommit={(v) => set(r, s, k, v)} onPaste={(t) => paste(r, 1 + s * reps + k, t)} onNav={(dr, dc) => nav(r, 1 + s * reps + k, dr, dc)}
                    exKey={ex ? cellKey(r, s, k) : undefined} excluded={ex?.has(cellKey(r, s, k))} onToggleExclude={ex ? () => ex.toggle(cellKey(r, s, k)) : undefined} />
                </td>
              )))}
              <td></td>
            </tr>
          ))}
          {rest}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------ nested table (groups → subcolumns → rows)

function NestedGrid({ data, onChange, ex }: { data: NestedData; onChange: (d: NestedData, change?: TableChange) => void; ex: Ex }) {
  const nRows = Math.max(10, ...data.values.flatMap((g) => g.map((u) => u.length + 3)));
  const { drawn, rest } = usePortion(nRows);
  const clone = () => data.values.map((g) => g.map((u) => [...u]));
  const set = (g: number, u: number, r: number, v: Cell) => {
    const values = clone(); const col = values[g][u];
    while (col.length <= r) col.push(null);
    col[r] = v;
    while (col.length && col[col.length - 1] === null) col.pop();
    onChange({ ...data, values });
  };
  const flat = data.groups.flatMap((_, g) => data.units[g].map((_, u) => [g, u] as const));
  const paste = (g0: number, u0: number, r0: number, text: string) => {
    let lines = parseClipboard(text); const values = clone(), units = data.units.map((u) => [...u]);
    const start = flat.findIndex(([g, u]) => g === g0 && u === u0);
    const places = [...flat];
    // more columns than the table has: more animals in the last group
    const last = data.groups.length - 1;
    while (places.length < start + Math.max(...lines.map((l) => l.length))) { units[last].push(`Unit ${units[last].length + 1}`); values[last].push([]); places.push([last, units[last].length - 1]); }
    if (lines.length > 1 && lines[0].some(isWord) && lines[0].every((x) => x.trim() === '' || isWord(x))) {
      lines[0].forEach((h, j) => { const t = places[start + j]; if (t && h.trim()) units[t[0]][t[1]] = h.trim(); });
      lines = lines.slice(1);
    }
    tellSkipped(lines.flat());
    lines.forEach((line, i) => line.forEach((cell, j) => {
      const t = places[start + j]; if (!t) return;
      const col = values[t[0]][t[1]]; while (col.length <= r0 + i) col.push(null);
      const v = parseNumber(cell); col[r0 + i] = v === undefined ? null : v;
    }));
    values.forEach((gr) => gr.forEach((col) => { while (col.length && col[col.length - 1] === null) col.pop(); }));
    onChange({ ...data, units, values });
  };
  const addUnit = (g: number) => onChange({ ...data, units: data.units.map((u, i) => (i === g ? [...u, `Unit ${u.length + 1}`] : u)), values: data.values.map((v, i) => (i === g ? [...v, []] : v)) });
  const addGroup = () => onChange({ ...data, groups: [...data.groups, `Group ${letters(data.groups.length)}`], units: [...data.units, ['Unit 1', 'Unit 2', 'Unit 3']], values: [...data.values, [[], [], []]] });
  const removeGroup = (g: number) => onChange({ ...data, groups: data.groups.filter((_, i) => i !== g), units: data.units.filter((_, i) => i !== g), values: data.values.filter((_, i) => i !== g) }, { sets: without(data.groups.length, g) });
  const nav = (fi: number, r: number, dr: number, dc: number) => { const t = flat[Math.max(0, Math.min(flat.length - 1, fi + dc))]; focusCell(`n-${Math.max(0, r + dr)}-${t[0]}-${t[1]}`); };
  return (
    <div className="grid-wrap">
      <table className="grid">
        <thead>
          <tr>
            <th className="rownum" rowSpan={2}></th>
            {data.groups.map((g, gi) => (
              <th key={gi} colSpan={data.units[gi].length} className="groupcol">
                <div className="colletter">{letters(gi)}<span className="colbtns"><button title="Add subcolumn" onClick={() => addUnit(gi)}>＋</button><button title="Delete group" onClick={() => removeGroup(gi)}>×</button></span></div>
                <TextCell value={g} onChange={(v) => onChange({ ...data, groups: data.groups.map((x, i) => (i === gi ? v : x)) })} />
              </th>
            ))}
            <th className="addcol" rowSpan={2}><button onClick={addGroup}>＋ Group</button></th>
          </tr>
          <tr>{data.groups.map((_, gi) => data.units[gi].map((u, ui) => (
            <th key={`${gi}-${ui}`} className={`rep${ui === 0 ? ' first' : ''}`}>
              <input className="unit-in" value={u} onChange={(e) => onChange({ ...data, units: data.units.map((us, i) => (i === gi ? us.map((x, j) => (j === ui ? e.target.value : x)) : us)) })} />
            </th>
          )))}</tr>
        </thead>
        <tbody>
          {Array.from({ length: drawn }, (_, r) => (
            <tr key={r}>
              <td className="rownum">{r + 1}</td>
              {flat.map(([g, u], fi) => (
                <td key={`${g}-${u}`} className={u === 0 ? 'first' : ''}>
                  <NumCell id={`n-${r}-${g}-${u}`} value={data.values[g]?.[u]?.[r] ?? null} onCommit={(v) => set(g, u, r, v)} onPaste={(t) => paste(g, u, r, t)} onNav={(dr, dc) => nav(fi, r, dr, dc)}
                    exKey={cellKey(g, u, r)} excluded={ex.has(cellKey(g, u, r))} onToggleExclude={() => ex.toggle(cellKey(g, u, r))} />
                </td>
              ))}
              <td></td>
            </tr>
          ))}
          {rest}
        </tbody>
      </table>
    </div>
  );
}

const hints: Record<TableData['kind'], string> = {
  column: 'Each column is a group; paste a header row to name the columns. For repeated measures, each row is one subject.',
  grouped: 'Each cell holds replicates (A:1, A:2, …) for one group at one row.',
  xy: 'Enter X in the first column and replicate Y values for each data set. For dose-response, enter concentrations (e.g. 1e-8) and choose a log X axis.',
  contingency: 'Enter counts: each row is a group, each column an outcome.',
  survival: 'Enter the time each subject was followed in X, and 1 (event, e.g. death) or 0 (censored) in that subject’s group column. Leave other groups blank.',
  parts: 'Each row is one mutually exclusive category; enter its count or amount.',
  multivar: 'Each column is a variable, each row is one individual (subject, animal, cell).',
  nested: 'Each group has subcolumns for experimental units (e.g. animals); each row in a subcolumn is a technical replicate (e.g. cells or slices).'
};

/** The block toolbar floats at the bottom of the table's visible area so it never moves the cells under the pointer. */
function barStyle(el: HTMLElement | null): React.CSSProperties {
  if (!el) return {};
  const r = el.getBoundingClientRect();
  return { left: r.left + r.width / 2, top: Math.min(r.bottom, window.innerHeight) - 56 };
}

interface Rect { r0: number; c0: number; r1: number; c1: number }
let gridSeq = 0;

/** Selecting a block of cells (drag, or ⇧-click / ⇧-arrows from the first cell) and acting on all of them at once:
 *  clear, exclude/include, copy/cut, or fill with one value (type it and press ⌘↩). Works on every table type by
 *  pasting a block into the table, so each table keeps its own layout rules. */
function useRange(ref: React.RefObject<HTMLDivElement>, excluded: string[], onExcluded: (e: string[]) => void) {
  const [id] = useState(() => `dg${++gridSeq}`);
  const [rect, setRect] = useState<Rect | null>(null);
  const [fillValue, setFillValue] = useState('');
  const anchor = useRef<{ r: number; c: number } | null>(null);
  const dragging = useRef(false);
  const posOf = (el: EventTarget | null): { r: number; c: number; input: HTMLInputElement } | null => {
    const input = (el as HTMLElement | null)?.closest?.('input.cell') as HTMLInputElement | null;
    if (!input || !cellApi.has(input)) return null;
    const td = input.closest('td') as HTMLTableCellElement | null, tr = input.closest('tr') as HTMLTableRowElement | null;
    if (!td || !tr || !tr.parentElement || tr.parentElement.tagName !== 'TBODY') return null;
    return { r: tr.sectionRowIndex, c: td.cellIndex, input };
  };
  const norm = (a: { r: number; c: number }, b: { r: number; c: number }): Rect => ({ r0: Math.min(a.r, b.r), r1: Math.max(a.r, b.r), c0: Math.min(a.c, b.c), c1: Math.max(a.c, b.c) });
  /** the selected cells, row by row (only number cells) */
  const cells = (): HTMLInputElement[][] => {
    const tb = ref.current?.querySelector('table.grid tbody') as HTMLTableSectionElement | null;
    if (!tb || !rect) return [];
    const out: HTMLInputElement[][] = [];
    for (let r = rect.r0; r <= rect.r1; r++) {
      const tr = tb.rows[r]; if (!tr) continue;
      const row: HTMLInputElement[] = [];
      for (let c = rect.c0; c <= rect.c1; c++) { const inp = tr.cells[c]?.querySelector('input.cell') as HTMLInputElement | null; if (inp && cellApi.has(inp)) row.push(inp); }
      if (row.length) out.push(row);
    }
    return out;
  };
  const count = rect ? (rect.r1 - rect.r0 + 1) * (rect.c1 - rect.c0 + 1) : 0;
  const writeBlock = (value: (inp: HTMLInputElement) => string) => {
    const m = cells(); if (!m.length) return;
    const text = m.map((row) => row.map(value).join('\t')).join('\n') + '\n';
    asIs = true; try { cellApi.get(m[0][0])!.paste(text); } finally { asIs = false; }
    park();
  };
  /** after acting on a block, step out of the text box so ⌘Z undoes the whole block, not the box's typing */
  const park = () => { (document.activeElement as HTMLElement | null)?.blur?.(); ref.current?.focus({ preventScroll: true }); };
  const clear = () => writeBlock(() => '');
  const fill = (v: string) => { if (v.trim() === '' || parseNumber(v) === undefined) return; writeBlock(() => v.trim()); };
  const copy = (cut: boolean) => {
    const m = cells(); if (!m.length) return;
    writeClipboardText(m.map((row) => row.map((i) => i.value).join('\t')).join('\n'));
    if (cut) clear();
  };
  const keys = () => cells().flat().map((i) => cellApi.get(i)!.exKey).filter((k): k is string => !!k);
  const allExcluded = count > 1 && (() => { const k = keys(); return k.length > 0 && k.every((x) => excluded.includes(x)); })();
  const toggleExclude = () => {
    const k = keys(); if (!k.length) return;
    onExcluded(allExcluded ? excluded.filter((x) => !k.includes(x)) : [...new Set([...excluded, ...k])]);
    park();
  };
  const reset = () => { setRect(null); anchor.current = null; };
  const contains = (input: HTMLInputElement) => { const p = posOf(input); return !!(p && rect && count > 1 && p.r >= rect.r0 && p.r <= rect.r1 && p.c >= rect.c0 && p.c <= rect.c1); };
  const firstCell = () => cells()[0]?.[0] ?? null;
  useEffect(() => {
    const up = () => { dragging.current = false; };
    // a drag that starts inside a text box keeps sending events to that box, so look at what is under the pointer
    const move = (e: MouseEvent) => {
      if (!dragging.current || !anchor.current || !(e.buttons & 1)) return;
      const p = posOf(document.elementFromPoint(e.clientX, e.clientY)); if (!p || !ref.current?.contains(p.input)) return;
      const r = norm(anchor.current, p);
      if (r.r0 !== r.r1 || r.c0 !== r.c1) { e.preventDefault(); (document.activeElement as HTMLInputElement | null)?.setSelectionRange?.(0, 0); }
      setRect((old) => (old && old.r0 === r.r0 && old.r1 === r.r1 && old.c0 === r.c0 && old.c1 === r.c1 ? old : r));
    };
    window.addEventListener('mousemove', move);
    const outside = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.range-bar')) setRect(null); };
    window.addEventListener('mouseup', up); window.addEventListener('mousedown', outside);
    return () => { window.removeEventListener('mouseup', up); window.removeEventListener('mousedown', outside); window.removeEventListener('mousemove', move); };
  }, [ref]);
  const onMouseDown = (e: React.MouseEvent) => {
    const p = posOf(e.target); if (!p || e.button !== 0) return;
    if (e.shiftKey && anchor.current) { e.preventDefault(); setRect(norm(anchor.current, p)); return; }
    anchor.current = { r: p.r, c: p.c }; setRect(norm(p, p));
    // a click in the cell being edited places the caret as usual; otherwise take the press ourselves so dragging
    // across cells selects a block instead of starting a text drag
    dragging.current = true;
    if (document.activeElement === p.input) return;
    e.preventDefault(); p.input.focus(); p.input.select();
  };
  const onMouseOver = (e: React.MouseEvent) => {
    if (!dragging.current || !anchor.current) return;
    const p = posOf(e.target); if (!p) return;
    const r = norm(anchor.current, p);
    if (r.r0 !== r.r1 || r.c0 !== r.c1) { window.getSelection()?.removeAllRanges(); (document.activeElement as HTMLInputElement | null)?.setSelectionRange?.(0, 0); }
    setRect(r);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest?.('.range-bar, .grid-toolbar, .formula-edit')) return; // typing in the boxes around the table is not a command for the block
    const p = posOf(e.target);
    // ⇧-arrows grow the block from the first cell
    if (p && e.shiftKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      if (!anchor.current) anchor.current = { r: p.r, c: p.c };
      const cur = rect ?? norm(p, p);
      const end = { r: anchor.current.r === cur.r0 ? cur.r1 : cur.r0, c: anchor.current.c === cur.c0 ? cur.c1 : cur.c0 };
      if (e.key === 'ArrowUp') end.r = Math.max(0, end.r - 1); if (e.key === 'ArrowDown') end.r += 1;
      if (e.key === 'ArrowLeft') end.c = Math.max(0, end.c - 1); if (e.key === 'ArrowRight') end.c += 1;
      setRect(norm(anchor.current, end)); e.preventDefault(); e.stopPropagation(); return;
    }
    if (count < 2) return;
    const mod = e.metaKey || e.ctrlKey;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'Backspace' || e.key === 'Delete') { stop(); clear(); }
    else if (mod && e.key.toLowerCase() === 'c') { stop(); copy(false); }
    else if (mod && e.key.toLowerCase() === 'x') { stop(); copy(true); }
    else if (mod && e.key.toLowerCase() === 'e') { stop(); toggleExclude(); }
    else if ((mod || e.altKey) && e.key === 'Enter') { stop(); fill((e.target as HTMLInputElement).value); }
    else if (e.key === 'Escape') { stop(); reset(); }
    else if (e.key.length === 1 && !mod) { /* typing starts in the focused cell; the block stays until ⌘↩ fills it */ }
    else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Tab'].includes(e.key)) reset();
  };
  const css = rect && count > 1
    ? `#${id} table.grid tbody tr:nth-child(n+${rect.r0 + 1}):nth-child(-n+${rect.r1 + 1}) > td:nth-child(n+${rect.c0 + 1}):nth-child(-n+${rect.c1 + 1}) input.cell { background: rgba(10, 122, 255, 0.16); box-shadow: inset 0 0 0 0.5px rgba(10, 122, 255, 0.45); caret-color: transparent; }`
    : '';
  return { id, count, css, onMouseDown, onMouseOver, onKeyDown, clear, fill, copy, toggleExclude, allExcluded, reset, fillValue, setFillValue, contains, firstCell };
}

export default function DataGrid({ data, excluded, onChange, onExcluded }: { data: TableData; excluded: string[]; onChange: (d: TableData, change?: TableChange) => void; onExcluded: (e: string[]) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const set = new Set(excluded);
  const ex: Ex = { has: (k) => set.has(k), toggle: (k) => onExcluded(set.has(k) ? excluded.filter((x) => x !== k) : [...excluded, k]) };
  let grid;
  switch (data.kind) {
    case 'column': grid = data.summary ? <SummaryGrid data={data} onChange={onChange} /> : <ColumnGrid data={data} onChange={(c, _l, ch) => onChange(recalc(c).data, ch)} ex={ex} />; break;
    case 'grouped': grid = <GroupedGrid data={data} onChange={onChange} ex={ex} />; break;
    case 'xy': grid = <XYGrid data={data} onChange={onChange} ex={ex} mode="xy" />; break;
    case 'contingency': {
      const c = data as ContingencyData;
      const asGrouped: GroupedData = { kind: 'grouped', rows: c.rows, cols: c.cols, reps: 1, rowFactor: 'Group', colFactor: 'Outcome', values: c.rows.map((_, r) => c.cols.map((_, k) => [c.counts[r]?.[k] ?? null])) };
      grid = <GroupedGrid data={asGrouped} mode="contingency" onChange={(g, ch) => onChange({ kind: 'contingency', rows: g.rows, cols: g.cols, counts: g.values.map((row) => row.map((cell) => cell[0] ?? null)) }, ch)} />;
      break;
    }
    case 'parts': {
      const p = data as PartsData;
      const asGrouped: GroupedData = { kind: 'grouped', rows: p.categories, cols: ['Value'], reps: 1, rowFactor: 'Category', colFactor: '', values: p.categories.map((_, r) => [[p.values[r] ?? null]]) };
      grid = <GroupedGrid data={asGrouped} mode="parts" onChange={(g, ch) => onChange({ kind: 'parts', categories: g.rows, values: g.values.map((row) => row[0]?.[0] ?? null) }, ch?.rows && { sets: ch.rows })} />;
      break;
    }
    case 'multivar': {
      const m = data as MultiVarData;
      grid = <ColumnGrid data={{ kind: 'column', groups: m.vars, values: m.values, formulas: m.formulas }} ex={ex} labels={m.labels ?? []}
        onLabels={(l, rn) => onChange(recalc({ ...m, labels: l.length ? l : undefined, formulas: rn ? m.formulas?.map((f) => f && moveFormula(f, m.vars, (i) => i, rn)) : m.formulas }).data)}
        onChange={(c, l, ch) => onChange(recalc({ ...m, vars: c.groups, values: c.values, formulas: c.formulas, ...(l ? { labels: l.length ? l : undefined } : {}) }).data, ch)} />;
      break;
    }
    case 'nested': grid = <NestedGrid data={data as NestedData} onChange={onChange} ex={ex} />; break;
    case 'survival': {
      const sv = data as SurvivalData;
      const asXY: XYData = { kind: 'xy', xName: sv.timeName, x: sv.time, series: sv.groups, reps: 1, values: sv.values.map((row) => sv.groups.map((_, g) => [row[g] ?? null])) };
      grid = <XYGrid data={asXY} mode="survival" onChange={(x, ch) => onChange({ kind: 'survival', timeName: x.xName, time: x.x, groups: x.series, values: x.values.map((row) => row.map((cell) => cell[0] ?? null)) }, ch)} />;
      break;
    }
  }
  const range = useRange(ref, excluded, onExcluded);
  // right-click (two-finger click) on a value: cut, copy, paste, paste transposed, exclude, clear
  const onContextMenu = (e: React.MouseEvent) => {
    const input = (e.target as HTMLElement).closest?.('input.cell') as HTMLInputElement | null;
    if (!input || !cellApi.has(input)) return; // headers and names keep the usual text menu
    e.preventDefault();
    const api = cellApi.get(input)!;
    const multi = range.contains(input);
    if (!multi) { range.reset(); input.focus(); input.select(); }
    const at = multi ? range.firstCell() ?? input : input;
    const exKey = api.exKey;
    const isEx = !!exKey && excluded.includes(exKey);
    const copyOne = () => writeClipboardText(input.value);
    const clearOne = () => { asIs = true; try { api.paste('\n'); } finally { asIs = false; } };
    openContextMenu(e.clientX, e.clientY, [
      { label: 'Cut', shortcut: key('⌘X'), onClick: () => { if (multi) range.copy(true); else { copyOne(); clearOne(); } } },
      { label: 'Copy', shortcut: key('⌘C'), onClick: () => (multi ? range.copy(false) : copyOne()) },
      { label: 'Paste', shortcut: key('⌘V'), onClick: () => { pasteAt(at, false); } },
      { label: 'Paste transposed', shortcut: key('⇧⌘V'), hint: 'Rows of what you copied become columns here, and columns become rows', onClick: () => { pasteAt(at, true); } },
      'sep',
      ...(exKey ? [{ label: multi ? (range.allExcluded ? 'Include these values' : 'Exclude these values') : isEx ? 'Include this value' : 'Exclude this value', shortcut: key('⌘E'), hint: 'Excluded values stay in the table but are left out of graphs and analyses', onClick: () => (multi ? range.toggleExclude() : ex.toggle(exKey)) }] : []),
      { label: multi ? `Clear ${range.count} cells` : 'Clear', shortcut: '⌫', onClick: () => (multi ? range.clear() : clearOne()) },
      'sep',
      { label: 'Always transpose when pasting', checked: pasteTransposed(), onClick: () => setPasteTransposed(!pasteTransposed()) }
    ]);
  };
  return (
    <div ref={ref} onContextMenu={onContextMenu} className={`datagrid${range.count > 1 ? ' ranging' : ''}`} id={range.id} tabIndex={-1} onMouseDown={range.onMouseDown} onMouseOver={range.onMouseOver} onDragStart={(e) => { if ((e.target as HTMLElement).closest?.('input.cell')) e.preventDefault(); }} onKeyDownCapture={range.onKeyDown}>
      {range.css && <style>{range.css}</style>}
      {range.count > 1 && createPortal(
        <div className="range-bar" style={barStyle(ref.current)} onMouseDown={(e) => { if ((e.target as HTMLElement).tagName !== 'INPUT') e.preventDefault(); }}>
          <b>{range.count} cells</b>
          <button onClick={range.clear} title="Delete or Backspace">Clear</button>
          <button onClick={range.toggleExclude} title="⌘E">{range.allExcluded ? 'Include' : 'Exclude'}</button>
          <button onClick={() => range.copy(false)} title="⌘C">Copy</button>
          <span className="fill"><input placeholder="value" value={range.fillValue} onChange={(e) => range.setFillValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') range.fill(range.fillValue); }} /><button onClick={() => range.fill(range.fillValue)}>Fill</button></span>
          <button className="link" onClick={range.reset}>Done</button>
        </div>,
        document.body)}
      <div className="grid-hint-row">
        <Tip line="Paste from Excel. ⇧⌘V pastes transposed.">Type or paste values straight from Excel. {hints[data.kind]}{!['contingency', 'survival', 'parts'].includes(data.kind) && ' Right-click a value (two-finger click on a Mac) to cut, copy, paste, paste transposed, or exclude it without deleting it (⌘E).'} Drag across cells (or ⇧-click) to select a block and clear, exclude, copy or fill it at once. To turn copied rows into columns, press ⇧⌘V (Paste transposed) instead of ⌘V, or tick “Transpose when pasting” to always do it. Numbers written with a decimal comma (4,5 or 1.234,5) are read correctly.</Tip>
        <PasteTransposeToggle />
      </div>
      {grid}
    </div>
  );
}
