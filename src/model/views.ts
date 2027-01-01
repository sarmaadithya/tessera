// Several graphs of one table, and copying formatting from one graph to another.
import type { GraphSpec, Sheet } from '../types';

export function viewList(s: Sheet): { name: string; graph: GraphSpec }[] {
  const vs = s.views && s.views.length ? [...s.views] : [{ name: 'Graph 1', graph: s.graph }];
  const i = Math.min(s.viewIndex ?? 0, vs.length - 1);
  vs[i] = { ...vs[i], graph: s.graph }; // the graph in use is always the live one
  return vs;
}

export function switchView(s: Sheet, j: number): Partial<Sheet> {
  const vs = viewList(s);
  if (j < 0 || j >= vs.length) return {};
  return { views: vs, viewIndex: j, graph: vs[j].graph };
}

export function addView(s: Sheet, graph?: GraphSpec): Partial<Sheet> {
  const vs = viewList(s);
  const g = graph ?? { ...s.graph, notes: [] };
  vs.push({ name: `Graph ${vs.length + 1}`, graph: g });
  return { views: vs, viewIndex: vs.length - 1, graph: g };
}

export function removeView(s: Sheet): Partial<Sheet> {
  const vs = viewList(s);
  if (vs.length < 2) return {};
  const i = Math.min(s.viewIndex ?? 0, vs.length - 1);
  vs.splice(i, 1);
  const j = Math.max(0, i - 1);
  return { views: vs, viewIndex: j, graph: vs[j].graph };
}

export function renameView(s: Sheet, name: string): Partial<Sheet> {
  const vs = viewList(s);
  const i = Math.min(s.viewIndex ?? 0, vs.length - 1);
  vs[i] = { ...vs[i], name };
  return { views: vs };
}

/** Settings that belong to one particular table (titles, text, ranges, order) and are not copied with the formatting. */
const OWN: (keyof GraphSpec)[] = ['title', 'xTitle', 'yTitle', 'y2Title', 'notes', 'seriesOrder', 'xRows', 'gapsAfter', 'pointOverrides', 'yMin', 'yMax', 'yTick', 'xMin', 'xMax', 'xTick',
  'beforeJournal', 'sigShift', 'sigSide', 'sigHide', 'legendItems', 'legendPos', 'rightSeries', 'y2Min', 'y2Max', 'mvX', 'mvY', 'yBreak'];

export function formatOf(g: GraphSpec): Partial<GraphSpec> {
  const out: Partial<GraphSpec> = { ...g };
  OWN.forEach((k) => delete out[k]);
  return out;
}

let clip: Partial<GraphSpec> | null = null;
export function copyFormat(g: GraphSpec) {
  clip = formatOf(g);
  try { localStorage.setItem('tessera.format', JSON.stringify(clip)); } catch { /* storage may be unavailable */ }
}
export function copiedFormat(): Partial<GraphSpec> | null {
  if (clip) return clip;
  try { const t = localStorage.getItem('tessera.format'); return t ? JSON.parse(t) : null; } catch { return null; }
}
/** Paste formatting; the graph type is kept when it does not suit the table. */
export function pasteFormat(target: Sheet, f: Partial<GraphSpec>): GraphSpec {
  const g = { ...target.graph, ...f };
  const k = target.data.kind;
  const okType = (k === 'column' || k === 'nested') ? ['bar', 'dot', 'box', 'violin', 'meanerr', 'paired', 'raster'] : k === 'grouped' ? ['bar', 'dot', 'heatmap'] : [target.graph.type];
  if (!okType.includes(g.type)) g.type = target.graph.type;
  return g;
}

/** A note or the legend dragged on a graph. */
export function moveOnGraph(g: GraphSpec, id: string, x: number, y: number): GraphSpec {
  if (id === '__legend') return { ...g, legendPos: { x, y } };
  if (id.startsWith('__sig:')) return { ...g, sigShift: { ...(g.sigShift ?? {}), [id.slice(6)]: x }, ...(y || g.sigSide?.[id.slice(6)] ? { sigSide: { ...(g.sigSide ?? {}), [id.slice(6)]: y } } : {}) };
  if (id.startsWith('__legend:')) return { ...g, legendItems: { ...(g.legendItems ?? {}), [id.slice(9)]: { x, y } } };
  return { ...g, notes: (g.notes ?? []).map((n) => (n.id === id ? { ...n, x, y } : n)) };
}
