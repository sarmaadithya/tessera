// The short version of a graph's R code: ordinary ggplot2, drawn from the table (`d` and `long`), the way a person
// would write it. Colours, order, error bars, axis titles and brackets follow Tessera; the fine layout is ggplot2's.
// Graphs that ggplot2 can't draw in a few lines return null, and only the exact copy (rexact.ts) is offered.
import type { Sheet } from '../types';
import { groupColor } from '../palettes';
import { columnMarks, visibleOrder } from '../graph/GraphSVG';
import { niceBin } from '../graph/ColumnExtras';
import { EQUATIONS } from './equations';
import { tableForR } from '../components/Tools';
import { effectiveData } from './extract';
import { rSafe, hex6 } from './svg2r';

const q = (s: string) => JSON.stringify(s ?? '');
const n = (v: number) => String(Number(v.toPrecision(5)));
const vec = (xs: (string | number)[]) => (xs.length === 1 ? '' : 'c(') + xs.map((x) => (typeof x === 'number' ? n(x) : q(x))).join(', ') + (xs.length === 1 ? '' : ')');
const plain = (s: string) => rSafe((s ?? '').replace(/\^([^^]+)\^/g, '$1').replace(/_([^_]+)_/g, '$1'));
const PCH: Record<string, number> = { circle: 21, square: 22, diamond: 23, triangle: 24, 'triangle-down': 25 };

/** the mean (or median) with its error bar, as a function for stat_summary() */
function errorFun(g: Sheet['graph']): { def: string; name: string; centre: string } {
  const up = g.errorDirection === 'up';
  const centre = g.errorBar === 'iqr' ? 'median' : 'mean';
  if (g.errorBar === 'none') return { def: '', name: '', centre };
  if (g.errorBar === 'sem' && !up) return { def: '', name: 'mean_se', centre }; // ggplot2's own
  const half: Record<string, string> = { sd: 'sd(v)', sem: 'sd(v) / sqrt(length(v))', ci95: 'qt(0.975, length(v) - 1) * sd(v) / sqrt(length(v))' };
  const what: Record<string, [string, string]> = { sd: ['mean_sd', 'the mean and SD'], sem: ['mean_sem', 'the mean and SEM'], ci95: ['mean_ci', 'the mean and its 95% confidence interval'], range: ['mean_range', 'the mean, smallest and largest value'], iqr: ['median_iqr', 'the median and quartiles'] };
  const [name, words] = what[g.errorBar] ?? what.sd;
  const qt = (p: number) => `quantile(v, ${p}, type = 6, names = FALSE)`;
  const lo = up ? `${centre}(v)` : g.errorBar === 'range' ? 'min(v)' : g.errorBar === 'iqr' ? qt(0.25) : `mean(v) - ${half[g.errorBar]}`;
  const hi = g.errorBar === 'range' ? 'max(v)' : g.errorBar === 'iqr' ? qt(0.75) : `mean(v) + ${half[g.errorBar]}`;
  return { def: `# ${words}\n${name} <- function(v) data.frame(y = ${centre}(v), ymin = ${lo}, ymax = ${hi})\n`, name, centre };
}

const pointFill = (g: Sheet['graph']) => (g.pointColor === 'black' ? '"black"' : g.pointColor === 'white' ? '"white"' : g.pointColor === 'custom' && g.pointCustom ? q(hex6(g.pointCustom)) : null);
const ptSize = (g: Sheet['graph'], k = 1) => n(Math.round(g.pointSize * 0.2 * k * 10) / 10);
const line = (g: Sheet['graph']) => n(Math.round(g.lineWidth * 0.47 * 100) / 100);

function theme(g: Sheet['graph'], opts: { legend: boolean; angle?: boolean; title?: boolean }) {
  const parts: string[] = [];
  if (!opts.legend) parts.push('legend.position = "none"'); else parts.push('legend.title = element_blank()');
  parts.push('axis.text = element_text(colour = "black")');
  if (opts.angle && g.xLabelAngle) parts.push(`axis.text.x = element_text(angle = ${g.xLabelAngle}, hjust = 1${g.xLabelAngle === 90 ? ', vjust = 0.5' : ''})`);
  if (g.boldTitles) parts.push('axis.title = element_text(face = "bold")');
  if (g.title) parts.push('plot.title = element_text(hjust = 0.5)');
  return [`  theme_classic(base_size = ${n(Math.round(g.fontSize * 0.75 * 10) / 10)})`, `  theme(${parts.join(', ')})`];
}
const labs = (g: Sheet['graph'], x = g.xTitle, y = g.yTitle) => `  labs(x = ${x ? q(plain(x)) : 'NULL'}, y = ${y ? q(plain(y)) : 'NULL'}${g.title ? `, title = ${q(plain(g.title))}` : ''})`;
/** the Y axis, only where the person changed it (or bars should stand on the axis) */
function yScale(g: Sheet['graph'], bars: boolean): string[] {
  const out: string[] = [];
  if (g.yLog) out.push('  scale_y_log10()');
  else if (g.yMin !== null || g.yMax !== null || bars) {
    const breaks = g.yTick && g.yMin !== null && g.yMax !== null ? `breaks = seq(${n(g.yMin)}, ${n(g.yMax)}, by = ${n(g.yTick)}), ` : '';
    if (bars && g.yMin === null && g.yMax === null) out.push('  scale_y_continuous(expand = expansion(mult = c(0, 0.05)))');
    else if (breaks) out.push(`  scale_y_continuous(${breaks}expand = expansion(mult = c(0, 0.02)))`);
  }
  if (!g.horizontal && (g.yMin !== null || g.yMax !== null)) out.push(`  coord_cartesian(ylim = c(${g.yMin === null ? 'NA' : n(g.yMin)}, ${g.yMax === null ? 'NA' : n(g.yMax)}), clip = "off")`);
  return out;
}
const heatScale = (g: Sheet['graph'], name: string) => (g.heatPalette === 'magma' ? `  scale_fill_viridis_c(option = "magma", name = ${name})` : g.heatPalette === 'blues' ? `  scale_fill_gradient(low = "#f7fbff", high = "#08306b", name = ${name})`
  : g.heatPalette === 'rdbu' ? `  scale_fill_gradient2(low = "#2166ac", mid = "white", high = "#b2182b", name = ${name})` : `  scale_fill_viridis_c(name = ${name})`);
const plus = (layers: (string | string[] | null | false)[]) => layers.flat().filter(Boolean).join(' +\n');

export function simpleGgplot(raw: Sheet): string | null {
  const sheet: Sheet = { ...raw, data: effectiveData(raw), excluded: [] };
  switch (sheet.data.kind) {
    case 'column': case 'grouped': case 'nested': return byGroup(sheet);
    case 'xy': return xy(sheet);
    case 'survival': return survival(sheet);
    case 'contingency': return counts(sheet);
    case 'parts': return shares(sheet);
    case 'multivar': return variables(sheet);
  }
}

function byGroup(sheet: Sheet): string | null {
  const g = sheet.graph, d = sheet.data as Extract<Sheet['data'], { kind: 'column' | 'grouped' | 'nested' }>;
  const grouped = d.kind === 'grouped', nested = d.kind === 'nested';
  const names = grouped ? d.cols : d.groups;
  if (new Set(names).size < names.length || (grouped && new Set(d.rows).size < d.rows.length)) return null;
  if (g.type === 'estimation' || g.yBreak) return null;
  const shown = visibleOrder(names, g).map((i) => names[i]);
  if (!shown.length) return null;
  const col = (name: string) => hex6(groupColor(g.palette, g.colorOverrides, name, names.indexOf(name)));
  const colours = `colours <- c(${shown.map((s) => `${q(s)} = ${q(col(s))}`).join(', ')})\n`;
  const err = errorFun(g), lw = line(g);
  const shape = PCH[g.pointShape.replace('-open', '')] ?? 21;
  const outline = g.fillMode === 'outline';

  if (d.kind !== 'nested' && d.summary) {
    // entered as means: draw those
    if (grouped || !['bar', 'meanerr', 'dot'].includes(g.type) || g.horizontal) return null;
    const E = d.summary.error;
    return `library(ggplot2)\n\n${colours}\n` + plus([`ggplot(d, aes(x = group, y = mean, fill = group))`, g.type === 'bar' ? `  geom_col(width = ${n(g.barWidth)}, colour = "black", linewidth = ${lw})` : null,
      `  geom_errorbar(aes(ymin = mean - ${E}, ymax = mean + ${E}), width = 0.25, linewidth = ${lw})`, g.type !== 'bar' ? `  geom_point(shape = ${shape}, size = ${ptSize(g, 1.6)})` : null,
      '  scale_fill_manual(values = colours)', yScale(g, g.type === 'bar'), labs(g), theme(g, { legend: false, angle: true })]) + '\n';
  }

  // the order on the graph, when it isn't the order of the table
  const reorder = shown.length < names.length || shown.some((s, i) => s !== names[i])
    ? `long <- long[long$group %in% names(colours), ]\nlong$group <- factor(long$group, levels = names(colours))   # the order on the graph\n` : '';
  const head = `library(ggplot2)\n\n${colours}${reorder}`;
  const fillScale = '  scale_fill_manual(values = colours)';

  if (g.type === 'heatmap') {
    return `library(ggplot2)\n\n# the mean of each cell\nmeans <- aggregate(value ~ row + group, data = long, FUN = mean)\n\n` + plus(['ggplot(means, aes(x = group, y = row, fill = value))', '  geom_tile()', '  scale_y_discrete(limits = rev)',
      heatScale(g, q(plain(g.yTitle))), labs(g, '', g.xTitle), `  theme_minimal(base_size = ${n(Math.round(g.fontSize * 0.75 * 10) / 10)})`]) + '\n';
  }
  if (g.type === 'histogram') {
    const all = (d as { values: (number | null)[][] }).values.flat().filter((v): v is number => typeof v === 'number');
    if (!all.length) return null;
    const lo = Math.min(...all), hi = Math.max(...all), w = g.histBin && g.histBin > 0 ? g.histBin : niceBin(lo, hi, all.length / shown.length);
    if (g.histMode === 'cumulative') return `${head.replace('long$group', 'long$group')}\n` + plus(['ggplot(long, aes(x = value, colour = group))', `  stat_ecdf(linewidth = ${lw})`, '  scale_y_continuous(labels = function(p) 100 * p)', '  scale_colour_manual(values = colours)', labs(g), theme(g, { legend: g.showLegend && shown.length > 1 })]) + '\n';
    const pct = g.histMode === 'percent';
    return `${head}\n` + plus([`ggplot(long, aes(x = value, fill = group${pct ? `, y = after_stat(density * width * 100)` : ''}))`, `  geom_histogram(binwidth = ${n(w)}, boundary = ${n(g.histStart ?? 0)}, position = "dodge", colour = "black")`, fillScale,
      yScale(g, true), labs(g), theme(g, { legend: g.showLegend && shown.length > 1 })]) + '\n';
  }
  if (g.type === 'qq') {
    return `${head}\n# if the values are normally distributed, the points follow the line\n` + plus(['ggplot(long, aes(sample = value, colour = group))', `  geom_qq(size = ${ptSize(g)})`, '  geom_qq_line()', '  scale_colour_manual(values = colours)', labs(g, 'Normal quantiles', (g.yTitle || '').replace(/^Actual: /, '')), theme(g, { legend: g.showLegend && shown.length > 1 })]) + '\n';
  }
  if (g.type === 'raster') {
    return `${head}\n` + plus(['ggplot(long, aes(x = value, y = group, colour = group))', '  geom_point(shape = "|", size = 5)', '  scale_y_discrete(limits = rev)', '  scale_colour_manual(values = colours)', labs(g, g.yTitle, g.xTitle), theme(g, { legend: false })]) + '\n';
  }

  const stack = grouped && g.type === 'bar' && g.stack && g.stack !== 'none' ? g.stack : null;
  const aligned = grouped && g.type === 'lines';                     // data sets share the position of their row
  const dodge = grouped && !stack && !aligned && shown.length > 1;   // data sets side by side within each row
  const D = 0.82, w = grouped ? Math.min(D, dodge ? D * Math.min(0.95, g.barWidth + 0.25) : g.barWidth) : g.barWidth;
  const pos = dodge ? `, position = position_dodge(${D})` : '';
  const aes = `aes(x = ${grouped ? 'row' : 'group'}, y = value, fill = group${dodge ? ', group = group' : ''})`;
  const layers: (string | string[] | null)[] = [`ggplot(long, ${aes})`];
  const pf = grouped && g.type === 'dot' ? null : pointFill(g); // grouped dots are told apart by their colour
  const err1 = err.name ? `  stat_summary(fun.data = ${err.name}, geom = "errorbar", width = ${g.type === 'bar' ? 0.25 : 0.2}, linewidth = ${lw}${pos})` : null;
  const showPts = g.type === 'dot' || nested || (g.showPoints && ['bar', 'box', 'violin'].includes(g.type));
  const jitter = dodge ? `position = position_jitterdodge(jitter.width = 0.15, jitter.height = 0, dodge.width = ${D})` : `position = position_jitter(width = ${g.pointSpread === 'column' ? 0.08 : 0.15}, height = 0)`;
  const points = nested ? `  geom_point(aes(fill = row), shape = ${shape}, size = ${ptSize(g)}, ${jitter})   # one colour per animal`
    : dodge && pf ? `  geom_point(aes(shape = group), size = ${ptSize(g)}, fill = ${pf}, ${jitter})`
      : `  geom_point(shape = ${shape}, size = ${ptSize(g)}${pf ? `, fill = ${pf}` : ''}, ${jitter})`;
  const centreLine = `  stat_summary(fun = ${err.centre}, fun.min = ${err.centre}, fun.max = ${err.centre}, geom = "crossbar", width = ${n(w * 0.7)}, linewidth = ${lw}, fill = NA${pos})`;

  if (stack) {
    layers.push(`  stat_summary(fun = mean, geom = "col", width = ${n(Math.min(0.9, g.barWidth))}, colour = "black", linewidth = ${lw}, position = ${stack === 'percent' ? 'position_fill' : 'position_stack'}(reverse = TRUE))`);
  } else if (g.type === 'bar') {
    layers.push(`  stat_summary(fun = ${err.centre}, geom = "col", width = ${n(w)}, ${outline ? 'aes(colour = group), fill = "white"' : 'colour = "black"'}, linewidth = ${lw}${pos})`, showPts && !nested ? points : null, err1);
  } else if (g.type === 'box') {
    layers.push(`  ${g.whiskers === 'tukey' ? 'geom_boxplot(' : 'geom_boxplot(coef = Inf, '}width = ${n(w)}, colour = "black", linewidth = ${lw}, outlier.shape = ${showPts || g.whiskers !== 'tukey' ? 'NA' : '19'}${pos})`, showPts ? points : null);
  } else if (g.type === 'violin') {
    layers.push(`  geom_violin(width = ${n(w)}, colour = "black", linewidth = ${lw}${pos})`, `  stat_summary(fun = median, geom = "point", shape = 95, size = 8${pos})   # the median`, showPts ? points : null);
  } else if (g.type === 'meanerr') {
    layers.push(err1, `  stat_summary(fun = ${err.centre}, geom = "point", shape = ${shape}, size = ${ptSize(g, 1.6)}${pos})`);
  } else if (g.type === 'paired') {
    if (grouped) return null;
    layers.push(`  geom_line(aes(group = row), colour = "grey60", linewidth = ${lw})   # joins each subject`, `  geom_point(shape = ${shape}, size = ${ptSize(g)}${pf ? `, fill = ${pf}` : ''})`);
    if (g.pairedMean && g.pairedMean !== 'none') {
      const shift = g.pairedMean === 'beside' ? `, position = position_nudge(x = c(${shown.map((_, i) => (i < shown.length / 2 ? -0.15 : 0.15)).join(', ')}))` : '';
      layers.push(`  stat_summary(fun = ${err.centre}, geom = "point", shape = ${shape}, size = ${ptSize(g, 1.8)}${shift})`, err.name ? `  stat_summary(fun.data = ${err.name}, geom = "errorbar", width = 0.12, linewidth = ${lw}${shift})   # on top, so that a short error bar stays visible` : null);
    }
  } else if (aligned) {
    layers.push(`  stat_summary(aes(colour = group, group = group), fun = ${err.centre}, geom = "line", linewidth = ${lw})`, err1, `  stat_summary(fun = ${err.centre}, geom = "point", shape = ${shape}, size = ${ptSize(g, 1.3)})`);
  } else if (g.type === 'dot' || g.type === 'nested') {
    layers.push(points, err1, centreLine);
  } else return null;
  if (g.connectMeans && !aligned && !stack && g.type !== 'paired') layers.push(`  stat_summary(aes(group = ${dodge ? 'group' : '1'}), fun = ${err.centre}, geom = "line", linewidth = ${lw}${pos})`);

  // stars, letters and brackets: Tessera places them, from the results of the analyses under the graph
  const M = stack ? { brackets: [], texts: [] } : columnMarks(sheet);
  let marks = '';
  const hz = !!g.horizontal;
  const X = (item: { pos: number; row: number }) => { const base = grouped ? item.row + 1 + (dodge ? (item.pos - (shown.length - 1) / 2) * (D / shown.length) : 0) : item.pos + 1; return hz ? (grouped ? base : shown.length + 1 - base) : base; };
  if (M.brackets.length) {
    marks += `\n# significance brackets, from the comparisons under the graph\nbrackets <- data.frame(\n  from = ${vec(M.brackets.map((b) => X(b.a)))}, to = ${vec(M.brackets.map((b) => X(b.b)))},\n  y = ${vec(M.brackets.map((b) => b.y))}, label = ${vec(M.brackets.map((b) => rSafe(b.label)))})\n`;
    layers.push('  geom_segment(data = brackets, aes(x = from, xend = to, y = y, yend = y), inherit.aes = FALSE)', `  geom_text(data = brackets, aes(x = (from + to) / 2, y = y, label = label), ${hz ? 'hjust = -0.3' : 'vjust = -0.2'}, inherit.aes = FALSE)`);
  }
  if (M.texts.length) {
    marks += `\n# symbols above the columns, from the analyses under the graph\nsymbols <- data.frame(x = ${vec(M.texts.map((t) => X(t.at)))}, y = ${vec(M.texts.map((t) => t.y))}, label = ${vec(M.texts.map((t) => rSafe(t.label)))})\n`;
    layers.push(`  geom_text(data = symbols, aes(x = x, y = y, label = label), ${hz ? 'hjust = -0.3' : 'vjust = -0.2'}, inherit.aes = FALSE)`);
  }
  if (g.valueLabels !== 'none' && !stack) layers.push(`  stat_summary(fun.data = function(v) data.frame(y = max(v), label = ${g.valueLabels === 'n' ? 'paste0("n=", length(v))' : `signif(${g.valueLabels}(v), 3)`}), geom = "text", vjust = -0.8${pos})   # above each column`);
  if ((g.zeroLine ?? false) || (g.type === 'bar' && !stack && d.kind === 'column' && d.values.flat().some((v) => typeof v === 'number' && v < 0))) layers.push(`  geom_hline(yintercept = 0${g.zeroLineStyle === 'dotted' ? ', linetype = "dotted"' : ''}, linewidth = ${lw})`);

  // the axis starts at 0 when all values are positive, as in Tessera
  const vals: number[] = (d.values as unknown[]).flat(3).filter((v): v is number => typeof v === 'number');
  const positive = !vals.some((v) => v < 0);
  if (positive && !g.yLog && g.yMin === null && g.type !== 'bar') layers.push('  expand_limits(y = 0)');
  layers.push(nested ? null : fillScale);
  if (dodge && pf && showPts) layers.push(`  scale_shape_manual(values = rep(${shape}, ${shown.length}), guide = "none")`);
  // a white data set gets a grey line, as in Tessera
  if (aligned || (g.type === 'bar' && outline && !stack)) layers.push(shown.some((s) => col(s) === '#ffffff') ? '  scale_colour_manual(values = replace(colours, colours == "#ffffff", "grey40"))' : '  scale_colour_manual(values = colours)');
  if (stack === 'percent') layers.push('  scale_y_continuous(labels = function(share) 100 * share, expand = expansion(mult = c(0, 0.02)))');
  else layers.push(hz && M.brackets.length && g.yMin === null && g.yMax === null && !g.yLog ? '  scale_y_continuous(expand = expansion(mult = c(0, 0.15)))' : yScale(g, positive));
  if (hz) layers.push(grouped ? '  scale_x_discrete(limits = rev)' : '  scale_x_discrete(limits = rev)', '  coord_flip()');
  layers.push(labs(g), theme(g, { legend: grouped && g.showLegend, angle: !hz }));
  if (hz && grouped && M.brackets.length) return null; // the brackets would need another set of positions
  return `${head}${err.def ? '\n' + err.def : ''}${marks}\n${plus(layers)}\n`.replace(/ +(# [^\n]*?) \+\n/g, ' +   $1\n');
}

function xy(sheet: Sheet): string | null {
  const g = sheet.graph, d = sheet.data as Extract<Sheet['data'], { kind: 'xy' }>, r = sheet.result;
  if (g.rightSeries?.length || new Set(d.series).size < d.series.length) return null;
  const shown = d.series.filter((s) => !g.seriesStyle?.[s]?.hidden);
  if (!shown.length) return null;
  const err = errorFun(g), lw = line(g);
  const xs = d.x.filter((x): x is number => typeof x === 'number' && (!g.xLog || x > 0));
  const colours = `colours <- c(${shown.map((s) => `${q(s)} = ${q(hex6(groupColor(g.palette, g.colorOverrides, s, d.series.indexOf(s))))}`).join(', ')})\n`;
  let pre = `# the table with one row per value: x, y and the data set it belongs to
xy <- data.frame(x = rep(d[[1]], times = ncol(d) - 1), y = unlist(d[-1], use.names = FALSE),
                 set = factor(rep(${vec(d.series)}, each = nrow(d)${d.reps > 1 ? ` * ${d.reps}` : ''}), levels = ${vec(d.series)}))
xy <- xy[is.finite(xy$x) & is.finite(xy$y)${shown.length < d.series.length ? ' & xy$set %in% names(colours)' : ''}, ]\n`;
  const layers: (string | string[] | null)[] = ['ggplot(xy, aes(x = x, y = y, colour = set, fill = set))'];
  if (g.showFit && r?.kind === 'xy' && r.analysis === 'linear') {
    const f = !!r.xLog === !!g.xLog ? 'y ~ x' : r.xLog ? 'y ~ log10(x)' : 'y ~ I(10^x)';
    if (g.yLog) return null;
    layers.push(`  geom_smooth(method = "lm", formula = ${f}, se = FALSE, linewidth = ${lw})   # the regression line`);
  } else if (g.showFit && r?.kind === 'xy' && r.analysis === 'nonlinear') {
    const eq = EQUATIONS.find((e) => e.v === sheet.analysis?.model);
    const ok = ['fpl', 'tpl', 'inh_fpl', 'inh_tpl', 'agonist_lin', 'inh_lin', 'one_site_specific', 'michaelis', 'exp_decay', 'one_phase_assoc', 'exp_plateau', 'exp_growth', 'line', 'quadratic', 'gaussian'];
    const fits = ((r.series ?? []) as { name: string; error?: string; params?: { name: string; estimate: number }[] }[]).filter((s) => !s.error && s.params && shown.includes(s.name));
    if (!eq || !ok.includes(eq.v) || !fits.length || fits.some((s) => eq.params.some((p) => !Number.isFinite(s.params!.find((x) => x.name === p)?.estimate)))) return null;
    pre += `\n# the fitted curves, with the best-fit values of the nonlinear regression under the graph\nfits <- data.frame(set = ${vec(fits.map((s) => s.name))}, ${eq.params.map((p) => `${p} = ${vec(fits.map((s) => s.params!.find((x) => x.name === p)!.estimate))}`).join(', ')})
curves <- merge(data.frame(x = ${g.xLog ? `10^seq(${n(Math.log10(Math.min(...xs)))}, ${n(Math.log10(Math.max(...xs)))}, length.out = 200)` : `seq(${n(Math.min(...xs))}, ${n(Math.max(...xs))}, length.out = 200)`}), fits)
curves$y <- with(curves, { X <- ${r.xLog ? 'log10(x)' : 'x'}; ${eq.formula.replace(/^Y = /, '')} })\n`;
    layers.push(`  geom_line(data = curves, linewidth = ${lw})`);
  } else if (g.showFit && r?.kind === 'xy' && ['deming', 'logistic', 'lowess'].includes(r.analysis)) return null;
  const pf = pointFill(g), shape = PCH[g.pointShape.replace('-open', '')] ?? 21;
  if (g.connect) layers.push(`  stat_summary(fun = ${err.centre}, geom = "line", linewidth = ${lw})`);
  if (g.xyPoints === 'mean') {
    const range = g.xLog ? Math.log10(Math.max(...xs) / Math.min(...xs)) : Math.max(...xs) - Math.min(...xs);
    if (err.name && d.reps > 1) layers.push(`  stat_summary(fun.data = ${err.name}, geom = "errorbar", width = ${n(range * 0.02 || 0.1)}, linewidth = ${lw}, colour = "black")`);
    layers.push(`  stat_summary(fun = ${err.centre}, geom = "point", shape = ${shape}, size = ${ptSize(g)}, colour = "black"${pf ? `, fill = ${pf}` : ''})`);
  } else layers.push(`  geom_point(shape = ${shape}, size = ${ptSize(g)}, colour = "black"${pf ? `, fill = ${pf}` : ''})`);
  if (g.xLog) layers.push('  scale_x_log10()');
  layers.push('  scale_colour_manual(values = colours)', '  scale_fill_manual(values = colours)');
  const ys = d.values.flat(2).filter((v): v is number => typeof v === 'number');
  if (!g.yLog && g.yMin === null && Math.min(...ys) >= 0) layers.push('  expand_limits(y = 0)');
  if (g.yLog) layers.push('  scale_y_log10()');
  const lim = [g.xMin !== null || g.xMax !== null ? `xlim = c(${g.xMin ?? 'NA'}, ${g.xMax ?? 'NA'})` : '', g.yMin !== null || g.yMax !== null ? `ylim = c(${g.yMin ?? 'NA'}, ${g.yMax ?? 'NA'})` : ''].filter(Boolean);
  if (lim.length) layers.push(`  coord_cartesian(${lim.join(', ')})`);
  layers.push(labs(g), theme(g, { legend: g.showLegend && shown.length > 1 }));
  return `library(ggplot2)\n\n${colours}${pre}${err.def && g.xyPoints === 'mean' ? '\n' + err.def : ''}\n${plus(layers)}\n`.replace(/ +(# [^\n]*?) \+\n/g, ' +   $1\n');
}

function survival(sheet: Sheet): string | null {
  const g = sheet.graph, d = sheet.data as Extract<Sheet['data'], { kind: 'survival' }>;
  if (new Set(d.groups).size < d.groups.length || d.groups.some((s) => g.seriesStyle?.[s]?.hidden)) return null;
  const k = g.survPercent ? '100 * ' : '';
  return `library(ggplot2)
library(survival)

colours <- c(${d.groups.map((s, i) => `${q(s)} = ${q(hex6(groupColor(g.palette, g.colorOverrides, s, i)))}`).join(', ')})
# the table with one row per subject: its time, whether the event happened (1) or not (0), and its group
subjects <- data.frame(time = rep(d[[1]], times = ncol(d) - 1), event = unlist(d[-1], use.names = FALSE),
                       group = factor(rep(names(d)[-1], each = nrow(d)), levels = names(d)[-1]))
subjects <- subjects[is.finite(subjects$time) & is.finite(subjects$event), ]

# Kaplan-Meier curve of each group, starting at time 0
km <- do.call(rbind, lapply(names(colours), function(name) {
  fit <- survfit(Surv(time, event) ~ 1, data = subjects[subjects$group == name, ])
  data.frame(group = name, time = c(0, fit$time), alive = ${k}c(1, fit$surv), censored = c(0, fit$n.censor))
}))
km$group <- factor(km$group, levels = names(colours))

` + plus(['ggplot(km, aes(x = time, y = alive, colour = group))', `  geom_step(linewidth = ${line(g)})`, g.showCensor ? '  geom_point(data = km[km$censored > 0, ], shape = 3)' : null,
    '  scale_colour_manual(values = colours)', `  expand_limits(y = 0)`, labs(g), theme(g, { legend: g.showLegend })]) + '\n';
}

function counts(sheet: Sheet): string | null {
  const g = sheet.graph, d = sheet.data as Extract<Sheet['data'], { kind: 'contingency' }>;
  if (new Set(d.cols).size < d.cols.length || new Set(d.rows).size < d.rows.length) return null;
  const pos = g.stacked ? (g.percent ? 'position_fill(reverse = TRUE)' : 'position_stack(reverse = TRUE)') : 'position_dodge(0.8)';
  const share = g.percent && !g.stacked;
  return `library(ggplot2)

colours <- c(${d.cols.map((s, i) => `${q(s)} = ${q(hex6(groupColor(g.palette, g.colorOverrides, s, i)))}`).join(', ')})
# the table with one row per count
counts <- data.frame(row = rep(d$row, times = ncol(d) - 1), outcome = factor(rep(names(d)[-1], each = nrow(d)), levels = names(d)[-1]),
                     n = unlist(d[-1], use.names = FALSE))
${share ? 'counts$n <- 100 * counts$n / ave(counts$n, counts$row, FUN = sum)   # % of each row\n' : ''}
` + plus(['ggplot(counts, aes(x = row, y = n, fill = outcome))', `  geom_col(width = 0.7, colour = "black", position = ${pos})`, '  scale_fill_manual(values = colours)',
    `  scale_y_continuous(${g.stacked && g.percent ? 'labels = function(share) 100 * share, ' : ''}expand = expansion(mult = c(0, 0.05)))`, labs(g), theme(g, { legend: g.showLegend, angle: true })]) + '\n';
}

function shares(sheet: Sheet): string | null {
  const g = sheet.graph, d = sheet.data as Extract<Sheet['data'], { kind: 'parts' }>;
  if (new Set(d.categories).size < d.categories.length) return null;
  const pos = 'position_stack(vjust = 0.5, reverse = TRUE)';
  const label = g.pieLabels === 'percent' ? 'paste0(round(100 * value / sum(value), 1), "%")' : 'value';
  return `library(ggplot2)

colours <- c(${d.categories.map((s, i) => `${q(s)} = ${q(hex6(groupColor(g.palette, g.colorOverrides, s, i)))}`).join(', ')})

` + plus(['ggplot(d, aes(x = 2, y = value, fill = category))', '  geom_col(width = 1, colour = "white", position = position_stack(reverse = TRUE))',
    g.pieLabels === 'none' ? null : `  geom_text(aes(label = ${label}), position = ${pos}, colour = "white")`, '  coord_polar(theta = "y")   # bends the bar into a circle',
    g.donut ? '  xlim(0.8, 2.5)   # leaves the hole in the middle' : null, '  scale_fill_manual(values = colours)', `  labs(fill = NULL${g.title ? `, title = ${q(plain(g.title))}` : ''})`, '  theme_void()'])
    .replace(/ +(# [^\n]*?) \+\n/g, ' +   $1\n') + '\n';
}

function variables(sheet: Sheet): string | null {
  const g = sheet.graph, d = sheet.data as Extract<Sheet['data'], { kind: 'multivar' }>, r = sheet.result;
  const all = tableForR(d).columns.map((c) => c.name);
  if (new Set(all).size < all.length) return null;
  const size = `base_size = ${n(Math.round(g.fontSize * 0.75 * 10) / 10)}`;
  if (r?.analysis === 'correlation_matrix') {
    const use = (sheet.analysis?.x ?? d.vars.map((_, i) => i)).map((i) => d.vars[i]);
    const how = sheet.analysis?.analysis === 'correlation_matrix_s' ? 'spearman' : 'pearson';
    return `library(ggplot2)

variables <- ${vec(use)}
r <- cor(d[variables], use = "pairwise.complete.obs", method = "${how}")
cells <- data.frame(row = factor(rownames(r)[row(r)], levels = variables), column = factor(colnames(r)[col(r)], levels = variables), r = as.vector(r))

` + plus(['ggplot(cells, aes(x = column, y = row, fill = r))', '  geom_tile(colour = "white")', '  geom_text(aes(label = sprintf("%.2f", r)))', '  scale_fill_gradient2(low = "#2166ac", mid = "white", high = "#b2182b", limits = c(-1, 1))',
      '  scale_y_discrete(limits = rev)', '  labs(x = NULL, y = NULL)', `  theme_minimal(${size})`, '  theme(axis.text.x = element_text(angle = 45, hjust = 1))']) + '\n';
  }
  if (r?.analysis === 'pca' || r?.analysis === 'kmeans' || r?.analysis === 'hclust') return null;
  const x = d.vars[g.mvX], y = d.vars[g.mvY];
  if (x === undefined || y === undefined) return null;
  const col = q(hex6(groupColor(g.palette, {}, 'x', 0)));
  if (g.mvPlot === 'volcano') {
    const fc = g.volcanoFC ?? 1, p = g.volcanoP ?? 0.05;
    return `library(ggplot2)

d$change <- d[[${q(x)}]]; d$P <- d[[${q(y)}]]
d$hit <- ifelse(d$P < ${n(p)} & abs(d$change) >= ${n(fc)}, ifelse(d$change > 0, "up", "down"), "no")

` + plus(['ggplot(d, aes(x = change, y = -log10(P), colour = hit))', `  geom_point(size = ${ptSize(g)})`, `  geom_vline(xintercept = c(${n(-fc)}, ${n(fc)}), linetype = "dashed", colour = "grey60")`, `  geom_hline(yintercept = -log10(${n(p)}), linetype = "dashed", colour = "grey60")`,
      '  scale_colour_manual(values = c(up = "#d55e00", down = "#0072b2", no = "grey60"))', labs(g), theme(g, { legend: false })]) + '\n';
  }
  const s = g.mvPlot === 'bubble' ? d.vars[g.mvSize ?? 0] : undefined;
  return `library(ggplot2)\n\n` + plus([`ggplot(d, aes(x = .data[[${q(x)}]], y = .data[[${q(y)}]]${s ? `, size = .data[[${q(s)}]]` : ''}))`, `  geom_point(shape = 21, fill = ${col}${s ? ', alpha = 0.6' : `, size = ${ptSize(g)}`})`, s ? `  labs(size = ${q(plain(s))})` : null, labs(g), theme(g, { legend: !!s }).map((t) => t.replace('legend.title = element_blank(), ', ''))]) + '\n';
}
