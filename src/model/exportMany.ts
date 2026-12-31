// Export of several experiments at once: which files there will be, in which folders. One folder for each experiment, with all its
// graphs, its data table and an R script for each graph beside the data file it reads.
import type { GraphSpec, Sheet } from '../types';
import { tableForR } from '../components/Tools';
import { dataCsv, dataFileName, fileSafe, graphFiles } from './rscript';
import { viewList } from './views';

export type PictureFormat = 'pdf' | 'svg' | 'png' | 'tiff';
export interface ManyOptions { formats: PictureFormat[]; dpi: number; data: boolean; rcode: boolean; stats: boolean }

/** A name that is allowed for a file or folder on a Mac, Windows and Linux, and short enough for Windows' limit on whole paths. */
export function safeForAll(s: string): string {
  const t = fileSafe(s).replace(/[\u0000-\u001f]+/g, ' ').replace(/^\.+/, '').trim().slice(0, 60).replace(/[. ]+$/, '') || 'Experiment';
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(t) ? `_${t}` : t;
}

/** Different names for all, whatever the capitals (a Mac and Windows see “A” and “a” as the same file). */
export function uniqueNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((n) => { let u = n; for (let k = 2; used.has(u.toLowerCase()); k++) u = `${n} ${k}`; used.add(u.toLowerCase()); return u; });
}

export const hasData = (s: Sheet): boolean => tableForR(s.data).columns.some((c) => !c.text && c.values.some((v) => typeof v === 'number' && Number.isFinite(v)));

export interface OneGraph { sheet: Sheet; base: string }
export interface OneExperiment { sheet: Sheet; folder: string; graphs: OneGraph[] }

/** Folder and file names for the experiments: “Name” for a single graph, “Name - Graph 1”, “Name - Graph 2” … for several. */
export function planMany(sheets: Sheet[]): OneExperiment[] {
  const folders = uniqueNames(sheets.map((s) => safeForAll(s.name)));
  return sheets.map((s, i) => {
    const vs = viewList(s), names = uniqueNames(vs.map((v) => safeForAll(v.name)));
    return { sheet: s, folder: folders[i], graphs: vs.map((v: { graph: GraphSpec }, j) => ({ sheet: { ...s, views: vs, viewIndex: j, graph: v.graph }, base: vs.length > 1 ? `${folders[i]} - ${names[j]}` : folders[i] })) };
  });
}

/** The text files of one experiment: its data table and the R scripts. An R script always brings the data it reads. */
export function textFiles(e: OneExperiment, o: ManyOptions, project?: string): { name: string; content: string }[] {
  const out: { name: string; content: string }[] = [];
  if (o.data || o.rcode) out.push({ name: dataFileName(e.folder), content: dataCsv(e.sheet) });
  if (o.rcode) for (const g of e.graphs) out.push(graphFiles(g.sheet, g.base, { project, dataBase: e.folder })[0]);
  return out;
}
