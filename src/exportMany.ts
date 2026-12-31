// Writes several experiments into a folder: used by the Export experiments window and by tessera_export_all().
import type { Sheet } from './types';
import { fileProblem, graphFile } from './export';
import { allSlots } from './model/slots';
import { planMany, textFiles, type ManyOptions } from './model/exportMany';
import { statsCsv } from './model/statsTable';

export interface ManyFile { folder?: string; name: string; content?: string; base64?: string; svg?: string; widthPx?: number; heightPx?: number }
export interface ManyResult { graphs: number; experiments: number; problems: string[] }

/** analyses that are still being worked out */
const waiting = (sheets: Sheet[]) => sheets.some((s) => allSlots(s).some((l) => l.analysis && !l.result && !l.resultError));

export async function exportMany(a: { get: () => Sheet[]; options: ManyOptions; title: string; rReady: boolean; write: (f: ManyFile) => Promise<unknown>; progress?: (name: string, done: number, of: number) => void; stopped?: () => boolean }): Promise<ManyResult> {
  const { options: o, write } = a, stop = () => !!a.stopped?.(), show = a.progress ?? (() => {});
  const problems: string[] = []; let graphs = 0, done = 0, experiments = 0;
  // the statistics go into the files, so let R finish first
  if (a.rReady) for (let t = 0; t < 600 && !stop() && waiting(a.get()); t++) { show('Waiting for R to finish the statistics', 0, 0); await new Promise((r) => setTimeout(r, 200)); }
  const plan = planMany(a.get()), of = plan.reduce((n, e) => n + e.graphs.length, 0);
  for (const e of plan) {
    if (stop()) break;
    show(e.sheet.name, done, of); await new Promise((r) => setTimeout(r, 0)); // let the window show it
    try { for (const f of textFiles(e, o, a.title)) await write({ folder: e.folder, ...f }); } catch (x) { problems.push(`${e.sheet.name}, data and R code: ${fileProblem(x)}`); }
    for (const g of e.graphs) {
      if (stop()) break;
      let good = true;
      for (const f of o.formats) {
        try { await write({ folder: e.folder, name: `${g.base}.${f === 'tiff' ? 'tif' : f}`, ...(await graphFile(g.sheet, f, o.dpi)) }); } catch (x) { good = false; problems.push(`${g.base}, ${f.toUpperCase()}: ${fileProblem(x)}`); }
      }
      if (good) graphs++; done++; show(e.sheet.name, done, of);
    }
    experiments++;
  }
  if (o.stats && !stop()) try {
    await write({ name: 'Statistics.csv', content: statsCsv(plan.map((e) => e.sheet), new Map(plan.map((e) => [e.sheet.id, plan.filter((x) => x.sheet.name === e.sheet.name).length > 1 ? e.folder : e.sheet.name]))) });
  } catch (x) { problems.push(`Statistics.csv: ${fileProblem(x)}`); }
  return { graphs, experiments, problems };
}
