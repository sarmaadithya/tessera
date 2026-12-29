// Reading CSV, TSV and other text tables. Spreadsheet programs write them differently in different countries: with decimal
// points and commas between the columns, or with decimal commas and semicolons. A wrong guess changes the numbers, so the
// separator and the decimal sign are worked out from the whole file, and cells are only then turned into numbers.
import { parseNumber } from './xdates';

/** The text of a file: UTF-8 or UTF-16 (with a byte-order mark), otherwise the usual Windows encoding. */
export function decodeText(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^\ufeff/, ''); } catch { return new TextDecoder('windows-1252').decode(b); }
}

/** Rows of cells as text; quotes may hold separators, line breaks and doubled quotes. */
export function splitDelimited(text: string, sep: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && cell.trim() === '') { quoted = true; cell = ''; }
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** The separator that cuts the lines into the same number of cells most often. */
export function guessSeparator(text: string): { sep: string; body: string } {
  const told = text.match(/^sep=(.)\r?\n/i); // a first line Excel itself understands
  if (told) return { sep: told[1], body: text.slice(told[0].length) };
  let best = { sep: ',', score: -1 };
  for (const sep of ['\t', ';', ',', '|']) {
    const rows = splitDelimited(text.slice(0, 20000), sep).slice(0, 40).filter((r) => r.some((c) => c.trim() !== ''));
    const widths = rows.map((r) => r.length), most = Math.max(1, ...widths);
    if (most < 2) continue;
    const same = Math.max(...widths.map((w) => widths.filter((x) => x === w && w > 1).length)) / rows.length;
    // a tab or a semicolon is hardly ever anything but a separator; a comma can also be a decimal sign
    const score = same + (sep === '\t' ? 0.6 : sep === ';' ? 0.5 : 0);
    if (score > best.score) best = { sep, score };
  }
  if (best.score >= 0 && best.sep === ',') {
    // one column of numbers with decimal commas under a title: the title has one cell, every line below it two
    const rows = splitDelimited(text.slice(0, 20000), ',').filter((r) => r.some((c) => c.trim() !== ''));
    if (rows.length > 1 && rows[0].length === 1 && rows.slice(1).every((r) => r.length <= 2 && r.every((c) => /^[-+−]?\d*$/.test(c.trim())))) return { sep: '\u0000', body: text };
  }
  return { sep: best.score < 0 ? '\u0000' : best.sep, body: text };
}

const COMMA_DECIMAL = /^[-+−]?\d*,\d+(e[-+]?\d+)?$/i, POINT_DECIMAL = /^[-+−]?\d*\.\d+(e[-+]?\d+)?$/i;

/** Cells as numbers where they are numbers, otherwise as text (empty cells: null). */
export function readDelimited(text: string): (string | number | null)[][] {
  const { sep, body } = guessSeparator(text);
  const rows = splitDelimited(body, sep).filter((r) => r.some((c) => c.trim() !== ''));
  const cells = rows.flat().map((c) => c.trim());
  // which sign is the decimal one: a comma or a point that is not followed by exactly three digits says it
  const commaSure = cells.some((c) => /^[-+−]?(\d{1,3}(\.\d{3})+|\d*),\d+$/.test(c) && !/^[-+−]?[1-9]\d{0,2},\d{3}$/.test(c));
  const pointSure = cells.some((c) => (/^[-+−]?\d{1,3}(,\d{3})+\.\d+$/.test(c) || POINT_DECIMAL.test(c)) && !/^[-+−]?[1-9]\d{0,2}\.\d{3}$/.test(c));
  const comma = commaSure && !pointSure ? true : pointSure && !commaSure ? false : sep === ',' ? false : null; // null: cell by cell
  const num = (raw: string): string | number | null => {
    let c = raw.trim();
    if (c === '') return null;
    const pct = /^[^%]+%$/.test(c); if (pct) c = c.slice(0, -1).trim();
    let v: number | null | undefined;
    if (comma === true && /^[-+−]?\d{1,3}(\.\d{3})+$/.test(c)) v = Number(c.replace(/\./g, '').replace('−', '-')); // 1.234 beside 0,5
    else if (comma === true && COMMA_DECIMAL.test(c)) v = Number(c.replace(',', '.').replace('−', '-'));
    else if (comma === false && /^[-+−]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(c)) v = Number(c.replace(/,/g, '').replace('−', '-')); // 1,234 beside 0.5
    else v = parseNumber(c);
    return typeof v === 'number' && Number.isFinite(v) ? (pct ? v / 100 : v) : raw.trim();
  };
  return rows.map((r) => r.map(num));
}
