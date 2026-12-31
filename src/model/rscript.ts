// Stand-alone R scripts saved with exported graphs and figures, so anyone can reproduce them in R without Tessera:
// the data as entered (excluded values left out), the analyses shown under the graph, and the graph as ggplot2 code.
import pkg from '../../package.json';
import type { Sheet } from '../types';
import type { FigureLayout, LayoutItem } from './layout';
import { letterOf } from './layout';
import { effectiveData } from './extract';
import { tableForR } from '../components/Tools';
import { ggplotCode, plotInches } from './rcode';
import { exactGgplot, exactInches } from './rexact';
import { simpleGgplot } from './rsimple';
import { allSlots } from './slots';
import { viewList } from './views';
import { plainSummary } from './plain';

const VERSION = pkg.version;
const q = (s: string) => JSON.stringify(s ?? '');
const wrap = (items: string[], indent = '    ') => {
  const lines: string[] = []; let cur = '';
  for (const it of items) { if (cur.length + it.length > 100) { lines.push(cur); cur = ''; } cur += (cur ? ', ' : '') + it; }
  if (cur) lines.push(cur);
  return lines.join(',\n' + indent);
};
export const fileSafe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'graph';

const csvCell = (v: string | number | null | undefined, text: boolean) => (v === null || v === undefined || (!text && !Number.isFinite(v as number)) ? '' : text || typeof v === 'string' ? `"${String(v).replace(/"/g, '""')}"` : String(v));

/** the whole table as entered (excluded values included), the file the script reads */
export function dataCsv(sheet: Sheet): string {
  const t = tableForR(sheet.data);
  const L = Math.max(0, ...t.columns.map((c) => c.values.length));
  const lines = [t.columns.map((c) => csvCell(c.name, true)).join(',')];
  for (let r = 0; r < L; r++) lines.push(t.columns.map((c) => csvCell(c.values[r], !!c.text)).join(','));
  return '\ufeff' + lines.join('\r\n') + '\r\n'; // the mark at the start makes Excel read µ, ° and Šídák correctly
}
export const dataFileName = (base: string) => `${base} - Tessera data.csv`;

/** R code that finds the folder this script is in, so it works from anywhere (Rscript, source(), or line by line after setwd()) */
const FIND_FOLDER = `# the folder of this script (when it is run line by line, the working directory: setwd("path/to/this/folder"))
script_dir <- tryCatch({
  f <- sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE))
  if (length(f)) dirname(gsub("~+~", " ", f[1], fixed = TRUE)) else if (!is.null(sys.frames()[[1]]$ofile)) dirname(sys.frames()[[1]]$ofile) else "."
}, error = function(e) ".")
`;

/** R code that reads the data file into `d`, leaves out what was excluded in Tessera, and makes the long form */
function dataCode(sheet: Sheet, file: string): string {
  const raw = sheet.data, t = tableForR(raw);
  const L = Math.max(0, ...t.columns.map((c) => c.values.length));
  const types = t.columns.map((c) => (c.text ? 'character' : 'numeric'));
  const runs: [string, number][] = []; types.forEach((x) => { const l = runs[runs.length - 1]; if (l && l[0] === x) l[1]++; else runs.push([x, 1]); });
  const nums = t.columns.filter((c) => !c.text).flatMap((c) => c.values).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const textCols = t.columns.map((c, i) => (c.text ? i + 1 : 0)).filter(Boolean);
  let out = `${FIND_FOLDER}data_file <- file.path(script_dir, ${q(file)})
if (!file.exists(data_file)) data_file <- ${q(file)}
if (!file.exists(data_file)) stop("Keep ", ${q(file)}, " in the same folder as this script, and set that folder as the working directory")
d <- read.csv(data_file, check.names = FALSE, na.strings = "", fileEncoding = "UTF-8-BOM",
              colClasses = c(${runs.map(([x, k]) => (k > 1 ? `rep(${q(x)}, ${k})` : q(x))).join(', ')}))
${textCols.length ? `for (i in c(${textCols.join(', ')})) d[[i]] <- factor(d[[i]], levels = unique(d[[i]][!is.na(d[[i]])]))  # names, in the order of the table\n` : ''}# the file held ${nums.length} numbers in ${L} rows when it was exported
local({
  v <- unlist(d[sapply(d, is.numeric)]); v <- v[is.finite(v)]
  if (nrow(d) != ${L} || length(v) != ${nums.length} || !isTRUE(all.equal(sum(v), ${String(nums.reduce((a, b) => a + b, 0))}))) warning("The data file has changed since it was exported from Tessera, so the results may differ")
})
`;
  // values excluded in Tessera stay in the file and are left out here, one line each, so it is clear what was done
  const eff = effectiveData(sheet);
  if (eff !== raw) {
    const lines: string[] = [];
    if (raw.kind === 'nested' && eff.kind === 'nested') {
      const gone: number[] = []; let k = 0;
      raw.groups.forEach((_, gi) => raw.units[gi].forEach((__, ui) => (raw.values[gi]?.[ui] ?? []).forEach((v, r) => { if (v === null) return; k++; if ((eff.values[gi]?.[ui]?.[r] ?? null) === null) gone.push(k); })));
      if (gone.length) lines.push(`d <- d[-c(${gone.join(', ')}), ]  # ${gone.length === 1 ? 'this row was' : 'these rows were'} excluded`);
    } else {
      const e = tableForR(eff);
      t.columns.forEach((c, ci) => c.values.forEach((v, r) => { if (v !== null && v !== undefined && (e.columns[ci]?.values[r] ?? null) === null) lines.push(`d[${r + 1}, ${t.columns.filter((x) => x.name === c.name).length === 1 ? q(c.name) : ci + 1}] <- NA  # excluded, was ${v}`); }));
    }
    if (lines.length) out += `\n# values excluded in Tessera\n${lines.join('\n')}\n`;
  }
  out += longCode(raw);
  return out;
}

/** the same values with one row per value, made from `d` */
function longCode(d: Sheet['data']): string {
  const tidy = 'long <- droplevels(long[is.finite(long$value), ]); rownames(long) <- NULL\n';
  if (d.kind === 'column' && !d.summary) return `
# the same values with one row per value
long <- data.frame(
  group = factor(rep(names(d), each = nrow(d)), levels = unique(names(d))),
  value = unlist(d, use.names = FALSE),
  row = factor(rep(seq_len(nrow(d)), times = ncol(d)))
)
${tidy}`;
  if (d.kind === 'grouped') return `
# the same values with one row per value: row and col are the two factors (group is another name for col),
# subject is the replicate number
sets <- c(${wrap(d.cols.map(q))}); reps <- ${d.reps}
long <- data.frame(
  group = factor(rep(rep(sets, each = reps), times = nrow(d)), levels = unique(sets)),
  value = as.vector(t(as.matrix(d[, 1 + seq_len(length(sets) * reps)]))),
  row = rep(d$row, each = length(sets) * reps)
)
long$col <- long$group
long$subject <- factor(rep(seq_len(reps), times = length(sets) * nrow(d)))
${tidy}`;
  if (d.kind === 'nested') return '\n# the same table under the names the graph uses: row is the animal (subcolumn)\nlong <- data.frame(group = d$group, value = d$value, row = d$unit)\n';
  return '';
}

/** The first lines of the graph code inside Tessera: which table it uses, and how the one-row-per-value form is made. */
export function tableHeader(sheet: Sheet, code: string): string {
  const uses = /\blong\b/.test(code) ? longCode(sheet.data).trim() : '';
  return `# the table "${sheet.name.replace(/[\r\n]+/g, ' ')}" in Tessera\nd <- experiments[[${q(sheet.name)}]]\n${uses ? '\n' + uses + '\n' : ''}\n`;
}

const SHORT_NOTE = `# SHORT VERSION, NOT AN EXACT COPY of the graph in Tessera. The data are the same, but ggplot2 chooses the spacing,
# point positions and axis ticks, and single bars or points formatted by hand are left out. For the exact graph, use "Exact copy".

`;
/** Tessera's R code for a graph: 'short' is ordinary ggplot2 (null when the graph has no short version), 'exact' copies the picture. */
export function graphCode(sheet: Sheet, style: 'short' | 'exact'): string | null {
  const s: Sheet = { ...sheet, graph: { ...sheet.graph, rPlot: undefined } };
  try {
    const code = style === 'short' ? simpleGgplot(s) : exactGgplot(s) ?? ggplotCode(s);
    return code ? (style === 'short' ? SHORT_NOTE : '') + tableHeader(s, code) + code.trimStart() : null;
  } catch { return null; }
}
/** the size R draws a graph at, in inches */
export function graphInches(sheet: Sheet) {
  const s: Sheet = { ...sheet, graph: { ...sheet.graph, rPlot: undefined } };
  try { return exactInches(s); } catch { return plotInches(s); }
}
/** the code the user edited, when that is what draws the graph */
const editedCode = (sheet: Sheet) => { const r = sheet.graph.rPlot; return r?.code && r.auto === false ? r.code : null; };
const drawsShort = (sheet: Sheet) => { const r = sheet.graph.rPlot; return !!(r?.on && r.style === 'short' && r.auto !== false); };

/** the R code of each analysis shown under the graph, with the result Tessera reported, so the two can be compared */
function statsCode(sheet: Sheet): string {
  const parts = allSlots(sheet).filter((s) => s.analysis && s.result && (s.result as { rcode?: string }).rcode).map((s) => {
    const r = s.result as { rcode?: string; test_label?: string };
    const label = r.test_label ?? s.analysis!.test.replace(/_/g, ' ');
    const sum = plainSummary(r, s.resultError);
    const said = [sum.headline, ...sum.lines].filter(Boolean).map((l) => `#   ${l}`).join('\n');
    return `# ---- ${label}\n# Tessera reported:\n${said}\ntessera_run(${q(label)}, {\n${r.rcode!.trim().split('\n').map((l) => (l ? '  ' + l : l)).join('\n')}\n})`;
  });
  if (!parts.length) return '# (no analyses on this graph)\n';
  return `# Each analysis reads d and long, and runs in its own space so it cannot change them. Where Tessera's code is a
# summary of a calculation done step by step (some corrected ANOVAs), a comment says so; the reported result is above it.
tessera_run <- function(label, code) {
  cat("\\n==== ", label, " ====\\n", sep = "")
  env <- new.env(parent = parent.frame())
  tryCatch(for (e in as.list(substitute(code))[-1]) { v <- withVisible(eval(e, env)); if (v$visible) print(v$value) },
           error = function(err) cat("(Not run here: ", conditionMessage(err), ". The result Tessera reported is in the comments above.)\\n", sep = ""))
  invisible(NULL)
}

` + parts.join('\n\n') + '\n';
}

/** The files that reproduce one graph: the R script and the data it reads. */
export function graphFiles(sheet: Sheet, base: string, opts: { project?: string; panel?: string; dataBase?: string } = {}): { name: string; content: string }[] {
  return [{ name: `${base}.R`, content: graphScript(sheet, { ...opts, base }) }, { name: dataFileName(opts.dataBase ?? base), content: dataCsv(sheet) }];
}

/** One graph: data, statistics and ggplot2 code, saving the graph as a PDF when run on its own. */
export function graphScript(sheet: Sheet, opts: { project?: string; panel?: string; base?: string; /** when several graphs of one table share its data file */ dataBase?: string } = {}): string {
  const base = opts.base ?? fileSafe(sheet.name), data = dataFileName(opts.dataBase ?? base);
  const view = viewList(sheet)[sheet.viewIndex ?? 0]?.name ?? 'Graph 1';
  const edited = editedCode(sheet);
  const plain: Sheet = { ...sheet, graph: { ...sheet.graph, rPlot: undefined } };
  let main: string | null = null; // the short version, when that is what Tessera shows
  if (drawsShort(sheet)) try { main = simpleGgplot(plain); } catch { /* use the exact copy */ }
  const size = edited ? { width: sheet.graph.rPlot!.width, height: sheet.graph.rPlot!.height } : graphInches(sheet);
  const graph = edited ?? (main && SHORT_NOTE + main) ?? exactGgplot(plain) ?? ggplotCode(plain);
  const section = edited ? `## 3. The graph (ggplot2), with the code as edited in Tessera -----------------------
# the edited code looks its table up by name
experiments <- setNames(list(d), ${q(sheet.name)})

${edited.trim()}` : `## 3. The graph (ggplot2)${main ? '' : ', drawn as Tessera draws it'} ${'-'.repeat(main ? 52 : 30)}
${graph.trim()}`;
  const out = `${base} (drawn by R)`; // never over the picture Tessera exported
  return `# ${opts.panel ? `Panel ${opts.panel}: ` : ''}${sheet.name} — ${view}
# Reproducible R script exported from Tessera ${VERSION} on ${new Date().toISOString().slice(0, 10)}${opts.project ? ` (project: ${opts.project})` : ''}.
#
# Run it in R 4.0 or later. It needs ggplot2 (install.packages("ggplot2")); the analyses may need the packages they load.
# It reads the data from "${data}", which was saved with it: keep the two files together.
# Running it reads the data, repeats the statistics shown in Tessera and draws the graph as "p".
# Values excluded in Tessera are still in the data file, and are left out in part 1. Fine touches added by hand in Tessera (text boxes, single
# bars recoloured, dragged brackets) may look slightly different; the data, statistics and design are the same.

## 1. Data, read from the file ----------------------------------------------------
${dataCode(sheet, data)}
## 2. Statistics shown with the graph -------------------------------------------
${statsCode(sheet)}
${section}

# save the graph when this script is run on its own (a figure script sets in_figure to skip this)
if (!exists("in_figure") || !isTRUE(in_figure)) {
  ggplot2::ggsave(${q(out + '.pdf')}, p, width = ${size.width.toFixed(4)}, height = ${size.height.toFixed(4)}, units = "in")
}
`;
}

/** A figure: one script per graph panel, plus figure.R that runs them all and places the graphs where they are on the page. */
export function figureScripts(layout: FigureLayout, sheets: Sheet[], itemHeight: (it: LayoutItem) => number, project?: string): { name: string; content: string }[] {
  const files: { name: string; content: string }[] = [];
  const panels: string[] = [];
  const graphs = layout.items.filter((i) => i.type === 'graph' && sheets.some((s) => s.id === i.sheetId));
  graphs.forEach((it, k) => {
    const s = sheets.find((x) => x.id === it.sheetId)!;
    const letter = letterOf(layout, it).replace(/[()]/g, '');
    const base = `${letter ? letter + ' - ' : `${k + 1} - `}${fileSafe(s.name)}`, fname = `${base}.R`;
    if (!files.some((f) => f.name === fname)) files.push(...graphFiles(s, base, { project, panel: letter || undefined }));
    const W = layout.widthMm, H = layout.heightMm, h = itemHeight(it);
    // graphs drawn exactly as in Tessera are scaled to the panel like Tessera scales them (text and lines too)
    const scale = !editedCode(s) ? it.w / (exactInches(s).width * 25.4) : 1;
    panels.push(`  list(file = ${q(fname)}, letter = ${q(letterOf(layout, it))}, x = ${(it.x / W).toFixed(4)}, y = ${(1 - it.y / H).toFixed(4)}, w = ${(it.w / W).toFixed(4)}, h = ${(h / H).toFixed(4)}, scale = ${scale.toFixed(4)})`);
  });
  const others = layout.items.filter((i) => i.type !== 'graph').length;
  files.unshift({
    name: 'figure.R', content: `# ${layout.name} — reproducible R script exported from Tessera ${VERSION} on ${new Date().toISOString().slice(0, 10)}${project ? ` (project: ${project})` : ''}.
#
# Each graph panel has its own script in this folder (statistics and ggplot2 code) and its own data file (.csv), which
# the script reads. This script runs them
# and places the graphs on a ${layout.widthMm} × ${layout.heightMm} mm page where they are in Tessera, with their panel letters.
# Run it with this folder as the working directory, e.g. setwd("path/to/this/folder"); source("figure.R")
${others ? `# The figure also has ${others} image${others === 1 ? '' : 's'}, text box${others === 1 ? '' : 'es'} or shape${others === 1 ? '' : 's'}, which are in the exported picture but not drawn here.\n` : ''}
library(ggplot2)
library(grid)

${FIND_FOLDER}
panels <- list(
${panels.join(',\n')}
)

draw_figure <- function() {
  grid.newpage()
  for (pn in panels) {
    e <- new.env()
    assign("in_figure", TRUE, envir = e)
    assign("panel_scale", pn$scale, envir = e)
    sys.source(file.path(script_dir, pn$file), envir = e)
    print(e$p, vp = viewport(x = pn$x, y = pn$y, width = pn$w, height = pn$h, just = c("left", "top")))
    if (nzchar(pn$letter)) grid.text(pn$letter, x = unit(pn$x, "npc") + unit(1, "mm"), y = unit(pn$y, "npc") - unit(1, "mm"),
                                     just = c("left", "top"), gp = gpar(fontsize = ${layout.letterSize}, fontface = "bold"))
  }
}

pdf(${q(fileSafe(layout.name) + ' (drawn by R).pdf')}, width = ${(layout.widthMm / 25.4).toFixed(3)}, height = ${(layout.heightMm / 25.4).toFixed(3)})
draw_figure()
dev.off()
draw_figure()  # and show it in the plot window
`
  });
  return files;
}
