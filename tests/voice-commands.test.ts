// Every fixed command can be spoken; sentences that were cut by a pause; corrections.
import fs from 'node:fs'; import { describe, expect, test } from 'vitest'; import { hear } from '../src/voice/hear'; import { templates } from '../src/model/templates'; import type { Sheet } from '../src/types';
const sheet = (): Sheet => { const s = templates.find((t) => t.id === 'groups')!.make(); if (s.data.kind === 'column') s.data.groups = ['Control', 'Treated', 'KO']; s.graph.type = 'box'; s.graph.showPoints = true; return s; };
const SAY: Record<string, string> = { home: 'go home', 'to-analysis': 'show me the results', 'add-analysis': 'choose a test', transform: 'transform the values', normalize: 'normalize the data', simulate: 'simulate data', baseline: 'remove the baseline', curveop: 'smooth the curve', transpose: 'transpose the table', outliers: 'identify outliers', power: 'how many animals do I need', adjust: 'correct the p values', 'effects-off': 'switch off all visual effects', 'effects-on': 'turn the visual effects on', 'whats-new': "what's new", acknowledgements: 'show the acknowledgements', methods: 'write the methods paragraph', rconsole: 'open the console', agent: 'connect an AI agent', notes: 'open the notes', share: 'share as a web page', dark: 'dark mode', rerun: 'run the analyses again', gallery: 'change the graph type', format: 'open the format panel', journal: 'journal style', text: 'add text', 'exp-pdf': 'export as PDF', 'exp-svg': 'save it as SVG', 'exp-png': 'export a PNG', 'exp-tif': 'export as TIFF', 'exp-many': 'export everything', copy: 'copy the graph', 'fig-new': 'new figure', 'fig-add': 'add this graph to a figure', new: 'new experiment', open: 'open a project', save: 'save', import: 'import a spreadsheet', 'v-split': 'show data and graph', 'v-stack': 'graph below the table', guide: 'open the user guide', tour: 'quick tour', video: 'watch the intro video', 'video-r': 'watch the R code video', 'paste-t': 'paste transposed', 'v-data': 'show the data', 'v-graph': 'show only the graph', sidebar: 'hide the sidebar', undo: 'undo', redo: 'redo' };
describe('commands', () => {
  test('each command of the command bar has a sentence', () => { const src = fs.readFileSync('src/App.tsx', 'utf8'), at = src.indexOf('const commands: Command[] = ['), ids = [...src.slice(at, src.indexOf('  ];', at)).matchAll(/\{ id: '([a-z-]+)'/g)].map((m) => m[1]); expect([...new Set(ids)].filter((i) => !SAY[i])).toEqual([]); });
  test.each(Object.entries(SAY))('%s: %s', (id, t) => { const h = hear(t, sheet()); expect(h.steps.map((s) => (s.kind === 'command' ? s.id : s.label))).toEqual([id]); });
});
const seq = (...t: string[]) => { let b: { text: string; did: boolean } | null = null, h!: ReturnType<typeof hear>; for (const x of t) { h = hear(x, sheet(), [], b); b = { text: h.text, did: h.sure && h.steps.some((s) => s.kind === 'words') }; } return h.steps.map((s) => s.label); };
describe('the way people really speak', () => {
  test.each<[string[], string[]]>([
    [['Control group yellow in color and the treated group', 'White in colour.'], ['Treated white']],
    [['Can you make the dots of the control group blue and the dots of the treated group?', 'Blue'], ['Treated points blue']],
    [['Can you turn this into a box plot and make the first', 'Control group yellow in color'], ['Control yellow']],
    [['make control blue', 'red'], ['Control red']],
    [['make control blue', 'hide the legend'], ['Hide the legend']],
    [['turn the dots of control red', 'No, I meant make the treated group white in color.'], ['Undone', 'Treated white']],
    [['make it a violin plot', 'Nope, undo.'], ['Undo']], [['make it a violin plot', 'no'], ['Undo']],
    [['set row 3 of control to 5.2', 'undo'], ['Undo']],
    [['hide the legend', 'No I meant hide the points'], ['Undone', 'Hide the individual points']],
    [['Can you turn the points of the control data set to blue?'], ['Control points blue']], [['Can you turn the data points of control in the boxplot to blue?'], ['Control points blue']],
    [['set row 3 of control to 5.2'], ['Control, row 3: 5.2']], [['rename control to saline'], ['Control is now “saline”']]
  ])('%j', (said, want) => expect(seq(...said)).toEqual(want));
});
