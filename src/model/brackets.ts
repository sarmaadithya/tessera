// Speaking about the significance brackets, in the many words people have for them: "the significance lines", "the lines comparing the groups",
// "the line between control and treated". Everything that has a control in the Format panel, and single brackets by the two groups they join.
import type { GraphSpec, Sheet } from '../types';
import type { ItemIntent } from './items';
import { bitsOf, plainer } from './items';
import { seriesNames } from './extract';
import { allSlots } from './slots';

const THEM = '(?:groups?|bars?|columns?|box(?:es)?|violins?|conditions?|data ?sets?)';
const SYMBOL = '(?:(?:open|hollow|filled|solid) )?(?:circles|squares|triangles|diamonds|hexagons|crosses|stars)', WAS = `${SYMBOL}|red|blue|green|black|white|grey|gray|orange|yellow|purple|pink|brown`;
/** One word for the brackets and for the symbols of points, whatever was said. */
export function spoken(text: string): string {
  return text
    .replace(/\b(bar|group|one|column|box|violin)s?['’]s?(?=\s)/gi, '$1')
    // shapes
    .replace(/\brectang\w*/gi, 'squares').replace(/\brhomb\w*/gi, 'diamonds').replace(/\b(?:balls|discs|disks|ovals|ellipses)\b/gi, 'circles').replace(/\b(?:x marks?|x['’]s|exes)\b/gi, 'crosses').replace(/\bpyramids?\b/gi, 'triangles')
    .replace(/\b(?:small |little )?boxes(?= (?:for|as|instead of) (?:the |my )?(?:data ?)?(?:points|dots|symbols))/gi, 'squares')
    .replace(/\b((?:data ?)?(?:points?|dots?|symbols?|markers?)\b(?:(?!\b(?:and|then)\b)[^,])*?\b(?:to be|be|to|into|as)) (?:small |little )?(?:a )?box(?:es)?(?![ -]?plot)\b/gi, '$1 squares')
    .replace(/\b((?:data ?)?(?:points?|dots?|markers?)\b(?:(?!\b(?:and|then)\b)[^,])*?\b(?:to be|be|to|into|as)) (?:a )?(?:five[- ]pointed )?stars?\b(?! shape)/gi, '$1 star shapes')
    // "from circles to squares", "squares instead of circles": what it is now does not matter
    .replace(new RegExp(`\\bfrom (?:${WAS}) (?=(?:in)?to\\b)`, 'gi'), '').replace(new RegExp(`\\b(${WAS}) (?:instead of|rather than|not) (?:${WAS})\\b`, 'gi'), '$1').replace(new RegExp(`\\b(change|turn|switch|replace|convert|make) (?:the |all |my )*(?:${SYMBOL}) (?=(?:in ?)?(?:to|with|by)\\b)`, 'gi'), '$1 the points ')
    // places
    .replace(/\b(?:far |very )?left[ -]?(?:most )?(?:hand )?(bar|box|violin|column|group|one)\b/gi, 'first $1').replace(/\b(?:far |very )?right[ -]?(?:most )?(?:hand )?(bar|box|violin|column|group|one)\b/gi, 'last $1')
    .replace(/\b(bar|box|violin|column|group|one) (?:on|at) the (?:far |very )?left\b(?! (?:axis|side of))/gi, 'first $1').replace(/\b(bar|box|violin|column|group|one) (?:on|at) the (?:far |very )?right\b(?! (?:axis|side of))/gi, 'last $1')
    // brackets
    .replace(new RegExp(`\\blines? (?:that (?:are|is) )?(?:on top|at the top|above|over)(?: of)?(?: (?:the |my |all )*(?:${THEM}|graph|plot))?\\b`, 'gi'), 'brackets')
    .replace(new RegExp(`\\b(?:(?:statistic(?:al|s)?(?:ly)?|stats?|significan(?:ce|t)|comparison|p[- ]?value) )+(?:lines?|bars?|brackets?|markers?|connectors?|indicators?)\\b`, 'gi'), 'brackets')
    .replace(/\b(?:lines?|bars?|brackets?) (?:of|for|showing|with|that show) (?:the )?(?:statistical )?(?:significance|comparisons?|stars|asterisks|p[- ]?values)\b/gi, 'brackets')
    .replace(new RegExp(`\\blines? (?:that |which )?(?:compar(?:e|es|ing)) (?:the |all |my )*(?:different )?${THEM}\\b`, 'gi'), 'brackets')
    .replace(new RegExp(`\\bbrackets?(?: (?:that |which )?(?:are )?(?:compar(?:e|es|ing)|connect(?:s|ing)?|join(?:s|ing)?|between|over|above|for) (?:the |all |my )*(?:different )?${THEM}\\b)+(?! (?:and|number|\\d))`, 'gi'), 'brackets')
    .replace(/\b(?:ends?|tips?|legs?|edges?|ticks?) (?:of|on|at) (?:the )?brackets?\b|\bbracket (?:ends?|legs?|edges?)\b/gi, 'bracket tips');
}

/** The pair a bracket joins, the same for every analysis: "row.name~row.name". */
export const pairKey = (a: { rowIndex?: number; name: string }, b: { rowIndex?: number; name: string }) => [`${a.rowIndex ?? ''}.${a.name}`, `${b.rowIndex ?? ''}.${b.name}`].sort().join('~');

const DOWN = /\b(?:closer|nearer|lower|down(?:wards?)?|too (?:high|far)|too (?:much|big|large)(?: of)?(?: a)? (?:distance|space|gap|room)|(?:distance|space|gap) (?:is |are )?too (?:big|large)|(?:less|reduce|decrease|smaller|shorter) (?:the )?(?:distance|space|gap)|(?:distance|space|gap)\b.*\b(?:less|smaller|shorter)|as close as possible)\b/;
const UP = /\b(?:up(?:wards?)?|higher|raise|lift|(?:too little|not enough) (?:distance|space|gap|room)|(?:distance|space|gap) (?:is |are )?too small|further|farther|away|too (?:low|close)|(?:more|increase|bigger|larger) (?:the )?(?:distance|space|gap|room)|(?:distance|space|gap|room)\b.*\b(?:more|bigger|larger))\b/;
const HIDE = /\b(?:hide|remove|delete|no|without|drop|take (?:out|away|off)|get rid of|leave out|don'?t show|do not show)\b/, SHOW = /\b(?:show|add|bring back|put back|display|draw)\b/;

export function askBrackets(text: string, sheet: Sheet): ItemIntent[] {
  const kind = sheet.data.kind, g = sheet.graph; if (!['column', 'grouped', 'nested'].includes(kind)) return [];
  const t = plainer(text), b = g.bracket ?? {}, graph = (label: string, patch: Partial<GraphSpec>): ItemIntent[] => [{ kind: 'graph', label, patch }], bracket = (label: string, p: NonNullable<GraphSpec['bracket']>) => graph(label, { bracket: { ...g.bracket, ...p } });
  // which comparisons are drawn
  if (/\bonly (?:show |draw |keep |display )?(?:the )?significant\b|\b(?:show|draw|keep|display) (?:me )?only (?:the )?significant\b/.test(t) || (HIDE.test(t) && /\b(?:non|not|in)[ -]?significant\b|\bns\b|\bn ?s\b/.test(t))) return graph('Only significant comparisons', { showNs: false, showSig: true });
  if (!HIDE.test(t) && /\b(?:show|draw|display|include|add)\b.*(?:\b(?:non|not|in)[ -]?significant\b|\bns\b|\ball (?:the )?(?:comparisons|brackets)\b)/.test(t)) return graph('Brackets for every comparison', { showNs: true, showSig: true, sigHide: undefined });
  const much = /\b(?:a (?:bit|little)|slightly|bit)\b/.test(t) ? 0.5 : /\b(?:(?<!too )much|a lot|way|far more|as close as possible|right (?:on|above))\b/.test(t) ? 2 : 1, dir = DOWN.test(t) ? -1 : UP.test(t) ? 1 : 0;
  // one bracket, by the two groups it joins
  if (/\b(?:brackets?|lines?|comparisons?|stars?|asterisks?|significance|connection)\b/.test(t) && /\b(?:between|comparing|compares|joining|connecting|of|for|from|vs|versus)\b/.test(t) && !/\bcompare\b|\btest\b|anova/.test(t) && (HIDE.test(t) || SHOW.test(t) || dir)) {
    const names = seriesNames(sheet.data), bits = bitsOf(t, sheet).bits, cols = bits.flatMap((x) => (x.who && Array.isArray(x.who.groups) ? x.who.groups : [])), rows = bits.flatMap((x) => x.rows ?? []), d = sheet.data;
    const pairs: [{ rowIndex: number; name: string }, { rowIndex: number; name: string }][] = [];
    if (new Set(cols).size === 2) { const [x, y] = [...new Set(cols)]; (d.kind === 'grouped' ? (rows.length ? rows : d.rows.map((_, i) => i)) : [0]).forEach((r) => pairs.push([{ rowIndex: r, name: names[x] }, { rowIndex: r, name: names[y] }])); }
    else if (d.kind === 'grouped' && new Set(rows).size === 2) { const [x, y] = [...new Set(rows)]; (cols.length ? cols : names.map((_, i) => i)).forEach((c) => pairs.push([{ rowIndex: x, name: names[c] }, { rowIndex: y, name: names[c] }])); }
    if (pairs.length) {
      const of = `between ${new Set(cols).size === 2 ? [...new Set(cols)].map((i) => names[i]).join(' and ') : d.kind === 'grouped' ? [...new Set(rows)].map((i) => d.rows[i]).join(' and ') : ''}`, keys = pairs.map(([x, y]) => pairKey(x, y)), old = g.sigHide ?? [];
      if (dir && !HIDE.test(t)) { const s = { ...(g.sigShift ?? {}) }; for (const l of allSlots(sheet)) for (const [x, y] of pairs) for (const k of [`${l.id}:${x.rowIndex}.${x.name}~${y.rowIndex}.${y.name}`, `${l.id}:${y.rowIndex}.${y.name}~${x.rowIndex}.${x.name}`]) s[k] = +((s[k] ?? 0) + dir * 0.05 * much).toFixed(3); return graph(`Bracket ${of} ${dir > 0 ? 'higher' : 'lower'}`, { sigShift: s }); }
      if (HIDE.test(t)) return graph(`No bracket ${of}`, { sigHide: [...new Set([...old, ...keys])] });
      if (old.some((k) => keys.includes(k)) || /\b(?:brackets?|lines?|stars?)\b/.test(t)) return graph(`Bracket ${of}`, { sigHide: old.filter((k) => !keys.includes(k)), showSig: true });
    }
  }
  if (/\b(?:hash(?:es|tags?)?|symbols? above (?:the )?(?:columns?|bars?))\b|#/.test(t) && dir && !/\d/.test(t)) return bracket(`Symbols ${dir < 0 ? 'closer to' : 'further above'} the columns`, { markGap: +Math.max(0, Math.min(10, (b.markGap ?? 1) + dir * 0.5 * much)).toFixed(2) });
  const most = /\b(?:significance|comparisons?)\b/.test(t) && !/\b(?:stars?|brackets?)\b/.test(t) && dir !== 0;
  const label = /\b(?:stars?|asterisks?|p values?|significance symbols?)\b/.test(t), line = most || (dir !== 0 && new RegExp(`\\blines?\\b.*\\b(?:closer|nearer|further|away)\\b.*\\b(?:data|${THEM})\\b`).test(t)) || /\bbrackets?\b/.test(t);
  if (!line && !label) return [];
  if (label && /\b(?:without|no) (?:the |any )?(?:lines?|brackets?)\b/.test(t)) return [{ kind: 'sorry', label: 'Stars between two groups need their line, to show which groups they compare. For symbols without lines, say “use letters”' }];
  const colour = bitsOf(t, sheet).bits.some((x) => x.value && 'colour' in x.value);
  if (colour && !bitsOf(t, sheet).who) return [{ kind: 'sorry', label: 'Brackets and stars are always drawn in black' }];
  if (/\bbracket tips?\b/.test(t) && HIDE.test(t)) return bracket('Brackets without tips', { tip: 0 });
  if (/\bbracket tips?\b|\d/.test(t)) return []; // lengths and numbers: the settings that are a number know them
  // the stars and their line
  if (label && dir && !new RegExp(`\\b(?:to|from|above|and) (?:the )?(?:data|points|${THEM})\\b`).test(t)) return bracket(`Stars ${dir < 0 ? 'closer to' : 'further from'} their line`, { labelGap: Math.max(-40, Math.min(60, (b.labelGap ?? 2) + dir * 3 * much)) });
  if (/\b(?:together|apart|each other|between (?:the |them|brackets)+(?!.*\b(?:bars?|data|columns?|points)\b))\b/.test(t) && (dir || /\b(?:space|spacing|apart|room|spread)\b/.test(t))) { const more = /\b(?:more|apart|increase|bigger|larger|further|spread|too close|too little|not enough|too small)\b/.test(t) && !/\bless\b/.test(t); return bracket(`Brackets ${more ? 'further apart' : 'closer together'}`, { gap: +Math.max(0.3, Math.min(5, (b.gap ?? 1) * (more ? 1 + 0.3 * much : 1 / (1 + 0.3 * much)))).toFixed(2) }); }
  if (dir) return bracket(`Brackets ${dir < 0 ? 'closer to' : 'further from'} the data`, { offset: /as close as possible/.test(t) ? 0 : +Math.max(0, Math.min(10, (b.offset ?? 1) + dir * 0.5 * much)).toFixed(2) });
  if (line && /\b(?:thicker|bolder|heavier|thinner|finer|lighter)\b/.test(t)) { const more = /\b(?:thicker|bolder|heavier)\b/.test(t); return bracket(`${more ? 'Thicker' : 'Thinner'} brackets`, { width: +Math.max(0.2, Math.min(6, (b.width ?? 1) * (more ? 1 + 0.4 * much : 1 / (1 + 0.4 * much)))).toFixed(2) }); }
  if (line && /\b(?:shorten|shorter|narrower|longer|wider)\b/.test(t)) { const less = /\b(?:shorten|shorter|narrower)\b/.test(t); return bracket(`${less ? 'Shorter' : 'Longer'} brackets`, { inset: Math.max(0, Math.min(60, (b.inset ?? 0) + (less ? 4 : -4) * much)) }); }
  return [];
}
