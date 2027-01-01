import type { AnalysisRequest, ColumnData, ContingencyData, GraphSpec, GroupedData, MultiVarData, NestedData, PartsData, Sheet, SurvivalData, TableData, TableKind, XYData } from '../types';

export const uid = () => Math.random().toString(36).slice(2, 10);

export function defaultGraph(kind: TableKind): GraphSpec {
  const g = baseGraph(kind === 'column' ? 'column' : 'grouped');
  if (kind === 'xy') Object.assign(g, { type: 'xy', palette: 'okabe_ito', pointColor: 'match', errorBar: 'sem', widthCm: 10, xTitle: 'X', pointSize: 8 });
  if (kind === 'survival') Object.assign(g, { type: 'survival', palette: 'okabe_ito', widthCm: 10, xTitle: 'Days', yTitle: 'Percent survival', lineWidth: 2 });
  if (kind === 'contingency') Object.assign(g, { type: 'contingency', palette: 'okabe_ito', widthCm: 7, yTitle: 'Percent of group', percent: true, stacked: true, showSig: false });
  if (kind === 'parts') Object.assign(g, { type: 'pie', palette: 'okabe_ito', widthCm: 7, heightCm: 7, yTitle: '', showLegend: true });
  if (kind === 'multivar') Object.assign(g, { type: 'multivar', palette: 'okabe_ito', pointColor: 'match', widthCm: 9, xTitle: '', yTitle: '', mvX: 0, mvY: 1, showLegend: false });
  if (kind === 'nested') Object.assign(g, { type: 'nested', palette: 'greys', errorBar: 'sd', showLegend: false, pointColor: 'match' });
  return g;
}

function baseGraph(kind: 'column' | 'grouped'): GraphSpec {
  return {
    type: kind === 'column' ? 'dot' : 'bar',
    errorBar: kind === 'column' ? 'sd' : 'sem',
    errorDirection: 'both',
    showPoints: true,
    pointSize: 7,
    pointShape: 'circle',
    pointColor: kind === 'column' ? 'darker' : 'black',
    barWidth: 0.62,
    fillOpacity: 1,
    fillMode: 'filled',
    borderColor: 'black',
    lineWidth: 1.5,
    palette: kind === 'column' ? 'okabe_ito' : 'wt_ko',
    colorOverrides: {},
    title: '',
    xTitle: '',
    yTitle: kind === 'column' ? 'Response (units)' : 'Response (units)',
    yMin: null,
    yMax: null,
    yTick: null,
    widthCm: kind === 'column' ? 8 : 11,
    heightCm: 8,
    fontSize: 12,
    fontFamily: 'Arial, Helvetica, sans-serif',
    boldTitles: true,
    axisStyle: 'offset',
    xLabelAngle: 0,
    showSig: true,
    sigStyle: 'stars',
    showNs: false,
    showLegend: true,
    whiskers: 'minmax',
    xMin: null,
    xMax: null,
    xTick: null,
    xLog: false,
    xyPoints: 'mean',
    connect: false,
    showFit: true,
    survPercent: true,
    showCensor: true,
    showCIBand: false,
    stacked: false,
    percent: false,
    seriesStyle: {},
    seriesOrder: null,
    valueLabels: 'none',
    sigMode: 'brackets',
    yLog: false,
    yMinor: false,
    yDecimals: null,
    yPrefix: '',
    ySuffix: '',
    grid: 'none',
    frame: false,
    axisColor: '#111111',
    donut: false,
    pieLabels: 'percent',
    mvX: 0,
    mvY: 1
  };
}

export function emptyParts(): PartsData {
  return { kind: 'parts', categories: ['Category A', 'Category B', 'Category C'], values: [null, null, null] };
}
export function emptyMultiVar(): MultiVarData {
  return { kind: 'multivar', vars: ['Variable A', 'Variable B', 'Variable C'], values: [[], [], []] };
}
export function emptyNested(units = 3): NestedData {
  return { kind: 'nested', groups: ['Control', 'Treated'], units: [Array.from({ length: units }, (_, i) => `Animal ${i + 1}`), Array.from({ length: units }, (_, i) => `Animal ${units + i + 1}`)], values: [Array.from({ length: units }, () => []), Array.from({ length: units }, () => [])] };
}
export function sampleParts(): PartsData {
  return { kind: 'parts', categories: ['Pyramidal', 'PV+', 'SST+', 'VIP+', 'Other'], values: [412, 88, 61, 37, 22] };
}
export function sampleMultiVar(): MultiVarData {
  return {
    kind: 'multivar', vars: ['Age (weeks)', 'Weight (g)', 'Dose (mg/kg)', 'Freezing (%)', 'Responder (1/0)'],
    values: [
      [8, 10, 12, 9, 14, 11, 13, 10, 8, 12, 15, 9, 11, 14, 13, 10],
      [22, 25, 28, 23, 31, 26, 29, 24, 21, 27, 32, 23, 25, 30, 28, 24],
      [1, 2, 3, 1, 3, 2, 3, 2, 1, 2, 3, 1, 2, 3, 3, 1],
      [12, 24, 38, 15, 45, 26, 40, 22, 10, 30, 47, 14, 27, 42, 36, 16],
      [0, 0, 1, 0, 1, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0]
    ]
  };
}
export function sampleNested(): NestedData {
  return {
    kind: 'nested', groups: ['Vehicle', 'Drug'],
    units: [['Mouse 1', 'Mouse 2', 'Mouse 3', 'Mouse 4'], ['Mouse 5', 'Mouse 6', 'Mouse 7', 'Mouse 8']],
    values: [
      [[21, 24, 19, 22, 25], [28, 26, 30, 27, 29], [18, 20, 17, 21, 19], [24, 23, 26, 25, 22]],
      [[33, 35, 31, 36, 34], [29, 31, 28, 30, 32], [38, 36, 40, 37, 39], [31, 34, 32, 30, 33]]
    ]
  };
}

export function emptyXY(): XYData {
  return { kind: 'xy', xName: 'X', x: Array(8).fill(null), series: ['Data set A', 'Data set B'], reps: 3, values: Array.from({ length: 8 }, () => [[null, null, null], [null, null, null]]) };
}

export function emptyContingency(): ContingencyData {
  return { kind: 'contingency', rows: ['Group 1', 'Group 2'], cols: ['Outcome 1', 'Outcome 2'], counts: [[null, null], [null, null]] };
}

export function emptySurvival(): SurvivalData {
  return { kind: 'survival', timeName: 'Days', time: Array(10).fill(null), groups: ['Group A', 'Group B'], values: Array.from({ length: 10 }, () => [null, null]) };
}

export function sampleXY(): XYData {
  const conc = [1e-9, 3e-9, 1e-8, 3e-8, 1e-7, 3e-7, 1e-6, 3e-6, 1e-5];
  const a = [[3, 5, 2], [9, 12, 8], [24, 21, 27], [48, 52, 45], [71, 75, 69], [88, 85, 91], [95, 97, 93], [98, 99, 97], [99, 100, 98]];
  const b = [[1, 2, 3], [3, 4, 2], [7, 9, 6], [15, 18, 13], [32, 29, 35], [57, 60, 54], [79, 82, 76], [92, 90, 94], [97, 98, 95]];
  return { kind: 'xy', xName: 'Agonist (M)', x: conc, series: ['Agonist', 'Agonist + antagonist'], reps: 3, values: conc.map((_, i) => [a[i], b[i]]) };
}

export function sampleContingency(): ContingencyData {
  return { kind: 'contingency', rows: ['Treated', 'Placebo'], cols: ['Responded', 'No response'], counts: [[28, 12], [14, 26]] };
}

export function sampleSurvival(): SurvivalData {
  const wt = [[12, 1], [18, 0], [21, 1], [25, 1], [30, 0], [34, 1], [40, 1], [45, 0], [52, 1], [60, 0]];
  const ko = [[5, 1], [8, 1], [9, 0], [11, 1], [14, 1], [16, 1], [19, 0], [22, 1], [27, 1], [31, 1]];
  const time = [...wt.map((r) => r[0]), ...ko.map((r) => r[0])];
  const values = [...wt.map((r) => [r[1], null]), ...ko.map((r) => [null, r[1]])];
  return { kind: 'survival', timeName: 'Days', time, groups: ['Wild type', 'Knockout'], values };
}

export function defaultAnalysis(kind: TableKind): AnalysisRequest | null {
  if (kind === 'survival') return { test: 'survival' };
  if (kind === 'contingency') return { test: 'fisher' };
  if (kind === 'nested') return { test: 'nested' };
  if (kind === 'parts') return { test: 'fraction' };
  return null;
}

export function emptyTable(kind: TableKind, opts: { reps?: number } = {}): TableData {
  switch (kind) {
    case 'column': return emptyColumn();
    case 'grouped': { const g = emptyGrouped(); if (opts.reps) { g.reps = opts.reps; g.values = g.rows.map(() => g.cols.map(() => Array(opts.reps).fill(null))); } return g; }
    case 'xy': { const x = emptyXY(); if (opts.reps) { x.reps = opts.reps; x.values = x.x.map(() => x.series.map(() => Array(opts.reps).fill(null))); } return x; }
    case 'contingency': return emptyContingency();
    case 'survival': return emptySurvival();
    case 'parts': return emptyParts();
    case 'multivar': return emptyMultiVar();
    case 'nested': return emptyNested(opts.reps ?? 3);
  }
}

export function sampleTable(kind: TableKind): TableData {
  switch (kind) {
    case 'column': return sampleColumn();
    case 'grouped': return sampleGrouped();
    case 'xy': return sampleXY();
    case 'contingency': return sampleContingency();
    case 'survival': return sampleSurvival();
    case 'parts': return sampleParts();
    case 'multivar': return sampleMultiVar();
    case 'nested': return sampleNested();
  }
}

export function emptyColumn(): ColumnData {
  return { kind: 'column', groups: ['Group A', 'Group B', 'Group C'], values: [[], [], []] };
}

export function emptyGrouped(): GroupedData {
  return {
    kind: 'grouped', rows: ['Row 1', 'Row 2', 'Row 3'], cols: ['Group A', 'Group B'], reps: 3,
    rowFactor: 'Row factor', colFactor: 'Column factor',
    values: [0, 1, 2].map(() => [[null, null, null], [null, null, null]])
  };
}

export function sampleColumn(): ColumnData {
  return {
    kind: 'column',
    groups: ['Vehicle', 'Drug 1 mg/kg', 'Drug 5 mg/kg'],
    values: [
      [4.2, 5.1, 3.9, 4.8, 5.0, 4.4, 4.6, 3.8],
      [5.4, 6.1, 5.0, 5.9, 6.4, 5.2, 5.7, 6.0],
      [6.9, 7.8, 7.1, 8.2, 7.4, 6.6, 7.9, 7.3]
    ]
  };
}

export function sampleGrouped(): GroupedData {
  return {
    kind: 'grouped',
    rows: ['Day 1', 'Day 2', 'Day 3', 'Day 4'],
    cols: ['Wild type', 'Knockout'],
    reps: 4,
    rowFactor: 'Training day',
    colFactor: 'Genotype',
    values: [
      [[52, 48, 55, 50], [51, 54, 49, 47]],
      [[38, 41, 35, 40], [47, 50, 44, 49]],
      [[27, 24, 30, 26], [42, 39, 45, 40]],
      [[18, 21, 16, 19], [37, 33, 40, 36]]
    ]
  };
}

export function newSheet(name: string, data: TableData, yTitle?: string, extra?: Partial<Sheet>): Sheet {
  const graph = defaultGraph(data.kind);
  if (yTitle) graph.yTitle = yTitle;
  return { id: uid(), name, data, graph, analysis: defaultAnalysis(data.kind), result: null, resultError: null, notes: '', excluded: [], ...extra };
}

// Made-up numbers
export function sampleProject(): Sheet[] {
  const a = newSheet('Dose response', sampleColumn(), 'Freezing (%)', { analysis: { test: 'anova1', posthoc: 'tukey', family: 'all' } });
  const b = newSheet('Water maze', sampleGrouped(), 'Escape latency (s)', { analysis: { test: 'anova2', posthoc: 'sidak', family: 'within_rows' } });
  b.graph.type = 'bar';
  b.graph.xTitle = 'Training day';
  const c = newSheet('Receptor assay', sampleXY(), 'Response (% of max)', { analysis: { test: 'xy', analysis: 'nonlinear', model: 'fpl', xLog: true } });
  Object.assign(c.graph, { xLog: true, xTitle: 'Agonist (M)' });
  const d = newSheet('Survival', sampleSurvival());
  const e = newSheet('Responders', sampleContingency());
  const f = newSheet('Interneuron counts', sampleParts());
  const g = newSheet('Behaviour variables', sampleMultiVar(), undefined, { analysis: { test: 'multivar', analysis: 'correlation_matrix' } });
  Object.assign(g.graph, { xTitle: 'Dose (mg/kg)', yTitle: 'Freezing (%)', mvX: 2, mvY: 3 });
  const h = newSheet('Spine density (nested)', sampleNested(), 'Spines per 10 µm');
  // two analyses of one table: each group against zero (marked #) and the groups against each other (marked *)
  const di = newSheet('Discrimination index', { kind: 'column', groups: ['Control', 'Knockout'], values: [[0.29, 0.4, 0.39, 0.48, 0.52, 0.31, 0.34, 0.44, 0.59, 0.45, 0.35], [0.12, -0.04, -0.26, 0.14, 0.02, 0.32, 0.07, 0.08, -0.03, 0.04, 0.07, 0.18]] },
    'Discrimination index', { analysis: { test: 'unpaired_t', columns: [0, 1] } });
  di.extra = [{ id: uid(), analysis: { test: 'one_sample', mu: 0 }, result: null, resultError: null, mark: { show: true, symbol: '#' } }];
  return [a, b, c, d, e, f, g, h, di];
}

/** Values of each group in a column table, for the graph and R. */
export function columnGroups(d: ColumnData) {
  return d.groups.map((name, i) => ({ name, values: d.values[i] ?? [] }));
}
