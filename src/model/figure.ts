// Figure tools in the spirit of Fignimble: data fingerprints recorded in exports (so a figure can be checked
// against its data later), a colour-blind check, journal presets and a source-data spreadsheet.
import * as XLSX from 'xlsx';
import type { Sheet } from '../types';
import { allSlots, slotSheet } from './slots';
import { plainSummary } from './plain';
import { effectiveData, seriesNames } from './extract';
import { groupColor } from '../palettes';
import { summarize, clean } from './stats';
import type { FigureLayout, LayoutItem } from './layout';

/** Short, stable fingerprint of what a panel shows: its data, exclusions and graph settings (FNV-1a, 32 bit). */
export function fingerprint(s: Sheet): string {
  const text = JSON.stringify({ d: s.data, x: s.excluded ?? [], g: s.graph, a: allSlots(s).map((l) => l.analysis) });
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

// ---- colour-blind check: simulate deuteranopia and protanopia (Machado et al. 2009, full severity) and compare in CIELAB
const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const rgb = (hex: string) => { const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16); return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)]; };
function lab([r, g, b]: number[]) {
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
const M: Record<string, number[][]> = {
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]]
};
const sim = (c: number[], m: number[][]) => m.map((row) => Math.min(1, Math.max(0, row[0] * c[0] + row[1] * c[1] + row[2] * c[2])));
const dE = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Pairs of colours that look clearly different normally but nearly the same to colour-blind readers. */
export function colourBlindClashes(colours: string[]): { a: string; b: string; type: string }[] {
  const out: { a: string; b: string; type: string }[] = [];
  const cs = Array.from(new Set(colours.map((c) => c.toLowerCase())));
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    const a = rgb(cs[i]), b = rgb(cs[j]);
    if (dE(lab(a), lab(b)) < 20) continue;
    for (const [type, m] of Object.entries(M)) if (dE(lab(sim(a, m)), lab(sim(b, m))) < 9) { out.push({ a: cs[i], b: cs[j], type }); break; }
  }
  return out;
}
export const graphColours = (s: Sheet) => seriesNames(s.data).map((n, i) => groupColor(s.graph.palette, s.graph.colorOverrides, n, i));

// ---- journal presets (figure widths; check the journal's current author guide before submitting)
export const journalPresets: { journal: string; name: string; w: number; h: number }[] = [
  { journal: 'Nature', name: 'Nature, single column (89 mm)', w: 89, h: 120 },
  { journal: 'Nature', name: 'Nature, double column (183 mm)', w: 183, h: 170 },
  { journal: 'Science', name: 'Science / Sci. Adv., 1 column (57 mm)', w: 57, h: 90 },
  { journal: 'Science', name: 'Science / Sci. Adv., 2 columns (121 mm)', w: 121, h: 140 },
  { journal: 'Science', name: 'Science / Sci. Adv., 3 columns (184 mm)', w: 184, h: 200 },
  { journal: 'Cell', name: 'Cell Press, 1 column (85 mm)', w: 85, h: 110 },
  { journal: 'Cell', name: 'Cell Press, 1.5 columns (114 mm)', w: 114, h: 140 },
  { journal: 'Cell', name: 'Cell Press, 2 columns (174 mm)', w: 174, h: 200 },
  { journal: 'PNAS', name: 'PNAS, 1 column (87 mm)', w: 87, h: 110 },
  { journal: 'PNAS', name: 'PNAS, 2 columns (178 mm)', w: 178, h: 200 },
  { journal: 'eLife', name: 'eLife, full width (174 mm)', w: 174, h: 200 },
  { journal: 'J Neurosci', name: 'J. Neurosci., 1 column (85 mm)', w: 85, h: 110 },
  { journal: 'J Neurosci', name: 'J. Neurosci., 2 columns (176 mm)', w: 176, h: 200 },
  { journal: 'PLOS', name: 'PLOS, full width (190 mm)', w: 190, h: 220 }
];

/** A spreadsheet with the values plotted in every panel, summary statistics and the analyses — the “source data” many journals ask for. */
export function sourceDataWorkbook(layout: FigureLayout, sheets: Sheet[], letters: (it: LayoutItem) => string): Uint8Array {
  const wb = XLSX.utils.book_new();
  const about: (string | number)[][] = [['Figure', layout.name], ['Exported', new Date().toISOString()], ['Made with', 'Tessera'], [], ['Panel', 'Experiment', 'Fingerprint']];
  let g = 0;
  for (const it of layout.items) {
    if (it.type !== 'graph') continue;
    const s = sheets.find((x) => x.id === it.sheetId);
    if (!s) continue;
    const letter = letters(it) || String(++g);
    about.push([letter, s.name, fingerprint(s)]);
    const rows: (string | number | null)[][] = [[`Panel ${letter}: ${s.name}`], []];
    const d = effectiveData(s);
    if (d.kind === 'column' && d.summary) {
      const sm = d.summary;
      rows.push(['', ...d.groups], ['Mean', ...d.values.map((v) => (typeof v[0] === 'number' ? v[0] : null))], [sm.error === 'sd' ? 'SD' : 'SEM', ...sm.err], ['N', ...sm.n]);
    } else if (d.kind === 'column') {
      const n = Math.max(0, ...d.values.map((v) => v.length));
      rows.push(d.groups);
      for (let r = 0; r < n; r++) rows.push(d.values.map((v) => (typeof v[r] === 'number' ? v[r] as number : null)));
      rows.push([]);
      const st = d.values.map((v) => summarize(clean(v)));
      rows.push(['', ...d.groups]);
      rows.push(['N', ...st.map((x) => x.n)], ['Mean', ...st.map((x) => x.mean)], ['SD', ...st.map((x) => x.sd)], ['SEM', ...st.map((x) => x.sem)], ['Median', ...st.map((x) => x.median)]);
    } else if (d.kind === 'grouped') {
      rows.push(['', ...d.cols.flatMap((c) => Array.from({ length: d.reps }, (_, k) => (d.reps > 1 ? `${c} ${k + 1}` : c)))]);
      d.rows.forEach((rn, r) => rows.push([rn, ...d.cols.flatMap((_, c) => Array.from({ length: d.reps }, (_, k) => (d.values[r]?.[c]?.[k] ?? null)))]));
    } else if (d.kind === 'xy') {
      rows.push(['X', ...d.series.flatMap((sn) => Array.from({ length: d.reps }, (_, k) => (d.reps > 1 ? `${sn} ${k + 1}` : sn)))]);
      d.x.forEach((x, r) => rows.push([x, ...d.series.flatMap((_, c) => Array.from({ length: d.reps }, (_, k) => (d.values[r]?.[c]?.[k] ?? null)))]));
    } else if (d.kind === 'survival') {
      rows.push([d.timeName || 'Time', ...d.groups]);
      d.time.forEach((t, r) => { if (t !== null || d.groups.some((_, c) => typeof d.values[r]?.[c] === 'number')) rows.push([t, ...d.groups.map((_, c) => d.values[r]?.[c] ?? null)]); });
      rows.push([], ['1 = event, 0 = censored']);
    } else if (d.kind === 'contingency') {
      rows.push(['', ...d.cols]);
      d.rows.forEach((rn, r) => rows.push([rn, ...d.cols.map((_, c) => d.counts[r]?.[c] ?? null)]));
    } else if (d.kind === 'parts') {
      const tot = d.values.reduce<number>((a, v) => a + (typeof v === 'number' ? v : 0), 0);
      rows.push(['', 'Value', '% of total']);
      d.categories.forEach((n, i) => { const v = d.values[i]; rows.push([n, v ?? null, typeof v === 'number' && tot ? (100 * v) / tot : null]); });
    } else if (d.kind === 'multivar') {
      const labels = d.labels ?? [];
      const n = Math.max(0, ...d.values.map((v) => v.length), ...labels.map((l) => l.values.length));
      rows.push([...labels.map((l) => l.name), ...d.vars]);
      for (let r = 0; r < n; r++) rows.push([...labels.map((l) => l.values[r] ?? null), ...d.values.map((v) => v[r] ?? null)]);
    } else {
      rows.push(d.groups.flatMap((gn, i) => d.units[i].map(() => gn)), d.units.flat());
      const n = Math.max(0, ...d.values.flatMap((gv) => gv.map((u) => u.length)));
      for (let r = 0; r < n; r++) rows.push(d.values.flatMap((gv) => gv.map((u) => u[r] ?? null)));
    }
    if (s.excluded?.length) rows.push([], [`${s.excluded.length} value${s.excluded.length === 1 ? ' was' : 's were'} excluded in Tessera and ${s.excluded.length === 1 ? 'is' : 'are'} left blank here.`]);
    rows.push([], ['Analyses']);
    for (const l of allSlots(s)) {
      const v = slotSheet(s, l.id);
      if (!v.analysis) continue;
      const p = plainSummary(v.result, v.resultError);
      rows.push([v.result?.test_label ?? v.analysis.test], [p.headline], ...p.lines.map((x) => [x.trim()]), []);
    }
    const base = `${letter} ${s.name}`.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31).replace(/'$/, '');
    let name = base; // Excel wants every sheet name once, whatever the capitals
    for (let k = 2; wb.SheetNames.some((x) => x.toLowerCase() === name.toLowerCase()); k++) name = `${base.slice(0, 27)} (${k})`;
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(about), 'About');
  wb.SheetNames.unshift(wb.SheetNames.pop()!);
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
}
