// Object exploration from tracking files (DeepLabCut / SimBA style CSVs, one file per animal).
// A chosen 0/1 column per object says, frame by frame, whether the animal is exploring that object.
// From it we compute exploration time per object, total time, a discrimination index and binned time courses,
// and build ready-made experiments (tables, analyses and graphs) for each.
import type { Cell, Sheet, TableData } from '../types';
import { newSheet, uid } from './defaults';
import { journalStyle } from '../components/FormatPanel';

/** run lengths, starting with a run of "not exploring" (which may be 0 long) */
export type RLE = number[];

export interface TrackAnimal {
  id: string; file: string; name: string; group: string; frames: number; objects: Record<string, RLE>;
  /** this animal's novel / moved object (a column name); null = not known. Used when settings.novelMode is 'perAnimal'. */
  novel?: string | null;
  /** other columns from a metadata file (sex, cohort, …), kept as text columns in the per-animal table */
  meta?: Record<string, string>;
}
export interface TrackSettings {
  fps: number;
  /** column in the files → object name shown on graphs */
  columns: { column: string; name: string }[];
  /** object counted as novel / displaced for the discrimination index (novelMode 'same') */
  novel: string;
  /** which object is novel: the same for every animal, set per animal (metadata), or not known (no DI; objects kept by name) */
  novelMode?: 'same' | 'perAnimal' | 'unknown';
  /** analysis window in seconds (null = start / end of the file) */
  from: number | null;
  to: number | null;
  /** bin width and its unit for the time courses */
  bin: number;
  binUnit: 'frames' | 's' | 'min';
  /** ignore exploration bouts shorter than this (s) */
  minBout: number;
  cumulative: boolean;
  groupOrder: string[];
  outputs: { perObject: boolean; total: boolean; di: boolean; overTime: boolean; totalOverTime: boolean; diOverTime: boolean; perAnimal: boolean };
}
export interface TrackingSet { id: string; name: string; animals: TrackAnimal[]; settings: TrackSettings }

export const defaultSettings = (cols: string[]): TrackSettings => ({
  fps: 30,
  columns: cols.map((c, i) => ({ column: c, name: objectName(c, i) })),
  novel: cols[1] ?? cols[0] ?? '', novelMode: 'unknown',
  from: null, to: null, bin: 1, binUnit: 'min', minBout: 0, cumulative: false, groupOrder: [],
  outputs: { perObject: true, total: true, di: true, overTime: true, totalOverTime: false, diOverTime: false, perAnimal: true }
});

function objectName(col: string, i: number) {
  const m = col.match(/object[ _-]?(\d+)/i);
  return m ? `Object ${m[1]}` : col.replace(/[_]+/g, ' ').replace(/\s+in\s*zone/i, '').trim() || `Object ${i + 1}`;
}

/** "Day1_OS_displacement_Rat12_cropped.csv" → "Rat12" */
export function animalName(file: string): string {
  const base = file.replace(/^.*[\\/]/, '').replace(/\.(csv|tsv|txt|xlsx?|xls)$/i, '').replace(/^[0-9a-f]{8}-/i, '');
  const m = base.match(/(rat|mouse|mice|animal|subject|m|r|id)[ _-]?(\d+)/i);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()}${m[2]}` : base;
}

const splitLine = (line: string, sep: string): string[] => {
  if (line.indexOf('"') < 0) return line.split(sep);
  const out: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (ch === sep && !q) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
};

export interface ParsedTrack { header: string[]; rows: string[][] }

/** Reads a CSV/TSV text. Only the rows are split; values stay strings. */
export function parseTrackText(text: string): ParsedTrack {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  const sep = (lines[0].match(/\t/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? '\t' : lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const header = splitLine(lines[0], sep).map((h) => h.trim());
  return { header, rows: lines.slice(1).map((l) => splitLine(l, sep)) };
}

const truthy = (v: string | undefined): boolean | null => {
  if (v === undefined) return null;
  const t = v.trim().toLowerCase();
  if (t === '1' || t === 'true' || t === 'yes' || t === 't') return true;
  if (t === '0' || t === 'false' || t === 'no' || t === 'f' || t === '') return false;
  const n = Number(t);
  return Number.isFinite(n) ? n >= 0.5 : null;
};

/** Columns whose values are only 0/1 (or TRUE/FALSE): candidates for "is exploring". Zone columns first. */
export function booleanColumns(p: ParsedTrack): string[] {
  const sample = p.rows.length > 4000 ? p.rows.filter((_, i) => i % Math.ceil(p.rows.length / 4000) === 0) : p.rows;
  const cols = p.header.map((h, j) => ({ h, j })).filter(({ h, j }) => h !== '' && sample.every((r) => { const t = (r[j] ?? '').trim().toLowerCase(); return t === '0' || t === '1' || t === 'true' || t === 'false' || t === ''; })
    && sample.some((r) => (r[j] ?? '').trim() !== ''));
  const zone = (h: string) => (/in[ _]?zone|explor|interact|sniff/i.test(h) ? 0 : 1);
  return cols.map((c) => c.h).sort((a, b) => zone(a) - zone(b));
}

export function toRLE(bits: boolean[]): RLE {
  const out: number[] = [];
  let cur = false, n = 0;
  for (const b of bits) { if (b === cur) n++; else { out.push(n); cur = b; n = 1; } }
  out.push(n);
  return out;
}
export function fromRLE(r: RLE, len: number): Uint8Array {
  const a = new Uint8Array(len);
  let i = 0, v = 0;
  for (const n of r) { if (v) a.fill(1, i, Math.min(len, i + n)); i += n; v ^= 1; }
  return a;
}

export function readAnimal(file: string, p: ParsedTrack, columns: string[]): TrackAnimal {
  const objects: Record<string, RLE> = {};
  for (const c of columns) {
    const j = p.header.indexOf(c);
    objects[c] = toRLE(p.rows.map((r) => (j < 0 ? false : !!truthy(r[j]))));
  }
  return { id: uid(), file, name: animalName(file), group: 'Group 1', frames: p.rows.length, objects };
}

/** drop exploration bouts shorter than minFrames */
function dropShort(a: Uint8Array, minFrames: number) {
  if (minFrames <= 1) return a;
  const b = a.slice();
  let i = 0;
  while (i < b.length) {
    if (!b[i]) { i++; continue; }
    let j = i; while (j < b.length && b[j]) j++;
    if (j - i < minFrames) b.fill(0, i, j);
    i = j;
  }
  return b;
}

export interface AnimalResult { animal: TrackAnimal; perObject: Record<string, number>; total: number; di: number | null; bins: { t: number; per: Record<string, number>; total: number; di: number | null }[];
  /** object name → "Novel" / "Familiar" for this animal (perAnimal mode); null when its novel object is not known */
  roles: Record<string, string> | null }

export const modeOf = (s: TrackSettings) => s.novelMode ?? 'same';

/** "Novel", then "Familiar" (or "Familiar 1", "Familiar 2", … with more objects) */
export function roleLabels(s: TrackSettings): string[] {
  const k = s.columns.length;
  return ['Novel', ...(k <= 2 ? ['Familiar'] : Array.from({ length: k - 1 }, (_, i) => `Familiar ${i + 1}`))];
}

/** the novel object (column) that applies to this animal, or null */
export function novelColumn(a: TrackAnimal, s: TrackSettings): string | null {
  const m = modeOf(s);
  if (m === 'unknown') return null;
  const c = m === 'same' ? s.novel : a.novel ?? null;
  return c && s.columns.some((x) => x.column === c) ? c : null;
}

/** Reads a metadata value ("Object 2", "2", "object_2", a column name, "unknown") as one of the object columns. */
export function matchObject(v: string | undefined, s: TrackSettings): string | null {
  const t = (v ?? '').trim().toLowerCase();
  if (!t || /^(na|n\/a|unknown|\?|-|none)$/.test(t)) return null;
  const byName = s.columns.find((c) => c.name.toLowerCase() === t || c.column.toLowerCase() === t);
  if (byName) return byName.column;
  const num = t.match(/\d+/)?.[0];
  if (num) { const c = s.columns.find((x) => (x.column.match(/object[ _-]?(\d+)/i)?.[1] ?? x.name.match(/(\d+)/)?.[1]) === num); if (c) return c.column; const i = Number(num) - 1; if (s.columns[i] && !/object/i.test(t)) return s.columns[i].column; }
  return null;
}

/** Does a metadata value ("1", "rat1", "Rat 01") refer to this animal? */
export function sameAnimal(v: string, a: TrackAnimal): boolean {
  const t = v.trim().toLowerCase().replace(/\s+/g, '');
  if (!t) return false;
  const n = a.name.toLowerCase().replace(/\s+/g, '');
  if (t === n) return true;
  const dv = t.match(/\d+/g), dn = n.match(/\d+/g);
  if (dv && dn && Number(dv[dv.length - 1]) === Number(dn[dn.length - 1]) && (/^\d+$/.test(t) || t.replace(/\d+/g, '') === n.replace(/\d+/g, ''))) return true;
  return a.file.toLowerCase().includes(t) && t.length > 2 && /\D/.test(t);
}

export function binFrames(s: TrackSettings) {
  return Math.max(1, Math.round(s.binUnit === 'frames' ? s.bin : s.binUnit === 's' ? s.bin * s.fps : s.bin * 60 * s.fps));
}

export function analyseAnimal(a: TrackAnimal, s: TrackSettings): AnimalResult {
  const f0 = Math.max(0, Math.round((s.from ?? 0) * s.fps));
  const f1 = Math.min(a.frames, s.to === null ? a.frames : Math.round(s.to * s.fps));
  const minF = Math.round(s.minBout * s.fps);
  const arrs: Record<string, Uint8Array> = {};
  for (const c of s.columns) arrs[c.name] = dropShort(fromRLE(a.objects[c.column] ?? [a.frames], a.frames), minF).subarray(f0, Math.max(f0, f1));
  const sec = (x: number) => x / s.fps;
  const count = (arr: Uint8Array, i: number, j: number) => { let n = 0; for (let k = i; k < j; k++) n += arr[k]; return n; };
  const nc = novelColumn(a, s);
  const novelName = nc ? s.columns.find((c) => c.column === nc)?.name : undefined;
  let roles: Record<string, string> | null = null;
  if (modeOf(s) === 'perAnimal' && nc) {
    const labels = roleLabels(s); let k = 1;
    roles = Object.fromEntries(s.columns.map((c) => [c.name, c.column === nc ? labels[0] : labels[k++]]));
  }
  const diOf = (per: Record<string, number>) => {
    if (!novelName) return null;
    const nv = per[novelName] ?? 0, fam = Object.entries(per).filter(([k]) => k !== novelName).reduce((x, [, v]) => x + v, 0);
    return nv + fam > 0 ? (nv - fam) / (nv + fam) : null;
  };
  const len = Math.max(0, f1 - f0);
  const perObject: Record<string, number> = {};
  for (const c of s.columns) perObject[c.name] = sec(count(arrs[c.name], 0, len));
  const total = Object.values(perObject).reduce((x, y) => x + y, 0);
  const bf = binFrames(s);
  const bins: AnimalResult['bins'] = [];
  const cum: Record<string, number> = {};
  // only whole bins: a last, shorter bin would look like a drop in exploration
  for (let i = 0; i + bf <= len || (i === 0 && len > 0); i += bf) {
    const j = Math.min(len, i + bf);
    const per: Record<string, number> = {};
    for (const c of s.columns) { const v = sec(count(arrs[c.name], i, j)); cum[c.name] = (cum[c.name] ?? 0) + v; per[c.name] = s.cumulative ? cum[c.name] : v; }
    const cumPer: Record<string, number> = { ...cum };
    bins.push({ t: (s.from ?? 0) + sec(j), per, total: Object.values(per).reduce((x, y) => x + y, 0), di: diOf(cumPer) });
  }
  return { animal: a, perObject, total, di: diOf(perObject), bins, roles };
}

const timeUnit = (s: TrackSettings) => (binFrames(s) / s.fps >= 60 || s.binUnit === 'min' ? 'min' : 's');

function groupsOf(set: TrackingSet) {
  const seen = set.animals.map((a) => a.group || 'Group 1');
  const order = [...set.settings.groupOrder.filter((g) => seen.includes(g)), ...seen.filter((g, i) => seen.indexOf(g) === i && !set.settings.groupOrder.includes(g))];
  return order;
}

const r3 = (x: number | null) => (x === null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);
const extraSlot = (test: string, mu?: number, symbol = '#', more: object = {}) => ({ id: uid(), analysis: { test, mu, ...more }, result: null, resultError: null, mark: { show: true, symbol } });

/** Builds the experiments for a tracking set. Each sheet carries trackingId so it can be rebuilt with new settings. */
export function buildSheets(set: TrackingSet): Sheet[] {
  const s = set.settings;
  const res = set.animals.map((a) => analyseAnimal(a, s));
  const groups = groupsOf(set);
  const byGroup = groups.map((g) => res.filter((r) => (r.animal.group || 'Group 1') === g));
  const mode = modeOf(s);
  const perAnimal = mode === 'perAnimal';
  const names = s.columns.map((c) => c.name);
  // with a novel object that differs between animals, tables are by role (Novel / Familiar) instead of by object
  const objs = perAnimal ? roleLabels(s) : names;
  const V = (r: AnimalResult, per: Record<string, number>, o: string): number | null => {
    if (!perAnimal) return per[o] ?? null;
    if (!r.roles) return null;
    const nm = Object.keys(r.roles).find((k) => r.roles![k] === o);
    return nm === undefined ? null : per[nm] ?? null;
  };
  const noDI = mode === 'unknown';
  const multiGroup = groups.length > 1;
  const pre = set.name ? `${set.name}: ` : '';
  const sheets: Sheet[] = [];
  const tag = (sh: Sheet, part: string) => { sh.tracking = { setId: set.id, part }; sh.notes = `Made from ${set.animals.length} tracking files (${s.fps} fps${s.from !== null || s.to !== null ? `, ${s.from ?? 0}–${s.to ?? 'end'} s` : ''}${s.minBout ? `, bouts < ${s.minBout} s ignored` : ''}). ${mode === 'unknown' ? 'Which object is novel is not known yet, so objects are shown by name and no discrimination index is made. ' : perAnimal ? 'The novel object differs per animal, so objects are shown as Novel and Familiar. ' : ''}Time courses use whole ${s.bin} ${s.binUnit} bins (a shorter last bin is left out). Animals: ${groups.map((g, i) => `${g}: ${byGroup[i].map((r) => r.animal.name).join(', ')}`).join('; ')}.`; return sh; };
  const style = (sh: Sheet, type: 'bar' | 'dot' = 'bar') => { sh.graph = { ...journalStyle(sh.graph), type, showPoints: true, errorBar: 'sem' }; return sh; };
  const unit = timeUnit(s);
  const tdiv = unit === 'min' ? 60 : 1;

  if (s.outputs.perObject) {
    let sh: Sheet;
    if (!multiGroup) {
      const d: TableData = { kind: 'column', groups: objs, values: objs.map((o) => res.map((r) => r3(V(r, r.perObject, o)))) };
      sh = style(newSheet(`${pre}Exploration per object`, d, 'Exploration time (s)', { analysis: objs.length === 2 ? { test: 'paired_t', columns: [0, 1] } : { test: 'anova1', posthoc: 'tukey' } }));
      if (objs.length === 2) sh.graph.type = 'paired';
    } else {
      const reps = Math.max(...byGroup.map((b) => b.length));
      const d: TableData = { kind: 'grouped', rows: groups, cols: objs, reps, rowFactor: 'Group', colFactor: 'Object',
        values: byGroup.map((b) => objs.map((o) => Array.from({ length: reps }, (_, k) => (b[k] ? r3(V(b[k], b[k].perObject, o)) : null)))) };
      sh = style(newSheet(`${pre}Exploration per object`, d, 'Exploration time (s)', { analysis: { test: 'anova2', posthoc: 'sidak' } }));
    }
    sh.graph.colorOverrides = Object.fromEntries(objs.map((o, i) => [o, ['#7f7f7f', '#e69f00', '#0072b2', '#009e73', '#cc79a7', '#56b4e9'][i % 6]]));
    sheets.push(tag(sh, 'perObject'));
  }
  if (s.outputs.total) {
    const d: TableData = { kind: 'column', groups: multiGroup ? groups : ['Total'], values: multiGroup ? byGroup.map((b) => b.map((r) => r3(r.total))) : [res.map((r) => r3(r.total))] };
    const sh = style(newSheet(`${pre}Total exploration`, d, 'Total exploration (s)', { analysis: groups.length === 2 ? { test: 'unpaired_t', columns: [0, 1] } : groups.length > 2 ? { test: 'anova1', posthoc: 'tukey' } : null }));
    sheets.push(tag(sh, 'total'));
  }
  if (s.outputs.di && !noDI) {
    const d: TableData = { kind: 'column', groups: multiGroup ? groups : ['DI'], values: multiGroup ? byGroup.map((b) => b.map((r) => r3(r.di))) : [res.map((r) => r3(r.di))] };
    const sh = style(newSheet(`${pre}Discrimination index`, d, 'Discrimination index', { analysis: { test: 'one_sample', mu: 0 } }));
    if (groups.length === 2) sh.extra = [extraSlot('unpaired_t', undefined, '*', { columns: [0, 1] })];
    else if (groups.length > 2) sh.extra = [extraSlot('anova1', undefined, '*', { posthoc: 'tukey' })];
    sh.mark = { show: true, symbol: '#' };
    sh.graph.zeroLine = true;
    sheets.push(tag(sh, 'di'));
  }
  const nb = Math.max(0, ...res.map((r) => r.bins.length));
  const xs: Cell[] = Array.from({ length: nb }, (_, i) => { const b = res.find((r) => r.bins[i])?.bins[i]; return b ? Math.round((b.t / tdiv) * 1000) / 1000 : null; });
  const series = (label: (g: string, o?: string) => string, pick: (r: AnimalResult, i: number, o?: string) => number | null, perObj: boolean) => {
    const names: string[] = []; const cells: { g: number; o?: string }[] = [];
    groups.forEach((g, gi) => (perObj ? objs : [undefined]).forEach((o) => { names.push(label(g, o)); cells.push({ g: gi, o }); }));
    const reps = Math.max(1, ...byGroup.map((b) => b.length));
    const values = xs.map((_, i) => cells.map(({ g, o }) => Array.from({ length: reps }, (_, k) => { const r = byGroup[g][k]; return r && r.bins[i] ? r3(pick(r, i, o)) : null; })));
    return { kind: 'xy' as const, xName: `Time (${unit})`, x: xs, series: names, reps, values };
  };
  const OBJ_COLORS = ['#7f7f7f', '#e69f00', '#0072b2', '#009e73', '#cc79a7', '#56b4e9'];
  const SHAPES = ['circle', 'square', 'triangle', 'diamond', 'circle-open', 'square-open'] as const;
  const xyStyle = (sh: Sheet, title: string) => {
    sh.graph = { ...sh.graph, connect: true, errorBar: 'sem', xTitle: `Time (${unit})`, yTitle: title, xMin: 0 };
    if (sh.data.kind === 'xy' && sh.data.series.some((n) => objs.some((o) => n === o || n.endsWith(` – ${o}`)))) {
      // per-object series: one colour per object, one symbol per group
      const co: Record<string, string> = {}; const ss: Record<string, { shape: (typeof SHAPES)[number] }> = {};
      groups.forEach((g, gi) => objs.forEach((o, oi) => { const n = multiGroup ? `${g} – ${o}` : o; co[n] = OBJ_COLORS[oi % OBJ_COLORS.length]; ss[n] = { shape: SHAPES[gi % SHAPES.length] }; }));
      sh.graph.colorOverrides = co; sh.graph.seriesStyle = ss;
    }
    sh.analysis = null; return sh;
  };
  const cumWord = s.cumulative ? 'Cumulative e' : 'E';
  if (s.outputs.overTime && nb > 0) {
    const d = series((g, o) => (multiGroup ? `${g} – ${o}` : o!), (r, i, o) => V(r, r.bins[i].per, o!), true);
    sheets.push(tag(xyStyle(newSheet(`${pre}${cumWord}xploration over time`, d, ''), `${cumWord}xploration (s)`), 'overTime'));
  }
  if (s.outputs.totalOverTime && nb > 0) {
    const d = series((g) => g, (r, i) => r.bins[i].total, false);
    sheets.push(tag(xyStyle(newSheet(`${pre}${cumWord}xploration over time (all objects)`, d, ''), `${cumWord}xploration, all objects (s)`), 'totalOverTime'));
  }
  if (s.outputs.diOverTime && !noDI && nb > 0) {
    const d = series((g) => g, (r, i) => r.bins[i].di, false);
    const sh = xyStyle(newSheet(`${pre}Discrimination index over time`, d, ''), 'Discrimination index (cumulative)');
    sh.graph.zeroLine = true;
    sheets.push(tag(sh, 'diOverTime'));
  }
  if (s.outputs.perAnimal) {
    const roleVars = perAnimal ? objs : [];
    const vars = [...names.map((o) => `${o} (s)`), ...roleVars.map((o) => `${o} (s)`), 'Total (s)', ...(noDI ? [] : ['DI'])];
    const metaKeys = [...new Set(res.flatMap((r) => Object.keys(r.animal.meta ?? {})))];
    const d: TableData = { kind: 'multivar', vars, values: [...names.map((o) => res.map((r) => r3(r.perObject[o]))), ...roleVars.map((o) => res.map((r) => r3(V(r, r.perObject, o)))), res.map((r) => r3(r.total)), ...(noDI ? [] : [res.map((r) => r3(r.di))])],
      labels: [{ name: 'Animal', values: res.map((r) => r.animal.name) }, { name: 'Group', values: res.map((r) => r.animal.group || 'Group 1') },
        ...(mode === 'unknown' ? [] : [{ name: 'Novel object', values: res.map((r) => { const c = novelColumn(r.animal, s); return c ? s.columns.find((x) => x.column === c)!.name : null; }) }]),
        ...metaKeys.map((k) => ({ name: k, values: res.map((r) => r.animal.meta?.[k] ?? null) }))] };
    const sh = newSheet(`${pre}Per animal`, d, undefined, { analysis: null });
    sheets.push(tag(sh, 'perAnimal'));
  }
  return sheets;
}

/** Replace a set's sheets (keeping their place, graph formatting and the figures that use them). */
export function rebuildInto(existing: Sheet[], set: TrackingSet): Sheet[] {
  const fresh = buildSheets(set);
  const old = new Map(existing.filter((x) => x.tracking?.setId === set.id).map((x) => [x.tracking!.part, x]));
  const out: Sheet[] = [];
  let inserted = false;
  for (const sh of existing) {
    if (sh.tracking?.setId !== set.id) { out.push(sh); continue; }
    if (inserted) continue;
    inserted = true;
    for (const f of fresh) {
      const o = old.get(f.tracking!.part);
      // keep the user's id (figures point to it), formatting and extra analyses where the table shape still matches
      out.push(o ? { ...f, id: o.id, name: o.name.startsWith(set.name) || !set.name ? f.name : o.name, graph: o.data.kind === f.data.kind ? { ...f.graph, ...pickFormat(o.graph), yTitle: o.graph.yTitle, xTitle: o.graph.xTitle } : f.graph } : f);
    }
  }
  if (!inserted) out.push(...fresh);
  return out;
}

function pickFormat(g: Sheet['graph']) {
  const { palette, colorOverrides, seriesStyle, pointShape, pointSize, pointColor, pointCustom, fontFamily, fontSize, lineWidth, axisStyle, widthCm, heightCm, type, errorBar, showPoints, fillMode, borderColor, fillOpacity, barWidth } = g;
  return { palette, colorOverrides, seriesStyle, pointShape, pointSize, pointColor, pointCustom, fontFamily, fontSize, lineWidth, axisStyle, widthCm, heightCm, type, errorBar, showPoints, fillMode, borderColor, fillOpacity, barWidth };
}
