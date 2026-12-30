// Values that are in the table but have no place on the graph: outside the range of an axis, or 0 and below on a log axis.
import type { Sheet } from '../types';

export function valuesNotShown(sheet: Sheet): string | null {
  const g = sheet.graph, d = sheet.data, out = new Set(sheet.excluded ?? []);
  let log = 0, range = 0, broken = 0;
  const b = g.yBreak && g.yBreak.to > g.yBreak.from && !g.yLog ? g.yBreak : null;
  const y = (v: number | null | undefined) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return;
    if (g.yLog && v <= 0) log++;
    else if ((g.yMin !== null && v < g.yMin) || (g.yMax !== null && v > g.yMax)) range++;
    else if (b && v > b.from && v < b.to) broken++;
  };
  const points = ['dot', 'paired', 'lines'].includes(g.type) || (['bar', 'box', 'violin'].includes(g.type) && (g.showPoints || !!b));
  if (d.kind === 'column') { if (points && !d.summary) d.values.forEach((c, i) => { if (!g.seriesStyle?.[d.groups[i]]?.hidden) c.forEach((v, r) => { if (!out.has(`${i}:${r}`)) y(v); }); }); }
  else if (d.kind === 'grouped') { if (points && !d.summary) d.values.forEach((r) => r.forEach((c, i) => { if (!g.seriesStyle?.[d.cols[i]]?.hidden) c.forEach(y); })); }
  else if (d.kind === 'xy') d.values.forEach((r, i) => {
    const x = d.x[i], bad = typeof x === 'number' && ((g.xLog && x <= 0) || (g.xMin !== null && g.xMin !== undefined && x < g.xMin) || (g.xMax !== null && g.xMax !== undefined && x > g.xMax));
    r.forEach((c, s) => { if (g.seriesStyle?.[d.series[s]]?.hidden || g.rightSeries?.includes(d.series[s])) return; if (bad) c.forEach((v) => { if (typeof v === 'number') { if (g.xLog && x! <= 0) log++; else range++; } }); else c.forEach(y); });
  });
  else return null;
  const cut = g.type === 'bar' && !g.yLog && g.yMin !== null && g.yMin > 0 ? ` The bars start at ${g.yMin}, not at 0.` : '';
  const gone = broken ? ` ${broken === 1 ? '1 value lies' : `${broken} values lie`} inside the break in the axis and can’t be seen.` : '';
  const n = log + range; if (!n) return (gone + cut).trim() || null;
  const are = n === 1 ? '1 value is' : `${n} values are`;
  return `${are} not shown: ${log && range ? 'outside the axis, or 0 or less on a log axis' : log ? '0 or less on a log axis' : 'outside the range of the axis'}.${gone}${cut}`;
}
