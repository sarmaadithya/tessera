// Import CSV / TSV / Excel into a new data table, with a preview.
import { useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import type { Cell, TableData } from '../types';
import { desktop } from '../engine';
import { decodeText, readDelimited } from '../model/csv';
import { parseNumber } from '../model/xdates';

export type Target = 'column' | 'multivar' | 'xy';
export interface FileLink { path: string; sheet: string; target: Target; header: boolean; mtime?: number }

const toNum = (v: unknown): Cell => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') { const n = parseNumber(v); return typeof n === 'number' ? n : null; }
  return null;
};

/** A workbook from a file: Excel and OpenDocument files as they are, text files with their own separator and decimal sign. */
export function readWorkbook(bytes: Uint8Array): XLSX.WorkBook {
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b, ole = bytes[0] === 0xd0 && bytes[1] === 0xcf;
  const start = new TextDecoder('windows-1252').decode(bytes.subarray(0, 200)).trimStart();
  if (zip || ole || /^<(\?xml|html|table|!doctype)/i.test(start)) return XLSX.read(bytes, { type: 'array' });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(readDelimited(decodeText(bytes))), 'Sheet1');
  return wb;
}
const fromBase64 = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

function buildTable(rows: unknown[][], target: Target, header: boolean): TableData {
  const width = Math.max(0, ...rows.map((r) => r.length));
  const names = Array.from({ length: width }, (_, j) => (header ? String(rows[0]?.[j] ?? '').trim() : '') || `Column ${j + 1}`);
  const body = header ? rows.slice(1) : rows;
  const col = (j: number) => { const v = body.map((r) => toNum(r[j])); while (v.length && v[v.length - 1] === null) v.pop(); return v; };
  if (target === 'xy') {
    const x = col(0); const n = Math.max(x.length, ...names.slice(1).map((_, j) => col(j + 1).length));
    return { kind: 'xy', xName: names[0], x: Array.from({ length: n }, (_, i) => x[i] ?? null), series: names.slice(1), reps: 1, values: Array.from({ length: n }, (_, i) => names.slice(1).map((_, j) => [col(j + 1)[i] ?? null])) };
  }
  const values = names.map((_, j) => col(j));
  if (target === 'column') return { kind: 'column', groups: names, values };
  // multiple variables: columns that hold text (subject IDs, group names) become label columns
  const isText = names.map((_, j) => body.some((r) => typeof r[j] === 'string' && (r[j] as string).trim() !== '' && toNum(r[j]) === null));
  const labels = names.map((n, j) => ({ n, j })).filter((x) => isText[x.j]).map(({ n, j }) => ({ name: n, values: body.map((r) => (r[j] === undefined || r[j] === null || String(r[j]).trim() === '' ? null : String(r[j]).trim())) }));
  const keep = names.map((_, j) => j).filter((j) => !isText[j]);
  return { kind: 'multivar', vars: keep.map((j) => names[j]), values: keep.map((j) => values[j]), ...(labels.length ? { labels } : {}) };
}

/** Re-read a linked file (base64 bytes) into a table. */
export function tableFromLinked(base64: string, link: FileLink): TableData {
  const w = readWorkbook(fromBase64(base64));
  const sh = w.Sheets[link.sheet] ?? w.Sheets[w.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sh, { header: 1, raw: true, blankrows: false }) as unknown[][];
  return buildTable(rows, link.target, link.header);
}

export default function ImportDialog({ dropped, onCreate, onClose }: { /** a file that was dropped on the window */ dropped?: File | null; onCreate: (name: string, d: TableData, link?: FileLink) => void; onClose: () => void }) {
  const [wb, setWb] = useState<XLSX.WorkBook | null>(null);
  const [file, setFile] = useState('');
  const [sheet, setSheet] = useState('');
  const [target, setTarget] = useState<Target>('column');
  const [header, setHeader] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [path, setPath] = useState<string | null>(null);
  const [linked, setLinked] = useState(true);

  const load = (name: string, data: ArrayBuffer | string, base64 = false) => {
    try {
      const w = readWorkbook(base64 ? fromBase64(data as string) : new Uint8Array(data as ArrayBuffer));
      if (!w.SheetNames.length || !XLSX.utils.sheet_to_json(w.Sheets[w.SheetNames[0]], { header: 1 }).length) throw new Error('there is nothing in it');
      // columns of text (animal, group, sex) only have a place in a table of many measures
      const first = XLSX.utils.sheet_to_json(w.Sheets[w.SheetNames[0]], { header: 1, raw: true, blankrows: false }) as unknown[][];
      const text = (first[0] ?? []).some((_, j) => first.length > 2 && first.slice(1).filter((r) => typeof r[j] === 'string' && toNum(r[j]) === null).length > first.length / 2);
      setTarget((t) => (text && t === 'column' ? 'multivar' : t));
      setWb(w); setFile(name); setSheet(w.SheetNames[0]); setErr(null);
    } catch (e) { setWb(null); setErr(`Could not read ${name}: ${(e as Error).message}`); }
  };
  useEffect(() => { if (dropped) void dropped.arrayBuffer().then((b) => load(dropped.name, b)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = async () => {
    const filters = [{ name: 'Spreadsheets', extensions: ['xlsx', 'xls', 'csv', 'tsv', 'txt', 'ods'] }];
    const d = desktop() as any;
    if (d?.linkPick) { const f = await d.linkPick(); if (f) { load(f.name, f.base64, true); setPath(f.path); } return; }
    if (d?.readFile) { const f = await d.readFile({ filters }); if (f) load(f.name, f.base64, true); return; }
    const input = document.createElement('input'); input.type = 'file'; input.accept = '.xlsx,.xls,.csv,.tsv,.txt,.ods';
    input.onchange = async () => { const f = input.files?.[0]; if (f) load(f.name, await f.arrayBuffer()); };
    input.click();
  };
  const rows: unknown[][] = wb && sheet ? (XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, raw: true, blankrows: false }) as unknown[][]) : [];

  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Import data</h3>
        <div className="row-btns"><button onClick={choose}>Choose a CSV, TSV or Excel file…</button><span className="muted">{file}</span></div>
        {err && <div className="error-box">{err}</div>}
        {wb && (
          <>
            {wb.SheetNames.length > 1 && <label className="radio">Sheet <select value={sheet} onChange={(e) => setSheet(e.target.value)}>{wb.SheetNames.map((s) => <option key={s}>{s}</option>)}</select></label>}
            <label className="radio"><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} /> First row holds column titles</label>
            {path && <label className="radio"><input type="checkbox" checked={linked} onChange={(e) => setLinked(e.target.checked)} /> Keep linked to the file — update the table, graph and analyses whenever the file changes</label>}
            <label className="radio">Make a
              <select value={target} onChange={(e) => setTarget(e.target.value as Target)}>
                <option value="column">Groups (each column is a group)</option>
                <option value="multivar">Many measures (each column is a variable)</option>
                <option value="xy">Along an axis (first column is X, the others are Y data sets)</option>
              </select>
            </label>
            <div className="import-preview">
              <table className="results compact"><tbody>
                {rows.slice(0, 8).map((r, i) => <tr key={i} className={i === 0 && header ? 'hdr' : ''}>{Array.from({ length: Math.min(8, Math.max(...rows.slice(0, 8).map((x) => x.length))) }, (_, j) => <td key={j}>{String(r[j] ?? '')}</td>)}</tr>)}
              </tbody></table>
              <p className="muted small">{rows.length} rows. Text cells that are not numbers are left blank.</p>
            </div>
          </>
        )}
        <div className="wbtns">
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!rows.length} onClick={() => { onCreate(file.replace(/\.[^.]+$/, '') + (wb && wb.SheetNames.length > 1 ? ` – ${sheet}` : ''), buildTable(rows, target, header), path && linked ? { path, sheet, target, header } : undefined); onClose(); }}>Create table</button>
        </div>
      </div>
    </div>
  );
}
