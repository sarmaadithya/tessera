// Everything in the Format panel that is a choice or a switch and has no rule in intent.ts yet, and wishes about the table, the analyses,
// the experiments and the figures. tests/voice-items.test.ts checks that no control of the Format panel is left without words.
import { namedPostHoc, postHocsFor, withPostHoc } from './posthoc';
import type { ControlAction } from './control';
import type { GraphMark, GraphSpec, Sheet } from '../types';
import { COLOURS, COUNT, ORDER, plainer, type ItemIntent } from './items';
import { seriesNames } from './extract';
import { allSlots, MAIN, patchSlot } from './slots';
import { DEFAULT_STAR_SCALE, getStarScale, setStarScale, starKey } from './starScale';

const OFF = '(?:hide|remove|no|without|turn off|switch off|untick|disable|don\'?t (?:show|use)|do not (?:show|use)|delete|take away|stop) (?:the |any |all )*', ON = '(?:show|add|draw|turn on|switch on|tick|enable|use|with|put|display|give me)? ?(?:the |a |an |some )*';
interface Choice { re: RegExp; label: string; patch: (g: GraphSpec, m: RegExpExecArray, s: Sheet) => Partial<GraphSpec> | null; kinds?: string[] }
const CAT = ['column', 'grouped', 'nested'], sw = (say: string, on: [string, Partial<GraphSpec>], off: [string, Partial<GraphSpec>], kinds?: string[]): Choice[] => [{ re: new RegExp(`(?:^|\\b)${OFF}(?:${say})\\b|\\b(?:${say}) off\\b`), label: off[0], patch: () => off[1], kinds }, { re: new RegExp(`^${ON}(?:${say})(?: on)?$|\\b(?:show|add|draw|turn on|switch on|tick|enable|use|put|display) (?:the |a |an |some )*(?:${say})\\b`), label: on[0], patch: () => on[1], kinds }];
const num = (x: string) => (COUNT.indexOf(x) > 0 ? COUNT.indexOf(x) : ORDER.indexOf(x) >= 0 ? ORDER.indexOf(x) + 1 : Number(x));
const isVar = (g: GraphSpec, m: string, s: Sheet) => { const n = seriesNames(s.data), k = [...n.keys()].filter((i) => m.toLowerCase().includes(n[i].toLowerCase())).sort((a, b) => n[b].length - n[a].length)[0]; void g; return k ?? -1; };

const CHOICES: Choice[] = [
  // before-after graphs
  { re: /\b(?:group )?(?:means?|averages?) (?:on|over|on top of) (?:the )?points?\b/, label: 'Group mean on the points', patch: () => ({ type: 'paired', pairedMean: 'on' }), kinds: ['column'] },
  { re: /\b(?:group )?(?:means?|averages?) (?:beside|next to|besides) (?:the )?points?\b/, label: 'Group mean beside the points', patch: () => ({ type: 'paired', pairedMean: 'beside' }), kinds: ['column'] },
  { re: /\b(?:hide|remove|no|without) (?:the )?group (?:means?|averages?)\b/, label: 'No group means', patch: () => ({ pairedMean: 'none' }), kinds: ['column'] },
  { re: /\bseparate (?:the )?(?:equal|overlapping|same) (?:points|dots|values)\b|\b(?:points|dots) (?:that )?(?:overlap|overlapping) (?:apart|separate)\b/, label: 'Equal points side by side', patch: () => ({ pairedNudge: true }), kinds: ['column'] },
  // histogram, heat map
  { re: /\bcumulative\b/, label: 'Histogram: cumulative percent', patch: (g) => (g.type === 'histogram' ? { histMode: 'cumulative' } : null), kinds: ['column'] },
  { re: /\bpercent(?:ages?)?\b|\bpercentage\b/, label: 'Histogram: percent', patch: (g) => (g.type === 'histogram' ? { histMode: 'percent' } : null), kinds: ['column'] },
  { re: /\bcounts?\b/, label: 'Histogram: counts', patch: (g) => (g.type === 'histogram' ? { histMode: 'count' } : null), kinds: ['column'] },
  { re: /\bautomatic bins?\b|\bbins? automatic(?:ally)?\b/, label: 'Automatic bins', patch: () => ({ histBin: null, histStart: null }), kinds: ['column'] },
  { re: /\b(viridis|magma|blues|red[ -]?(?:to[ -]?)?blue|blue[ -]?(?:to[ -]?)?red|diverging)\b/, label: 'Colour scale', patch: (g, m) => (g.type === 'heatmap' ? { heatPalette: /viridis|magma|blues/.test(m[1]) ? (m[1] as 'viridis') : 'rdbu' } : null), kinds: ['grouped'] },
  ...sw('(?:values?|numbers?) in (?:the )?cells', ['Values in the cells', { valueLabels: 'mean' }], ['No values in the cells', { valueLabels: 'none' }], ['grouped']),
  // XY
  { re: /\b(?:confidence|95 ?(?:%|percent)) band\b/, label: '95% confidence band', patch: () => ({ fitBand: 'ci', showFit: true }), kinds: ['xy'] },
  ...sw('other (?:equation|model|curve)|second (?:equation|model)', ['The other equation too', { showModel2: true }], ['Only the chosen equation', { showModel2: false }], ['xy']),
  { re: new RegExp(`${OFF}(?:connecting lines?|lines? between (?:the )?(?:points?|means?))\\b|\\b(?:don'?t|do not) connect\\b`), label: 'Points not connected', patch: () => ({ connect: false }), kinds: ['xy'] },
  { re: /\bconnect (?:the )?(?:means?|averages?)\b/, label: 'Means connected', patch: () => ({ connect: true }), kinds: ['xy'] },
  { re: /\b(?:on|to|use|against) (?:the |a )?(?:right|second)(?: y)?[ -]?axis\b/, label: 'On the right axis', patch: (g, _m, s) => { const k = isVar(g, lastText, s); return k < 0 ? null : { rightSeries: [...new Set([...(g.rightSeries ?? []), seriesNames(s.data)[k]])] }; }, kinds: ['xy'] },
  { re: /\b(?:on|to|back to|use|against) (?:the )?left(?: y)?[ -]?axis\b|\b(?:remove|no|hide) (?:the )?(?:right|second)(?: y)?[ -]?axis\b/, label: 'On the left axis', patch: (g, _m, s) => { const k = isVar(g, lastText, s); return { rightSeries: k < 0 ? [] : (g.rightSeries ?? []).filter((x) => x !== seriesNames(s.data)[k]) }; }, kinds: ['xy'] },
  // many measures
  { re: /\b(?:plain |simple )?scatter ?(?:plot|graph)?\b/, label: 'Scatter plot', patch: () => ({ mvPlot: 'scatter' }), kinds: ['multivar'] },
  { re: /\bscores\b/, label: 'PCA scores', patch: () => ({ pcaPlot: 'scores' }), kinds: ['multivar'] },
  { re: /\b(?:x(?:[ -]?axis)?(?: variable)?|horizontal axis)\b/, label: 'X variable', patch: (g, _m, s) => { const k = isVar(g, lastText, s); return k < 0 ? null : { mvX: k, xTitle: seriesNames(s.data)[k] }; }, kinds: ['multivar'] },
  { re: /\b(?:y(?:[ -]?axis)?(?: variable)?|vertical axis)\b/, label: 'Y variable', patch: (g, _m, s) => { const k = isVar(g, lastText, s); return k < 0 ? null : { mvY: k, yTitle: seriesNames(s.data)[k] }; }, kinds: ['multivar'] },
  { re: /\b(?:bubbles?|bubble size|size of (?:the )?bubbles?)\b/, label: 'Bubble size', patch: (g, _m, s) => { const k = isVar(g, lastText, s); return k < 0 ? null : { mvPlot: 'bubble', mvSize: k }; }, kinds: ['multivar'] },
  // fill, border, points of all groups
  { re: /\bpoints? (?:in )?(?:the )?(?:auto(?:matic)?|normal|default) colou?rs?\b|\bauto(?:matic)? (?:points?|point colou?rs?)\b/, label: 'Points: automatic colour', patch: () => ({ pointColor: 'darker' }) },
  // significance
  { re: /\b(?:both|stars?|symbols?|asterisks?) (?:and|with|plus) (?:the )?(?:exact )?p[ -]?values?\b/, label: 'Symbols and P values', patch: () => ({ sigStyle: 'both', showSig: true }), kinds: CAT },
  { re: /\b(?:reset|normal|standard|default) (?:the )?brackets?(?: style)?\b/, label: 'Brackets as before', patch: () => ({ bracket: undefined }), kinds: CAT },
  { re: /\bput (?:the )?(?:moved )?(?:brackets?|symbols?|stars?|hash(?:es)?) back\b/, label: 'Moved brackets put back', patch: () => ({ sigShift: undefined, sigSide: undefined, sigHide: undefined }), kinds: CAT },
  { re: /\b(?:nothing|no (?:numbers|values|n|mean|median)) (?:above|on) (?:the )?(?:columns?|bars?)\b/, label: 'Nothing above the columns', patch: () => ({ valueLabels: 'none' }), kinds: CAT },
  { re: /\bmedians? (?:above|on top of|over) (?:the )?(?:columns?|bars?|box(?:es)?)\b/, label: 'Median above each column', patch: () => ({ valueLabels: 'median' }), kinds: CAT },
  { re: /\bmeans? (?:above|on top of|over) (?:the )?(?:columns?|bars?|box(?:es)?)\b/, label: 'Mean above each column', patch: () => ({ valueLabels: 'mean' }), kinds: CAT },
  { re: /\b(?:my own|own|custom) labels?\b|\blabel (?:the )?points with my labels\b/, label: 'Points with your own labels', patch: () => ({ pointLabels: 'custom' }), kinds: ['column'] },
  { re: /\b(?:reset|remove|delete|normal|default) (?:the |my |all )*(?:own |custom |group )?colou?rs?\b|\bback to the (?:colou?rs of the )?palette\b/, label: 'Palette colours (remove custom colours)', patch: () => ({ colorOverrides: {}, barOverrides: undefined }) },
  { re: /\btitles? (?:not bold|normal|plain|regular)\b|\b(?:not bold|normal|plain|regular) (?:axis )?titles?\b/, label: 'Titles not bold', patch: () => ({ boldTitles: false }) },
  { re: /\b(?:every|each|all|single|individual) (?:the )?(?:replicates?|values?|points?)\b/, label: 'Plot every replicate', patch: () => ({ xyPoints: 'all' }), kinds: ['xy'] },
  { re: /\bfractions?\b/, label: 'Survival as a fraction', patch: () => ({ survPercent: false }), kinds: ['survival'] }, { re: /\bper ?cent(?:ages?)?\b/, label: 'Survival in percent', patch: () => ({ survPercent: true }), kinds: ['survival'] },
  // axes
  { re: new RegExp(`\\b(?:axis|axes)\\b.*?\\b(${Object.keys(COLOURS).sort((a, b) => b.length - a.length).join('|')})\\b|\\b(${Object.keys(COLOURS).sort((a, b) => b.length - a.length).join('|')}) (?:axis|axes)\\b`), label: 'Axis colour', patch: (_g, m) => ({ axisColor: COLOURS[m[1] ?? m[2]] === '#1a1a1a' ? '#111111' : COLOURS[m[1] ?? m[2]] }) },
  { re: /\b(?:vertical (?:and|&) horizontal|horizontal (?:and|&) vertical|both|x and y|full) grid(?: ?lines?)?\b|\bgrid(?: ?lines?)? (?:both ways|in both directions|for both axes|on both axes)\b/, label: 'Grid lines both ways', patch: () => ({ grid: 'xy' }) },
  ...sw('minor ticks?|small ticks?', ['Minor ticks', { yMinor: true }], ['No minor ticks', { yMinor: false }]),
  { re: /\bautomatic decimals?\b|\bdecimals? auto(?:matic)?\b/, label: 'Decimals: automatic', patch: () => ({ yDecimals: null }) },
  { re: /\b(?:automatic|auto|reset) x[ -]?axis\b|\bx[ -]?axis (?:automatic|auto)\b/, label: 'X axis automatic', patch: () => ({ xMin: null, xMax: null, xTick: null }) },
  { re: /\b(?:remove|no|without) (?:the )?gaps?(?: between (?:the )?(?:columns?|bars?|groups?))?\b/, label: 'No extra gaps', patch: () => ({ gapsAfter: [] }), kinds: ['column', 'nested'] },
  { re: /\bgap after (?:the )?(?:columns?|bars?|groups?)? ?(?:number )?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth|sixth)(?: (?:column|bar|group|one))?(?:,? (?:and )?(\d+))?/, label: 'Gap between columns', patch: (_g, m) => ({ gapsAfter: [m[1], m[2]].filter(Boolean).map((x) => num(x) - 1) }), kinds: ['column', 'nested'] },
  { re: /\bgap (?:after|behind)\b/, label: 'Gap between columns', patch: (g, _m, s) => { const k = isVar(g, lastText, s); return k < 0 ? null : { gapsAfter: [...new Set([...(g.gapsAfter ?? []), k])] }; }, kinds: ['column', 'nested'] },
  ...sw('labels? row|row (?:of labels? )?under (?:the )?(?:x[ -]?)?axis|label row under (?:the )?axis', ['A row of labels under the axis', {}], ['No label rows', { xRows: undefined }], CAT),
  // legend
  { re: /\blegend (?:entries )?(?:back in|in) (?:a )?list\b/, label: 'Legend as a list', patch: () => ({ legendItems: undefined }) },
  { re: /\b(?:remove|no|without|hide) (?:the )?(?:legend )?(?:box|frame|border) (?:around|behind|of|from) (?:the )?legend\b|\bno legend box\b/, label: 'No box around the legend', patch: () => ({ legendBox: false }) },
  // curves of survival, counts
  { re: /\b(?:no|hide|remove|without) (?:the )?(?:number|numbers|subjects)? ?at risk\b/, label: 'No number at risk', patch: () => ({ showAtRisk: false }), kinds: ['survival'] },
  { re: /\b(?:labels? off|no labels?|hide (?:the )?labels?|without labels?)\b/, label: 'No labels on the slices', patch: () => ({ pieLabels: 'none' }), kinds: ['parts'] }
];
let lastText = '';

const SYM: [RegExp, string][] = [[/hash(?:es|tags?)?(?: signs?| symbols?)?|number signs?|pound signs?|#/, '#'], [/double daggers?|‡/, '‡'], [/daggers?|crosses|†/, '†'], [/section signs?|§/, '§'], [/dollar(?: signs?)?|\$/, '$'], [/ampersands?|&/, '&'], [/stars?|asterisks?|\*/, '*'], [/plus signs?/, '+']];
const TEXTS: { re: RegExp; label: string; put: (v: string) => Partial<GraphSpec>; kinds?: string[] }[] = [
  { re: /^(?:please )?(?:(?:set|change|make|add) )?(?:the |a )?(?:graph |main )?title(?: of the graph)?(?: to| is| as|:)? (.+)$/i, label: 'Graph title', put: (v) => ({ title: v }) },
  { re: /^(?:please )?(?:(?:set|change|make|call|name|label|rename) )?(?:the )?y(?:[ -]?axis)?(?: (?:title|label|name))?(?: to| is| as|:) (?!from|\d|log|linear|-)(.+)$/i, label: 'Y axis title', put: (v) => ({ yTitle: v }) },
  { re: /^(?:please )?(?:(?:set|change|make|call|name|label|rename) )?(?:the )?x(?:[ -]?axis)?(?: (?:title|label|name))?(?: to| is| as|:) (?!from|\d|log|linear|-)(.+)$/i, label: 'X axis title', put: (v) => ({ xTitle: v }) },
  { re: /^(?:please )?(?:call|name|label) (?:the )?y[ -]?axis (.+)$/i, label: 'Y axis title', put: (v) => ({ yTitle: v }) }, { re: /^(?:please )?(?:call|name|label) (?:the )?x[ -]?axis (.+)$/i, label: 'X axis title', put: (v) => ({ xTitle: v }) },
  { re: /^(?:please )?(?:(?:set|change|make|call|name|label) )?(?:the )?(?:right|second)(?: y)?[ -]?axis(?:(?: title| label)(?: to| is| as|:)?|(?: to| is| as|:)) (.+)$/i, label: 'Right axis title', put: (v) => ({ y2Title: v }), kinds: ['xy'] },
  { re: /^(?:please )?(?:(?:set|add|use|put) )?(?:the |a )?prefix(?: to| is|:)? (.+)$/i, label: 'Prefix', put: (v) => ({ yPrefix: SIGN[v.toLowerCase()] ?? v }) }, { re: /^(?:please )?(?:(?:set|add|use|put) )?(?:the |a )?suffix(?: to| is|:)? (.+)$/i, label: 'Suffix', put: (v) => ({ ySuffix: SIGN[v.toLowerCase()] ?? v }) }
];
const SIGN: Record<string, string> = { percent: '%', 'percent sign': '%', dollar: '$', 'dollar sign': '$', euro: '€', 'euro sign': '€', degrees: '°', seconds: ' s', minutes: ' min', milligrams: ' mg' };

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
/** Settings that are chosen, titles, symbols of an analysis, and what a symbol means. */
export function askSettings(text: string, sheet: Sheet): ItemIntent[] {
  const t = plainer(text), g = sheet.graph, kind = sheet.data.kind; lastText = t;
  const raw = text.replace(/^(?:can|could|would|will) you (?:please )?/i, '').replace(/[?!.]+$/, '').trim();
  for (const x of TEXTS) { if (x.kinds && !x.kinds.includes(kind)) continue; const m = x.re.exec(raw); if (m && !/^(?:bold|bigger|smaller|larger|off|not bold|normal|plain|italic|size|font)\b/i.test(m[1])) return [{ kind: 'graph', label: `${x.label} “${cap(m[1].trim())}”`, patch: x.put(x.label === 'Prefix' || x.label === 'Suffix' ? m[1].trim() : cap(m[1].trim())) }]; }
  // text anywhere on the graph
  const note = /^(?:please )?(?:add|write|put|place) (?:the |a |some )?(?:text|note|label|words?)(?: (?:saying|that says|with|reading|called))?:? (.+?)(?: (?:on|to|in) the graph)?$/i.exec(raw) ?? /^(?:please )?write (.+?)(?: on the graph)?$/i.exec(raw);
  if (note && !/^(?:to|on) the graph|^row\b|methods/i.test(note[1])) return [{ kind: 'graph', label: `Text “${cap(note[1])}” on the graph`, patch: { notes: [...(g.notes ?? []), { id: `v${Date.now().toString(36)}`, text: cap(note[1]), x: 0.5, y: 0.08 }] } }];
  if (/\b(?:remove|delete|clear) (?:all )?(?:the )?(?:texts?|notes?) (?:on|from) the graph\b/.test(t) && g.notes?.length) return [{ kind: 'graph', label: 'Text removed from the graph', patch: { notes: [] } }];
  // "use a hash for the one sample test", "dollar sign for the second analysis"
  const sym = SYM.find(([re]) => re.test(t)), slots = allSlots(sheet).filter((l) => l.analysis);
  if (sym && slots.length && /\b(?:use|with|as|mark|instead|symbol|for|change|make|show)\b/.test(t) && !/\b(?:above|higher|lower|size|bigger|smaller|line|exact|p values?)\b/.test(t)) {
    const nth = new RegExp(`\\b(${ORDER.join('|')}|last)\\b`).exec(t), one = /\bone[ -]sample|against zero|versus zero|wilcoxon\b/.test(t), k = nth ? (nth[1] === 'last' ? slots.length - 1 : ORDER.indexOf(nth[1])) : one ? slots.findIndex((l) => /^one_sample/.test(l.analysis!.test)) : sym[1] !== '*' || slots.length === 1 ? slots.findIndex((l) => l.id === MAIN) : -1, l = slots[k];
    if (l && (sym[1] !== '*' || nth || one || l.mark.symbol !== '*')) { const mark: GraphMark = { show: true, symbol: sym[1] }; return [{ kind: 'sheet', label: `${l.result?.test_label ?? 'The analysis'} marked with ${sym[1]}`, change: (s) => (l.id === MAIN ? { mark, graph: { ...s.graph, showSig: true } } : patchSlot(s, l.id, { mark })) }]; }
  }
  if (/\bunadjusted p\b|\bp values? (?:not |un)adjusted\b/.test(t)) return [{ kind: 'sheet', label: 'Symbols from the unadjusted P', change: () => { setStarScale({ ...getStarScale(), basis: 'unadjusted' }); return {}; } }];
  if (/\badjusted p\b|\badjusted p values?\b/.test(t)) return [{ kind: 'sheet', label: 'Symbols from the adjusted P', change: () => { setStarScale({ ...getStarScale(), basis: 'adjusted' }); return {}; } }];
  if (/\bstandard (?:star |symbol )?(?:scale|cut ?offs?|stars)\b/.test(t)) return [{ kind: 'sheet', label: 'Standard cut-offs for the symbols', change: () => { setStarScale(DEFAULT_STAR_SCALE); return {}; } }];
  if (/\b(?:add|show|put) (?:the )?(?:key|explanation|meaning) (?:of|for|to) (?:the )?(?:stars?|symbols?|graph)\b|\bstar key\b|\bwhat the (?:stars|symbols) mean\b/.test(t)) return [{ kind: 'graph', label: 'What the symbols mean, on the graph', patch: { notes: [...(g.notes ?? []).filter((n) => n.id !== 'starkey'), { id: 'starkey', text: starKey([...new Set(slots.filter((l) => l.mark.show).map((l) => l.mark.symbol))].map((symbol) => ({ symbol }))), x: 0.5, y: 0.97, size: 0.8 }] } }];
  if (/\blabels? row\b|\brow of labels\b|\brow under the (?:x[ -]?)?axis\b/.test(t) && !/\b(?:no|remove|hide|without|delete)\b/.test(t) && CAT.includes(kind)) return [{ kind: 'graph', label: 'A row of labels under the axis', patch: { xRows: [...(g.xRows ?? []), { label: 'Drug', values: {} }] } }];
  for (const c of CHOICES) { if (c.kinds && !c.kinds.includes(kind)) continue; const m = c.re.exec(t); if (!m) continue; const p = c.patch(g, m, sheet); if (p) return [{ kind: 'graph', label: c.label, patch: p }]; }
  return [];
}

/** The table, the experiments, the figures and the settings of the analysis: "set row 3 of control to 5.2", "leave out row 4 of KO", "duplicate this experiment", "one-tailed". */
export function askActions(text: string, sheet: Sheet, experiments: string[] = []): ItemIntent[] {
  const t = plainer(text).replace(/(\d),(\d)/g, '$1.$2'), raw = text.replace(/[?!.]+$/, '').trim(), names = seriesNames(sheet.data), d = sheet.data, act = (label: string, action: ControlAction): ItemIntent[] => [{ kind: 'action', label, action }];
  const col = [...names].sort((a, b) => b.length - a.length).find((n) => t.includes(n.toLowerCase())), rowAt = new RegExp(`\\b(?:rows?|animals?|mouse|subjects?|values?|points?)(?: number)? (\\d+|${COUNT.slice(1).join('|')})\\b|\\b(\\d+(?:st|nd|rd|th)|${ORDER.join('|')}) (?:row|value|animal|mouse|subject|point)\\b`).exec(t), row = rowAt ? num((rowAt[1] ?? rowAt[2]).replace(/(?<=\d)(?:st|nd|rd|th)$/, '')) : null;
  const value = /\b(?:to|as|is|=) (-?\d+(?:\.\d+)?)$/.exec(t);
  if (row && value && /\b(?:set|change|make|put|correct|replace|type|enter)\b/.test(t) && !/\b(?:axis|size|colou?r|width)\b/.test(t)) { const c = col ?? (names.length === 1 ? names[0] : null); return c ? act(`${c}, row ${row}: ${value[1]}`, { type: 'set_value', column: c, row, value: Number(value[1]) }) : [{ kind: 'sorry', label: `Row ${row} of which column?` }]; }
  const add = /\badd (?:the )?(?:value )?(-?\d+(?:\.\d+)?) (?:to|in|into)\b/.exec(t); if (add && col && d.kind === 'column') { const v = d.values[names.indexOf(col)] ?? []; let last = v.length; while (last > 0 && (v[last - 1] === null || v[last - 1] === undefined)) last--; return act(`${col}, row ${last + 1}: ${add[1]}`, { type: 'set_value', column: col, row: last + 1, value: Number(add[1]) }); }
  if (row && /\b(?:exclude|leave out|take out|ignore|drop|strike out|skip)\b/.test(t)) return act(`Row ${row}${col ? ` of ${col}` : ''} left out`, { type: 'exclude', rows: row, column: col ?? null, on: true });
  if (row && /\b(?:include|bring back|put back|use again|un ?exclude)\b/.test(t)) return act(`Row ${row}${col ? ` of ${col}` : ''} back in`, { type: 'exclude', rows: row, column: col ?? null, on: false });
  if (row && /\b(?:delete|clear|empty|erase|remove)\b.*\b(?:value|row)\b/.test(t) && col) return act(`${col}, row ${row}: empty`, { type: 'set_value', column: col, row, value: null });
  const out = /\b(?:exclude|leave out|remove|take out) (?:the |all )*outliers?\b/.test(t); if (out && d.kind === 'column') return act('Outliers left out (ROUT, Q = 1%)', { type: 'outliers', method: 'rout', level: 1, exclude: true });
  // experiments
  const nm = /\b(?:rename|call|name) (?:this|the|my) (?:experiment|table|sheet)(?: to| as|:)? (.+)$/i.exec(raw); if (nm) return act(`This experiment is now “${cap(nm[1])}”`, { type: 'rename', name: cap(nm[1]) });
  const dup = /\b(?:duplicate|copy|clone|make a copy of) (?:this|the) (?:experiment|table|sheet)(?: (?:as|called|named) (.+))?$/i.exec(raw); if (dup) return act('Experiment duplicated', { type: 'duplicate', name: dup[1] ? cap(dup[1]) : null });
  if (/\bdelete (?:this|the) (?:experiment|table|sheet)\b/.test(t)) return act('Delete this experiment', { type: 'delete' });
  const nt = /^(?:please )?(?:add (?:a )?|make (?:a )?|write (?:a )?|take (?:a )?)?note(?: to (?:this|the) experiment)?(?: that|:| saying)? (.+)$/i.exec(raw); if (nt && !/^for\b|on the graph$/i.test(nt[1])) return act(`Note: ${cap(nt[1])}`, { type: 'notes', text: cap(nt[1]), add: true });
  if (/\b(?:add|make|create) (?:a |an )?(?:second|third|another|new|extra) graph\b/.test(t)) return act('Another graph of this table', { type: 'add_graph', look: null });
  const gr = /\b(?:show|go to|open|switch to) graph (\d+|one|two|three|four|five)\b/.exec(t); if (gr) return act(`Graph ${num(gr[1])}`, { type: 'show_graph', graph: num(gr[1]) });
  const dg = /\b(?:delete|remove) graph (\d+|one|two|three|four|five)\b/.exec(t); if (dg) return act(`Graph ${num(dg[1])} removed`, { type: 'remove_graph', graph: num(dg[1]) });
  // figures
  if (/\b(?:all|every)(?: (?:the|my))? (?:experiments?|graphs?)\b.*\bfigure\b|\bfigure (?:with|of|from) (?:all|every)\b/.test(t) && experiments.length) return act('All graphs in a new figure', { type: 'figure', experiments, columns: Math.ceil(Math.sqrt(experiments.length)) });
  const some = experiments.filter((e) => t.includes(e.toLowerCase())); if (some.length > 1 && /\bfigure\b/.test(t)) return act(`${some.join(' and ')} in a new figure`, { type: 'figure', experiments: some, columns: Math.min(some.length, 2) });
  // the analysis that is there
  const slots = allSlots(sheet).filter((l) => l.analysis), main = slots[0]?.analysis;
  const rm = new RegExp(`\\b(?:remove|delete) (?:the )?(?:(${ORDER.join('|')}|last) )?(?:analysis|test|statistics|results?)\\b`).exec(t); if (rm && slots.length) { const k = rm[1] ? (rm[1] === 'last' ? slots.length : ORDER.indexOf(rm[1]) + 1) : 1; return act('Analysis removed', { type: 'remove_analysis', which: k }); }
  if (main) {
    const set = (label: string, p: Record<string, unknown>): ItemIntent[] => [{ kind: 'sheet', label, change: (s) => (s.analysis ? { analysis: { ...s.analysis, ...p } } : {}) }];
    const ph = /\b(?:anova|t.test|kruskal|friedman|compare|whiskers?)\b/.test(t) || !/\b(?:use|with|change|switch|instead|make|set|correct\w*|post hoc|try|want|take)\b/.test(t) ? null : namedPostHoc(t.split(/\b(?:to|into)\b/).pop()!) ?? namedPostHoc(t), phs = postHocsFor(main), to = ph && (phs.find((p) => p.v === ph) ?? phs.find((p) => p.v === `paired_${ph}`));
    if (to) return [{ kind: 'sheet', label: `Post hoc test: ${to.label}`, change: (s) => (s.analysis ? { analysis: withPostHoc(s.analysis, to.v) } : {}) }];
    const versus = /\b(?:compare|test|check)?.*\b(?:against|versus|vs|with|to) (?:the )?/.test(t) && col && /\b(?:compare .*(?:against|with|to|vs|versus)|only against|each (?:group )?(?:against|with|to|vs|versus)|every (?:group )?(?:against|with|to|vs|versus)|others? (?:against|with|to|vs|versus)|everything (?:against|with|to|vs|versus)|all (?:groups? )?(?:against|with|to|vs|versus))\b/.test(t);
    if (versus && ['anova1', 'kruskal', 'rm_anova', 'friedman', 'welch_anova'].includes(main.test)) return set(`Each group against ${col}`, { family: 'control', pairs: undefined, posthoc: main.test === 'kruskal' ? 'dunn' : main.test === 'anova1' ? 'dunnett' : 'holm_sidak', control: names.indexOf(col!) });
    if (/\b(?:every|all) pairs?\b|\ball (?:pairwise )?comparisons\b/.test(t)) return set('Every pair of groups', { family: 'all', pairs: undefined, control: undefined, posthoc: main.test === 'kruskal' ? 'dunn' : main.posthoc === 'dunnett' || !main.posthoc ? 'tukey' : main.posthoc });
    const mu = /\b(?:against|versus|vs|compared? (?:to|with)|hypothetical (?:value|mean)(?: (?:to|of|is))?) (-?\d+(?:\.\d+)?)$/.exec(t); const os = slots.find((l) => /^one_sample/.test(l.analysis!.test)); if (mu && os && /\b(?:hypothetical|instead|change)\b/.test(t)) return [{ kind: 'sheet', label: `Tested against ${mu[1]}`, change: (s) => (os.id === MAIN ? { analysis: { ...s.analysis!, mu: Number(mu[1]) } } : patchSlot(s, os.id, { analysis: { ...os.analysis!, mu: Number(mu[1]) } })) }];
  }
  return [];
}
