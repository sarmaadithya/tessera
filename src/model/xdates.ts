// X values as dates, clock times or durations. They are stored as plain numbers so every analysis works unchanged:
// dates as days since the table's first date (xOrigin), clock times and durations as hours.
import type { Cell, XYData } from '../types';

export type XFormat = 'number' | 'date' | 'time' | 'elapsed';

const DAY = 86400000;
const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-12-10", "10-12-2026", "10/12/2026", "10.12.2026", optionally followed by "14:30" or "14:30:15" → UTC ms.
 *  Day-first unless the first number is a 4-digit year, or the second number is over 12 (then month-first). */
export function parseDate(text: string): number | null {
  const t = text.trim();
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?)?Z?$/);
  let y: number, mo: number, d: number;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else {
    m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?)?$/);
    if (!m) {
      // "10 Dec 2026", "Dec 10, 2026"
      const ms = Date.parse(t);
      if (/[a-z]{3}/i.test(t) && Number.isFinite(ms)) { const dt = new Date(ms); return Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate(), dt.getHours(), dt.getMinutes(), dt.getSeconds()); }
      return null;
    }
    const a = +m[1], b = +m[2];
    if (b > 12 && a <= 12) { mo = a; d = b; } else { d = a; mo = b; }
    y = +m[3]; if (y < 100) y += 2000;
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const v = Date.UTC(y, mo - 1, d, m[4] ? +m[4] : 0, m[5] ? +m[5] : 0, m[6] ? +m[6] : 0);
  return Number.isFinite(v) ? v : null;
}

/** "14:30", "14:30:15", "1:05:30" → hours */
export function parseClock(text: string): number | null {
  const m = text.trim().match(/^(-?)(\d+):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?$/);
  if (!m) return null;
  const h = +m[2] + +m[3] / 60 + (m[4] ? +m[4] / 3600 : 0);
  return m[1] ? -h : h;
}

export const looksLikeDate = (t: string) => parseDate(t) !== null && !/^-?\d+(\.\d+)?$/.test(t.trim());
export const looksLikeClock = (t: string) => parseClock(t) !== null;

export function originMs(d: XYData): number {
  const o = d.xOrigin ? parseDate(d.xOrigin) : null;
  return o ?? Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
}

/** text typed or pasted into an X cell → stored number (undefined = not readable) */
export function parseX(text: string, d: XYData, originOverride?: number): Cell | undefined {
  const f = d.xFormat ?? 'number';
  if (!text.trim()) return null;
  if (f === 'date') {
    const ms = parseDate(text);
    if (ms !== null) return Number(((ms - (originOverride ?? originMs(d))) / DAY).toPrecision(12));
    return parseNumber(text);
  }
  if (f === 'time' || f === 'elapsed') { const h = parseClock(text); return h !== null ? Number(h.toPrecision(12)) : parseNumber(text); }
  return parseNumber(text);
}

/** stored number → what the X cell and axis show */
export function formatX(v: Cell, d: XYData, forAxis = false): string {
  if (v === null || v === undefined || typeof v !== 'number' || !Number.isFinite(v)) return '';
  const f = d.xFormat ?? 'number';
  if (f === 'date') {
    const dt = new Date(originMs(d) + v * DAY);
    const date = `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
    const frac = Math.abs(v - Math.round(v)) > 1e-6;
    if (forAxis) return frac ? `${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}` : `${dt.getUTCDate()} ${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[dt.getUTCMonth()]}`;
    return frac ? `${date} ${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}` : date;
  }
  if (f === 'time' || f === 'elapsed') {
    const neg = v < 0; let s = Math.round(Math.abs(v) * 3600);
    const h = Math.floor(s / 3600); s -= h * 3600; const m = Math.floor(s / 60); s -= m * 60;
    const out = f === 'time' ? `${pad(h % 24)}:${pad(m)}` : `${h}:${pad(m)}${s ? `:${pad(s)}` : ''}`;
    return (neg ? '−' : '') + out;
  }
  return String(v);
}

/** Pasted X column: if it is all dates (or all clock times) and the table is still numeric, switch the table's format. */
export function detectXFormat(cells: string[]): XFormat | null {
  const filled = cells.map((c) => c.trim()).filter(Boolean);
  if (!filled.length) return null;
  if (filled.every(looksLikeDate)) return 'date';
  if (filled.every(looksLikeClock)) return 'elapsed';
  return null;
}

/** first date in a pasted column, used as the table's day 0 */
export function firstDateIso(cells: string[]): string | null {
  const ms = cells.map((c) => parseDate(c)).filter((v): v is number => v !== null);
  if (!ms.length) return null;
  const dt = new Date(Math.min(...ms));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export const xUnit = (f: XFormat | undefined) => (f === 'date' ? 'days' : f === 'time' || f === 'elapsed' ? 'hours' : '');

/** a typed or pasted number, as Excel writes it in any language: 4.5, 4,5 (decimal comma), 1.234,5 or 1,234.5
 *  (thousands separators), 1 234,5, a Unicode minus (−4), and stray separators Excel or CSV files leave at the end.
 *  null = empty, undefined = not a number (yet) */
export function parseNumber(s: string): number | null | undefined {
  let t = s.replace(/[\u00a0\u2007\u202f]/g, ' ').trim();
  if (t === '') return null;
  t = t.replace(/^[\u2212\u2013]/, '-').replace(/[;,]+$/, '').replace(/^\+/, '');
  if (t === '' || t === '-') return undefined;
  // spaces or apostrophes between digit groups (1 234,5 · 1'234.5)
  if (/^-?\d{1,3}([ '’]\d{3})+([.,]\d+)?$/.test(t)) t = t.replace(/[ '’]/g, '');
  let norm = t;
  if (/^-?\d+,\d+$/.test(t)) norm = t.replace(',', '.'); // 4,5
  else if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(t)) norm = t.replace(/\./g, '').replace(',', '.'); // 1.234,5
  else if (/^-?\d{1,3}(,\d{3})+\.\d+$/.test(t)) norm = t.replace(/,/g, ''); // 1,234.5
  else if (/^-?\d{1,3}(,\d{3}){2,}$/.test(t)) norm = t.replace(/,/g, ''); // 1,234,567
  else if (/^-?\d{1,3}(\.\d{3}){2,}$/.test(t)) norm = t.replace(/\./g, ''); // 1.234.567
  else if (/^-?,\d+$/.test(t)) norm = t.replace(',', '.'); // ,5
  const n = Number(norm);
  return Number.isFinite(n) && norm.trim() !== '' ? n : undefined; // undefined = not a number (yet)
}

