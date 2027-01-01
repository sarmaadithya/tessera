// The panel beside the graph with every kind of graph this table can have. Each one is a small picture of the user's own data;
// a click changes the graph at once, so the graph itself is the preview. ⌘Z or “Back to …” undoes it.
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { ErrorBar, GraphSpec, Sheet, TableData } from '../types';
import GraphSVG from '../graph/GraphSVG';
import { sampleTable } from '../model/defaults';
import { hasData } from '../model/exportMany';

interface Look {
  type: GraphSpec['type']; label: string; hint: string; showPoints?: boolean; patch?: Partial<GraphSpec>;
  titles?: (g: GraphSpec, measure: string) => Partial<GraphSpec>;
  /** settings instead of a type: how a graph of this kind of table looks */
  look?: (g: GraphSpec) => Partial<GraphSpec>; on?: (g: GraphSpec) => boolean;
}
type Part = { name: string; items: Look[] };

const EXTRA = ['histogram', 'qq'];
/** Histograms and QQ plots put the measurement on other axes; the original Y title is kept so other graph types get it back. */
function titlesFor(c: Look, g: GraphSpec): Partial<GraphSpec> {
  const measure = g.measureTitle ?? (EXTRA.includes(g.type) ? '' : g.yTitle);
  if (c.titles) return { measureTitle: measure, ...c.titles(g, measure) };
  if (EXTRA.includes(g.type) && !EXTRA.includes(c.type)) return { yTitle: measure, xTitle: '', measureTitle: undefined };
  return {};
}

const groups: Part[] = [
  { name: 'Every value', items: [
    { type: 'dot', label: 'Dots', hint: 'Each value as a dot, with the middle and error bars. Best for small groups.' },
    { type: 'bar', label: 'Bars with dots', hint: 'A bar for the mean, with each value on top', showPoints: true },
    { type: 'paired', label: 'Paired lines', hint: 'A line joins the values of each subject', patch: { pairedMean: 'none' } },
    { type: 'paired', label: 'Paired lines and averages', hint: 'Paired lines, with the mean of each group beside them', patch: { pairedMean: 'beside', pairedNudge: true } }
  ] },
  { name: 'Spread of the values', items: [
    { type: 'box', label: 'Box plot', hint: 'Median, quartiles and whiskers' },
    { type: 'violin', label: 'Violin plot', hint: 'The shape of the distribution. For larger groups.' }
  ] },
  { name: 'Averages', items: [
    { type: 'bar', label: 'Bars', hint: 'Means as bars, with error bars', showPoints: false },
    { type: 'meanerr', label: 'Averages only', hint: 'A point for each mean, with error bars' }
  ] },
  { name: 'A closer look', items: [
    { type: 'histogram', label: 'Histogram', hint: 'How often each range of values occurs', titles: (g, m) => ({ xTitle: m, yTitle: g.histMode === 'percent' || g.histMode === 'cumulative' ? 'Percent of values' : 'Number of values' }) },
    { type: 'qq', label: 'QQ plot', hint: 'Are the values normally distributed? Then the points follow the line.', titles: (_g, m) => ({ xTitle: `Predicted: ${m}`, yTitle: `Actual: ${m}` }) },
    { type: 'estimation', label: 'Estimation plot', hint: 'The values, and the difference between groups with its 95% CI' },
    { type: 'raster', label: 'Raster plot', hint: 'Events over time, one line for each trial' }
  ] },
  { name: 'Sideways', items: [
    { type: 'bar', label: 'Sideways bars', hint: 'Bars from left to right: room for long names', showPoints: true, patch: { horizontal: true } },
    { type: 'dot', label: 'Sideways dots', hint: 'Dots from left to right: room for long names', patch: { horizontal: true } }
  ] }
];
const twoFactors: Part[] = [
  { name: 'Every value', items: [
    { type: 'bar', label: 'Bars with dots', hint: 'A bar for each mean, with each value on top', showPoints: true },
    { type: 'dot', label: 'Dots', hint: 'Each value as a dot, with the middle and error bars' }
  ] },
  { name: 'Averages', items: [
    { type: 'bar', label: 'Bars', hint: 'Means as bars, with error bars', showPoints: false },
    { type: 'lines', label: 'Lines', hint: 'Means joined by lines: changes over days or doses', showPoints: false, patch: { connectMeans: true, stack: 'none' } },
    { type: 'bar', label: 'Sideways bars', hint: 'Bars from left to right: room for long names', showPoints: false, patch: { horizontal: true, stack: 'none' } }
  ] },
  { name: 'Parts of a total', items: [
    { type: 'bar', label: 'Stacked bars', hint: 'The parts on top of each other', showPoints: false, patch: { stack: 'stacked', horizontal: false } },
    { type: 'bar', label: 'Stacked to 100%', hint: 'The parts as percentages of each total', showPoints: false, patch: { stack: 'percent', horizontal: false } }
  ] },
  { name: 'Colours for numbers', items: [{ type: 'heatmap', label: 'Heat map', hint: 'Each mean as a colour', patch: { stack: 'none' } }] }
];
const xy = (label: string, hint: string, xyPoints: 'mean' | 'all', connect: boolean, showFit: boolean): Look => ({ type: 'xy', label, hint, look: () => ({ xyPoints, connect, showFit }), on: (g) => g.xyPoints === xyPoints && g.connect === connect && g.showFit === showFit });
const byKind: Partial<Record<Sheet['data']['kind'], Part[]>> = {
  xy: [
    { name: 'Averages', items: [xy('Joined points', 'The mean at each X, joined by a line', 'mean', true, false), xy('Points and curve', 'The mean at each X, with the fitted curve', 'mean', false, true), xy('Points', 'Only the mean at each X', 'mean', false, false)] },
    { name: 'Every value', items: [xy('All points, joined', 'Each replicate, with a line through the means', 'all', true, false), xy('All points and curve', 'Each replicate, with the fitted curve', 'all', false, true), xy('All points', 'Only the replicates', 'all', false, false)] }
  ],
  survival: [{ name: 'Survival', items: [
    { type: 'survival', label: 'Curves', hint: 'The share still without the event', look: () => ({ showCIBand: false, showAtRisk: false }), on: (g) => !g.showCIBand && !g.showAtRisk },
    { type: 'survival', label: 'Curves with 95% CI', hint: 'With the uncertainty as a band', look: () => ({ showCIBand: true, showAtRisk: false }), on: (g) => g.showCIBand && !g.showAtRisk },
    { type: 'survival', label: 'Curves with numbers', hint: 'With how many are still followed, under the graph', look: () => ({ showCIBand: false, showAtRisk: true }), on: (g) => !g.showCIBand && !!g.showAtRisk }
  ] }],
  contingency: [{ name: 'Outcomes', items: ([['Stacked to 100%', true, true], ['Stacked counts', true, false], ['Side by side, percent', false, true], ['Side by side, counts', false, false]] as const).map(([label, stacked, percent]): Look => ({
    type: 'contingency', label, hint: percent ? 'Compares groups of different size' : 'Shows how many there were',
    look: (g) => ({ stacked, percent, yMin: null, yMax: null, yTick: null, ...(['', 'Percent of group', 'Number of subjects'].includes(g.yTitle) ? { yTitle: percent ? 'Percent of group' : 'Number of subjects' } : {}) }), on: (g) => g.stacked === stacked && g.percent === percent })) }],
  parts: [{ name: 'Shares', items: [
    { type: 'pie', label: 'Pie', hint: 'Each share as a slice', look: () => ({ donut: false }), on: (g) => !g.donut },
    { type: 'pie', label: 'Donut', hint: 'A pie with an open middle', look: () => ({ donut: true }), on: (g) => g.donut }
  ] }],
  multivar: [{ name: 'Two or three measures', items: ([['scatter', 'Scatter plot', 'One measure against another'], ['bubble', 'Bubble plot', 'A third measure sets the size of the dots'], ['volcano', 'Volcano plot', 'Fold change against P value']] as const).map(([v, label, hint]): Look => ({ type: 'multivar', label, hint, look: () => ({ mvPlot: v }), on: (g) => (g.mvPlot ?? 'scatter') === v })) }],
  // the animals' own points stay on the graph, so only the types that leave room for them
  nested: groups.map((t) => ({ ...t, items: t.items.filter((c) => ['dot', 'bar', 'box', 'violin'].includes(c.type) && c.label !== 'Bars') })).filter((t) => t.items.length),
  grouped: twoFactors
};

export const SPREADS: { v: ErrorBar; label: string; short: string }[] = [
  { v: 'sem', label: 'Mean ± SEM', short: 'SEM' }, { v: 'sd', label: 'Mean ± SD', short: 'SD' }, { v: 'ci95', label: 'Mean, 95% CI', short: '95% CI' },
  { v: 'iqr', label: 'Median, quartiles', short: 'Median' }, { v: 'range', label: 'Mean, lowest to highest', short: 'Range' }, { v: 'none', label: 'Mean only', short: 'None' }
];

const apply = (c: Look, g: GraphSpec): GraphSpec => (c.look ? { ...g, ...c.look(g) } : { ...g, type: c.type, horizontal: false, stack: 'none', connectMeans: false, ...(c.showPoints !== undefined ? { showPoints: c.showPoints } : {}), ...(c.patch ?? {}), ...titlesFor(c, g) });
const shown = (i: Look, g: GraphSpec) => (i.on ? i.on(g) : i.type === g.type && (i.showPoints === undefined || i.showPoints === g.showPoints) && !!i.patch?.horizontal === !!g.horizontal && (i.patch?.stack ?? 'none') === (g.stack ?? 'none')
  && (g.type !== 'paired' || (i.patch?.pairedMean ?? 'none') === (g.pairedMean === 'on' ? 'beside' : g.pairedMean ?? 'none')));

/** A large table is thinned out for the small pictures, so they are drawn quickly. */
function thin(d: TableData): TableData {
  const every = <T,>(a: T[], n: number) => (a.length <= n ? a : a.filter((_, i) => i % Math.ceil(a.length / n) === 0));
  if (d.kind === 'column' && !d.summary) return { ...d, values: d.values.map((v) => every(v, 60)), formulas: undefined };
  if (d.kind === 'multivar') { const n = Math.max(0, ...d.values.map((v) => v.length)); if (n > 120) { const k = Math.ceil(n / 120), pick = <T,>(a: T[]) => a.filter((_, i) => i % k === 0); return { ...d, values: d.values.map(pick), labels: d.labels?.map((l) => ({ ...l, values: pick(l.values) })), formulas: undefined }; } }
  return d;
}

const Picture = memo(function Picture({ sheet }: { sheet: Sheet }) {
  try { return <GraphSVG sheet={sheet} forExport />; } catch { return null; }
});

export default function LookPanel({ sheet, onChange }: { sheet: Sheet; onChange: (g: GraphSpec) => void }) {
  const parts = byKind[sheet.data.kind] ?? groups, g = sheet.graph;
  const first = useRef<{ id: string; view: number; g: GraphSpec }>({ id: sheet.id, view: sheet.viewIndex ?? 0, g });
  if (first.current.id !== sheet.id || first.current.view !== (sheet.viewIndex ?? 0)) first.current = { id: sheet.id, view: sheet.viewIndex ?? 0, g };
  const before = first.current.g, all = parts.flatMap((p) => p.items), was = all.find((c) => shown(c, before)), now = all.find((c) => shown(c, g));
  // graphs that follow the analysis (correlation matrix, PCA) are changed by changing the analysis
  const byAnalysis = sheet.data.kind === 'multivar' && ['correlation_matrix', 'pca'].includes(sheet.result?.analysis);
  // the pictures come one after the other, so that the panel opens at once
  const [ready, setReady] = useState(4);
  useEffect(() => { if (ready >= all.length) return; const t = setTimeout(() => setReady((n) => n + 2), 30); return () => clearTimeout(t); }, [ready, all.length]);
  const empty = !hasData(sheet), slow = useDeferredValue(sheet);
  const pictures = useMemo(() => {
    const data = empty ? sampleTable(slow.data.kind) : thin(slow.data), result = empty || byAnalysis ? null : slow.result;
    const plain: Partial<GraphSpec> = { showLegend: false, notes: [], title: '', xTitle: '', yTitle: '', xRows: undefined, showSig: false, rPlot: undefined, pointOverrides: undefined, barOverrides: undefined, sigShift: undefined, sigSide: undefined, xLabelAngle: 0, showAtRisk: false, yBreak: null };
    return new Map(all.map((c) => { const look = apply(c, slow.graph); return [c, { ...slow, data, result, excluded: empty || data !== slow.data ? [] : slow.excluded, extra: [], analysis: result ? slow.analysis : null, graph: { ...look, ...plain, showAtRisk: look.showAtRisk } as GraphSpec }]; }));
  }, [slow, empty]); // eslint-disable-line react-hooks/exhaustive-deps
  const spread = g.type === 'bar' && (g.stack ?? 'none') === 'none' || g.type === 'dot' || g.type === 'meanerr' || g.type === 'lines' || (g.type === 'paired' && !!g.pairedMean && g.pairedMean !== 'none');
  let k = 0;
  return (
    <div className="look-panel">
      <p className="muted small look-line">{empty ? 'Shown with example values until your table has numbers.' : 'Your data in every form. Click one to use it.'}</p>
      {byAnalysis && <p className="muted small look-line">This graph shows the analysis ({sheet.result?.test_label}). For one of these, choose another analysis first, such as multiple regression.</p>}
      {parts.map((p) => (
        <section key={p.name}>
          <h4>{p.name}</h4>
          <div className="look-grid">
            {p.items.map((c) => { const i = k++; return (
              <button key={c.label} className={`look-card${now === c ? ' on' : ''}`} aria-pressed={now === c} title={c.hint} onClick={() => { if (now !== c) onChange(apply(c, g)); }}>
                <span className="look-pic">{i < ready && <Picture sheet={pictures.get(c)!} />}</span>
                <span className="look-name">{c.label}</span>
              </button>); })}
          </div>
        </section>
      ))}
      <div className="look-foot">
        {spread && <div className="look-spread"><span>Error bars</span><div className="look-chips">{SPREADS.map((s) => <button key={s.v} className={g.errorBar === s.v ? 'on' : ''} aria-pressed={g.errorBar === s.v} title={s.label} onClick={() => onChange({ ...g, errorBar: s.v })}>{s.short}</button>)}</div></div>}
        {(now !== was || g.errorBar !== before.errorBar) && <button className="link" onClick={() => onChange(before)}>Back to {was && now !== was ? `“${was.label}”` : 'how it was'}</button>}
      </div>
    </div>
  );
}
