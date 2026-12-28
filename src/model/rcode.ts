import { getStarScale } from './starScale';
// R code that draws a Tessera graph with ggplot2, for code mode. It is a starting point the user can edit: the data
// is already in `d` (one column per data set) and `long` (group, value, row) when the code runs.
import type { Comparison, Sheet } from '../types';
import { groupColor } from '../palettes';
import { seriesNames } from './extract';
import { MAIN, allSlots } from './slots';
import { visibleOrder } from '../graph/GraphSVG';

const q = (s: string) => JSON.stringify(s ?? '');
const num = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? 'NA' : String(v));
const CM_PER_IN = 2.54;

/** colours of the data sets, as an R named vector */
function colours(sheet: Sheet) {
  const g = sheet.graph;
  const names = seriesNames(sheet.data);
  return `c(${names.map((n, i) => `${q(n)} = ${q(groupColor(g.palette, g.colorOverrides, n, i))}`).join(', ')})`;
}

/** the size of the graph on the page, in inches, with room for axes */
export function plotInches(sheet: Sheet) {
  const g = sheet.graph;
  return { width: Math.max(2, (g.widthCm + 3) / CM_PER_IN), height: Math.max(2, (g.heightCm + 2.5) / CM_PER_IN) };
}

const summaryFun: Record<string, string> = {
  sd: 'mean_sdl, fun.args = list(mult = 1)', sem: 'mean_se', ci95: 'mean_cl_normal', range: 'function(y) data.frame(y = mean(y), ymin = min(y), ymax = max(y))',
  iqr: 'function(y) data.frame(y = median(y), ymin = quantile(y, 0.25), ymax = quantile(y, 0.75))', none: '',
};

const PX_PT = 0.75; // Tessera sizes are screen pixels (1/96 in); ggplot2 text is in points
const MM_PER_PX = 25.4 / 96;
const SHAPE_PCH: Record<string, number> = { circle: 21, square: 22, diamond: 23, triangle: 24, 'triangle-down': 25 };
const SHAPE_CHAR: Record<string, string> = { star: '★', hexagon: '⬢', plus: '+', cross: '×' };

/** text settings of a title as ggplot2's element_text() */
function titleEl(g: Sheet['graph'], which: 'x' | 'y' | 'title', extra = '') {
  const t = g.titleStyles?.[which];
  const bold = t?.bold ?? g.boldTitles, italic = t?.italic;
  const face = bold && italic ? 'bold.italic' : bold ? 'bold' : italic ? 'italic' : 'plain';
  const size = g.fontSize * PX_PT * (which === 'title' ? 1.3 : 1) * (t?.scale ?? 1);
  return `element_text(face = "${face}", size = ${size.toFixed(1)}${t?.family ? `, family = ${q(t.family)}` : ''}${extra})`;
}

/** The graph as ggplot2 code that draws the same picture: data sets in the same order and colours, the same symbols
 *  and point layout, the same summary and error bars, axis range, ticks, titles and brackets. */
export function ggplotCode(sheet: Sheet): string {
  const g = sheet.graph; const d = sheet.data;
  if (d.kind === 'column' && !d.summary || d.kind === 'nested') return columnCode(sheet);
  const theme = `theme_classic(base_size = ${(g.fontSize * PX_PT).toFixed(1)}) +\n  theme(axis.text = element_text(colour = "black"), legend.title = element_blank(),\n        axis.title.x = ${titleEl(g, 'x')}, axis.title.y = ${titleEl(g, 'y')})`;
  const lims = g.yMin !== null && g.yMin !== undefined || g.yMax !== null && g.yMax !== undefined
    ? ` +\n  coord_cartesian(ylim = c(${num(g.yMin ?? null)}, ${num(g.yMax ?? null)}))` : '';
  const labs = `labs(x = ${q(g.xTitle ?? '')}, y = ${q(g.yTitle ?? '')}${g.title ? `, title = ${q(g.title)}` : ''})`;
  const err = summaryFun[g.errorBar] ?? 'mean_se';
  const head = `library(ggplot2)\ncols <- ${colours(sheet)}\n`;
  if (d.kind === 'grouped') {
    return `${head}long$group <- factor(long$group, levels = c(${d.cols.map(q).join(', ')}))\nlong$row <- factor(long$row, levels = c(${d.rows.map(q).join(', ')}))\n` +
      `p <- ggplot(long, aes(x = row, y = value, fill = group)) +\n` +
      (g.type === 'bar' ? `  stat_summary(fun = mean, geom = "col", position = position_dodge(0.8), width = 0.75, colour = "black") +\n` : '') +
      (err ? `  stat_summary(fun.data = ${err}, geom = "errorbar", position = position_dodge(0.8), width = 0.25) +\n` : '') +
      (g.showPoints || g.type === 'dot' ? `  geom_point(position = position_jitterdodge(jitter.width = 0.12, dodge.width = 0.8), shape = 21, size = ${(g.pointSize * MM_PER_PX).toFixed(2)}) +\n` : '') +
      `  scale_fill_manual(values = cols) +\n  ${labs} +\n  ${theme}${lims}\np\n`;
  }
  if (d.kind === 'xy') {
    return `${head}# d has the X column first, then one column per data set (replicates as name_1, name_2, …)\n` +
      `xy <- do.call(rbind, lapply(names(d)[-1], function(n) data.frame(x = d[[1]], y = d[[n]], set = sub("_[0-9]+$", "", n))))\n` +
      `p <- ggplot(xy, aes(x = x, y = y, colour = set)) +\n  geom_point(size = ${(g.pointSize * MM_PER_PX).toFixed(2)}) +\n` +
      (g.connect ? '  stat_summary(fun = mean, geom = "line") +\n' : '') +
      `  scale_colour_manual(values = cols) +\n  ${labs} +\n  ${theme}${lims}\np\n`;
  }
  return `${head}str(d)\n# draw anything you like from d, e.g.\nplot(d)\n`;
}

/** column and nested graphs, drawn the way Tessera draws them */
function columnCode(sheet: Sheet): string {
  const g = sheet.graph; const d = sheet.data as Extract<Sheet['data'], { kind: 'column' | 'nested' }>;
  const names = d.groups;
  const order = visibleOrder(names, g);
  const shown = order.map((i) => names[i]);
  const ink = '#1a1a1a';
  const rows = order.map((i) => {
    const n = names[i]; const st = g.seriesStyle[n] ?? {};
    const col = groupColor(g.palette, g.colorOverrides, n, i);
    const fill = g.fillMode === 'outline' ? '#ffffff' : col;
    const border = st.borderColor ?? (g.borderColor === 'match' || g.fillMode === 'outline' ? col : ink);
    const pt = st.pointColor ?? (g.pointColor === 'black' ? ink : g.pointColor === 'white' ? '#ffffff' : g.pointColor === 'custom' ? (g as { pointCustom?: string }).pointCustom ?? ink : col);
    const shape = (st.shape ?? g.pointShape).replace('-open', '');
    const open = (st.shape ?? g.pointShape).endsWith('-open');
    return { n, fill, alpha: st.fillOpacity ?? g.fillOpacity, border, error: st.errorColor ?? ink, point: open ? '#ffffff' : pt, pborder: st.pointBorder ?? (open ? pt : pt === '#ffffff' ? '#333333' : pt), shape, size: st.size ?? g.pointSize };
  });
  const col = (k: keyof (typeof rows)[number]) => `c(${rows.map((r) => (typeof r[k] === 'number' ? String(r[k]) : q(String(r[k])))).join(', ')})`;
  const plotW = g.widthCm * 37.795, plotH = g.heightCm * 37.795;
  const band = plotW / Math.max(1, shown.length);
  const lw = (g.lineWidth * MM_PER_PX * 1.33).toFixed(2); // ggplot2 line widths are about 0.75 mm per unit
  const centreOf: Record<string, string> = { sd: 'mean', sem: 'mean', ci95: 'mean', range: 'mean', iqr: 'median', none: 'mean' };
  const lo: Record<string, string> = { sd: 'mean - sd', sem: 'mean - sem', ci95: 'mean - ci', range: 'min', iqr: 'q1', none: 'NA' };
  const hi: Record<string, string> = { sd: 'mean + sd', sem: 'mean + sem', ci95: 'mean + ci', range: 'max', iqr: 'q3', none: 'NA' };
  const eb = g.errorBar;
  const showPts = g.type === 'dot' || g.type === 'paired' || (g.showPoints && g.type !== 'meanerr') || d.kind === 'nested';
  const yr = g.yMin !== null && g.yMax !== null ? `c(${num(g.yMin)}, ${num(g.yMax)})` : 'range(c(0, long$value), na.rm = TRUE)';
  const lines: string[] = [];
  lines.push('library(ggplot2)');
  lines.push('');
  lines.push('# How each data set looks on the graph (from Format), in the order shown');
  lines.push(`style <- data.frame(\n  group = ${col('n')},\n  fill = ${col('fill')}, alpha = ${col('alpha')}, border = ${col('border')}, error = ${col('error')},\n  point = ${col('point')}, point_border = ${col('pborder')}, shape = ${col('shape')}, size_px = ${col('size')})`);
  lines.push(`long <- long[!is.na(long$value) & long$group %in% style$group, ]\nlong$group <- factor(long$group, levels = style$group)\nlong$x <- as.numeric(long$group)`);
  lines.push('');
  lines.push('# Summary of each data set: the centre and the error bar');
  lines.push(`s <- do.call(rbind, lapply(split(long$value, long$group), function(v) { n <- length(v); data.frame(n = n,
  mean = mean(v), sd = sd(v), sem = sd(v) / sqrt(n), ci = qt(0.975, max(n - 1, 1)) * sd(v) / sqrt(n),
  median = median(v), q1 = unname(quantile(v, 0.25)), q3 = unname(quantile(v, 0.75)), min = min(v), max = max(v)) }))
s$group <- factor(rownames(s), levels = style$group); s$x <- as.numeric(s$group)
s$centre <- s$${centreOf[eb] ?? 'mean'}; s$lo <- with(s, ${eb === 'none' ? 'NA' : (g.errorDirection === 'up' ? (centreOf[eb] ?? 'mean') : lo[eb])}); s$hi <- with(s, ${hi[eb] ?? 'NA'})
s <- merge(s, style, by = "group")`);
  if (showPts && g.type !== 'paired') {
    lines.push('');
    lines.push(`# Tessera's point layout: points at about the same height share a row, centred on the column
yr <- ${yr}
y_per_px <- diff(yr) / ${plotH.toFixed(0)}; x_per_px <- 1 / ${band.toFixed(1)}   # one column is 1 unit wide
spread <- function(y, d_px, half) {
  o <- order(y); x <- numeric(length(y)); k <- 1
  while (k <= length(o)) {
    j <- k; while (j < length(o) && y[o[j + 1]] - y[o[k]] < d_px * y_per_px * 0.95) j <- j + 1
    n <- j - k + 1; step <- if (n > 1) min(d_px * 1.15 * x_per_px, 2 * half / (n - 1)) else 0
    x[o[k:j]] <- (seq_len(n) - (n + 1) / 2) * step; k <- j + 1
  }
  x
}
long$size_px <- style$size_px[match(long$group, style$group)]
long$dx <- ave(seq_along(long$value), long$group, FUN = function(i) spread(long$value[i], long$size_px[i[1]], ${(g.type === 'bar' ? 0.4 : 0.48) * g.barWidth}))`);
  } else lines.push('long$dx <- 0');
  lines.push('');
  lines.push(`p <- ggplot() +`);
  const w = g.barWidth;
  if (g.type === 'bar') lines.push(`  geom_rect(data = s, aes(xmin = x - ${(w / 2).toFixed(3)}, xmax = x + ${(w / 2).toFixed(3)}, ymin = 0, ymax = centre), fill = s$fill, alpha = s$alpha, colour = s$border, linewidth = ${lw}) +`);
  // one box or violin per data set, so each keeps its own colours
  if (g.type === 'box') lines.push(`  lapply(seq_len(nrow(style)), function(k) geom_boxplot(data = long[long$group == style$group[k], ], aes(x = x, y = value, group = group),
    fill = style$fill[k], alpha = style$alpha[k], colour = style$border[k], width = ${w}, linewidth = ${lw}, coef = ${g.whiskers === 'tukey' ? '1.5' : 'Inf'}, outlier.shape = ${showPts ? 'NA' : '19'})) +`);
  if (g.type === 'violin') lines.push(`  lapply(seq_len(nrow(style)), function(k) geom_violin(data = long[long$group == style$group[k], ], aes(x = x, y = value, group = group),
    fill = style$fill[k], alpha = style$alpha[k], colour = style$border[k], width = ${w}, linewidth = ${lw}, draw_quantiles = c(0.25, 0.5, 0.75))) +`);
  if (g.type === 'paired') lines.push(`  geom_line(data = long, aes(x = x, y = value, group = row), colour = "grey55", linewidth = ${lw}) +`);
  const errOn = eb !== 'none' && (g.type === 'bar' || g.type === 'dot' || g.type === 'meanerr' || d.kind === 'nested');
  if (errOn) lines.push(`  geom_errorbar(data = s, aes(x = x, ymin = lo, ymax = hi), colour = s$error, width = ${(g.type === 'bar' ? w * 0.4 : w * 0.36).toFixed(3)}, linewidth = ${lw}) +`);
  if (showPts) {
    lines.push(`  # the points: filled shapes with an outline (circle 21, square 22, diamond 23, triangle 24 and 25)`);
    lines.push(`  geom_point(data = transform(long, st = style[match(group, style$group), ])[style$shape[match(long$group, style$group)] %in% c(${Object.keys(SHAPE_PCH).map(q).join(', ')}), ],
             aes(x = x + dx, y = value, shape = st.shape, fill = st.point, colour = st.point_border), size = ${(g.pointSize * MM_PER_PX * 0.75).toFixed(2)}, stroke = 0.4) +`);
    if (rows.some((r) => SHAPE_CHAR[r.shape])) lines.push(`  # shapes R has no symbol number for, drawn as text
  geom_text(data = transform(long, st = style[match(group, style$group), ])[style$shape[match(long$group, style$group)] %in% c(${Object.keys(SHAPE_CHAR).map(q).join(', ')}), ],
            aes(x = x + dx, y = value, label = c(${Object.entries(SHAPE_CHAR).map(([k, v]) => `${q(k)} = ${q(v)}`).join(', ')})[st.shape], colour = st.point), size = ${(g.pointSize * MM_PER_PX * 1.1).toFixed(2)}) +`);
  }
  if (g.type === 'dot') lines.push(`  geom_segment(data = s, aes(x = x - ${(w * 0.35).toFixed(3)}, xend = x + ${(w * 0.35).toFixed(3)}, y = centre, yend = centre), colour = "${ink}", linewidth = ${(Number(lw) * 1.6).toFixed(2)}) +`);
  if (g.type === 'meanerr') {
    lines.push(`  geom_point(data = s[s$shape %in% c(${Object.keys(SHAPE_PCH).map(q).join(', ')}), ], aes(x = x, y = centre, shape = shape, fill = point, colour = point_border), size = ${(g.pointSize * MM_PER_PX * 0.95).toFixed(2)}) +`);
    if (rows.some((r) => SHAPE_CHAR[r.shape])) lines.push(`  geom_text(data = s[s$shape %in% c(${Object.keys(SHAPE_CHAR).map(q).join(', ')}), ], aes(x = x, y = centre, label = c(${Object.entries(SHAPE_CHAR).map(([k, v]) => `${q(k)} = ${q(v)}`).join(', ')})[shape], colour = point), size = ${(g.pointSize * MM_PER_PX * 1.4).toFixed(2)}) +`);
  }
  if (g.zeroLine) lines.push(`  geom_hline(yintercept = 0, linetype = "${g.zeroLineStyle === 'dotted' ? 'dotted' : 'solid'}", linewidth = ${lw}) +`);
  lines.push(`  scale_shape_manual(values = c(${Object.entries(SHAPE_PCH).map(([k, v]) => `${q(k)} = ${v}`).join(', ')}), guide = "none") +
  scale_fill_identity() + scale_colour_identity() +
  scale_x_continuous(breaks = seq_along(style$group), labels = style$group, expand = expansion(add = 0.5)) +`);
  const breaks = g.yMin !== null && g.yMax !== null && g.yTick ? `, breaks = seq(${num(g.yMin)}, ${num(g.yMax)}, by = ${num(g.yTick)})` : '';
  const ylim = g.yMin !== null && g.yMax !== null ? `limits = c(${num(g.yMin)}, ${num(g.yMax)}), ` : '';
  lines.push(`  scale_y_continuous(${ylim}expand = expansion(mult = c(0, 0.02))${breaks}, oob = scales::oob_keep) +`);
  lines.push(`  labs(x = ${q(g.xTitle ?? '')}, y = ${q(g.yTitle ?? '')}${g.title ? `, title = ${q(g.title)}` : ''}) +
  theme_classic(base_size = ${(g.fontSize * PX_PT).toFixed(1)}) +
  theme(axis.text = element_text(colour = "black"), axis.line = element_line(linewidth = ${lw}), axis.ticks = element_line(linewidth = ${lw}),
        axis.title.x = ${titleEl(g, 'x')}, axis.title.y = ${titleEl(g, 'y')}, plot.title = ${titleEl(g, 'title', ', hjust = 0.5')})`);
  lines.push(sigCode(sheet, true));
  lines.push('p');
  return lines.join('\n') + '\n';
}

/** the comparisons Tessera shows, as a `marks` data frame the user can edit; brackets are drawn from it */
function sigCode(sheet: Sheet, numericX = false): string {
  const main = allSlots(sheet).find((l) => l.id === MAIN);
  const comps = ((main?.result?.comparisons ?? []) as Comparison[]).filter((c) => sheet.graph.showSig !== false);
  if (!comps.length) return '';
  const rows = comps.map((c) => `  ${q(c.a)}, ${q(c.b)}, ${num(c.p_adj ?? c.p)}, ${q((c as { label?: string }).label ?? '')}`).join(',\n');
  const xOf = numericX ? 'match(marks$group1[i], style$group)' : 'match(marks$group1[i], levels(long$group))';
  const xOf2 = numericX ? 'match(marks$group2[i], style$group)' : 'match(marks$group2[i], levels(long$group))';
  return `\n# Significance brackets. Edit these to change the brackets on Tessera's own graph too (switch "Draw with R" off to see them)\nmarks <- data.frame(matrix(c(\n${rows}\n), ncol = 4, byrow = TRUE, dimnames = list(NULL, c("group1", "group2", "p", "label"))))\nmarks$p <- as.numeric(marks$p)\n` +
    `cuts <- c(${getStarScale().cuts.join(', ')})  # P cut-offs for *, **, ***, ****\n` +
    `stars <- function(p) vapply(p, function(x) { k <- sum(if (${getStarScale().inclusive ? 'TRUE' : 'FALSE'}) x <= cuts else x < cuts); if (k == 0) "ns" else strrep("*", k) }, "")\n` +
    `top <- max(long$value, na.rm = TRUE); step <- diff(range(c(0, long$value), na.rm = TRUE)) * 0.08\n` +
    `for (i in seq_len(nrow(marks))) {\n  x1 <- ${xOf}; x2 <- ${xOf2}; y <- top + i * step\n` +
    `  lab <- if (nzchar(marks$label[i])) marks$label[i] else stars(marks$p[i])\n` +
    `  p <- p + annotate("segment", x = c(x1, x1, x2), xend = c(x2, x1, x2), y = c(y, y, y), yend = c(y, y - step * 0.25, y - step * 0.25)) +\n    annotate("text", x = (x1 + x2) / 2, y = y, label = lab, vjust = -0.3)\n}\n`;
}

/** marks returned by R → comparisons Tessera can draw as brackets */
export function marksToComparisons(sheet: Sheet, marks: { group1: string; group2: string; p: number | null; row?: string | null; label?: string | null }[]): Comparison[] {
  const d = sheet.data;
  const names = seriesNames(d);
  const rows = d.kind === 'grouped' ? d.rows : [];
  return marks.flatMap((m) => {
    const ai = names.indexOf(m.group1), bi = names.indexOf(m.group2);
    if (ai < 0 || bi < 0) return [];
    const wi = m.row ? rows.indexOf(m.row) : undefined;
    return [{ a: m.group1, b: m.group2, ai, bi, ...(wi !== undefined && wi >= 0 ? { wi, within: m.row } : {}), diff: NaN, ci_low: NaN, ci_high: NaN, p: m.p ?? 1, p_adj: m.p ?? 1, ...(m.label ? { label: m.label } : {}) } as unknown as Comparison];
  });
}
