// Calculated columns: a column whose values come from a formula over the other columns, row by row.
//   = B / A * 100            other columns by letter
//   = [Weight (g)] / 1000    or by name in brackets (text columns too)
//   = IF([Group] = "Drug", B, NA)
//   = B - COLMEAN(B)         whole-column statistics: COLMEAN, COLSD, COLSEM, COLMEDIAN, COLSUM, COLMIN, COLMAX, COLN
//   = B - MEANIF(B, [Group], "Vehicle")   statistics of the rows that match: MEANIF, SUMIF, COUNTIF, MEDIANIF
//   = B - LAG(B)  · LEAD(B, 2) · CUMSUM(B) · RANK(B) · ROW()    window functions
// The expression parser is our own (no eval), so a formula can only compute.
import type { Cell, ColumnData, MultiVarData } from '../types';

type V = number | string | null;
type Ctx = { row: number; col: (ref: string) => V[]; n: number };
type Node = (c: Ctx) => V;
type ColNode = { colRef: string };

const letterIndex = (s: string) => [...s].reduce((a, ch) => a * 26 + (ch.charCodeAt(0) - 64), 0) - 1;
const num = (v: V): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const nums = (vs: V[]) => vs.map(num).filter((x): x is number => x !== null);
const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const sd = (a: number[]) => { const m = mean(a); return m === null || a.length < 2 ? null : Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
const median = (a: number[]) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const ar = (f: (...a: number[]) => number) => (...a: V[]) => { const n = a.map(num); return n.some((x) => x === null) ? null : f(...(n as number[])); };

const ROWFN: Record<string, (...a: V[]) => V> = {
  LOG: ar(Math.log10), LOG10: ar(Math.log10), LN: ar(Math.log), LOG2: ar(Math.log2), EXP: ar(Math.exp), SQRT: ar(Math.sqrt), ABS: ar(Math.abs),
  SIN: ar(Math.sin), COS: ar(Math.cos), TAN: ar(Math.tan), ROUND: ar((x, d = 0) => Math.round(x * 10 ** d) / 10 ** d), FLOOR: ar(Math.floor), CEIL: ar(Math.ceil),
  POW: ar(Math.pow), MIN: (...a) => { const n = nums(a); return n.length ? Math.min(...n) : null; }, MAX: (...a) => { const n = nums(a); return n.length ? Math.max(...n) : null; },
  MEAN: (...a) => mean(nums(a)), SUM: (...a) => { const n = nums(a); return n.length ? n.reduce((s, x) => s + x, 0) : null; },
  ISBLANK: (v) => (v === null || v === '' ? 1 : 0), NA: () => null
};
const COLFN: Record<string, (v: number[]) => number | null> = {
  COLMEAN: mean, COLSD: sd, COLSEM: (a) => { const s = sd(a); return s === null ? null : s / Math.sqrt(a.length); }, COLMEDIAN: median,
  COLSUM: (a) => a.reduce((s, x) => s + x, 0), COLMIN: (a) => (a.length ? Math.min(...a) : null), COLMAX: (a) => (a.length ? Math.max(...a) : null), COLN: (a) => a.length
};
const IFFN: Record<string, (v: number[]) => number | null> = { MEANIF: mean, SUMIF: (a) => a.reduce((s, x) => s + x, 0), COUNTIF: (a) => a.length, MEDIANIF: median, SDIF: sd };

export function compileCalc(text: string): (c: Ctx) => V {
  const src = text.replace(/^\s*=/, '').trim();
  if (!src) throw new Error('Type a formula, for example  = B / A * 100');
  const toks = src.match(/\d*\.?\d+(?:[eE][+-]?\d+)?|\[[^\]]*\]|"[^"]*"|[A-Za-z_][A-Za-z0-9_]*|<=|>=|<>|!=|==|[-+*/^(),<>=&|!]|\S/g) ?? [];
  let pos = 0;
  const peek = () => toks[pos], next = () => toks[pos++];
  const expect = (t: string) => { if (next() !== t) throw new Error(`Expected “${t}”`); };
  const bin = (a: Node, b: Node, f: (x: number, y: number) => V): Node => (c) => { const x = num(a(c)), y = num(b(c)); return x === null || y === null ? null : f(x, y); };
  const or = (): Node => { let a = and(); while (peek() === '|' || peek()?.toUpperCase() === 'OR') { next(); const l = a, b = and(); a = (c) => (truthy(l(c)) || truthy(b(c)) ? 1 : 0); } return a; };
  const and = (): Node => { let a = cmp(); while (peek() === '&' || peek()?.toUpperCase() === 'AND') { next(); const l = a, b = cmp(); a = (c) => (truthy(l(c)) && truthy(b(c)) ? 1 : 0); } return a; };
  const cmp = (): Node => {
    const a = add();
    const op = peek();
    if (!['<', '>', '<=', '>=', '=', '==', '!=', '<>'].includes(op ?? '')) return a;
    next(); const b = add();
    return (c) => {
      const x = a(c), y = b(c);
      if (x === null || y === null) return op === '=' || op === '==' ? (x === y ? 1 : 0) : op === '!=' || op === '<>' ? (x === y ? 0 : 1) : null;
      const nx = num(x), ny = num(y);
      const [p, q] = nx !== null && ny !== null ? [nx, ny] : [String(x), String(y)];
      switch (op) { case '<': return p < q ? 1 : 0; case '>': return p > q ? 1 : 0; case '<=': return p <= q ? 1 : 0; case '>=': return p >= q ? 1 : 0; case '!=': case '<>': return p !== q ? 1 : 0; default: return p === q ? 1 : 0; }
    };
  };
  const add = (): Node => { let a = mul(); while (peek() === '+' || peek() === '-') { const op = next(); a = bin(a, mul(), op === '+' ? (x, y) => x + y : (x, y) => x - y); } return a; };
  const mul = (): Node => { let a = unary(); while (peek() === '*' || peek() === '/') { const op = next(); a = bin(a, unary(), op === '*' ? (x, y) => x * y : (x, y) => (y === 0 ? null : x / y)); } return a; };
  const unary = (): Node => {
    if (peek() === '-') { next(); const a = unary(); return (c) => { const x = num(a(c)); return x === null ? null : -x; }; }
    if (peek() === '+') { next(); return unary(); }
    if (peek() === '!' || peek()?.toUpperCase() === 'NOT') { next(); const a = unary(); return (c) => (truthy(a(c)) ? 0 : 1); }
    return power();
  };
  const power = (): Node => { const a = atom(); if (peek() === '^') { next(); return bin(a, unary(), (x, y) => x ** y); } return a; };
  const colArg = (): ColNode => {
    const t = next();
    if (t?.startsWith('[')) return { colRef: t.slice(1, -1) };
    if (t && /^[A-Z]{1,2}$/.test(t)) return { colRef: t };
    throw new Error(`Expected a column (a letter like B, or [name]) but found “${t ?? 'the end'}”`);
  };
  const atom = (): Node => {
    const t = next();
    if (t === undefined) throw new Error('The formula ends too early');
    if (t === '(') { const a = or(); expect(')'); return a; }
    if (/^\d*\.?\d+(?:[eE][+-]?\d+)?$/.test(t)) { const v = Number(t); return () => v; }
    if (t.startsWith('"')) { const v = t.slice(1, -1); return () => v; }
    if (t.startsWith('[')) { const ref = t.slice(1, -1); return (c) => c.col(ref)[c.row] ?? null; }
    const U = t.toUpperCase();
    if (peek() === '(') {
      next();
      if (U === 'ROW') { expect(')'); return (c) => c.row + 1; }
      if (U === 'IF') { const cond = or(); expect(','); const a = or(); let b: Node = () => null; if (peek() === ',') { next(); b = or(); } expect(')'); return (c) => (truthy(cond(c)) ? a(c) : b(c)); }
      if (COLFN[U]) { const r = colArg(); expect(')'); const f = COLFN[U]; return (c) => f(nums(c.col(r.colRef))); }
      if (IFFN[U]) {
        const r = colArg(); expect(','); const by = colArg(); expect(','); const want = or(); expect(')'); const f = IFFN[U];
        return (c) => { const w = want(c); const vs = c.col(r.colRef), bs = c.col(by.colRef); return f(nums(vs.filter((_, i) => bs[i] !== null && String(bs[i]) === String(w)))); };
      }
      if (U === 'LAG' || U === 'LEAD') {
        const r = colArg(); let k: Node = () => 1; if (peek() === ',') { next(); k = or(); } expect(')');
        return (c) => { const n = num(k(c)) ?? 1; const i = c.row + (U === 'LAG' ? -n : n); const vs = c.col(r.colRef); return i >= 0 && i < vs.length ? vs[i] ?? null : null; };
      }
      if (U === 'CUMSUM') { const r = colArg(); expect(')'); return (c) => { const vs = c.col(r.colRef); if (num(vs[c.row] ?? null) === null) return null; return nums(vs.slice(0, c.row + 1)).reduce((s, x) => s + x, 0); }; }
      if (U === 'RANK') { const r = colArg(); expect(')'); return (c) => { const vs = c.col(r.colRef); const x = num(vs[c.row] ?? null); if (x === null) return null; const a = nums(vs); return a.filter((y) => y < x).length + (a.filter((y) => y === x).length + 1) / 2; }; }
      const fn = ROWFN[U];
      if (!fn) throw new Error(`Unknown function ${t}()`);
      const args: Node[] = [];
      if (peek() !== ')') { args.push(or()); while (peek() === ',') { next(); args.push(or()); } }
      expect(')');
      return (c) => fn(...args.map((a) => a(c)));
    }
    if (U === 'PI') return () => Math.PI;
    if (U === 'NA') return () => null;
    if (/^[A-Z]{1,2}$/.test(t)) return (c) => c.col(t)[c.row] ?? null;
    throw new Error(`“${t}” is not a column or function. Refer to columns by letter (B) or by name in brackets ([Weight]).`);
  };
  const root = or();
  if (pos < toks.length) throw new Error(`Unexpected “${toks[pos]}”`);
  return root;
}
/** The formula after columns were deleted or moved (`at`: new place of a column, null when it is gone) or one was renamed. */
export function moveFormula(f: string, names: string[], at: (i: number) => number | null, rename?: { from: string; to: string }): string {
  return f.replace(/\[[^\]]*\]|"[^"]*"|[A-Za-z_][A-Za-z0-9_]*(\s*\()?/g, (t, call: string | undefined) => {
    if (t.startsWith('"') || call) return t;
    if (t.startsWith('[')) return rename && t.slice(1, -1) === rename.from && !/[[\]]/.test(rename.to) ? `[${rename.to}]` : t;
    if (!/^[A-Z]{1,2}$/.test(t) || ['PI', 'NA', 'OR', 'IF'].includes(t) || names.includes(t)) return t;
    const i = letterIndex(t);
    if (i >= names.length) return t;
    const j = at(i);
    return j === null ? `[${names[i].replace(/[[\]]/g, '')} (deleted)]` : lettersOf(j);
  });
}
const lettersOf = (i: number) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const truthy = (v: V) => v !== null && v !== 0 && v !== '' && v !== '0';

/** Recomputes every calculated column. Columns are referred to by letter (their position) or name; text columns by name.
 *  Calculated columns may use earlier calculated columns. Errors leave the column empty and are reported. */
export function recalc<T extends ColumnData | MultiVarData>(d: T): { data: T; errors: (string | null)[] } {
  const formulas = d.formulas;
  if (!formulas?.some(Boolean)) return { data: d, errors: [] };
  const names = d.kind === 'column' ? d.groups : d.vars;
  const values = d.values.map((c) => [...c]);
  const labels = d.kind === 'multivar' ? d.labels ?? [] : [];
  const errors: (string | null)[] = names.map(() => null);
  const n = Math.max(0, ...values.map((c, i) => (formulas[i] ? 0 : c.length)), ...labels.map((l) => l.values.length));
  const colOf = (ref: string): V[] => {
    const byName = names.indexOf(ref);
    if (byName >= 0) return values[byName] ?? [];
    const lab = labels.find((l) => l.name === ref);
    if (lab) return lab.values;
    if (/^[A-Z]{1,2}$/.test(ref)) { const i = letterIndex(ref); if (i < values.length) return values[i] ?? []; }
    throw new Error(`There is no column “${ref}”`);
  };
  formulas.forEach((f, i) => {
    if (!f || i >= values.length) return;
    try {
      const fn = compileCalc(f);
      const out: Cell[] = [];
      for (let r = 0; r < n; r++) { const v = fn({ row: r, col: colOf, n }); const x = num(v); out.push(x === null ? null : Number(x.toPrecision(12))); }
      while (out.length && out[out.length - 1] === null) out.pop();
      values[i] = out;
    } catch (e) { errors[i] = (e as Error).message; values[i] = []; }
  });
  return { data: { ...d, values } as T, errors };
}
