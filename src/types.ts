export type Cell = number | null;

/** Column table: one column per group, replicates down the rows. values[col][row] */
export interface ColumnData {
  kind: 'column';
  groups: string[];
  values: Cell[][];
  /** entered as mean, SD (or SEM) and N: values[i][0] is the mean, err[i] the SD or SEM, n[i] the N */
  summary?: { error: 'sd' | 'sem'; err: Cell[]; n: Cell[] };
  /** calculated columns: a formula per column (null = typed values), see model/formula.ts */
  formulas?: (string | null)[];
}

/** Grouped table: row groups × column groups, each cell holds replicates. values[row][col][rep] */
export interface GroupedData {
  kind: 'grouped';
  rows: string[];
  cols: string[];
  reps: number;
  rowFactor: string;
  colFactor: string;
  values: Cell[][][];
  /** pre-averaged data ("mean, SD/SEM, N" formats): values hold the means; err[row][col] the error, n[row][col] the N */
  summary?: { error: 'sd' | 'sem'; err: Cell[][]; n?: Cell[][] };
}

/** XY table: one X column, Y data sets with replicates. values[row][series][rep] */
export interface XYData {
  kind: 'xy';
  xName: string;
  x: Cell[];
  /** X entered as dates (stored as days since xOrigin), clock times or durations (stored as hours) */
  xFormat?: 'number' | 'date' | 'time' | 'elapsed';
  /** day 0 for date X values, "YYYY-MM-DD" */
  xOrigin?: string;
  series: string[];
  reps: number;
  values: Cell[][][];
}

/** Contingency table: rows are groups, columns are outcomes, cells are counts. counts[row][col] */
export interface ContingencyData {
  kind: 'contingency';
  rows: string[];
  cols: string[];
  counts: Cell[][];
}

/** Survival table: time in X, one column per group with 1 = event, 0 = censored. values[row][group] */
export interface SurvivalData {
  kind: 'survival';
  timeName: string;
  time: Cell[];
  groups: string[];
  values: Cell[][];
}

/** Parts of whole: one value per category (pie / donut chart). */
export interface PartsData {
  kind: 'parts';
  categories: string[];
  values: Cell[];
}

/** Multiple variables: each column is a variable, each row an individual. values[var][row] */
export interface MultiVarData {
  kind: 'multivar';
  vars: string[];
  values: Cell[][];
  /** text columns (subject IDs, group names…) used as factors in mixed models; one array of rows per column */
  labels?: { name: string; values: (string | null)[] }[];
  /** numeric variables to treat as categories (e.g. animal numbers) */
  factors?: number[];
  /** calculated columns: a formula per variable (null = typed values), see model/formula.ts */
  formulas?: (string | null)[];
}

/** Nested: groups (treatments) → subcolumns (experimental units) → rows (technical replicates). values[group][unit][row] */
export interface NestedData {
  kind: 'nested';
  groups: string[];
  units: string[][];
  values: Cell[][][];
}

export type TableData = ColumnData | GroupedData | XYData | ContingencyData | SurvivalData | PartsData | MultiVarData | NestedData;
export type TableKind = TableData['kind'];

export type ColumnGraphType = 'bar' | 'dot' | 'box' | 'violin' | 'meanerr' | 'paired' | 'raster' | 'histogram' | 'qq' | 'estimation';
export type GroupedGraphType = 'bar' | 'dot' | 'heatmap' | 'lines';
export type OtherGraphType = 'xy' | 'survival' | 'contingency' | 'pie' | 'multivar' | 'nested';
export type ErrorBar = 'sd' | 'sem' | 'ci95' | 'range' | 'iqr' | 'none';

export interface SeriesStyle {
  shape?: PointShape; size?: number; hidden?: boolean;
  /** colour of this data set's points, independent of its bar/box colour */ pointColor?: string;
  /** outline of this data set's points */ pointBorder?: string;
  /** this data set's bar/box/violin fill strength, 0–1 (overrides the graph's) */ fillOpacity?: number;
  /** outline of this data set's bar, box or violin */ borderColor?: string;
  /** this data set's error bars */ errorColor?: string;
  /** the line joining this data set's points across rows */ lineColor?: string;
}
export type PointShape = 'circle' | 'square' | 'triangle' | 'diamond' | 'triangle-down' | 'hexagon' | 'star' | 'cross' | 'plus'
  | 'circle-open' | 'square-open' | 'triangle-open' | 'diamond-open' | 'triangle-down-open' | 'hexagon-open' | 'star-open';

/** Free text placed anywhere on a graph; x and y are fractions of the graph's width and height. */
export interface GraphNote { id: string; text: string; x: number; y: number; size?: number; bold?: boolean; italic?: boolean; color?: string; anchor?: 'start' | 'middle' | 'end' }

export type FillPattern = 'none' | 'diagonal' | 'diagonal-back' | 'cross' | 'horizontal' | 'vertical' | 'dots';
export interface BarOverride { fill?: string; border?: string; pattern?: FillPattern; fillOpacity?: number; outline?: boolean; pointColor?: string; pointShape?: PointShape; pointSize?: number; errorColor?: string }

export interface GraphSpec {
  type: ColumnGraphType | GroupedGraphType | OtherGraphType;
  errorBar: ErrorBar;
  errorDirection: 'both' | 'up';
  showPoints: boolean;
  pointSize: number;
  pointShape: PointShape;
  pointColor: 'black' | 'match' | 'white' | 'darker' | 'custom';
  barWidth: number; // 0..1 of the band
  /** where bars start: at Y = 0 (default) or at the bottom of the Y axis */
  barBase?: 'zero' | 'axis';
  /** draw a line at Y = 0 when the axis goes below zero (default on for bar graphs) */
  zeroLine?: boolean;
  /** code mode: this graph drawn by the user's R code instead of by Tessera */
  rPlot?: { code: string; image?: string; width: number; height: number; on: boolean; /** true when the code is Tessera's own (not edited), so the picture is redrawn whenever the graph's settings change */ auto?: boolean; /** which of Tessera's two versions the code is (or was edited from): ordinary ggplot2, or the exact copy (unset = exact) */ style?: 'short' | 'exact' };
  /** frequency histogram: bin width (unset = automatic), first bin edge, and what the bars show */
  histBin?: number | null;
  histStart?: number | null;
  histMode?: 'count' | 'percent' | 'cumulative';
  /** the Y title of the measurement, kept while a histogram or QQ plot shows it on other axes */
  measureTitle?: string;
  /** how the line at Y = 0 is drawn */
  zeroLineStyle?: 'solid' | 'dotted';
  fillOpacity: number;
  fillMode: 'filled' | 'outline';
  borderColor: 'black' | 'match';
  lineWidth: number;
  palette: string;
  colorOverrides: Record<string, string>;
  title: string;
  xTitle: string;
  yTitle: string;
  yMin: number | null;
  yMax: number | null;
  yTick: number | null;
  widthCm: number;
  heightCm: number;
  fontSize: number;
  fontFamily: string;
  /** a title's own font, size (× the graph's font size), weight and slant */
  titleStyles?: Partial<Record<'x' | 'y' | 'title', { family?: string; scale?: number; bold?: boolean; italic?: boolean }>>;
  boldTitles: boolean;
  axisStyle: 'offset' | 'standard';
  xLabelAngle: 0 | 45 | 90;
  /** extra rows of labels under the X axis, e.g. { label: 'Drug', values: { Vehicle: '−', Treated: '+' } } (keyed by column name) */
  xRows?: { label: string; values: Record<string, string> }[];
  /** column graphs: a wider gap after these positions (0-based, left to right), to group columns in pairs */
  gapsAfter?: number[];
  /** how individual points are spread sideways: 'swarm' (no overlap) or 'column' (narrow scatter, as in many journals) */
  pointSpread?: 'swarm' | 'column';
  showSig: boolean;
  sigStyle: 'stars' | 'p' | 'both';
  showNs: boolean;
  showLegend: boolean;
  whiskers: 'minmax' | 'tukey';
  // XY graphs
  xMin: number | null;
  xMax: number | null;
  xTick: number | null;
  xLog: boolean;
  xyPoints: 'mean' | 'all';
  connect: boolean;
  showFit: boolean;
  /** shaded band around a fitted curve: 95% confidence band or 95% prediction band */
  fitBand?: 'none' | 'ci' | 'pi';
  /** draw the second equation of a model comparison as a dashed curve */
  showModel2?: boolean;
  // survival graphs
  survPercent: boolean;
  showCensor: boolean;
  showCIBand: boolean;
  // contingency graphs
  stacked: boolean;
  percent: boolean;
  // per data set appearance and order
  seriesStyle: Record<string, SeriesStyle>;
  /** text added on the graph */
  notes?: GraphNote[];
  /** a custom colour for all points (used when pointColor is 'custom') */
  pointCustom?: string;
  /** settings that "Journal style" replaced, so it can be switched off again */
  beforeJournal?: Partial<GraphSpec>;
  /** internal: leave the points, error bars and joining lines out of an XY picture, because the R code draws them from the data */
  marksInR?: boolean;
  /** before-after graphs: the group's mean and error bar, beside the points or on them (default: not shown) */
  pairedMean?: 'none' | 'beside' | 'on';
  /** before-after graphs: move points of nearly equal value sideways so none hides another */
  pairedNudge?: boolean;
  seriesOrder: string[] | null;
  // annotations
  valueLabels: 'none' | 'mean' | 'median' | 'n';
  sigMode: 'brackets' | 'letters';
  // axes
  yLog: boolean;
  yMinor: boolean;
  yDecimals: number | null;
  yPrefix: string;
  ySuffix: string;
  grid: 'none' | 'y' | 'xy';
  frame: boolean;
  axisColor: string;
  // pie / donut
  donut: boolean;
  pieLabels: 'percent' | 'value' | 'none';
  // multiple variables scatter
  mvX: number;
  mvY: number;
  /** scatter, bubble (point size from a third variable) or volcano (fold change vs. P value) */
  mvPlot?: 'scatter' | 'bubble' | 'volcano';
  mvSize?: number;
  /** volcano plot thresholds: |X| above this and P below volcanoP count as hits */
  volcanoFC?: number;
  volcanoP?: number;
  /** PCA graph: scores, biplot (scores with loading arrows), scree plot or loadings */
  pcaPlot?: 'scores' | 'biplot' | 'scree' | 'loadings';
  /** survival: table of the number of subjects still at risk under the X axis */
  showAtRisk?: boolean;
  /** column and grouped graphs: categories on the Y axis, values along X */
  horizontal?: boolean;
  /** a break in the value axis: values between from and to are cut out */
  yBreak?: { from: number; to: number } | null;
  /** where the legend was dragged to: its top-left corner as fractions of the plot area (unset = right of the plot) */
  legendPos?: { x: number; y: number } | null;
  /** single legend entries moved away from their place in the list (fractions of the plot area) */
  legendItems?: Record<string, { x: number; y: number }>;
  /** a white box with a thin border behind the legend */
  legendBox?: boolean;
  /** XY graphs: data sets plotted against a second Y axis on the right */
  rightSeries?: string[];
  y2Title?: string;
  y2Min?: number | null;
  y2Max?: number | null;
  /** significance brackets: tip length (px), line width (× graph line width), gap between stacked brackets (× default), label size (× font size) */
  bracket?: {
    tip?: number; width?: number; gap?: number; font?: number;
    /** distance between the data and the first bracket (× usual) */
    offset?: number;
    /** distance of symbols such as # above their column (× usual) */
    markGap?: number;
    /** space between a bracket and its label (px) */
    labelGap?: number;
    /** shorten each bracket at both ends (px) */
    inset?: number;
  };
  /** brackets and symbols the user dragged up or down: key → shift as a fraction of the plot height (up is positive) */
  sigShift?: Record<string, number>;
  /** brackets that are left out, by the two groups they join (model/brackets.ts pairKey) */
  sigHide?: string[];
  /** symbols above one column (one-sample tests) that were dragged sideways: key → place between the left (−1) and the right edge (1) of the column */
  sigSide?: Record<string, number>;
  /** join the means of neighbouring columns (column graphs) or of the same data set across rows (grouped graphs) */
  connectMeans?: boolean;
  /** the user ticked or unticked Connect means themselves */
  connectMeansChosen?: boolean;
  /** grouped bar graphs: bars side by side, stacked, or stacked to 100% */
  stack?: 'none' | 'stacked' | 'percent';
  /** one data point drawn differently: key "<column>:<row>" (column tables) */
  pointOverrides?: Record<string, { color?: string; shape?: PointShape; label?: string; size?: number }>;
  /** single bars formatted on their own, keyed "dataSetIndex:rowIndex" (row 0 in column tables) */
  barOverrides?: Record<string, BarOverride>;
  /** text next to points: none, the row number, or the row titles/labels given per point */
  pointLabels?: 'none' | 'row' | 'custom';
  /** heat maps: colour scale */
  heatPalette?: 'viridis' | 'magma' | 'blues' | 'rdbu';
}

export interface AnalysisRequest {
  test: string;
  posthoc?: string;
  family?: string;
  columns?: number[];
  control?: number;
  analysis?: string; // XY: linear | correlation | nonlinear
  model?: string; // XY nonlinear model
  xLog?: boolean; // XY: fit against log10(X)
  yates?: boolean;
  sphericity?: boolean;
  mu?: number; // one-sample tests
  rm?: boolean; // grouped: subcolumns are matched subjects
  rmMethod?: 'glm' | 'reml';
  rmBoth?: boolean; // grouped RM: the same subjects (subcolumn k) appear in every row and every column // grouped RM: classic ANOVA on complete subjects or a mixed model using every value
  correction?: string; // multiple t tests
  welch?: boolean;
  /** multiple t tests: pair the values of the two data sets by subcolumn (same subject) */
  paired?: boolean;
  /** multiple t tests: Wilcoxon matched-pairs (paired) or Mann-Whitney instead of t tests */
  nonparametric?: boolean;
  y?: number; // multiple variables: dependent variable index
  x?: number[]; // multiple variables: independent variable indices
  k?: number; // clusters
  formula?: string; // mixed model, e.g. Score ~ Group * Day + (1 | Mouse)
  factors?: number[]; // mixed model: numeric columns treated as categories
  glmFamily?: 'gaussian' | 'binomial' | 'poisson' | 'lognormal' | 'gamma' | 'negbin';
  /** a model built by clicking (outcome, type, explanatory variables, clusters) */
  modelSpec?: import('./model/modelSpec').ModelSpec;
  modelCompare?: string;
  modelBy?: string;
  modelAdjust?: string;
  unknowns?: number[]; // XY: Y values to interpolate
  baseline?: number; // XY: area under the curve
  /** curve fit: the user's own equation ("Y = A*exp(-K*X) + C") and its starting values */
  equation?: string;
  eqStarts?: number[];
  /** curve fit: per-parameter rules — fit freely, hold constant, share across data sets, or keep above/below a value */
  constraints?: { param: string; mode: 'fit' | 'constant' | 'shared' | 'gt' | 'lt' | 'setname'; value?: number }[];
  weighting?: 'none' | 'y2' | 'y' | 'x2' | 'sd';
  /** curve fit: compare a parameter between data sets, or this equation with another */
  compare?: { kind: 'none' | 'param' | 'model'; param?: string; model2?: string; equation2?: string };
  tests?: string[]; // normality tests to run: dagostino | anderson | shapiro | ks
  lognormal?: boolean; // also test log-transformed values
  /** compare only these pairs of columns after an ANOVA (column indices) */
  pairs?: [number, number][];
  /** code mode: the user's own R code for this analysis, and the brackets it produced (a `marks` data frame) */
  code?: string;
  codeMarks?: Comparison[];
}

export interface Comparison {
  a: string;
  b: string;
  ai: number;
  bi: number;
  wi?: number;
  within?: string;
  diff: number | null;
  ci_low: number | null;
  ci_high: number | null;
  p: number | null;
  p_adj: number | null;
  /** text drawn on the bracket instead of stars (from code mode) */
  label?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnalysisResult = any;


/** How an analysis is marked on the graph. */
export interface GraphMark {
  show: boolean;
  /** symbol used in place of * (e.g. # or †); 'p' shows P values */
  symbol: string;
}

/** An additional analysis of the same data table (a table can have several). */
export interface AnalysisSlot {
  id: string;
  analysis: AnalysisRequest;
  result: AnalysisResult | null;
  resultError: string | null;
  mark: GraphMark;
}

export interface Sheet {
  id: string;
  name: string;
  data: TableData;
  graph: GraphSpec;
  analysis: AnalysisRequest | null;
  result: AnalysisResult | null;
  resultError: string | null;
  notes: string;
  /** keys of values excluded from graphs and analyses (still shown in the table) */
  excluded?: string[];
  /** further analyses of this table; each can be marked on the graph with its own symbol */
  /** the order of the result cards (analysis ids), as the user arranged them */
  cardOrder?: string[];
  extra?: AnalysisSlot[];
  /** how the main analysis is marked on the graph */
  mark?: GraphMark;
  /** further graphs of the same table; the one in use is in `graph` and its place in this list is viewIndex */
  /** made as a table of repeated measurements of the same subjects: tests for that are suggested first */
  repeated?: boolean;
  views?: { name: string; graph: GraphSpec }[];
  viewIndex?: number;
  /** one of Tessera's example experiments, untouched (removed when the user adds their own) */
  example?: boolean;
  /** a CSV/Excel file this table is read from and kept up to date with */
  link?: import('./components/ImportDialog').FileLink;
}

export interface Project {
  format: 'tessera';
  version: 1;
  sheets: Sheet[];
  layouts?: import('./model/layout').FigureLayout[];
  /** what the significance symbols mean (cut-offs, ≤ or <, adjusted or unadjusted P) */
  starScale?: import('./model/starScale').StarScale;
  /** colour palettes made by the user that this project uses */
  palettes?: import('./palettes').Palette[];
}

export type View = 'data' | 'results' | 'graph' | 'layout';

export type Selection =
  | { kind: 'legend' }
  | { kind: 'point'; group: number; row: number }
  | { kind: 'group'; index: number }
  /** one bar (or box, violin…) of a data set: in grouped tables, the data set's bar in one row */
  | { kind: 'bar'; group: number; row: number }
  | { kind: 'title' }
  | { kind: 'xaxis' }
  | { kind: 'yaxis' }
  | { kind: 'sig' }
  | { kind: 'note'; id: string }
  | null;
