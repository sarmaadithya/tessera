// "Change graph type" gallery: tabs of thumbnails, a Plot choice, and a live preview.
import { useState } from 'react';
import type { ErrorBar, GraphSpec, Sheet } from '../types';
import GraphSVG from '../graph/GraphSVG';

interface Choice { type: GraphSpec['type']; label: string; showPoints?: boolean; icon: JSX.Element; patch?: Partial<GraphSpec>; titles?: (g: GraphSpec, measure: string) => Partial<GraphSpec> }

const I = (d: JSX.Element) => <svg viewBox="0 0 44 32" width="44" height="32"><path d="M3 2V30H42" stroke="currentColor" fill="none" />{d}</svg>;
const dots = (cx: number, base: number) => [0, 1, 2, 3].map((k) => <circle key={k} cx={cx + (k % 2 ? 3 : -3)} cy={base + k * 3} r="1.6" fill="currentColor" />);

const EXTRA = ['histogram', 'qq'];
/** Histograms and QQ plots put the measurement on other axes; the original Y title is kept so other graph types get it back. */
function titlesFor(c: Choice, g: GraphSpec): Partial<GraphSpec> {
  const measure = g.measureTitle ?? (EXTRA.includes(g.type) ? '' : g.yTitle);
  if (c.titles) return { measureTitle: measure, ...c.titles(g, measure) };
  if (EXTRA.includes(g.type) && !EXTRA.includes(c.type)) return { yTitle: measure, xTitle: '', measureTitle: undefined };
  return {};
}

const columnTabs: { name: string; items: Choice[] }[] = [
  { name: 'Individual values', items: [
    { type: 'dot', label: 'Scatter dot plot', icon: I(<g>{dots(14, 10)}{dots(32, 6)}<path d="M9 14h10M27 10h10" stroke="currentColor" strokeWidth="1.6" /></g>) },
    { type: 'bar', label: 'Scatter with bar', showPoints: true, icon: I(<g><rect x="9" y="12" width="10" height="18" fill="none" stroke="currentColor" /><rect x="27" y="8" width="10" height="22" fill="none" stroke="currentColor" />{dots(14, 14)}{dots(32, 10)}</g>) },
    { type: 'paired', label: 'Before-after', patch: { pairedMean: 'none' }, icon: I(<g stroke="currentColor"><path d="M12 22L32 10M12 16L32 8M12 26L32 18" /></g>) },
    { type: 'paired', label: 'Before-after with group mean', patch: { pairedMean: 'beside', pairedNudge: true }, icon: I(<g stroke="currentColor"><path d="M15 22L29 10M15 16L29 8M15 26L29 18" opacity=".6" /><path d="M7 15v12M37 6v12" /><circle cx="7" cy="21" r="2.6" fill="currentColor" /><circle cx="37" cy="12" r="2.6" fill="currentColor" /></g>) }
  ] },
  { name: 'Box and violin', items: [
    { type: 'box', label: 'Box & whiskers', icon: I(<g stroke="currentColor" fill="none"><rect x="9" y="12" width="10" height="10" /><path d="M9 17h10M14 6v6M14 22v6" /><rect x="27" y="8" width="10" height="10" /><path d="M27 13h10M32 3v5M32 18v7" /></g>) },
    { type: 'violin', label: 'Violin', icon: I(<g fill="currentColor" opacity=".6"><path d="M14 5c5 6 5 9 0 13 4 4 4 6 0 10-4-4-4-6 0-10-5-4-5-7 0-13z" /><path d="M32 3c5 6 5 9 0 13 4 4 4 6 0 10-4-4-4-6 0-10-5-4-5-7 0-13z" /></g>) }
  ] },
  { name: 'Mean/median & error', items: [
    { type: 'bar', label: 'Column bar graph', showPoints: false, icon: I(<g fill="none" stroke="currentColor"><rect x="9" y="14" width="10" height="16" /><rect x="27" y="8" width="10" height="22" /><path d="M14 10v4M32 4v4M12 10h4M30 4h4" /></g>) },
    { type: 'meanerr', label: 'Mean with error', icon: I(<g stroke="currentColor"><path d="M14 10v10M32 6v10M11 10h6M11 20h6M29 6h6M29 16h6" /><circle cx="14" cy="15" r="2.4" fill="currentColor" /><circle cx="32" cy="11" r="2.4" fill="currentColor" /></g>) }
  ] },
  { name: 'Distribution & estimation', items: [
    { type: 'histogram', label: 'Frequency histogram', titles: (g, m) => ({ xTitle: m, yTitle: g.histMode === 'percent' || g.histMode === 'cumulative' ? 'Percent of values' : 'Number of values' }), icon: I(<g fill="currentColor" opacity=".7"><rect x="6" y="22" width="6" height="8" /><rect x="12" y="12" width="6" height="18" /><rect x="18" y="6" width="6" height="24" /><rect x="24" y="14" width="6" height="16" /><rect x="30" y="24" width="6" height="6" /></g>) },
    { type: 'qq', label: 'Normal QQ plot', titles: (_g, m) => ({ xTitle: `Predicted: ${m}`, yTitle: `Actual: ${m}` }), icon: I(<g><path d="M5 29L41 3" stroke="currentColor" strokeDasharray="3 2" />{[[8, 27], [14, 22], [19, 17], [24, 14], [29, 10], [35, 5]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.7" fill="currentColor" />)}</g>) },
    { type: 'estimation', label: 'Estimation plot (difference & 95% CI)', icon: I(<g>{dots(10, 14)}{dots(22, 6)}<path d="M34 6v14M38 2v28" stroke="currentColor" /><circle cx="34" cy="12" r="2.2" fill="currentColor" /></g>) }
  ] },
  { name: 'Horizontal & raster', items: [
    { type: 'bar', label: 'Horizontal bars', showPoints: true, patch: { horizontal: true }, icon: I(<g fill="none" stroke="currentColor"><rect x="4" y="6" width="24" height="7" /><rect x="4" y="18" width="34" height="7" /></g>) },
    { type: 'dot', label: 'Horizontal dots', patch: { horizontal: true }, icon: I(<g>{[10, 16, 22, 28].map((x) => <circle key={x} cx={x} cy={9} r="1.6" fill="currentColor" />)}{[14, 22, 30, 38].map((x) => <circle key={x} cx={x} cy={22} r="1.6" fill="currentColor" />)}</g>) },
    { type: 'raster', label: 'Raster (events per trial)', icon: I(<g stroke="currentColor">{[8, 13, 21, 30, 36].map((x) => <path key={x} d={`M${x} 5v5`} />)}{[10, 18, 24, 33].map((x) => <path key={x} d={`M${x} 13v5`} />)}{[6, 15, 27, 39].map((x) => <path key={x} d={`M${x} 21v5`} />)}</g>) }
  ] }
];

const groupedTabs: { name: string; items: Choice[] }[] = [
  { name: 'Mean & error', items: [
    { type: 'bar', label: 'Grouped bars', showPoints: true, icon: I(<g fill="none" stroke="currentColor"><rect x="7" y="14" width="7" height="16" /><rect x="15" y="9" width="7" height="21" /><rect x="27" y="18" width="7" height="12" /><rect x="35" y="11" width="7" height="19" /></g>) },
    { type: 'dot', label: 'Grouped points', icon: I(<g>{dots(11, 14)}{dots(19, 8)}{dots(31, 18)}{dots(39, 10)}</g>) },
    { type: 'lines', label: 'Points & connecting lines', showPoints: false, patch: { connectMeans: true, stack: 'none' }, icon: I(<g fill="none" stroke="currentColor"><path d="M8 24L22 14L36 18" /><path d="M8 18L22 22L36 9" opacity="0.5" /><circle cx="8" cy="24" r="2" fill="currentColor" /><circle cx="22" cy="14" r="2" fill="currentColor" /><circle cx="36" cy="18" r="2" fill="currentColor" /></g>) },
    { type: 'bar', label: 'Horizontal grouped bars', showPoints: false, patch: { horizontal: true, stack: 'none' }, icon: I(<g fill="none" stroke="currentColor"><rect x="4" y="4" width="20" height="5" /><rect x="4" y="10" width="28" height="5" /><rect x="4" y="18" width="16" height="5" /><rect x="4" y="24" width="32" height="5" /></g>) }
  ] },
  { name: 'Stacked', items: [
    { type: 'bar', label: 'Stacked bars', showPoints: false, patch: { stack: 'stacked', horizontal: false }, icon: I(<g stroke="currentColor"><rect x="9" y="16" width="10" height="14" fill="none" /><rect x="9" y="8" width="10" height="8" fill="currentColor" opacity=".5" /><rect x="27" y="20" width="10" height="10" fill="none" /><rect x="27" y="6" width="10" height="14" fill="currentColor" opacity=".5" /></g>) },
    { type: 'bar', label: 'Stacked to 100%', showPoints: false, patch: { stack: 'percent', horizontal: false }, icon: I(<g stroke="currentColor"><rect x="9" y="14" width="10" height="16" fill="none" /><rect x="9" y="4" width="10" height="10" fill="currentColor" opacity=".5" /><rect x="27" y="20" width="10" height="10" fill="none" /><rect x="27" y="4" width="10" height="16" fill="currentColor" opacity=".5" /></g>) }
  ] },
  { name: 'Heat map', items: [
    { type: 'heatmap', label: 'Heat map', patch: { stack: 'none' }, icon: I(<g>{[0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => <rect key={`${r}${c}`} x={6 + c * 9} y={4 + r * 8} width={8} height={7} fill="currentColor" opacity={0.2 + ((r * 4 + c) % 5) * 0.18} />))}</g>) }
  ] }
];

const plots: { v: ErrorBar; label: string }[] = [
  { v: 'sd', label: 'Mean with SD' }, { v: 'sem', label: 'Mean with SEM' }, { v: 'ci95', label: 'Mean with 95% CI' },
  { v: 'range', label: 'Mean with range' }, { v: 'iqr', label: 'Median with interquartile range' }, { v: 'none', label: 'Mean only' }
];

export default function GraphGallery({ sheet, onApply, onClose }: { sheet: Sheet; onApply: (g: GraphSpec) => void; onClose: () => void }) {
  const tabs = sheet.data.kind === 'grouped' ? groupedTabs : columnTabs;
  const g0 = sheet.graph;
  const startTab = Math.max(0, tabs.findIndex((t) => t.items.some((i) => i.type === g0.type && !!i.patch?.horizontal === !!g0.horizontal && (i.patch?.stack ?? 'none') === (g0.stack ?? 'none'))), tabs.findIndex((t) => t.items.some((i) => i.type === g0.type)));
  const [tab, setTab] = useState(startTab);
  const [g, setG] = useState<GraphSpec>(sheet.graph);
  const matches = (i: Choice) => i.type === g.type && (i.showPoints === undefined || i.showPoints === g.showPoints) && !!(i.patch?.horizontal) === !!g.horizontal && (i.patch?.stack ?? 'none') === (g.stack ?? 'none') && (g.type !== 'paired' || (i.patch?.pairedMean ?? 'none') === (g.pairedMean === 'on' ? 'beside' : g.pairedMean ?? 'none'));
  const current = tabs[tab].items.find(matches) ?? null;
  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="gallery" onClick={(e) => e.stopPropagation()}>
        <h3>Change graph type</h3>
        <div className="seg tabs3">{tabs.map((t, i) => <button key={t.name} className={i === tab ? 'on' : ''} onClick={() => setTab(i)}>{t.name}</button>)}</div>
        <div className="thumbs">
          {tabs[tab].items.map((c) => (
            <button key={c.label} className={current === c ? 'on' : ''} onClick={() => setG({ ...g, type: c.type, horizontal: false, stack: 'none', connectMeans: false, ...(c.showPoints !== undefined ? { showPoints: c.showPoints } : {}), ...(c.patch ?? {}), ...titlesFor(c, g) })} title={c.label}>
              {c.icon}<span>{c.label}</span>
            </button>
          ))}
        </div>
        {(g.type === 'bar' || g.type === 'dot' || g.type === 'meanerr' || (g.type === 'paired' && g.pairedMean && g.pairedMean !== 'none')) && (
          <label className="plotsel">Plot: <select value={g.errorBar} onChange={(e) => setG({ ...g, errorBar: e.target.value as ErrorBar })}>{plots.map((p) => <option key={p.v} value={p.v}>{p.label}</option>)}</select></label>
        )}
        <div className="preview"><GraphSVG sheet={{ ...sheet, graph: g }} forExport zoom={0.9} /></div>
        <div className="wbtns"><button onClick={onClose}>Cancel</button><button className="primary" onClick={() => { onApply(g); onClose(); }}>OK</button></div>
      </div>
    </div>
  );
}
