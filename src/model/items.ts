// The items of a graph and how people speak of them: "the points of the control group", "the third bar", "row 4 of KO", "the brackets".
// Finds who (groups, single bars, single points), which part (points, fill, borders, error bars, lines) and what it should be (colour, symbol,
// size, pattern…), and the settings that are a number. model/intent.ts asks here first; what is not used up here goes to its rules.
import type { ControlAction } from './control';
import type { BarOverride, FillPattern, GraphSpec, PointShape, SeriesStyle, Sheet } from '../types';
import { seriesNames } from './extract';

export type ItemIntent = { kind: 'graph'; label: string; patch: Partial<GraphSpec> } | { kind: 'action'; label: string; action: ControlAction } | { kind: 'sheet'; label: string; change: (s: Sheet) => Partial<Sheet> } | { kind: 'sorry'; label: string };

export const COLOURS: Record<string, string> = {
  black: '#1a1a1a', grey: '#9e9e9e', gray: '#9e9e9e', white: '#ffffff', red: '#d1342b', blue: '#2f6fdb', 'light blue': '#7fb3ef', 'dark blue': '#1f3f8a', green: '#2e9d5b', 'light green': '#8fcf9b', 'dark green': '#1e6b3a', orange: '#e8862a', yellow: '#f2c230', purple: '#7a4fbf', pink: '#e26aa5', brown: '#8a5a3b', teal: '#1f9e9a', navy: '#1f2f6b', maroon: '#7a1f2b', magenta: '#c2338f', cyan: '#2bb6d6',
  violet: '#8a4fd0', turquoise: '#2bbfae', gold: '#d9a520', silver: '#b8bcc4', beige: '#e0cfa9', lavender: '#b7a3e0', salmon: '#f08a72', olive: '#7d8432', lime: '#9ccc3c', indigo: '#4a45b5', crimson: '#b81f3c', coral: '#f0745a', mint: '#8fd9b6', burgundy: '#7a1f35', charcoal: '#3a3d44', cream: '#f5edd6'
};
const COLOUR = Object.keys(COLOURS).sort((a, b) => b.length - a.length).join('|');
export const ORDER = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'], COUNT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const shade = (hex: string, how: string) => '#' + [1, 3, 5].map((k) => { const v = parseInt(hex.slice(k, k + 2), 16); return Math.round(how === 'light' ? v + (255 - v) * 0.5 : v * 0.62).toString(16).padStart(2, '0'); }).join('');
const SHAPE: [string, PointShape, string][] = [
  ['(?:open|hollow|empty) circles?', 'circle-open', 'open circles'], ['(?:open|hollow|empty) squares?', 'square-open', 'open squares'], ['(?:open|hollow|empty) triangles?', 'triangle-open', 'open triangles'], ['(?:open|hollow|empty) diamonds?', 'diamond-open', 'open diamonds'], ['(?:open|hollow|empty) stars?', 'star-open', 'open stars'], ['(?:open|hollow|empty) hexagons?', 'hexagon-open', 'open hexagons'],
  ['(?:upside down|inverted|downward) triangles?', 'triangle-down', 'triangles pointing down'], ['(?:filled |solid )?circles?|round (?:points|dots)', 'circle', 'circles'], ['(?:filled |solid )?squares?', 'square', 'squares'], ['(?:filled |solid )?triangles?', 'triangle', 'triangles'], ['(?:filled |solid )?diamonds?', 'diamond', 'diamonds'], ['hexagons?', 'hexagon', 'hexagons'], ['star shapes?|star symbols?|star shaped', 'star', 'stars'], ['crosses', 'cross', 'crosses'], ['plus(?:es| signs?)', 'plus', 'plus signs']
];
type Thing = 'body' | 'points' | 'pointBorder' | 'border' | 'error' | 'line';
// longest first: "border of the points" is not "points"
const THINGS: [Thing, string][] = [
  ['pointBorder', '(?:borders?|outlines?|edges?|rims?) (?:of|around|on) (?:the )?(?:points?|dots?|symbols?)|(?:point|dot|symbol) (?:borders?|outlines?|edges?)'],
  ['error', '(?:error|sem|sd|standard error|standard deviation|confidence) ?bars?|whiskers?|error lines?'],
  ['border', '(?:borders?|outlines?|edges?|contours?)(?: (?:of|around|on) (?:the )?(?:bars?|box(?:es)?|violins?|columns?))?|(?:bar|box|violin|column) (?:borders?|outlines?|edges?)'],
  ['points', '(?:the )?(?:points?|dots?|symbols?|markers?|circles? of|individual (?:values?|animals?|mice)|replicates?|blobs?)'],
  ['line', '(?:connecting |joining )?(?:lines?|curves?)'],
  ['body', '(?:bars?|columns?|box(?:es)?(?: ?plots?)?|violins?(?: plots?)?|fill|filling|inside)']
];
const LABEL: Record<Thing, string> = { body: '', points: 'points', pointBorder: 'point borders', border: 'borders', error: 'error bars', line: 'line' };
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const numeric = (x: string) => (/^\d+$/.test(x) ? Number(x) : COUNT.indexOf(x) >= 0 ? COUNT.indexOf(x) : ORDER.indexOf(x) >= 0 ? ORDER.indexOf(x) + 1 : /^\d/.test(x) ? parseInt(x, 10) : -1);
const NUMS = `\\d+|${COUNT.slice(1).join('|')}`, ORD = `${ORDER.join('|')}|\\d+(?:st|nd|rd|th)`;

/** The same request in plainer words: "data points" are points, a "data set" is a group; where the graph itself is only the place ("in the box plot") it is left out. */
export function plainer(t: string): string {
  return t.toLowerCase().replace(/[“”"?!]/g, ' ').replace(/\b(?:data ?points?|individual (?:data )?points?|scatter points?|data dots?|single points?)\b/g, 'points').replace(/\bdata ?sets?\b/g, 'group').replace(/\bcolou?red\b/g, ' ').replace(/\b(?:in|the) colou?r\b(?! of)/g, ' ')
    .replace(/\b(?:boxplot)(s?)\b/g, 'box plot$1').replace(/\s+/g, ' ').trim();
}
const PLACE = /\b(?:of|in|on|for|from) (?:the |this |my )?(?:whole |entire )?(?:graphs?|plots?|charts?|picture|bar (?:graphs?|charts?|plots?)|box ?plots?|violin plots?|dot ?plots?)\b/g;
/** "turn it into a box plot": a wish for another kind of graph, kept for the rules. */
const KIND = /\b(?:in ?to|as|to be|make (?:it|this|that|them)|use|want|show(?: me)?|give me|a|an) (?:an? )?(?:box ?plots?|bar (?:graphs?|charts?|plots?)|violins?(?: plots?)?|dot ?plots?|scatter ?(?:dot )?plots?)\b/g;

type Value = { colour: { name: string; hex: string } } | { shape: PointShape; name: string } | { size: number } | { grow: number; name: string } | { pattern: FillPattern; name: string } | { outline: boolean } | { opacity: number };
interface Who { groups: number[] | 'all' | 'rest'; rows?: number[]; point?: number; bar?: [number, number][] }
interface Bit { at: number; end: number; who?: Who; thing?: Thing; value?: Value; rows?: number[]; point?: number; used?: boolean }

const PATTERNS: [string, FillPattern, string][] = [['no (?:pattern|stripes)|(?:without|remove the) (?:pattern|stripes)', 'none', 'no pattern'], ['cross ?hatch(?:ed|ing)?|checked|criss ?cross', 'cross', 'cross-hatched'], ['horizontal (?:lines|stripes)', 'horizontal', 'horizontal stripes'], ['vertical (?:lines|stripes)', 'vertical', 'vertical stripes'], ['spots|spotted|dotted pattern|polka dots', 'dots', 'spots'], ['(?:diagonal )?(?:stripes?|striped|hatch(?:ed|ing)?)|diagonal lines|(?:a |with a )?pattern', 'diagonal', 'stripes']];

function bitsOf(t: string, sheet: Sheet): { bits: Bit[]; rest: string; who: boolean } {
  const names = seriesNames(sheet.data), n = names.length, d = sheet.data, rowNames = d.kind === 'grouped' ? d.rows : []; let low = t; const bits: Bit[] = [];
  const take = (re: RegExp, f: (m: RegExpMatchArray) => Omit<Bit, 'at' | 'end'> | null) => { low = low.replace(re, (...a) => { const m = a.slice(0, a.findIndex((x) => typeof x === 'number')) as unknown as RegExpMatchArray, at = a.find((x) => typeof x === 'number') as number, x = f(m); if (!x) return a[0]; bits.push({ at, end: at + a[0].length, ...x }); return ' '.repeat(a[0].length); }); };
  const word = (x: string) => new RegExp(`(?<![\\w])${esc(x.toLowerCase())}(?![\\w])(?: (?:groups?|animals|mice|condition|treatment|ones?))?`, 'g');
  names.map((x, i) => ({ x, i })).filter(({ x }) => x.trim() && !(x.toLowerCase() in COLOURS)).sort((a, b) => b.x.length - a.x.length).forEach(({ x, i }) => take(word(x), () => ({ who: { groups: [i] } })));
  rowNames.map((x, i) => ({ x, i })).filter(({ x }) => x.trim().length > 1 && !(x.toLowerCase() in COLOURS)).sort((a, b) => b.x.length - a.x.length).forEach(({ x, i }) => take(new RegExp(`(?:\\b(?:at|on|of|for|in) )?${word(x).source}`, 'g'), () => ({ rows: [i] })));
  // one point: "the third point", "point 3", "row 5"
  take(new RegExp(`\\b(${ORD}) (?:points?|dots?|values?|animals?|mouse|mice|subjects?|rows?)\\b`, 'g'), (m) => ({ point: numeric(m[1]) - 1, thing: 'points' }));
  take(new RegExp(`\\b(?:point|dot|value|row|animal|mouse|subject)(?: number)? (${NUMS})\\b(?! ?(?:mm|cm|pt|px|%))`, 'g'), (m) => ({ point: numeric(m[1]) - 1, thing: 'points' }));
  const some = (k: number[]): Who | null => { const v = k.filter((x) => x >= 0 && x < n); return v.length ? { groups: v } : null; }, W = (w: Who | null) => (w ? { who: w } : null);
  const BODY = 'bars?|columns?|box(?:es)?(?: ?plots?)?|violins?(?: plots?)?', GROUP = 'groups?|data ?sets?|conditions?|treatments?';
  take(new RegExp(`\\b(first|last) (${NUMS}) (?:(?:${BODY})|(?:${GROUP}))\\b`, 'g'), (m) => { const k = numeric(m[2]); return W(some(Array.from({ length: k }, (_, x) => (m[1] === 'first' ? x : n - k + x)))); });
  // in a table with two factors "the third bar" is the third one that is drawn, not the third data set
  const bar = (k: number): Who | null => (rowNames.length > 1 && sheet.graph.type !== 'lines' ? (k >= 0 && k < n * rowNames.length ? { groups: [k % n], rows: [Math.floor(k / n)] } : null) : some([k])), total = rowNames.length > 1 ? n * rowNames.length : n;
  take(new RegExp(`\\b(${ORD}|last|middle) (?:${BODY})(?!\\w)`, 'g'), (m) => W(bar(m[1] === 'last' ? total - 1 : m[1] === 'middle' ? (total - 1) / 2 : numeric(m[1]) - 1)));
  take(new RegExp(`\\b(?:bar|column|box|violin) (?:number )?(${NUMS})\\b(?! ?(?:mm|cm|pt|px|%))`, 'g'), (m) => W(bar(numeric(m[1]) - 1)));
  take(new RegExp(`\\b(${ORD}|last|middle)\\b(?: one| (?:${GROUP}))?`, 'g'), (m) => W(some([m[1] === 'last' ? n - 1 : m[1] === 'middle' ? (n - 1) / 2 : numeric(m[1]) - 1])));
  take(new RegExp(`\\b(?:group|condition|number) (${NUMS})\\b(?! ?(?:mm|cm|pt|px|%))`, 'g'), (m) => W(some([numeric(m[1]) - 1])));
  take(/\b(?:the )?(?:others?|other (?:ones|groups?)|rest|remaining(?: ones| groups?)?)\b/g, () => ({ who: { groups: 'rest' } }));
  const who = bits.some((b) => b.who || b.rows || b.point !== undefined);
  take(/\b(all|every(?:thing)?|each|both)\b(?: (?:the|of the|of them|groups?))*/g, () => ({ who: { groups: 'all' } }));
  take(/\bblack and white\b/g, () => null);
  take(new RegExp(`\\b(?:(light|pale|dark|deep)(?:er)?\\s+)?(${COLOUR})\\b(?! (?:text|background)\\b)`, 'g'), (m) => { const how = /light|pale/.test(m[1] ?? '') ? 'light' : m[1] ? 'dark' : '', name = how ? `${how} ${m[2]}` : m[2]; return { value: { colour: { name, hex: COLOURS[name] ?? (how ? shade(COLOURS[m[2]], how) : COLOURS[m[2]]) } } }; });
  for (const [re, shape, name] of SHAPE) take(new RegExp(`\\b(?:${re})\\b(?! of\\b)`, 'g'), () => ({ value: { shape, name } }));
  if (who) {
    for (const [re, pattern, name] of PATTERNS) take(new RegExp(`\\b(?:${re})\\b`, 'g'), () => ({ value: { pattern, name } }));
    take(/\b(?:just |only )?(?:an? )?(?:outline only|outlined|hollow|unfilled|not filled|empty|no fill)\b/g, () => ({ value: { outline: true } })); take(/\b(?:filled|solid)\b/g, () => ({ value: { outline: false } }));
    take(/\b(?:opacity (?:to |of |at )?)?(\d+) ?(?:%|percent)(?: (?:opacity|opaque|visible))?/g, (m) => ({ value: { opacity: Math.max(0, Math.min(1, Number(m[1]) / 100)) } })); take(/\b(?:half |semi )?(?:transparent|see through|faded)\b/g, () => ({ value: { opacity: 0.5 } }));
    take(/\bsize (?:to |of |is )?(\d+(?:[.,]\d+)?)(?: ?(?:pt|px|pixels?))?\b|\b(?:to |of )(\d+(?:[.,]\d+)?)(?: ?(?:pt|px|pixels?))?\b/g, (m) => ({ value: { size: Number((m[1] ?? m[2]).replace(',', '.')) } }));
    take(/\b(?:(a (?:bit|little)|slightly|much|a lot|way) )?(bigger|larger|smaller)\b/g, (m) => { const f = /bit|little|slight/.test(m[1] ?? '') ? 1.15 : m[1] ? 1.6 : 1.3; return { value: { grow: m[2] === 'smaller' ? 1 / f : f, name: m[2] } }; });
  }
  for (const [thing, re] of THINGS) take(new RegExp(`\\b(?:${re})(?!\\w)`, 'g'), () => ({ thing }));
  bits.sort((a, b) => a.at - b.at); return { bits, rest: low, who };
}

/** Colours, symbols, sizes, patterns of parts of the graph. `rest`: the words that were not used. */
export function askItems(text: string, sheet: Sheet): { out: ItemIntent[]; rest: string } {
  const none = { out: [], rest: text }, d = sheet.data; let g = sheet.graph; const names = seriesNames(d), n = names.length; if (!n) return none;
  let t = plainer(text), kind = ''; t = t.replace(KIND, (m) => { kind += ' ' + m; return ' '.repeat(m.length); });
  // "the control box plot" and "the bars of the control box plot" speak of the box; "in the box plot" is only the place
  const other = /\b(?:points?|dots?|symbols?|error bars?|whiskers?|borders?|outlines?)\b/.test(t); t = t.replace(PLACE, (m) => ' '.repeat(m.length)); if (other) t = t.replace(/\b(?:box|violin|bar|dot) ?(?:plots?|graphs?|charts?)\b/g, (m) => ' '.repeat(m.length));
  const { bits, rest, who } = bitsOf(t, sheet), values = bits.filter((b) => b.value); if (!values.length) return none;
  const painted = values.some((b) => 'colour' in b.value!); if (!who && !(painted && bits.some((b) => b.thing || b.who))) return none;
  // "a one-way ANOVA against the first group": without a value there is nothing to paint; "axis", "legend" and the like belong to other settings
  if (/\b(?:axis|axes|legend|title|background|brackets?|grid|text|font|palette)\b/.test(rest) && !who) return none;
  const said: string[] = [], body = new Map<number, { name: string; hex: string }>(), w: GraphSpec = { ...g, seriesStyle: { ...g.seriesStyle }, colorOverrides: { ...g.colorOverrides }, barOverrides: { ...(g.barOverrides ?? {}) }, pointOverrides: { ...(g.pointOverrides ?? {}) } }, touched = new Set<keyof GraphSpec>(); let sorry = '';
  const style = (i: number, p: Partial<SeriesStyle>) => { w.seriesStyle[names[i]] = { ...w.seriesStyle[names[i]], ...p }; touched.add('seriesStyle'); }, one = (i: number, r: number, p: Partial<BarOverride>) => { const k = `${i}:${r}`; w.barOverrides![k] = { ...w.barOverrides![k], ...p }; touched.add('barOverrides'); };
  const rowsOf = (r?: number[]) => r ?? (d.kind === 'grouped' ? d.rows.map((_, i) => i) : [0]), drawn = ['bar', 'box', 'violin'].includes(g.type), done = new Set<number>();
  const apply = (who: Who | null, rows: number[] | undefined, point: number | undefined, thing: Thing | null, v: Value) => {
    const all = !who || who.groups === 'all', list = all ? names.map((_, i) => i) : who!.groups === 'rest' ? names.map((_, i) => i).filter((i) => !done.has(i)) : (who!.groups as number[]), R = rows ?? who?.rows; list.forEach((i) => { if (!all) done.add(i); });
    const part: Thing = thing ?? ('shape' in v || 'size' in v || 'grow' in v ? 'points' : 'body'), label = `${all && !R ? 'All' : list.map((i) => names[i]).join(' and ')}${R && d.kind === 'grouped' ? `, ${R.map((r) => d.rows[r]).join(' and ')}` : ''}`;
    const needPoints = () => { if (drawn && !w.showPoints) { w.showPoints = true; touched.add('showPoints'); } };
    const say = (x: string) => said.push(`${label}${LABEL[part] ? ` ${LABEL[part]}` : ''}${point !== undefined ? ` ${point + 1}` : ''} ${x}`);
    if (point !== undefined && part === 'points') {
      if (d.kind !== 'column') { sorry = 'Single points can be changed in Groups tables only'; return; } if (all && n > 1) { sorry = `Point ${point + 1} of which group?`; return; }
      list.forEach((i) => { const k = `${i}:${point}`; w.pointOverrides![k] = { ...w.pointOverrides![k], ...('colour' in v ? { color: v.colour.hex } : 'shape' in v ? { shape: v.shape } : 'size' in v ? { size: v.size } : 'grow' in v ? { size: +((w.pointOverrides![k]?.size ?? w.seriesStyle[names[i]]?.size ?? g.pointSize) * v.grow).toFixed(1) } : {}) }; }); touched.add('pointOverrides'); needPoints();
      say('colour' in v ? v.colour.name : 'shape' in v ? v.name : 'size' in v ? `size ${v.size}` : 'grow' in v ? v.name : ''); return;
    }
    if ('colour' in v) {
      const hex = v.colour.hex;
      if (part === 'points') {
        needPoints();
        if (all && !R) { w.pointColor = v.colour.name === 'black' ? 'black' : v.colour.name === 'white' ? 'white' : 'custom'; if (w.pointColor === 'custom') { w.pointCustom = hex; touched.add('pointCustom'); } touched.add('pointColor'); names.forEach((m) => { if (w.seriesStyle[m]?.pointColor) { const { pointColor: _, ...s } = w.seriesStyle[m]; w.seriesStyle[m] = s; touched.add('seriesStyle'); } }); said.push(w.pointColor === 'custom' ? `Points ${v.colour.name}` : `${v.colour.name === 'black' ? 'Black' : 'White'} points`); return; }
        if (R) list.forEach((i) => R.forEach((r) => one(i, r, { pointColor: hex }))); else list.forEach((i) => style(i, { pointColor: hex }));
      } else if (part === 'pointBorder') list.forEach((i) => style(i, { pointBorder: hex }));
      else if (part === 'border') { if (all && !R && v.colour.name === 'black') { w.borderColor = 'black'; touched.add('borderColor'); said.push('Black borders'); return; } if (R) list.forEach((i) => R.forEach((r) => one(i, r, { border: hex }))); else list.forEach((i) => style(i, { borderColor: hex })); }
      else if (part === 'error') { if (R) list.forEach((i) => R.forEach((r) => one(i, r, { errorColor: hex }))); else list.forEach((i) => style(i, { errorColor: hex })); }
      else if (part === 'line' && (d.kind === 'grouped' || g.type === 'paired' || g.connectMeans)) list.forEach((i) => style(i, { lineColor: hex }));
      else if (R && d.kind === 'grouped') list.forEach((i) => R.forEach((r) => one(i, r, { fill: hex })));
      else { list.forEach((i) => { body.set(i, v.colour); w.colorOverrides[names[i]] = hex; }); touched.add('colorOverrides'); return; }
      say(v.colour.name);
    } else if ('shape' in v) { needPoints(); if (R) list.forEach((i) => R.forEach((r) => one(i, r, { pointShape: v.shape }))); else list.forEach((i) => style(i, { shape: v.shape })); said.push(`${label} points: ${v.name}`); }
    else if ('size' in v || 'grow' in v) { if (part !== 'points') { sorry = part === 'body' ? 'All bars have the same width: say “wider bars”' : ''; return; } needPoints(); list.forEach((i) => style(i, { size: 'size' in v ? v.size : +((w.seriesStyle[names[i]]?.size ?? g.pointSize) * v.grow).toFixed(1) })); said.push(`${label} points ${'size' in v ? `size ${v.size}` : v.name}`); }
    else if ('pattern' in v) { list.forEach((i) => rowsOf(R).forEach((r) => one(i, r, { pattern: v.pattern === 'none' ? undefined : v.pattern }))); said.push(`${label}: ${v.name}`); }
    else if ('outline' in v) { list.forEach((i) => rowsOf(R).forEach((r) => one(i, r, { outline: v.outline || undefined }))); said.push(`${label} ${v.outline ? 'only outlined' : 'filled'}`); }
    else { if (R) list.forEach((i) => R.forEach((r) => one(i, r, { fillOpacity: v.opacity }))); else list.forEach((i) => style(i, { fillOpacity: v.opacity })); said.push(`${label} ${Math.round(v.opacity * 100)}% opaque`); }
  };
  // "blue points for control": the value comes before the group it is for
  const first = bits[0], ahead = !!first.value && bits.some((b) => b.who) && !bits.slice(0, bits.findIndex((b) => b.who)).some((b, i) => i > 0 && b.value);
  if (ahead) {
    let k = 0; const later: [Bit[], Value][] = []; while (k < bits.length) { const v = bits[k].value!; let e = k + 1; while (e < bits.length && !bits[e].value) e++; later.push([bits.slice(k + 1, e), v]); k = e; }
    let part: Thing | null = null; for (const rest of [false, true]) for (const [bs, v] of later) { const ws = bs.filter((b) => b.who), th = bs.find((b) => b.thing)?.thing; if (th) part = th; if (ws.some((x) => x.who!.groups === 'rest') !== rest) continue; for (const x of ws.length ? ws : [null]) apply(x?.who ?? null, bs.find((b) => b.rows)?.rows, bs.find((b) => b.point !== undefined)?.point, th ?? part, v); }
  } else {
    let ws: Who[] = [], rows: number[] | undefined, point: number | undefined, thing: Thing | null = null, last: { ws: Who[]; rows?: number[]; point?: number; thing: Thing | null } | null = null; const rests: [Who, number[] | undefined, Thing | null, Value][] = [];
    const go = (v: Value) => { const fresh = ws.length || rows || point !== undefined, use = fresh ? { ws, rows, point, thing: thing ?? last?.thing ?? null } : { ws: last?.ws ?? [], rows: last?.rows, point: last?.point, thing: thing ?? last?.thing ?? null };
      for (const x of use.ws.length ? use.ws : [null]) { if (x?.groups === 'rest') rests.push([x, use.rows, use.thing, v]); else apply(x, use.rows, use.point, use.thing, v); } last = use; ws = []; rows = undefined; point = undefined; thing = null; };
    bits.forEach((b, i) => { if (b.who) ws.push(b.who); if (b.rows) rows = [...(rows ?? []), ...b.rows]; if (b.point !== undefined) point = b.point; if (b.thing) thing = b.thing === 'body' && thing ? thing : b.thing; if (b.value) { // "red points": the part may follow its colour
      const nx = bits[i + 1]; if (nx?.thing && !nx.who && !ws.length && nx.at - b.end < 3 && (!thing || !bits[i + 2]?.value)) { thing = nx.thing; nx.thing = undefined; } go(b.value); } });
    rests.forEach(([x, r, th, v]) => apply(x, r, undefined, th, v));
  }
  if (body.size) { const v = [...body].sort((a, b) => a[0] - b[0]); said.unshift(v.length === n && v.every((x) => x[1].name === v[0][1].name) ? `All data sets ${v[0][1].name}` : v.map(([i, c]) => `${names[i]} ${c.name}`).join(', ')); }
  if (!said.length) return sorry ? { out: [{ kind: 'sorry', label: sorry }], rest: '' } : none;
  // words that had nothing to do with the colour stay for the rules: "SEM, wider bars, black points"
  const left = who ? rest : [...t].map((c, i) => (bits.some((b) => i >= b.at && i < b.end && (b.value || b.who || b.used || bits.some((v) => v.value && b !== v && Math.min(Math.abs(v.at - b.end), Math.abs(b.at - v.end)) < 9 && !/\b(?:wider|narrower|thicker|thinner)\b/.test(t.slice(Math.max(0, b.at - 9), b.at))))) ? ' ' : c)).join('');
  const patch: Partial<GraphSpec> = {}; touched.forEach((k) => { (patch as Record<string, unknown>)[k] = w[k]; });
  return { out: [{ kind: 'graph', label: said.join(', '), patch }], rest: `${left} ${kind}`.replace(/\s+/g, ' ').trim() };
}

// ---- showing, naming and ordering groups
export function askGroups(text: string, sheet: Sheet): ItemIntent[] {
  const names = seriesNames(sheet.data), t = plainer(text), g = sheet.graph, order = g.seriesOrder ? [...g.seriesOrder.filter((x) => names.includes(x)), ...names.filter((x) => !g.seriesOrder!.includes(x))] : [...names];
  if (/\breverse (?:the )?(?:order|groups|bars|columns)\b|\border (?:the other way|backwards)\b/.test(t)) return [{ kind: 'graph', label: 'Groups in reverse order', patch: { seriesOrder: order.reverse() } }];
  if (/\b(?:reset|original|normal|default) (?:the )?order\b|order (?:of|as in) the table/.test(t)) return [{ kind: 'graph', label: 'Groups in the order of the table', patch: { seriesOrder: null } }];
  if (/\bshow (?:all|every) (?:the )?(?:groups?|bars|columns|conditions)\b/.test(t) && Object.values(g.seriesStyle ?? {}).some((s) => s.hidden)) return [{ kind: 'graph', label: 'All groups shown', patch: { seriesStyle: Object.fromEntries(Object.entries(g.seriesStyle).map(([k, s]) => [k, { ...s, hidden: false }])) } }];
  const { bits, rest } = bitsOf(t, sheet), ws = bits.filter((b) => b.who && Array.isArray(b.who.groups) && !b.who.rows), list = ws.flatMap((b) => b.who!.groups as number[]); if (!list.length) return [];
  const thing = bits.find((b) => b.thing && b.thing !== 'body')?.thing, L = list.map((i) => names[i]).join(' and ');
  // "rename control to saline", "call the first group saline"
  const m = /\b(?:rename|call|name|change the name of|label)\b/.test(t) && text.match(/\b(?:rename|call|name|change the name of|label)\b\s+(.+)$/i);
  if (m && list.length) { const low = m[1].toLowerCase(), b = ws[0], at = t.indexOf(low.slice(0, 6)); void at; const end = low.search(/\s(?:to|as|into)\s/); const to = end >= 0 ? m[1].slice(end).replace(/^\s(?:to|as|into)\s+/i, '') : m[1].slice(Math.max(0, (() => { const k = names[list[0]].toLowerCase(), p = low.indexOf(k); return p >= 0 ? p + k.length : (low.match(/^(?:the )?(?:\w+)(?: (?:groups?|bars?|columns?|one))?/)?.[0].length ?? 0); })())); const name = to.replace(/^\s*(?:groups?|bars?|columns?)\s+/i, '').trim().replace(/[.?!]$/, ''); void b; if (name) return [{ kind: 'action', label: `${names[list[0]]} is now “${name}”`, action: { type: 'rename', column: names[list[0]], name } }]; }
  if (/\b(?:swap|switch|exchange)\b/.test(t) && list.length === 2) { const o = [...order], a = o.indexOf(names[list[0]]), b = o.indexOf(names[list[1]]); [o[a], o[b]] = [o[b], o[a]]; return [{ kind: 'graph', label: `${names[list[0]]} and ${names[list[1]]} swapped`, patch: { seriesOrder: o } }]; }
  if (/\b(?:put|move|place|show|bring|shift|order)\b/.test(t)) {
    const me = names[list[0]], others = order.filter((x) => x !== me), pos = /\b(before|in front of|left of|to the left of)\b/.test(rest) && list[1] !== undefined ? others.indexOf(names[list[1]]) : /\b(after|behind|right of|to the right of)\b/.test(rest) && list[1] !== undefined ? others.indexOf(names[list[1]]) + 1
      : /\b(?:to the )?(?:front|start|beginning|far left)\b/.test(rest) ? 0 : /\b(?:to the )?(?:end|far right|back)\b/.test(rest) && !/bring back/.test(t) ? others.length : /\b(?:to the )?left\b/.test(rest) ? Math.max(0, order.indexOf(me) - 1) : /\b(?:to the )?right\b/.test(rest) ? order.indexOf(me) + 1 : -1;
    const ord = /\b(first|last|second|third|fourth)\b/.exec(t.slice(ws[0].end)), p2 = pos >= 0 ? pos : ord && !/\b(?:bar|group|column)/.test(t.slice(ws[0].end).slice(ord.index + ord[0].length, ord.index + ord[0].length + 8)) ? (ord[1] === 'last' ? others.length : ORDER.indexOf(ord[1])) : -1;
    if (p2 >= 0) { const o = [...others]; o.splice(p2, 0, me); return [{ kind: 'graph', label: `${me} ${p2 === 0 ? 'first' : p2 >= others.length ? 'last' : `at place ${p2 + 1}`}`, patch: { seriesOrder: o } }]; }
  }
  const hide = /\b(?:hide|leave out|take (?:out|away|off)|drop|don'?t show|do not show|without|remove|get rid of|delete)\b/.test(t), show = /\b(?:show|bring back|unhide|display|put back)\b/.test(t);
  if ((hide || show) && !bits.some((b) => b.value || b.point !== undefined || b.rows) && !/\b(?:legend|title|axis|p values?|stars?|brackets?|table|results?|analysis|mean|median|labels?|numbers?|significance)\b/.test(rest)) {
    if (thing) return [{ kind: 'sorry', label: `Tessera shows or hides ${LABEL[thing]} for all groups together. Say “${hide ? 'hide' : 'show'} the ${LABEL[thing]}”` }];
    if (hide && list.length >= names.length) return []; const s = { ...g.seriesStyle }; list.forEach((i) => { s[names[i]] = { ...s[names[i]], hidden: hide }; }); return [{ kind: 'graph', label: hide ? `${L} left out of the graph` : `${L} shown`, patch: { seriesStyle: s } }];
  }
  return [];
}

// ---- settings that are a number: "bracket tips 8", "bar width 60 percent", "y axis maximum 20", "thicker axis lines"
type Unit = 'px' | 'pt' | 'cm' | 'x' | 'n';
interface Num { say: string; name: string; get: (g: GraphSpec, s: Sheet) => number | null; put: (v: number, g: GraphSpec, s: Sheet) => Partial<GraphSpec>; min: number; max: number; unit: Unit; kinds?: string[]; step?: number }
const CAT = ['column', 'grouped', 'nested'], br = (k: keyof NonNullable<GraphSpec['bracket']>) => (v: number, g: GraphSpec) => ({ bracket: { ...g.bracket, [k]: v } });
export const NUMBERS: Num[] = [
  { say: '(?:bracket )?tips?(?: (?:length|of the brackets?|size))?|bracket ends?', name: 'Bracket tips', get: (g) => g.bracket?.tip ?? Math.max(4, g.fontSize * 0.4), put: br('tip'), min: 0, max: 60, unit: 'px', kinds: CAT },
  { say: 'bracket lines?|brackets? (?:line )?(?:width|thickness)|brackets?(?= (?:thicker|thinner))|(?:thicker|thinner)(?= brackets?)', name: 'Bracket line', get: (g) => g.bracket?.width ?? 1, put: br('width'), min: 0.2, max: 6, unit: 'x', kinds: CAT },
  { say: 'bracket spacing|(?:space|spacing|gap|distance) between (?:the )?brackets?|brackets? (?:further|closer) (?:apart|together)', name: 'Bracket spacing', get: (g) => g.bracket?.gap ?? 1, put: br('gap'), min: 0.3, max: 5, unit: 'x', kinds: CAT },
  { say: '(?:size of (?:the )?)?(?:stars?|asterisks?|significance (?:labels?|symbols?|stars?)|bracket labels?|p values?)(?: size)?', name: 'Label size', get: (g) => g.bracket?.font ?? 1, put: br('font'), min: 0.3, max: 5, unit: 'x', kinds: CAT },
  { say: 'distance (?:from|to|between) (?:the )?(?:brackets? (?:and|from|to) (?:the )?)?data|brackets?(?: distance)?', name: 'Distance from data', get: (g) => g.bracket?.offset ?? 1, put: br('offset'), min: 0, max: 10, unit: 'x', kinds: CAT, step: 0.5 },
  { say: '(?:labels?|stars?) above (?:the )?(?:line|bracket)s?|(?:space|gap|distance) between (?:the )?(?:stars?|labels?) and (?:the )?(?:lines?|brackets?)', name: 'Label above line', get: (g) => g.bracket?.labelGap ?? 2, put: br('labelGap'), min: -40, max: 60, unit: 'px', kinds: CAT, step: 2 },
  { say: 'shorten (?:the )?(?:bracket )?(?:ends|brackets?)(?: by)?', name: 'Brackets shortened', get: (g) => g.bracket?.inset ?? 0, put: br('inset'), min: 0, max: 60, unit: 'px', kinds: CAT, step: 3 },
  { say: 'symbols? above (?:the )?(?:columns?|bars?)|hash(?:es|tags?)?(?: symbols?| signs?)?', name: 'Symbols above columns', get: (g) => g.bracket?.markGap ?? 1, put: br('markGap'), min: 0, max: 10, unit: 'x', kinds: CAT, step: 0.5 },
  { say: '(?:points?|dots?|symbols?|markers?)(?: size)?|size of (?:the |all )*(?:points?|dots?|symbols?|markers?)', name: 'Point size', get: (g) => g.pointSize, put: (v) => ({ pointSize: v }), min: 0.5, max: 60, unit: 'px', kinds: [...CAT, 'xy', 'multivar'] },
  { say: '(?:axis |axes |all )?(?:lines?|axis|axes)(?: (?:thickness|width))|thickness(?: of (?:the )?(?:axis|axes|lines?))?|(?:thicker|thinner)(?= (?:axis|axes|lines?))|(?:axis|axes|lines?)(?= (?:thicker|thinner))', name: 'Line thickness', get: (g) => g.lineWidth, put: (v) => ({ lineWidth: v }), min: 0.1, max: 12, unit: 'px' },
  { say: '(?:bar|column|box|violin|centre line|center line) width|width of (?:the )?(?:bars?|columns?|box(?:es)?|violins?|centre lines?|center lines?)|(?:centre|center|mean) lines?|(?:wider|narrower)(?= (?:bars?|columns?|box(?:es)?|violins?))|(?:bars?|columns?|box(?:es)?|violins?)(?= (?:wider|narrower|thicker|thinner))', name: 'Column width', get: (g) => g.barWidth, put: (v) => ({ barWidth: v }), min: 0.02, max: 1, unit: 'x', kinds: [...CAT, 'contingency'] },
  { say: '(?:fill )?opacity(?: of (?:the )?(?:bars?|fill|box(?:es)?))?', name: 'Opacity', get: (g) => g.fillOpacity, put: (v) => ({ fillOpacity: v }), min: 0, max: 1, unit: 'x' },
  { say: '(?:font|text|letter|writing)(?: size)?|size of (?:the )?(?:text|font|letters)', name: 'Text size', get: (g) => g.fontSize, put: (v) => ({ fontSize: v }), min: 4, max: 64, unit: 'pt' },
  { say: '(?:graph |plot |x[ -]?axis )(?:width|length)|width of (?:the )?(?:graph|plot)|length of (?:the )?x[ -]?axis', name: 'Graph width', get: (g) => g.widthCm, put: (v) => ({ widthCm: v }), min: 2, max: 40, unit: 'cm' },
  { say: '(?:graph |plot |y[ -]?axis )(?:height|length)|height of (?:the )?(?:graph|plot)|length of (?:the )?y[ -]?axis', name: 'Graph height', get: (g) => g.heightCm, put: (v) => ({ heightCm: v }), min: 2, max: 40, unit: 'cm' },
  { say: '(?:right|second)(?: y)?[ -]?axis (?:max(?:imum)?|top|up to)|(?:max(?:imum)?|top) of (?:the )?(?:right|second)(?: y)?[ -]?axis', name: 'Right axis maximum', get: (g) => g.y2Max ?? null, put: (v) => ({ y2Max: v }), min: -1e12, max: 1e12, unit: 'n', kinds: ['xy'] },
  { say: '(?:right|second)(?: y)?[ -]?axis (?:min(?:imum)?|bottom|from)|(?:min(?:imum)?|bottom) of (?:the )?(?:right|second)(?: y)?[ -]?axis', name: 'Right axis minimum', get: (g) => g.y2Min ?? null, put: (v) => ({ y2Min: v }), min: -1e12, max: 1e12, unit: 'n', kinds: ['xy'] },
  { say: '(?:left )?y(?:[ -]?axis)? (?:max(?:imum)?|top|up to|ends? at|limit)|(?:max(?:imum)?|top|end) of (?:the )?(?:left )?y[ -]?axis|(?<!x[ -]?)axis max(?:imum)?', name: 'Y axis maximum', get: (g) => g.yMax, put: (v) => ({ yMax: v }), min: -1e12, max: 1e12, unit: 'n' },
  { say: '(?:left )?y(?:[ -]?axis)? (?:min(?:imum)?|bottom|starts? (?:at|from))|(?:min(?:imum)?|bottom|start) of (?:the )?(?:left )?y[ -]?axis|(?<!x[ -]?)axis min(?:imum)?', name: 'Y axis minimum', get: (g) => g.yMin, put: (v) => ({ yMin: v }), min: -1e12, max: 1e12, unit: 'n' },
  { say: 'x(?:[ -]?axis)? (?:max(?:imum)?|up to|ends? at|limit)|(?:max(?:imum)?|end) of (?:the )?x[ -]?axis', name: 'X axis maximum', get: (g) => g.xMax, put: (v) => ({ xMax: v }), min: -1e12, max: 1e12, unit: 'n', kinds: ['xy', 'survival', 'multivar', 'column'] },
  { say: 'x(?:[ -]?axis)? (?:min(?:imum)?|starts? (?:at|from))|(?:min(?:imum)?|start) of (?:the )?x[ -]?axis', name: 'X axis minimum', get: (g) => g.xMin, put: (v) => ({ xMin: v }), min: -1e12, max: 1e12, unit: 'n', kinds: ['xy', 'survival', 'multivar', 'column'] },
  { say: 'x(?:[ -]?axis)? ticks?(?: (?:every|spacing|distance))?|ticks? (?:on|of) (?:the )?x[ -]?axis(?: every)?', name: 'X ticks every', get: (g) => g.xTick, put: (v) => ({ xTick: v }), min: 1e-9, max: 1e12, unit: 'n', kinds: ['xy', 'survival', 'multivar', 'column'] },
  { say: '(?:y(?:[ -]?axis)? )?ticks? (?:every|spacing|distance|each)|ticks? (?:on|of) (?:the )?y[ -]?axis(?: every)?', name: 'Y ticks every', get: (g) => g.yTick, put: (v) => ({ yTick: v }), min: 1e-9, max: 1e12, unit: 'n' },
  { say: 'decimals?(?: places)?', name: 'Decimals', get: (g) => g.yDecimals, put: (v) => ({ yDecimals: Math.round(v) }), min: 0, max: 6, unit: 'n' },
  { say: 'bin (?:width|size)|bins? of|width of (?:the )?bins', name: 'Bin width', get: (g) => g.histBin ?? null, put: (v) => ({ histBin: v }), min: 1e-9, max: 1e12, unit: 'n', kinds: ['column'] },
  { say: '(?:first|1st) bin(?: (?:starts?|begins?))?(?: at)?|bins? starts?(?: at)?', name: 'First bin starts at', get: (g) => g.histStart ?? null, put: (v) => ({ histStart: v }), min: -1e12, max: 1e12, unit: 'n', kinds: ['column'] },
  { say: 'fold change(?: (?:cut ?off|threshold|limit|above|over))?', name: 'Fold change at least', get: (g) => g.volcanoFC ?? 1, put: (v) => ({ volcanoFC: v }), min: 0, max: 100, unit: 'n', kinds: ['multivar'] },
  { say: 'p(?: value)? (?:cut ?off|threshold|limit|below|under)', name: 'P below', get: (g) => g.volcanoP ?? 0.05, put: (v) => ({ volcanoP: v }), min: 0, max: 1, unit: 'n', kinds: ['multivar'] }
];
const UP = /\b(?:bigger|larger|longer|thicker|wider|broader|taller|higher|more|increase|raise|enlarge|further|up|greater|bolder)\b/, DOWN = /\b(?:smaller|shorter|thinner|narrower|lower|less|decrease|reduce|closer|down|finer|tinier)\b/;
/** A number setting that is named together with a number or a direction. */
export function askNumber(text: string, sheet: Sheet, own?: { columnWidth?: (px: number) => number }): ItemIntent[] {
  const t = plainer(text).replace(/(\d),(\d)/g, '$1.$2').replace(new RegExp(`\\b(${COUNT.join('|')})(?= (?:decimals?|cm|mm|centimet|millimet|percent|pt|px|pixels?|points? (?:wide|high|thick))|$)`, 'g'), (m) => String(COUNT.indexOf(m))), g = sheet.graph, kind = sheet.data.kind;
  for (const s of NUMBERS) {
    if (s.kinds && !s.kinds.includes(kind)) continue; const m = new RegExp(`\\b(?:${s.say})(?!\\w)`).exec(t); if (!m) continue;
    const after = t.slice(m.index + m[0].length), v = /^(?:[a-z ]{0,24}?\b(?:to|at|of|is|by|every|be|=)?)? ?(-?\d+(?:\.\d+)?) ?(mm|millimet(?:er|re)s?|cm|centimet(?:er|re)s?|pt|points?|px|pixels?|%|percent)?(?![\d.:]| (?:to|and|until) -?\d)/.exec(after) ?? /(?:^| )(-?\d+(?:\.\d+)?) ?(mm|millimet(?:er|re)s?|cm|centimet(?:er|re)s?|pt|px|pixels?|%|percent)? $/.exec(t.slice(0, m.index).replace(/ ?$/, ' '));
    let to: number | null = null, how = '';
    if (v) {
      const x = Number(v[1]), u = v[2]?.[0] === 'm' ? 'mm' : v[2]?.[0] === 'c' ? 'cm' : v[2] === '%' || v[2] === 'percent' ? '%' : v[2]?.startsWith('px') || v[2]?.startsWith('pix') ? 'px' : v[2] ? 'pt' : ''; how = `${v[1]}${u ? (u === '%' ? '%' : ` ${u}`) : s.unit === 'pt' ? ' pt' : s.unit === 'cm' ? ' cm' : ''}`;
      const px = u === 'mm' ? x * 96 / 25.4 : u === 'cm' ? x * 96 / 2.54 : u === 'pt' ? x / 0.75 : x;
      if (s.unit === 'px') to = px; else if (s.unit === 'pt') to = u === 'px' ? x : u === 'mm' || u === 'cm' ? px : x / 0.75; else if (s.unit === 'cm') to = u === 'mm' ? x / 10 : u === 'px' ? x * 2.54 / 96 : x; else if (s.unit === 'n') to = x;
      else to = u === '%' ? x / 100 : u && s.name === 'Column width' && own?.columnWidth ? own.columnWidth(px) : x > 8 ? x / 100 : s.max <= 1 && x > 1 ? x / 100 : x;
    } else {
      const now = s.get(g, sheet); if (now === null) continue; const near = t, f = /\b(?:a (?:bit|little)|slightly)\b/.test(near) ? 1.12 : /\b(?:much|a lot|way)\b/.test(near) ? 1.6 : 1.25;
      const by = /\bdouble|twice\b/.test(near) ? 2 : /\b(?:half|halve)\b/.test(near) ? 0.5 : UP.test(near) ? f : DOWN.test(near) ? 1 / f : /\bshorten\b/.test(near) ? f : 0; if (!by) continue;
      to = now === 0 || s.step ? now + (by > 1 ? 1 : -1) * (s.step ?? 1) * (f > 1.4 ? 2 : f < 1.2 ? 0.5 : 1) : now * by; how = by > 1 ? 'more' : 'less'; if (s.name === 'Point size') how = by > 1 ? 'bigger' : 'smaller';
    }
    if (to === null || !Number.isFinite(to)) continue; to = Math.max(s.min, Math.min(s.max, +to.toFixed(4)));
    return [{ kind: 'graph', label: `${s.name}: ${how}`, patch: s.put(to, g, sheet) }];
  }
  return [];
}
