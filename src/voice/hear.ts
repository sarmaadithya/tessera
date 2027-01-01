// From what the speech model wrote to what Tessera should do. Everything here is written rules on this computer:
// 1. put right names that were heard as ordinary words, 2. understand the sentence with the command bar's own rules,
// 3. if that finds nothing, look for the request that sounds most like it, and ask when it is not a close match.
import type { Sheet } from '../types';
import { colourWords, parseIntents } from '../model/intent';
import { spoken } from '../model/brackets';
import { COLOURS, plainer } from '../model/items';
import { seriesNames } from '../model/extract';
import { apart, sounds } from './sound';

export type Step = { kind: 'words'; text: string; label: string } | { kind: 'command'; id: string; label: string };
export interface Heard { said: string; text: string; steps: Step[]; sure: boolean; maybe: { text: string; steps: Step[] }[] }

/** Names from statistics and graphs, with ways the speech model writes them. `test`: usually followed by the word "test". */
const TERMS: { to: string; as: string[]; test?: boolean }[] = [
  { to: 'ANOVA', as: ['anova', 'unowa', 'unova', 'inova', 'and over', 'an over', 'in over', 'a nova', 'and ova', 'a no va', 'enova', 'another way', 'in o v'] },
  { to: 'Tukey', as: ['tukey', 'two key', 'toki', 'two keys', 'to key', 'turkey', '2 key', 'tooky'] },
  { to: 'SEM', as: ['SEM', 'S E M', 'scm', 'sem', 'esiem', 'S C M'] }, { to: 'SD', as: ['S D', 'SD', 'es dee'] },
  { to: 'unpaired', as: ['unpaired', 'on paired', 'unparedi', 'un pair', 'unbear', 'on pair', 'on parity', 'unpowered', 'on palad'], test: true },
  { to: 'paired', as: ['paired', 'pair', 'pared', 'pep', 'peb', 'parity', 'paid'], test: true },
  { to: 't test', as: ['t test', 'tea test', 'tee test', 'teeth test', 'detest'] },
  { to: 'paired t test', as: ['parity test', 'very detest', 'web detest', 'hair detest', 'betty test', 'pair detest'] },
  { to: 'unpaired t test', as: ['on parity test', 'on parenti test', 'unparedi test', 'on parentee test', 'unbear detest', 'on parody test'] },
  { to: 'Mann-Whitney', as: ['mann whitney', 'man whitney', 'man with me', 'mon with me', 'man with knee', 'mon whitney', 'man with any'], test: true },
  { to: 'Kruskal-Wallis', as: ['kruskal wallis', 'crustal wallace', 'crucible wallace', 'crystal wallace', 'protocol wallace', 'cross the wallace', 'kruskal wallace', 'cross wallets', 'bristol wallace', 'crucial wallace', 'crus call wallis'], test: true },
  { to: 'Dunnett', as: ['dunnett', 'done it', 'done a', 'donut', 'done at', 'dunn it', 'then it', 'donnet'], test: true }, { to: 'Dunnett test', as: ['dunnettest', 'dunnett t test', 'done it test', 'dunnett test'] },
  { to: "Welch's", as: ['welchs', 'welch is', 'welshes', 'well shes', 'welch'], test: true },
  { to: 'Wilcoxon', as: ['wilcoxon', 'will coxon', 'will cox on', 'wheel coxon', 'will cocks on', 'wilcox on'], test: true },
  { to: 'Friedman', as: ['friedman', 'freed man', 'freedman', 'free man'], test: true },
  { to: 'Bonferroni', as: ['bonferroni', 'bonferoni', 'bonferone', 'bonfer only', 'bon for only', 'bonfire only', 'bonferrony'] },
  { to: 'Sidak', as: ['sidak', 'she dak', 'see duck', 'sea dock', 'shoe duck'] }, { to: 'Shapiro', as: ['shapiro', 'shop hero', 'shapira'] },
  { to: 'box plot', as: ['box plot', 'box dot', 'box talk', 'box stock', 'box thought', 'box blot', 'books plot', 'box tart', 'boxplot', 'box clot', 'box pot', 'box plus', 'box throt'] },
  { to: 'violin plot', as: ['violin plot', 'violin clot', 'violent plot', 'violent thought', 'violent talk', 'violin trot', 'violin blot', 'violin pot', 'violet plot', 'violin'] },
  { to: 'bar graph', as: ['bar graph', 'bob groff', 'bar grab', 'bar graf', 'baragraph', 'bar chart'] },
  { to: 'P values', as: ['p values', 'fee values', 'pea values', 'pevalues', 'peep values', 'the p values'] },
  { to: 'exact P values', as: ['exact fee values', 'exact values', 'exactly values'] },
  { to: 'Y axis', as: ['Y axis', 'why axis', 'why access', 'Y access', 'wide axis', 'white axis', 'wire axis'] }, { to: 'X axis', as: ['X axis', 'X access', 'ex axis', 'eggs axis', 'ex access'] },
  { to: 'error bars', as: ['error bars', 'aerobars', 'air bars', 'aero bars', 'era bars', 'arrow bars'] },
  { to: 'standard deviation', as: ['standard deviation', 'sound a deviation', 'and a deviation', 'standard aviation', 'standard division', 'stand a deviation'] },
  { to: 'hide the', as: ['high the', 'high de', 'hi the', 'hide de', 'id the', "I'd the", 'hide a', 'high to', 'height the'] },
  { to: 'dots', as: ['dots', "dot's", 'jots', 'darts'] }, { to: 'legend', as: ['legend', 'ledgend', 'ludgent', 'legends', 'lejent'] },
  { to: 'points', as: ['points', 'coins', 'pints'] }, { to: 'bigger', as: ['bigger', 'big up', 'vigor', 'big er'] },
  { to: 'Arial', as: ['arial', 'aerial', 'ariel', 'edile', 'ariyal'] }, { to: 'palette', as: ['palette', 'pallet', 'palate'] },
  { to: 'log scale', as: ['log scale', 'lock scale', 'lug scale'] }, { to: 'one-way', as: ['one way', '1 way', 'one weigh', 'one waiting'] }, { to: 'two-way', as: ['two way', '2 way', 'to way', 'too way', 'two weigh'] },
  { to: 'export as PDF', as: ['export as pdf', 'export as P D F', 'export yes video', 'export the svdf', 'export is pdf', 'export as bdf', 'export his pdf'] },
  { to: 'undo', as: ['undo', 'and do', 'on do', 'andoo', 'un do', 'undue'] }, { to: 'redo', as: ['redo', 'read do', 're do', 'read you'] }
];
const LEX = TERMS.flatMap((t) => t.as.map((a) => ({ to: t.to, as: a.toLowerCase(), s: sounds(/^([A-Z]\s?)+$/.test(a) ? a : a.toLowerCase()), n: a.split(' ').length, test: t.test })));
/** Ordinary words of requests: a phrase made only of these is changed only when it sounds almost exactly like a name. */
const PLAIN = new Set(('a all an and any are as at axis back bar bars be big bigger black blue box by can change chart color colour colours colors compare control could data difference do dot dots dotted each error every exact export figure font for from ' +
  'get give go graph graphs green grid groups group have hide high how i in individual into is it label labels larger legend less line lines log make me mean means median more move my new next no normal normally of off on one open orange other out over paired plot ' +
  'please point points put range red remove run same scale see show side small smaller stars start table test text than that the them then thick thicker thin thinner this three title to top turn two undo up use value values versus want way what white wide wider width with without would x y yellow you zero ' +
  'tallest highest biggest largest lowest shortest smallest lower higher closer together brackets bracket significance significant animals bold home save sideways smooth taller size square triangle triangles circles circle violin statistics standard deviation interval confidence ticks hundred five ten fifteen twenty grip strength social memory index preference like look nicer very first second third fourth fifth sixth seventh eighth last middle rest others white grey gray violet purple pink brown teal navy cyan gold silver magenta turquoise lavender beige light dark pale').split(' '));
/** Words of the graph itself that must not turn into the name of a test or a group. */
const KEEP_WORDS = new Set('tallest highest biggest largest lowest shortest smallest closer lower higher rectangle rectangles square squares triangle triangles diamond diamonds point points dot dots bar bars group groups error errors border borders outline outlines line lines box boxes legend title titles axis axes label labels bracket brackets star stars graph figure table row rows column columns black white grey gray red blue green yellow orange purple violet pink brown teal navy cyan gold first second third fourth last bigger smaller wider thicker thinner undo redo value values method methods paragraph tif tiff choose transform write experiment experiments console outlier outliers result results analysis export save open close press click'.split(' ')), SMALL = new Set('the a an of my all its and to in as by for with on is are make turn it this another'.split(' '));
const KEEP = { test: (x: string) => { const w = x.split(' '); return w.some((y) => KEEP_WORDS.has(y)) && w.every((y) => KEEP_WORDS.has(y) || SMALL.has(y)); } };
const NUM: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** "zero to one hundred and twenty" → "0 to 120", "nought point five" → "0.5"; a single "one" stays a word ("one way", "that one"). */
export function digits(t: string): string {
  const w = t.split(' '), out: string[] = [];
  for (let i = 0; i < w.length; i++) {
    const k = w[i].toLowerCase(); let v = NUM[k];
    if (v === undefined) { out.push(w[i]); continue; }
    let j = i + 1;
    if (v >= 20 && NUM[w[j]?.toLowerCase()] >= 1 && NUM[w[j]?.toLowerCase()] <= 9) v += NUM[w[j++].toLowerCase()];
    if (/^hundred$/i.test(w[j] ?? '')) { v *= 100; j++; if (/^and$/i.test(w[j] ?? '') && NUM[w[j + 1]?.toLowerCase()] !== undefined) j++; const r = NUM[w[j]?.toLowerCase()]; if (r !== undefined) { v += r; j++; if (r >= 20 && NUM[w[j]?.toLowerCase()] <= 9) v += NUM[w[j++].toLowerCase()]; } }
    let s = String(v); if (/^point$/i.test(w[j] ?? '') && NUM[w[j + 1]?.toLowerCase()] !== undefined) { s += '.'; j++; while (NUM[w[j]?.toLowerCase()] <= 9) s += NUM[w[j++].toLowerCase()]; }
    if (j === i + 1 && (k === 'one' || (k === 'two' || k === 'three') && /^(way|groups?|factors?|key)$/i.test(w[j] ?? ''))) { out.push(w[i]); continue; }
    out.push(s); i = j - 1;
  }
  return out.join(' ');
}

/** Names that were heard as ordinary words, put right. `names`: the groups and experiments of this project. */
export function putRight(said: string, names: string[] = []): string {
  if (/^(?:please )?(?:choose|pick|add|start) (?:a|an|another|the) (?:new )?(?:test|analysis)[.?!]*$/i.test(said.trim())) return said.trim().replace(/[.?!]+$/, '');
  said = said.replace(/\b(bars?|groups?|points?|dots?|columns?|boxes|ones|all|every(?:thing|one)?) accept (?=(?:for )?(?:the )?\w)/gi, '$1 except ').replace(/\b(use|with|to|try) (?:the )?(?:done it|donut|don it|dunn it|done at)(?= instead\b|[.?!]?$)/gi, '$1 Dunnett').replace(/^(?:pied|hyde|hi'd|heid) (?=the|all)/i, 'hide ');
  // "SEM" is often heard as a short word at the end: "bar graph with Sam", "use them"
  const w = said.replace(/\b(with|use|and|plus|show)( the)? (sam|sen|same|them|sim|seem|scene|some|stem)([.?!]?)$/i, '$1 SEM$4').replace(/\b(mean|average) (and|with|plus|plus or minus) (sam|sen|same|them|sim|seem|scene|some)\b/i, '$1 $2 SEM').replace(/^(say|safe) (this|it) as\b/i, 'save $2 as').replace(/\bp and g\b|\bpn ?g\b/i, 'PNG').replace(/[“”"?!;:]/g, ' ').replace(/([a-z])[.,](?=\s|$)/gi, '$1').replace(/(\d)[.,](?=\s|$)/g, '$1').replace(/\s+/g, ' ').trim().split(' ');
  const own = names.filter((n) => n.trim().length > 2 && !PLAIN.has(n.trim().toLowerCase())).map((n) => ({ to: n, as: n.toLowerCase(), s: sounds(n), n: n.trim().split(/\s+/).length, test: false }));
  const short = new Set(names.flatMap((n) => n.trim().toLowerCase().split(/\s+/)).filter((n) => n.length > 1 && n.length < 4 && !/^\d/.test(n)));
  const lex = [...LEX, ...own]; const hits: { i: number; n: number; to: string; c: number }[] = [];
  for (let i = 0; i < w.length; i++) for (let n = 1; n <= 5 && i + n <= w.length; n++) {
    const part = w.slice(i, i + n), low = part.join(' ').toLowerCase().replace(/-/g, ' '), s = sounds(part.join(' ')); const plain = part.every((x) => PLAIN.has(x.toLowerCase()));
    let best: { to: string; c: number } | null = null;
    for (const t of lex) {
      if (Math.abs(t.n - n) > 2) continue;
      if (KEEP.test(low) && t.as !== low) continue;
      if (t.as !== low && part.some((x) => short.has(x.toLowerCase()))) continue; // "KO bars" are not "error bars"
      let c = t.as === low ? -0.05 : t.s.length < 4 || s.length < 3 ? 1 : apart(s, t.s);
      const next = w[i + n] ?? '';
      if (t.test && low !== t.to.toLowerCase().replace(/[-']/g, (m) => (m === '-' ? ' ' : '')) && !/^(tests?|against|post|comparison|t|tea|tee)\b/i.test(next)) c = 1;
      if ((t.to === 'undo' || t.to === 'redo') && low !== t.to && w.length > 4) c = 1; // "a bar graph and to a one-way ANOVA"
      const lim = c <= 0 ? 1 : t.s.length < 5 ? 0 : plain ? 0.08 : /^(un)?paired$/.test(t.to) ? 0.18 : t.test && /^test/i.test(next) ? 0.3 : t.s.length < 6 ? 0.17 : 0.22;
      if (c <= lim && (!best || c < best.c)) best = { to: t.to, c };
    }
    if (best) hits.push({ i, n, ...best });
  }
  hits.sort((a, b) => (b.n - a.n) * 0.045 + (a.c - b.c)); const used = new Set<number>(), pick: typeof hits = [];
  for (const h of hits) { const at = Array.from({ length: h.n }, (_, k) => h.i + k); if (at.some((k) => used.has(k))) continue; at.forEach((k) => used.add(k)); pick.push(h); }
  const out: string[] = []; for (let i = 0; i < w.length; i++) { const h = pick.find((x) => x.i === i); if (h) { out.push(h.to); i += h.n - 1; } else out.push(w[i]); }
  return digits(out.join(' ').replace(/\b(two|2)[ -]way/gi, 'two-way').replace(/\b(one|1)[ -]way/gi, 'one-way')).replace(/\b(\w+)( \1\b)+/gi, '$1');
}

/** Requests that are not about the look of the graph: the fixed commands of the command bar, by their id. */
const COMMANDS: { re: RegExp; id: string; label: string }[] = [
  { re: /^(please )?(undo|take (that|it) back|go back one( step)?|never ?mind)( (that|it|this|the last (one|change|step)))?$/, id: 'undo', label: 'Undo' }, { re: /^(please )?redo( (that|it|this))?$/, id: 'redo', label: 'Redo' },
  { re: /^(?:open |show |start )?(?:the )?transform(?: (?:the |my )?(?:values|data))?$|^log transform/, id: 'transform', label: 'Transform values' }, { re: /\bnormali[sz]e\b(?!d)|fraction of (?:the )?total/, id: 'normalize', label: 'Normalize' }, { re: /\b(?:simulate|simulation|monte carlo|fake data)\b/, id: 'simulate', label: 'Simulate data' }, { re: /\b(?:remove|subtract) (?:the )?baseline\b|baseline correction/, id: 'baseline', label: 'Remove baseline' },
  { re: /\b(?:smooth|differentiate|integrate) (?:the |this )?(?:curve|data|lines?)\b|\bderivative\b/, id: 'curveop', label: 'Smooth, differentiate or integrate' }, { re: /\bpaste transposed\b|\btransposed? paste\b/, id: 'paste-t', label: 'Paste transposed' }, { re: /\btranspose\b|swap (?:the )?rows and columns/, id: 'transpose', label: 'Transpose' }, { re: /correct (?:the )?p values|p values across|\bfalse discovery\b/, id: 'adjust', label: 'Correct P values' },
  { re: /what'?s new|release notes/, id: 'whats-new', label: 'What’s new' }, { re: /acknowledg|\bcredits\b|licen[cs]es/, id: 'acknowledgements', label: 'Acknowledgements' }, { re: /(?:connect|set up) (?:an |a )?(?:ai )?(?:agent|assistant)/, id: 'agent', label: 'Connect an AI agent' }, { re: /^(?:open|show|go to|see) (?:me )?(?:the |my )?notes$|^notes$/, id: 'notes', label: 'Notes' }, { re: /\bshare\b|web ?page/, id: 'share', label: 'Share as a web page' },
  { re: /(?:run|do|repeat) (?:the |all )*(?:analys[ei]s|tests?|statistics) again|re ?run|recalculate/, id: 'rerun', label: 'Run the analyses again' }, { re: /^(?:open|show) (?:the )?format(?: panel)?$|^format(?: (?:the |this )?graph)?$/, id: 'format', label: 'Format' }, { re: /journal style/, id: 'journal', label: 'Journal style' }, { re: /^add (?:some |a )?text$|^add (?:a )?label$/, id: 'text', label: 'Add text' },
  { re: /^open(?: (?:a |another |my )?(?:project|file))?$/, id: 'open', label: 'Open a project' }, { re: /\bimport\b|open (?:an? )?(?:excel|csv|spreadsheet)/, id: 'import', label: 'Import CSV or Excel' }, { re: /user guide|\bmanual\b|^help$/, id: 'guide', label: 'User guide' }, { re: /\btour\b/, id: 'tour', label: 'Quick tour' }, { re: /r code video|video about (?:the )?r code/, id: 'video-r', label: 'R code video' }, { re: /\bvideo\b/, id: 'video', label: 'Intro video' },
  { re: /side ?bar/, id: 'sidebar', label: 'Sidebar' }, { re: /graph (?:below|under) (?:the )?(?:data|table)|stack(?:ed)? view/, id: 'v-stack', label: 'Graph below the table' }, { re: /\b(?:fewer|less|no|without|off|stop|disable|remove|hide)\b.*\beffects\b|\beffects\b.*\boff\b/, id: 'effects-off', label: 'Visual effects off' }, { re: /\beffects\b.*\bon\b|\b(?:on|show|enable|more|all)\b.*\beffects\b|visual effects/, id: 'effects-on', label: 'Visual effects on' }, { re: /^(?:add|choose|pick|start) (?:an? |another |the )*(?:new )?(?:t )?(?:analysis|test)$|^(?:show|what are) (?:me )?(?:all )?(?:the )?tests$/, id: 'add-analysis', label: 'Choose a test' },
  { re: /export.*(everything|all|several)/, id: 'exp-many', label: 'Export several experiments' },
  { re: /(export|save).*\b(pdf|p d f)\b|^export( (this|the|my) graph| it)?$/, id: 'exp-pdf', label: 'Export the graph as PDF' }, { re: /(export|save).*\bsvg\b/, id: 'exp-svg', label: 'Export the graph as SVG' },
  { re: /(export|save).*\b(png|picture|image)\b/, id: 'exp-png', label: 'Export the graph as PNG' }, { re: /(export|save).*\btiff?\b/, id: 'exp-tif', label: 'Export the graph as TIFF' },
  { re: /copy (the |this )?(graph|picture|figure)|copy it/, id: 'copy', label: 'Copy the graph' }, { re: /^save( (it|this|the project|my work))?$/, id: 'save', label: 'Save' },
  { re: /(go( back)? to|show|open|see|back to).*(the |my )?(data|table)( only)?$/, id: 'v-data', label: 'Show the data' }, { re: /(data|table) and (the )?graph|side by side with|both$/, id: 'v-split', label: 'Show data and graph' },
  { re: /(go to|show|see) (me )?(only )?(the |my )?graph( only)?$|only the graph/, id: 'v-graph', label: 'Show the graph' }, { re: /^(go )?(to )?home( screen)?$|^go home$/, id: 'home', label: 'Home' },
  { re: /(add|put).*(to|in|into) (a |the |my )?figure/, id: 'fig-add', label: 'Add this graph to a figure' }, { re: /^(make |start )?(a )?new figure/, id: 'fig-new', label: 'New figure' }, { re: /new experiment/, id: 'new', label: 'New experiment' },
  { re: /(dark|night) (mode|appearance)|light (mode|appearance)/, id: 'dark', label: 'Light or dark appearance' }, { re: /power (analysis|calculation)|sample size|how many (animals|mice) do i need/, id: 'power', label: 'Power and sample size' },
  { re: /outliers?/, id: 'outliers', label: 'Identify outliers' }, { re: /methods (section|paragraph|text)/, id: 'methods', label: 'Write the methods paragraph' },
  { re: /(open|show).*(graph type|types of graphs?)|change (the )?(graph )?type$/, id: 'gallery', label: 'Graph type' }, { re: /(open|show) (the )?(r )?console/, id: 'rconsole', label: 'R console' }, { re: /(show|go to|see) (me )?(the )?(results|statistics|analysis)/, id: 'to-analysis', label: 'Show the analysis' }
];

/** Plain questions and wishes, in the words that the command bar knows. */
function plainWords(t: string, sheet: Sheet): string {
  const n = seriesNames(sheet.data).length, two = sheet.data.kind === 'grouped', all = two ? 'two-way anova' : n > 2 ? 'one-way anova tukey' : 'unpaired t test';
  const named = seriesNames(sheet.data).filter((x) => t.toLowerCase().includes(x.toLowerCase())).length >= 2;
  let s = t.replace(/\b1 sample\b/i, 'one sample');
  if (!named && !/\b(?:shapes?|symbols?|markers?|colou?rs?|patterns?)\b/i.test(t) && !/anova|test\b|kruskal|dunnett|whitney/i.test(t)) s = s.replace(/(compare|test|check)( (all|every|the|these|those|my|between|of|both))*( groups?| columns?| conditions?| them| everything| rooms?| grooves)?( (with|to|against) (each other|one another))?$|((what|where|is|are)( (there|is|are|a|the|any))* )?(differences?|different)( .*)?$|(do|are) (the |my )?groups (differ|different).*$/i, all);
  s = s.replace(/\bthe (points|dots|bars|symbols) (should|must|have to|need to) be (black|white|bigger|smaller|darker|wider|narrower)\b/i, '$3 $1').replace(/\bmake the title bigger\b/i, 'bigger text');
  if (/normal(ly)? distribut|normality|is (it|the data|my data) normal/i.test(s)) s = 'normality';
  return s.replace(/\b(every|each|all|the)( the)?( single| individual)? (animal|animals|mouse|mice|subject|subjects|rats?)\b/i, 'show the individual points').replace(/\bindividual (animals|mice|subjects|rats)\b/i, 'show the individual points')
    .replace(/^.*(?=show the individual points)/i, '').replace(/\bturn (the )?bars? sideways/i, 'horizontal').replace(/\bmake (the |my )?(points?|dots?|bars?|lines?|text|font|labels|graph) (a (bit|little) |much |even )?(bigger|larger|smaller|wider|narrower|thicker|thinner|taller)\b/gi, '$5 $2')
    .replace(/\b(bigger|larger|smaller) (point|dot)\b/gi, '$1 $2s').replace(/\bnext to each other\b/i, 'side by side').replace(/\bversus\b/gi, 'vs').replace(/\baverage and (SD|SEM)\b/i, '$1').replace(/^.*\btitle of (the )?([xy]) axis (to |should be |is )?/i, '$2 title ').replace(/^(the |set the |make the )?([xy]) axis title (to |should be |is )?/i, '$2 title ');
}

/** Asked for something that this table or Tessera cannot do in one step: ask rather than do something close to it. */
const UNSURE: { re: RegExp; when: (s: Sheet) => boolean }[] = [
  { re: /two-way|two way/, when: (s) => s.data.kind === 'column' }
];

let known: string[] = [];
function understand(text: string, sheet: Sheet, ask: string[] = []): Step[] {
  const steps: Step[] = [], low = text.toLowerCase();
  const c = COMMANDS.find((x) => x.re.test(low.replace(/^(can|could|would) you (please )?/, '').replace(/ please$/, '')));
  if (c) return [{ kind: 'command', id: c.id, label: c.label }];
  // "and", "then": each part on its own when each part is a request, else the sentence as a whole
  const parts = low.split(/\s+(?:and then|then|and also)\s+|\s+and\s+(?=(?:compare|show|hide|make|use|run|add|remove|check|test|turn|set|change)\b)/i);
  let at = 0; const cut = parts.map((p) => { const i = low.indexOf(p, at); at = i + p.length; return text.slice(i, i + p.length); }), real: string[] = [], names = seriesNames(sheet.data);
  // colours belong together: "make the first bar white and make the rest grey"
  for (const p of cut) { if (real.length && colourWords(p, names) && colourWords(real[real.length - 1], names)) real[real.length - 1] += ` and ${p}`; else real.push(p); }
  for (const p of real.length > 1 ? real : [text]) {
    const cc = real.length > 1 ? COMMANDS.find((x) => x.re.test(p.toLowerCase())) : undefined; if (cc) { steps.push({ kind: 'command', id: cc.id, label: cc.label }); continue; }
    const words = plainWords(p.trim(), sheet), its = parseIntents(words, sheet, known); if (!its.length || UNSURE.some((u) => u.re.test(words.toLowerCase()) && u.when(sheet))) continue;
    // which t test? That is the person's choice, never a guess
    if (its.some((i) => i.kind === 'analysis' && i.analysis.test === 'unpaired_t') && /\bt[ -]?test/i.test(words) && !/unpaired|student|two[ -]sample/i.test(words)) { ask.push('unpaired t test', 'paired t test'); continue; }
    const g = its.filter((i) => i.kind === 'graph'), ans = its.filter((i) => i.kind === 'analysis');
    steps.push({ kind: 'words', text: words, label: [...g.map((x) => x.label), ...its.filter((x) => x.kind !== 'graph' && x.kind !== 'analysis').map((x) => x.label), ...ans.map((an) => an.label + ({ tukey: ' with Tukey’s test', dunnett: ' with Dunnett’s test' }[String((an as any).analysis.posthoc)] ?? ''))].join(', ') });
  }
  return steps;
}

/** Requests people make often: used when a sentence was heard too badly for the rules. */
export const EXAMPLES = ['make it a box plot', 'show me a violin plot', 'bar graph with SEM', 'use standard deviation', 'run a one-way ANOVA', 'run a one-way ANOVA with Tukey', 'run a two-way ANOVA', 'compare all groups', 'unpaired t test', 'paired t test', 'one sample t test versus zero', 'Mann-Whitney test', 'Kruskal-Wallis test',
  'Wilcoxon test', 'check normality', 'hide the legend', 'show the legend', 'hide the points', 'show the individual points', 'bigger points', 'smaller points', 'black points', 'wider bars', 'narrower bars', 'use a log scale', 'show stars', 'show exact P values', 'remove the grid lines', 'make the graph wider', 'make the graph taller', 'turn the bars sideways',
  'undo', 'redo', 'export as PDF', 'copy the graph', 'show the data', 'show the graph', 'descriptive statistics', 'Dunnett test against control', "Welch's t test", 'make the font bigger', 'use Arial', 'use the ocean palette', 'journal style', 'show the results', 'dots', 'paired lines', 'histogram', 'error bars 95% confidence interval'];
const EX = EXAMPLES.map((text) => ({ text, s: sounds(text.replace(/-/g, ' ')) }));

export interface Before { text: string; /** something was done for it */ did: boolean }
/** The words at the end of a sentence that still waited for something: "make control yellow and the treated group" → "the treated group". */
export function openEnd(text: string, names: string[]): string | null { const last = text.split(/\s*,\s*|\s+(?:and|then)\s+/).pop()!.trim(); return colourWords(last, names) ? last : null; }

/** `before`: the sentence before this one, when it was said only moments ago. People pause in the middle of a sentence. */
export function hear(asked: string, sheet: Sheet, experiments: { id: string; name: string }[] = [], before: Before | null = null): Heard {
  const names = seriesNames(sheet.data); let said = asked.replace(/\bdata[ -]?sets?\b/gi, 'group').replace(/\bdata[ -]?points?\b/gi, 'points'), wrong = false;
  // "no, I meant …": what was done for the sentence before is taken back first
  for (let m; (m = /^\s*(?:no(?=\s*(?:[,.!]|$)|\s+(?:i|make|not|that|the|it|wait|sorry|use|turn|change|show|hide|put|set|compare)\b)|nope|nah|wrong|not that|that'?s (?:not right|wrong)|i (?:meant|mean|said)|sorry|actually|oops)\b[\s,.!]*/i.exec(said)); said = said.slice(m[0].length)) { if (!/sorry|actually/i.test(m[0])) wrong = true; }
  if (wrong && !said.replace(/[^a-z]/gi, '')) said = 'undo';
  if (!/\b(?:titles?|titled|labell?ed|rename|call|name|note|write|text|prefix|suffix)\b/i.test(said)) said = spoken(said);
  const one = understandAll(said, sheet, experiments), again = wrong && !!before?.did && one.sure && !one.steps.some((s) => s.kind === 'command' && s.id === 'undo');
  const put = (h: Heard, first = again): Heard => ({ ...h, said: asked, steps: first ? [{ kind: 'command', id: 'undo', label: 'Undone' }, ...h.steps] : h.steps });
  if (before) {
    const end = openEnd(before.text, names);
    if (end && (!one.steps.length || new RegExp(`^(?:(?:and|to|in|make it|make them|the|light|dark) )*(?:${Object.keys(COLOURS).join('|')})(?: (?:in colou?r|please|too))?$`).test(plainer(said).replace(/[.,]/g, '')))) { const both = understandAll(`${end} ${said}`, sheet, experiments); if (both.sure && both.steps.length && both.steps.every((x) => x.kind === 'words')) return put(both, false); }
  }
  return one.steps.length ? put(one) : { ...one, said: asked };
}

function understandAll(said: string, sheet: Sheet, experiments: { id: string; name: string }[] = []): Heard {
  known = experiments.map((e) => e.name);
  const text = putRight(said, [...seriesNames(sheet.data), ...experiments.map((e) => e.name)]);
  // "go to Water maze", "open Grip strength"
  const to = /^(?:please )?(?:go(?: back)? to|open|show(?: me)?|switch to)(?: the)?(?: experiment)? (.+?)(?: experiment)?(?: please)?$/i.exec(text), e = to && experiments.find((x) => x.name.toLowerCase() === to[1].toLowerCase());
  if (e) return { said, text, steps: [{ kind: 'command', id: `go-${e.id}`, label: e.name }], sure: true, maybe: [] };
  const ask: string[] = []; let steps = understand(text, sheet, ask);
  // several requests with a pause between them: "hide the legend, wider bars, first bar white"
  if (/,\s/.test(said) && !ask.length) { const apartly = understand(said.split(/,\s+/).map((x) => putRight(x, [...seriesNames(sheet.data), ...experiments.map((e) => e.name)])).filter(Boolean).join(', '), sheet), n = (x: Step[]) => x.reduce((a, b) => a + b.label.split(', ').length, 0); if (n(apartly) > n(steps)) steps = apartly; }
  if (ask.length) return { said, text, steps: [], sure: false, maybe: ask.map((t) => ({ text: t, steps: understand(t, sheet) })) };
  if (steps.length) return { said, text, steps, sure: true, maybe: [] };
  const s = sounds(said), near = EX.map((e) => ({ ...e, c: apart(s, e.s) })).sort((a, b) => a.c - b.c);
  const opts = near.filter((e) => e.c < 0.5).slice(0, 3).map((e) => ({ text: e.text, steps: understand(e.text, sheet) })).filter((o) => o.steps.length);
  if (opts.length && near[0].c <= 0.26 && near[1].c - near[0].c > 0.05) return { said, text: opts[0].text, steps: opts[0].steps, sure: true, maybe: [] };
  return { said, text, steps: [], sure: false, maybe: opts };
}
