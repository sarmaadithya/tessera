// R (ggplot2) code that draws a Tessera graph exactly as Tessera draws it: the same page size, plot area, axis,
// ticks, labels, bar and point positions, colours, symbols, brackets, legend and text. The data and the summary
// statistics are computed by R from the table (with the same formulas Tessera uses); Tessera's layout decisions
// (where things go) are written in as numbers. Units are Tessera's: 1/96 inch, measured from the top left.
import type { Sheet } from '../types';
import { columnGeometry, graphSize, type ColumnGeometry } from '../graph/GraphSVG';
import { svgMarkup } from '../export';
import { svgToR, hex6, rSafe, plotmath } from './svg2r';
import { xyColumns } from './dataRefs';
import { xyGeometry } from '../graph/OtherGraphs';

const q = (s: string) => JSON.stringify(s ?? '');
const ql = (s: string) => JSON.stringify(rSafe(s ?? ''));
const n = (v: number) => (Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : 'NA');
const vec = (xs: (string | number | null | undefined | boolean)[]) => `c(${xs.map((x) => (x === null || x === undefined ? 'NA' : typeof x === 'number' ? n(x) : typeof x === 'boolean' ? (x ? 'TRUE' : 'FALSE') : q(x))).join(', ')})`;
const family = (f: string) => (/times|serif(?!-)/i.test(f) && !/sans/i.test(f) ? 'serif' : /mono|courier/i.test(f) ? 'mono' : 'sans');

/** R functions shared by the graph scripts: Tessera's summary formulas and symbols */
const STAT_HELPERS = (errorBar: string) => `# ---- summary of each group of values, computed from the data with Tessera's formulas ---------
summ <- function(v) {
  v <- v[is.finite(v)]; k <- length(v); m <- if (k) mean(v) else NA
  s <- if (k > 1) sd(v) else NA; se <- if (k > 1) s / sqrt(k) else NA
  ci <- if (k > 1) qt(0.975, k - 1) * se else NA
  qs <- if (k) quantile(v, c(0.25, 0.5, 0.75), type = 6, names = FALSE) else c(NA, NA, NA)
  list(n = k, mean = m, sd = s, sem = se, ci = ci, q1 = qs[1], median = qs[2], q3 = qs[3], min = if (k) min(v) else NA, max = if (k) max(v) else NA)
}
centre_err <- function(s, kind = ${q(errorBar)}) switch(kind,
  sd = c(s$mean, s$mean - s$sd, s$mean + s$sd), sem = c(s$mean, s$mean - s$sem, s$mean + s$sem),
  ci95 = c(s$mean, s$mean - s$ci, s$mean + s$ci), range = c(s$mean, s$min, s$max),
  iqr = c(s$median, s$q1, s$q3), c(s$mean, NA, NA))

# ---- symbols, drawn as shapes so they have exactly Tessera's size ------------------
marker <- function(x, y, size, shape) {
  r <- size / 2; base <- sub("-open$", "", shape)
  p <- switch(base,
    square = list(x = c(-.9, .9, .9, -.9), y = c(-.9, -.9, .9, .9)),
    triangle = list(x = c(0, 1, -1), y = c(-1.1, .75, .75)),
    "triangle-down" = list(x = c(0, 1, -1), y = c(1.1, -.75, -.75)),
    diamond = list(x = c(0, 1, 0, -1), y = c(-1.15, 0, 1.15, 0)),
    hexagon = { a <- pi / 3 * 0:5 + pi / 6; list(x = cos(a) * 1.05, y = sin(a) * 1.05) },
    star = { k <- 0:9; rr <- ifelse(k %% 2 == 1, .5, 1.25); a <- -pi / 2 + pi / 5 * k; list(x = cos(a) * rr, y = sin(a) * rr) },
    { a <- seq(0, 2 * pi, length.out = 33)[-33]; list(x = cos(a), y = sin(a)) })
  data.frame(x = x + p$x * r, y = y + p$y * r)
}
`;
const POINT_HELPERS = `# points are collected and drawn in one layer (fast even with many points)
pt_buf <- list()
draw_point <- function(x, y, size, shape, fill, border) {
  open <- grepl("-open$", shape); base <- sub("-open$", "", shape)
  if (base %in% c("cross", "plus")) {
    r <- size / 2; col <- if (fill == "#ffffff") border else fill; wd <- max(1.2, size / 5)
    if (base == "cross") p <<- p + seg(x - r * .85, y - r * .85, x + r * .85, y + r * .85, colour = col, width = wd) + seg(x + r * .85, y - r * .85, x - r * .85, y + r * .85, colour = col, width = wd)
    else p <<- p + seg(x - r, y, x + r, y, colour = col, width = wd) + seg(x, y - r, x, y + r, colour = col, width = wd)
    return(invisible())
  }
  m <- marker(x, y, size, shape)
  pt_buf[[length(pt_buf) + 1]] <<- data.frame(x = m$x, y = up(m$y), g = length(pt_buf) + 1, fill = if (open) "#ffffff" else fill,
    colour = if (open) (if (fill == "#ffffff") border else fill) else border, lwd = lin(if (open) max(1, size / 7) else 0.8))
}
flush_points <- function() {
  if (!length(pt_buf)) return(invisible())
  d <- do.call(rbind, pt_buf); pt_buf <<- list()
  p <<- p + geom_polygon(data = d, aes(x = x, y = y, group = g, fill = fill, colour = colour, linewidth = lwd))
}
`;

const tesseraDrawn = (sheet: Sheet): Sheet => ({ ...sheet, graph: { ...sheet.graph, rPlot: undefined } });

/** how R will draw this graph: from the data step by step ('data'), or shape by shape from Tessera's picture ('shapes') */
export function exactSupport(sheet: Sheet): { ok: boolean; mode: 'data' | 'shapes'; why?: string } {
  try { const g = columnGeometry(tesseraDrawn(sheet)); return g.supported ? { ok: true, mode: 'data' } : { ok: true, mode: 'shapes', why: g.why }; }
  catch (e) { return { ok: true, mode: 'shapes', why: (e as Error).message }; }
}

/** the picture size in inches, for running the code inside Tessera */
export function exactInches(sheet: Sheet) {
  const s = tesseraDrawn(sheet);
  const g = columnGeometry(s);
  if (g.supported) return { width: g.W / 96, height: g.H / 96 };
  const z = graphSize(s);
  return { width: z.width / 96, height: z.height / 96 };
}

/** ggplot2 code that draws this graph exactly as Tessera does */
export function exactGgplot(sheet: Sheet): string | null {
  const s = tesseraDrawn(sheet);
  const g = columnGeometry(s);
  if (g.supported) return code(g, s);
  if (s.data.kind === 'xy') {
    const { graph: g2, code: marks } = xyMarks(s);
    const pic = svgToR(svgMarkup({ ...s, graph: g2 }).replace(/^<\?xml[^>]*>\s*/, ''), `The frame, the axes${g2.showFit && s.result?.series ? ' and the fitted curves (from the curve fit above)' : ''} are written in as Tessera drew them. The points, error bars and lines come from the data, below.`).code;
    return pic.replace('\n# the picture is exactly W x H', () => `\n${marks}\n# the picture is exactly W x H`);
  }
  return svgToR(svgMarkup(s).replace(/^<\?xml[^>]*>\s*/, ''), `Tessera works out where every bar, point, curve and label goes from your data; for this kind of graph (${g.why ?? 'this graph'}) those positions are written in here, so R draws the same picture.`).code;
}

function code(g0: ColumnGeometry, sheet: Sheet): string {
  // colours as R reads them (#333 → #333333)
  const g: ColumnGeometry = { ...g0, axisColor: hex6(g0.axisColor), items: g0.items.map((i) => ({ ...i, fill: hex6(i.fill), border: hex6(i.border), err: hex6(i.err), patternInk: hex6(i.patternInk), pFill: hex6(i.pFill), pStroke: hex6(i.pStroke), pOver: i.pOver?.map((o) => (o && o.color ? { ...o, color: hex6(o.color) } : o)) })),
    legend: g0.legend.map((l) => ({ ...l, color: hex6(l.color), border: hex6(l.border), fill: l.fill ? hex6(l.fill) : l.fill })), notes: g0.notes.map((n) => ({ ...n, color: hex6(n.color) })) };
  const grouped = sheet.data.kind === 'grouped';
  const it = g.items;
  const fam = family(g.font);
  const titleFace = (which: 'x' | 'y' | 'title') => { const t = g.titleStyles?.[which]; const b = t?.bold ?? g.boldTitles; const i = t?.italic; return b && i ? 'bold.italic' : b ? 'bold' : i ? 'italic' : 'plain'; };
  const titleSize = (which: 'x' | 'y' | 'title') => g.fs * (which === 'title' ? 1.3 : 1) * (g.titleStyles?.[which]?.scale ?? 1);
  const out: string[] = [];
  out.push(`library(ggplot2)

# ---- Tessera's layout (1/96 inch, from the top left of the picture) -------------
W <- ${n(g.W)}; H <- ${n(g.H)}                      # picture size
left <- ${n(g.left)}; top <- ${n(g.top)}; plotW <- ${n(g.plotW)}; plotH <- ${n(g.plotH)}   # plot area
fs <- ${n(g.fs)}; lw <- ${n(g.lw)}                   # font size and line width
y_range <- c(${n(g.domain[0])}, ${n(g.domain[1])}); y_log <- ${g.log ? 'TRUE' : 'FALSE'}
ink <- "#111111"; axis_ink <- ${q(g.axisColor)}
# a value on the Y axis -> its height on the picture, and Tessera's units -> ggplot2's
Yv <- function(v) { tr <- function(x) if (y_log) log10(x) else x; top + plotH * (1 - (tr(v) - tr(y_range[1])) / (tr(y_range[2]) - tr(y_range[1]))) }
up <- function(y) H - y                                   # ggplot2 counts heights from the bottom
gscale <- if (exists("panel_scale")) panel_scale else 1   # a figure script shrinks or enlarges the whole graph
txt <- function(px) px * gscale * 0.75 / ggplot2::.pt          # text size: Tessera px -> ggplot2 size
lin <- function(px) px * gscale / ggplot2::.pt                 # line width: Tessera px -> ggplot2 linewidth
fam <- ${q(fam)}

${STAT_HELPERS(g.errorBar)}`);
  // ---- items
  out.push(`# ---- how each bar looks: its place, width and colours. No measurements are in here: the heights,
# error bars and points are worked out further down, from your table (long) -----------
bar_style <- data.frame(
  set = ${vec(it.map((i) => i.set))},
  row = ${vec(it.map((i) => i.row))},
  x = ${vec(it.map((i) => i.x))}, w = ${vec(it.map((i) => i.w))},
  fill = ${vec(it.map((i) => i.fill))}, alpha = ${vec(it.map((i) => i.alpha))}, border = ${vec(it.map((i) => i.border))}, err = ${vec(it.map((i) => i.err))},
  pattern = ${vec(it.map((i) => i.pattern ?? ''))}, pattern_ink = ${vec(it.map((i) => i.patternInk))},
  pt_fill = ${vec(it.map((i) => i.pFill))}, pt_border = ${vec(it.map((i) => i.pStroke))}, pt_shape = ${vec(it.map((i) => i.pShape))}, pt_size = ${vec(it.map((i) => i.pSize))},
  stringsAsFactors = FALSE
)
`);
  out.push(`# Points are spread sideways so they don't overlap: points at about the same height share a row, centred on the bar
spread <- function(y, size, half) {
${sheet.graph.pointSpread === 'column' ? '  ((((seq_along(y) - 1) * 0.6180339887) %% 1) * 2 - 1) * half' : `  x <- numeric(length(y)); o <- order(y); k <- 1
  while (k <= length(o)) {
    n <- 1; while (k + n <= length(o) && y[o[k + n]] - y[o[k]] < size * 0.95) n <- n + 1
    step <- if (n > 1) min(size * 1.15, 2 * half / (n - 1)) else 0
    x[o[k:(k + n - 1)]] <- (seq_len(n) - 1 - (n - 1) / 2) * step; k <- k + n
  }
  x`}
}
long$key <- ${grouped ? 'paste(long$group, long$row, sep = "\\001")' : 'as.character(long$group)'}
bar_style$key <- ${grouped ? 'paste(bar_style$set, bar_style$row, sep = "\\001")' : 'bar_style$set'}
long$dx <- NA_real_
${it.some((i) => i.drawPoints) ? `for (i in seq_len(nrow(bar_style))) {
  j <- which(long$key == bar_style$key[i] & (!y_log | long$value > 0))
  long$dx[j] <- spread(Yv(long$value[j]), bar_style$pt_size[i], bar_style$w[i] * ${sheet.graph.pointSpread === 'column' ? (g.type === 'bar' ? '0.28' : '0.28') : g.type === 'bar' ? '0.4' : '0.48'})
}
` : ''}`);
  const over = it.flatMap((i) => (i.pOver ?? []).map((o, k) => (o ? { set: i.set, k: k + 1, ...o } : null)).filter(Boolean)) as { set: string; k: number; color?: string; shape?: string; size?: number; label?: string }[];
  if (over.length) out.push(`# single points formatted on their own (k = the k-th value of that column)
point_over <- data.frame(set = ${vec(over.map((o) => o.set))}, k = ${vec(over.map((o) => o.k))}, color = ${vec(over.map((o) => o.color ?? null))}, shape = ${vec(over.map((o) => o.shape ?? null))}, size = ${vec(over.map((o) => o.size ?? null))}, label = ${vec(over.map((o) => o.label ?? null))}, stringsAsFactors = FALSE)
`);
  out.push(`# the heights and error bars, from the data; bars is then the looks and the heights together
st <- lapply(bar_style$key, function(k) summ(long$value[long$key == k]))
ce <- t(sapply(st, centre_err))
bars <- cbind(bar_style, centre = ce[, 1], lo = ce[, 2], hi = ce[, 3])
${g.errorDirection === 'up' ? 'bars$lo <- bars$centre  # error bars drawn upwards only\n' : ''}base_y <- Yv(${n(g.baseVal)})
`);
  // ---- drawing
  out.push(`# ---- drawing: shapes in Tessera's positions ---------------------------------------
seg <- function(x, y, xend, yend, colour = ink, width = lw, ...) annotate("segment", x = x, y = up(y), xend = xend, yend = up(yend), colour = colour, linewidth = lin(width), lineend = "square", ...)
label <- function(x, y, text, size = fs, hjust = 0.5, face = "plain", colour = ink, angle = 0, vjust = 0.5, parse = FALSE)
  annotate("text", x = x, y = up(y), label = text, size = txt(size), hjust = hjust, vjust = vjust, fontface = face, colour = colour, angle = angle, family = fam, parse = parse)
p <- ggplot() + annotate("rect", xmin = 0, xmax = W, ymin = 0, ymax = H, fill = "white")
`);
  if (g.grid !== 'none') out.push(`for (tk in ${vec(g.ticks.map((x) => x.v))}) p <- p + seg(left, Yv(tk), left + plotW, Yv(tk), colour = "#dedede", width = 0.8)\n`);
  if (g.frame) out.push(`p <- p + annotate("rect", xmin = left, xmax = left + plotW, ymin = up(top + plotH), ymax = up(top), fill = NA, colour = axis_ink, linewidth = lin(lw))\n`);
  if (g.zero.on) out.push(`p <- p + seg(left, Yv(0), left + plotW, Yv(0)${g.zero.dotted ? ', linetype = "dotted"' : ''})\n`);
  // points: under the mean line and error bar in a dot plot, on top of the bars and boxes otherwise
  const drawPoints = () => {
    const anyPoints = it.some((i) => i.drawPoints);
    if (anyPoints || g.type === 'meanerr') out.push(`# points
pts <- merge(long[is.finite(long$dx), ], bars, by = "key")
${over.length ? `pts$k <- ave(seq_len(nrow(pts)), pts$key, FUN = seq_along)
` : ''}if (nrow(pts)) for (j in seq_len(nrow(pts))) {
  pp <- pts[j, ]; fill <- pp$pt_fill; shape <- pp$pt_shape; size <- pp$pt_size; lab <- NA
${over.length ? `  o <- point_over[point_over$set == pp$set & point_over$k == pp$k, ]
  if (nrow(o)) { if (!is.na(o$color)) fill <- o$color; if (!is.na(o$shape)) shape <- o$shape; if (!is.na(o$size)) size <- o$size; lab <- o$label }
` : ''}  draw_point(left + pp$x + pp$dx, Yv(pp$value), size, shape, fill, pp$pt_border)
  if (!is.na(lab)) p <- p + label(left + pp$x + pp$dx + size * 0.8, Yv(pp$value), lab, size = fs * 0.7, hjust = 0)
}
flush_points()
`);
  };
  if (g.type === 'dot') drawPoints();
  // bars / boxes / centre lines
  out.push(`for (i in seq_len(nrow(bars))) {
  b <- bars[i, ]; cx <- left + b$x; hw <- b$w / 2
  if (!is.finite(b$centre)) next
`);
  if (g.type === 'bar') out.push(`  yt <- Yv(b$centre)
  p <- p + annotate("rect", xmin = cx - hw, xmax = cx + hw, ymin = up(max(yt, base_y)), ymax = up(min(yt, base_y)), fill = b$fill, alpha = b$alpha, colour = NA)
  if (nzchar(b$pattern)) p <- p + hatch(cx - hw, cx + hw, min(yt, base_y), max(yt, base_y), b$pattern, b$pattern_ink)
  p <- p + annotate("rect", xmin = cx - hw, xmax = cx + hw, ymin = up(max(yt, base_y)), ymax = up(min(yt, base_y)), fill = NA, colour = b$border, linewidth = lin(lw))
  cap <- b$w * 0.4
`);
  if (g.type === 'dot') out.push(`  mw <- b$w * 0.7
  p <- p + seg(cx - mw / 2, Yv(b$centre), cx + mw / 2, Yv(b$centre), width = lw * 1.6)
  cap <- b$w * 0.36
`);
  if (g.type === 'meanerr') out.push(`  cap <- b$w * 0.36
`);
  if (g.type === 'box') out.push(`  s <- st[[i]]; v <- sort(long$value[long$key == b$key]); wlo <- s$min; whi <- s$max
  ${g.whiskers === 'tukey' ? 'iq <- s$q3 - s$q1; wlo <- min(v[v >= s$q1 - 1.5 * iq]); whi <- max(v[v <= s$q3 + 1.5 * iq])' : ''}
  p <- p + seg(cx, Yv(whi), cx, Yv(s$q3), colour = b$border) + seg(cx, Yv(s$q1), cx, Yv(wlo), colour = b$border) +
    seg(cx - b$w * 0.2, Yv(whi), cx + b$w * 0.2, Yv(whi), colour = b$border) + seg(cx - b$w * 0.2, Yv(wlo), cx + b$w * 0.2, Yv(wlo), colour = b$border) +
    annotate("rect", xmin = cx - hw, xmax = cx + hw, ymin = up(Yv(s$q1)), ymax = up(Yv(s$q3)), fill = b$fill, alpha = b$alpha, colour = NA) +
    annotate("rect", xmin = cx - hw, xmax = cx + hw, ymin = up(Yv(s$q1)), ymax = up(Yv(s$q3)), fill = NA, colour = b$border, linewidth = lin(lw)) +
    seg(cx - hw, Yv(s$median), cx + hw, Yv(s$median), colour = b$border, width = lw * 1.6)
  cap <- NA
`);
  out.push(`  if (is.finite(cap) && is.finite(b$hi)) {
    p <- p + seg(cx, Yv(b$lo), cx, Yv(b$hi), colour = b$err) + seg(cx - cap / 2, Yv(b$hi), cx + cap / 2, Yv(b$hi), colour = b$err)
    ${g.errorDirection === 'both' ? 'p <- p + seg(cx - cap / 2, Yv(b$lo), cx + cap / 2, Yv(b$lo), colour = b$err)' : ''}
  }
}
`);
  if (g.type !== 'dot') drawPoints();
  if (g.type === 'meanerr') out.push(`for (i in seq_len(nrow(bars))) if (is.finite(bars$centre[i])) draw_point(left + bars$x[i], Yv(bars$centre[i]), bars$pt_size[i] * 1.3, bars$pt_shape[i], bars$pt_fill[i], bars$pt_border[i])\nflush_points()\n`);
  // y axis
  const yX = g.left - g.off;
  out.push(`
# ---- Y axis --------------------------------------------------------------------
ax <- ${n(yX)}   # the axis line sits ${n(g.off)} px left of the plot (Tessera's "offset" axes)
p <- p + seg(ax, Yv(y_range[1]), ax, Yv(y_range[2]), colour = axis_ink)
ticks <- ${vec(g.ticks.map((x) => x.v))}; tick_labels <- ${vec(g.ticks.map((x) => plotmath(x.label) ?? rSafe(x.label)))}${g.ticks.some((x) => plotmath(x.label)) ? '  # powers of ten, written as R expressions' : ''}
for (k in seq_along(ticks)) p <- p + seg(ax - ${n(g.tickLen)}, Yv(ticks[k]), ax, Yv(ticks[k]), colour = axis_ink) + label(ax - ${n(g.tickLen + 4)}, Yv(ticks[k]), tick_labels[k], hjust = 1${g.ticks.some((x) => plotmath(x.label)) ? ', parse = TRUE' : ''})
${g.minor.length ? `for (m in ${vec(g.minor)}) p <- p + seg(ax - ${n(g.tickLen * 0.55)}, Yv(m), ax, Yv(m), colour = axis_ink, width = lw * 0.8)\n` : ''}${g.yTitle ? `p <- p + label(${n(g.padL + g.fs * 0.9 - titleSize('y') * 0.35)}, top + plotH / 2, ${ql(g.yTitle)}, size = ${n(titleSize('y'))}, face = ${q(titleFace('y'))}, angle = 90)\n` : ''}`);
  // x axis
  const xAxisY = g.top + g.plotH + g.off;
  const lines = g.xLabels.map((l) => l.lines);
  out.push(`# ---- X axis --------------------------------------------------------------------
xy <- ${n(xAxisY)}
p <- p + seg(${g.axisStyle === 'offset' ? 'left' : 'ax'}, xy, left + plotW, xy, colour = axis_ink)
cats <- ${vec(g.xLabels.map((l) => rSafe(l.lines.join('\n'))))}; cat_x <- left + ${vec(g.xLabels.map((l) => l.x))}
for (k in seq_along(cats)) p <- p + seg(cat_x[k], xy, cat_x[k], xy + ${n(g.tickLen)}, colour = axis_ink)
`);
  if (g.xAngle === 0) out.push(`for (k in seq_along(cats)) p <- p + label(cat_x[k], ${n(g.top + g.xLabelY + g.fs * 0.15)}, cats[k], vjust = 1)\n`);
  else out.push(`for (k in seq_along(cats)) p <- p + label(cat_x[k], ${n(g.top + g.xLabelY + 2)}, cats[k], hjust = 1, vjust = 0.5, angle = ${g.xAngle})\n`);
  void lines;
  g.xRows.forEach((row) => out.push(`# the row of labels under the axis${row.label ? `: ${rSafe(row.label).replace(/[\r\n]+/g, ' ')}` : ''}
p <- p + label(left - 8, ${n(g.top + row.y + g.fs * 0.15)}, ${ql(row.label)}, hjust = 1, vjust = 1)
row_text <- ${vec(row.cells.map((c) => rSafe(c)))}
for (k in seq_along(row_text)) if (nzchar(row_text[k])) p <- p + label(cat_x[k], ${n(g.top + row.y + g.fs * 0.15)}, row_text[k], vjust = 1)
`));
  if (g.xTitle) out.push(`p <- p + label(left + plotW / 2, H - ${n(g.padB + g.fs * 0.6)}, ${ql(g.xTitle)}, size = ${n(titleSize('x'))}, face = ${q(titleFace('x'))}, vjust = 0)\n`);
  if (g.title) out.push(`p <- p + label(left + plotW / 2, ${n(g.padT + g.fs * 1.3)}, ${ql(g.title)}, size = ${n(titleSize('title'))}, face = ${q(titleFace('title'))}, vjust = 0)\n`);
  // significance
  if (g.brackets.length || g.marks.length || g.letters.length) {
    out.push(`
# ---- significance, as Tessera placed it ---------------------------------------
`);
    for (const b of g.brackets) {
      const x1 = `left + ${n(b.x1)}`, x2 = `left + ${n(b.x2)}`, y = n(g.top + b.y), yt = n(g.top + b.y + b.tip), w = n(b.lw);
      // a comparison at one X position (points joined by lines) has a label but no bracket
      const line = b.x2 - b.x1 > 2 ? `seg(${x1}, ${yt}, ${x1}, ${y}, width = ${w}) + seg(${x1}, ${y}, ${x2}, ${y}, width = ${w}) + seg(${x2}, ${y}, ${x2}, ${yt}, width = ${w}) +\n  ` : '';
      out.push(`p <- p + ${line}label(left + ${n((b.x1 + b.x2) / 2)}, ${n(g.top + b.y - b.gap)}, ${ql(b.label)}, size = ${n(b.size)}, face = ${q(b.bold ? 'bold' : 'plain')}, vjust = 0)\n`);
    }
    for (const m of g.marks) out.push(`p <- p + label(left + ${n(m.x)}, ${n(g.top + m.y - m.size * 0.1)}, ${ql(m.label)}, size = ${n(m.size)}, face = ${q(m.bold ? 'bold' : 'plain')})\n`);
    for (const l of g.letters) out.push(`p <- p + label(left + ${n(l.x)}, ${n(g.top + l.y)}, ${ql(l.text)}, size = fs * 1.05, face = "bold", vjust = 0)\n`);
  }
  if (g.valueLabels !== 'none') out.push(`# numbers above the columns
for (i in seq_len(nrow(bars))) { s <- st[[i]]; v <- long$value[long$key == bars$key[i]]; topv <- max(c(v, bars$centre[i], bars$hi[i]), na.rm = TRUE)
  p <- p + label(left + bars$x[i], Yv(topv) - 6, ${g.valueLabels === 'n' ? 'paste0("n=", s$n)' : g.valueLabels === 'median' ? 'format(signif(s$median, 3))' : 'format(signif(s$mean, 3))'}, size = fs * 0.8, vjust = 0) }
`);
  // legend
  if (g.legend.length) {
    out.push(`
# ---- legend --------------------------------------------------------------------
`);
    if (g.legendBox) out.push(`p <- p + annotate("rect", xmin = ${n(g.legendBox.x)}, xmax = ${n(g.legendBox.x + g.legendBox.w)}, ymin = up(${n(g.legendBox.y + g.legendBox.h)}), ymax = up(${n(g.legendBox.y)}), fill = "white", colour = ink, linewidth = lin(lw * 0.6))\n`);
    for (const l of g.legend) {
      if (l.kind === 'rect') out.push(`p <- p + annotate("rect", xmin = ${n(l.x)}, xmax = ${n(l.x + g.fs * 1.1)}, ymin = up(${n(l.y + g.fs * 0.45)}), ymax = up(${n(l.y - g.fs * 0.45)}), fill = ${q(l.color)}, alpha = ${n(l.alpha)}, colour = NA) + annotate("rect", xmin = ${n(l.x)}, xmax = ${n(l.x + g.fs * 1.1)}, ymin = up(${n(l.y + g.fs * 0.45)}), ymax = up(${n(l.y - g.fs * 0.45)}), fill = NA, colour = ${q(l.border)}, linewidth = lin(lw * 0.8))\n`);
      else out.push(`draw_point(${n(l.x + g.fs * 0.8)}, ${n(l.y)}, ${n(sheet.graph.pointSize)}, ${q(l.shape ?? 'circle')}, ${q(l.fill ?? l.color)}, "#333333")\n`);
      out.push(`p <- p + label(${n(l.x + g.fs * 2.1)}, ${n(l.y)}, ${ql(l.name)}, hjust = 0)\n`);
    }
  }
  if (g.legend.some((l) => l.kind !== 'rect')) out.push('flush_points()\n');
  for (const nt of g.notes) out.push(`p <- p + label(${n(nt.x)}, ${n(nt.y - nt.size * 0.35)}, ${ql(nt.text.replace(/\^([^^]+)\^/g, '$1').replace(/_([^_]+)_/g, '$1'))}, size = ${n(nt.size)}, hjust = ${nt.anchor === 'start' ? 0 : nt.anchor === 'end' ? 1 : 0.5}, face = ${q(nt.bold && nt.italic ? 'bold.italic' : nt.bold ? 'bold' : nt.italic ? 'italic' : 'plain')}, colour = ${q(nt.color)})  # text added on the graph\n`);
  out.push(`
# the picture is exactly W x H, with nothing added around it
p <- p + scale_fill_identity() + scale_colour_identity() + scale_linewidth_identity() +
  scale_x_continuous(limits = c(0, W), expand = c(0, 0)) + scale_y_continuous(limits = c(0, H), expand = c(0, 0)) +
  coord_cartesian(clip = "off") + theme_void() + theme(plot.margin = margin(0, 0, 0, 0), plot.background = element_rect(fill = "white", colour = NA))
p
`);
  // helpers used above, put before drawing
  const helpers = `${POINT_HELPERS}hatch <- function(x0, x1, y0, y1, kind, ink) {
  s <- list(); g <- 6
  if (kind %in% c("diagonal", "cross")) for (cc in seq(floor((x0 + y0) / g) * g, x1 + y1, by = g)) { a <- max(x0, cc - y1); b <- min(x1, cc - y0); if (a < b) s[[length(s) + 1]] <- c(a, cc - a, b, cc - b) }
  if (kind %in% c("diagonal-back", "cross")) for (cc in seq(floor((y0 - x1) / g) * g, y1 - x0, by = g)) { a <- max(x0, y0 - cc); b <- min(x1, y1 - cc); if (a < b) s[[length(s) + 1]] <- c(a, a + cc, b, b + cc) }
  if (kind == "horizontal") for (y in seq(ceiling(y0 / g) * g + 3, y1, by = g)) s[[length(s) + 1]] <- c(x0, y, x1, y)
  if (kind == "vertical") for (x in seq(ceiling(x0 / g) * g + 3, x1, by = g)) s[[length(s) + 1]] <- c(x, y0, x, y1)
  if (kind == "dots") { d <- expand.grid(x = seq(ceiling(x0 / g) * g + 3, x1, by = g), y = seq(ceiling(y0 / g) * g + 3, y1, by = g))
    return(annotate("point", x = d$x, y = up(d$y), shape = 16, stroke = 0, size = 2.2 * gscale / ggplot2::.pt, colour = ink)) }
  if (!length(s)) return(NULL)
  m <- do.call(rbind, s)
  annotate("segment", x = m[, 1], y = up(m[, 2]), xend = m[, 3], yend = up(m[, 4]), colour = ink, linewidth = lin(1.1))
}
`;
  const all = out.join('');
  return all.replace('p <- ggplot() + annotate("rect", xmin = 0, xmax = W, ymin = 0, ymax = H, fill = "white")\n', helpers + 'p <- ggplot() + annotate("rect", xmin = 0, xmax = W, ymin = 0, ymax = H, fill = "white")\n');
}

/** the points, error bars and lines of an XY graph, computed by R from `d` */
function xyMarks(sheet: Sheet): { graph: Sheet['graph']; code: string } {
  const g = sheet.graph, m = xyGeometry(sheet);
  // straight fits are recomputed from the data; other curves keep the picture's own points
  const lin = m.linear;
  const code = `# ---- the data: points, error bars and lines, computed from d --------------------
left <- ${n(m.left)}; top <- ${n(m.top)}; plotW <- ${n(m.plotW)}; plotH <- ${n(m.plotH)}; lw <- ${n(g.lineWidth)}   # plot area and line width
pos <- function(v, range, log) { f <- function(x) if (log) suppressWarnings(log10(x)) else x; (f(v) - f(range[1])) / (f(range[2]) - f(range[1])) }
X <- function(v) left + plotW * pos(v, c(${m.xDomain.join(', ')}), ${m.xLog ? 'TRUE' : 'FALSE'})
Y <- function(v, right = FALSE) top + plotH * (1 - ${m.y2Domain ? `if (right) pos(v, c(${m.y2Domain.join(', ')}), FALSE) else ` : ''}pos(v, c(${m.yDomain.join(', ')}), ${m.yLog ? 'TRUE' : 'FALSE'}))
${STAT_HELPERS(g.errorBar)}
# lines, cut off at the edges of the plot
seg <- function(x, y, xend, yend, colour = "#111111", width = lw) {
  box <- c(left - 2, left + plotW + 2, top - 4, top + plotH + 4); t0 <- rep(0, length(x)); t1 <- rep(1, length(x)); dx <- xend - x; dy <- yend - y
  for (e in list(list(-dx, x - box[1]), list(dx, box[2] - x), list(-dy, y - box[3]), list(dy, box[4] - y))) {
    p <- e[[1]]; r <- e[[2]] / p; t0 <- ifelse(p < 0, pmax(t0, r), t0); t1 <- ifelse(p > 0, pmin(t1, r), t1); t1 <- ifelse(p == 0 & e[[2]] < 0, -1, t1)
  }
  k <- which(t0 <= t1); if (!length(k)) return(NULL)
  annotate("segment", x = (x + t0 * dx)[k], y = up((y + t0 * dy)[k]), xend = (x + t1 * dx)[k], yend = up((y + t1 * dy)[k]), colour = colour, linewidth = lin(width), lineend = "round")
}
${POINT_HELPERS}
sets <- list(
${m.series.map((s) => `  list(name = ${q(s.name)}, columns = ${vec(xyColumns(sheet.data, s.index))}, colour = ${q(hex6(s.color))}, fill = ${q(hex6(s.fill))}, border = ${q(hex6(s.stroke))}, shape = ${q(s.shape)}, size = ${n(s.size)}${m.y2Domain ? `, right = ${s.right ? 'TRUE' : 'FALSE'}` : ''})`).join(',\n')}
)
for (s in sets) {
  xv <- d[[1]]; yv <- as.matrix(d[, s$columns, drop = FALSE])
  keep <- is.finite(xv) & rowSums(is.finite(yv)) > 0${m.xLog ? ' & xv > 0' : ''}
  xv <- xv[keep]; yv <- yv[keep, , drop = FALSE]
  if (!length(xv)) next
  Ys <- function(v) Y(v${m.y2Domain ? ', s$right' : ''})
  ce <- t(apply(yv, 1, function(v) centre_err(summ(v))))   # mean, lower and upper end of the error bar at each X
  px <- X(xv)
${lin ? `  xf <- ${lin.xLog ? 'log10(xv)' : 'xv'}; dat <- data.frame(x = rep(xf, ncol(yv)), y = as.vector(yv)); fit <- lm(y ~ x, data = dat); ends <- range(dat$x[is.finite(dat$y)])   # the regression line
  fy <- predict(fit, data.frame(x = ends)); fx <- X(${lin.xLog ? '10^ends' : 'ends'})
  p <- p + seg(fx[1], Ys(fy[1]), fx[2], Ys(fy[2]), colour = s$colour, width = lw * 1.3)
` : ''}${g.connect ? `  o <- order(xv); k <- length(o)
  if (k > 1) p <- p + seg(px[o[-k]], Ys(ce[o[-k], 1]), px[o[-1]], Ys(ce[o[-1], 1]), colour = s$colour)   # joins the means
` : ''}${g.xyPoints === 'mean' ? `  e <- which(is.finite(ce[, 2])); cap <- ${n(Math.max(6, g.pointSize * 0.9))} / 2
  if (length(e)) {
    p <- p + seg(px[e], Ys(ce[e, ${g.errorDirection === 'up' ? 1 : 2}]), px[e], Ys(ce[e, 3]), width = lw * 0.9) + seg(px[e] - cap, Ys(ce[e, 3]), px[e] + cap, Ys(ce[e, 3]), width = lw * 0.9)
${g.errorDirection === 'both' ? '    p <- p + seg(px[e] - cap, Ys(ce[e, 2]), px[e] + cap, Ys(ce[e, 2]), width = lw * 0.9)\n' : ''}  }
  dots <- data.frame(x = px, y = Ys(ce[, 1]))
` : `  dots <- data.frame(x = rep(px, ncol(yv)), y = Ys(as.vector(yv)))   # every value
`}  dots <- dots[is.finite(dots$x) & is.finite(dots$y) & dots$x >= left - 2 & dots$x <= left + plotW + 2 & dots$y >= top - 4 & dots$y <= top + plotH + 4, ]
  for (i in seq_len(nrow(dots))) draw_point(dots$x[i], dots$y[i], s$size, s$shape, s$fill, s$border)
  flush_points()
}
`;
  return { graph: { ...g, marksInR: true }, code };
}
