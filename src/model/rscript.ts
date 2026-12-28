// Stand-alone R scripts saved with exported graphs and figures, so anyone can reproduce them in R without Tessera:
// the data as entered (excluded values left out), the analyses shown under the graph, and the graph as ggplot2 code.
import type { Sheet } from '../types';
import type { FigureLayout, LayoutItem } from './layout';
import { letterOf } from './layout';
import { effectiveData } from './extract';
import { tableForR } from '../components/Tools';
import { ggplotCode, plotInches } from './rcode';
import { exactGgplot, exactInches } from './rexact';
import { allSlots } from './slots';
import { viewList } from './views';
import { plainSummary } from './plain';

const VERSION = '1.0.3';
const q = (s: string) => JSON.stringify(s ?? '');
const rNum = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? 'NA' : String(v));
const wrap = (items: string[], indent = '    ') => {
  const lines: string[] = []; let cur = '';
  for (const it of items) { if (cur.length + it.length > 100) { lines.push(cur); cur = ''; } cur += (cur ? ', ' : '') + it; }
  if (cur) lines.push(cur);
  return lines.join(',\n' + indent);
};
export const fileSafe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'graph';

/** the table as R code that builds `d` (one column per data set) and, for column-like tables, `long` */
function dataCode(sheet: Sheet): string {
  const t = tableForR(effectiveData(sheet));
  const L = Math.max(0, ...t.columns.map((c) => c.values.length));
  const cols = t.columns.map((c) => {
    const vals = [...c.values, ...Array(L - c.values.length).fill(null)];
    const v = c.text ? vals.map((x) => (x === null || x === undefined ? 'NA' : q(String(x)))) : vals.map((x) => rNum(x as number | null));
    return `  ${q(c.name)} = ${c.text ? 'factor(' : ''}c(${wrap(v)})${c.text ? ')' : ''}`;
  });
  let out = `d <- data.frame(\n${cols.join(',\n')},\n  check.names = FALSE\n)\n`;
  if (t.long) {
    const lg = t.long;
    out += `\n# the same values in long format: one row per value\nlong <- data.frame(\n` +
      `  group = factor(c(${wrap(lg.group.map(q))}),\n    levels = c(${wrap([...new Set(lg.group)].map(q))})),\n` +
      `  value = c(${wrap(lg.value.map(rNum))})` +
      (lg.row ? `,\n  row = factor(c(${wrap(lg.row.map(q))}))` : '') + `\n)\n`;
  }
  return out;
}

/** grouped tables: one row per value with its subject (replicate), row and column, as the analyses use them */
function groupedLongCode(sheet: Sheet): string {
  const d = effectiveData(sheet);
  if (d.kind !== 'grouped') return '';
  const subj: string[] = [], row: string[] = [], col: string[] = [], val: string[] = [];
  d.rows.forEach((rw, r) => d.cols.forEach((c, ci) => (d.values[r]?.[ci] ?? []).forEach((v, k) => { if (v !== null && v !== undefined) { subj.push(q(String(k + 1))); row.push(q(rw)); col.push(q(c)); val.push(rNum(v)); } })));
  return `
# one row per value with its subject (replicate number), row and column: the layout the analyses use
dl <- data.frame(
` +
    `  subject = factor(c(${wrap(subj)})),
  row = factor(c(${wrap(row)}), levels = c(${wrap(d.rows.map(q))})),
` +
    `  col = factor(c(${wrap(col)}), levels = c(${wrap(d.cols.map(q))})),
  value = c(${wrap(val)})
)
` +
    `# rows x subjects matrix of one data set (column)
set_matrix <- function(set) { x <- dl[dl$col == set, ]; unclass(stats::xtabs(value ~ row + subject, data = x)) }
`;
}

/** the R code of each analysis shown under the graph, with the result Tessera reported, so the two can be compared */
function statsCode(sheet: Sheet): string {
  const grouped = effectiveData(sheet).kind === 'grouped';
  const cols = grouped ? (effectiveData(sheet) as { cols: string[] }).cols : [];
  const parts = allSlots(sheet).filter((s) => s.analysis && s.result && (s.result as { rcode?: string }).rcode).map((s) => {
    const r = s.result as { rcode?: string; test_label?: string };
    const label = r.test_label ?? s.analysis!.test.replace(/_/g, ' ');
    const sum = plainSummary(r, s.resultError);
    const said = [sum.headline, ...sum.lines].filter(Boolean).map((l) => `#   ${l}`).join('\n');
    const pair = /\((.+) vs\. (.+)\)\s*$/.exec(label);
    const ab = grouped ? (pair ? [pair[1], pair[2]] : cols.slice(0, 2)).filter((x) => cols.includes(x)) : [];
    return `# ---- ${label}\n# Tessera reported:\n${said}\n` +
      `tessera_run(${q(label)}, r"---(\n${r.rcode!.trim()}\n)---"${ab.length === 2 ? `, A = set_matrix(${q(ab[0])}), B = set_matrix(${q(ab[1])})` : ''})`;
  });
  if (!parts.length) return '# (no analyses on this graph)\n';
  return `# Each analysis runs in its own space, so they cannot change d or long. Where Tessera's code is a summary of
# a calculation done step by step (some corrected ANOVAs), the printed note says so; the reported result is above it.
tessera_run <- function(label, code, A = NULL, B = NULL) {
  cat("\n==== ", label, " ====\n", sep = "")
  env <- new.env()
  if (exists("dl")) assign("d", dl, envir = env) else assign("d", d, envir = env)
  if (exists("long")) assign("long", long, envir = env)
  if (!is.null(A)) { assign("A", A, envir = env); assign("B", B, envir = env) }
  tryCatch(for (e in parse(text = code)) { v <- withVisible(eval(e, env)); if (v$visible) print(v$value) },
           error = function(err) cat("(Not run here: ", conditionMessage(err), ". The result Tessera reported is in the comments above.)\n", sep = ""))
  invisible(NULL)
}

` + parts.join('\n\n') + '\n';
}

/** One graph: data, statistics and ggplot2 code, saving the graph as a PDF when run on its own. */
export function graphScript(sheet: Sheet, opts: { project?: string; panel?: string } = {}): string {
  const view = viewList(sheet)[sheet.viewIndex ?? 0]?.name ?? 'Graph 1';
  const exact = sheet.graph.rPlot?.code ? null : exactGgplot(sheet);
  const size = exact ? exactInches(sheet) : plotInches(sheet);
  const graph = sheet.graph.rPlot?.code ?? exact ?? ggplotCode(sheet);
  const out = fileSafe(sheet.name);
  return `# ${opts.panel ? `Panel ${opts.panel}: ` : ''}${sheet.name} — ${view}
# Reproducible R script exported from Tessera ${VERSION} on ${new Date().toISOString().slice(0, 10)}${opts.project ? ` (project: ${opts.project})` : ''}.
#
# Run it in R 4.0 or later. It needs ggplot2 (install.packages("ggplot2")); the analyses may need the packages they load.
# Running it rebuilds the data table, repeats the statistics shown in Tessera and draws the graph as "p".
# Values excluded in Tessera are left out here too. Fine touches added by hand in Tessera (text boxes, single
# bars recoloured, dragged brackets) may look slightly different; the data, statistics and design are the same.

## 1. Data, as entered in Tessera ------------------------------------------------
${dataCode(sheet)}${groupedLongCode(sheet)}
## 2. Statistics shown with the graph -------------------------------------------
${statsCode(sheet)}
## 3. The graph (ggplot2), drawn as Tessera draws it ------------------------------
${graph.trim()}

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
    const fname = `${letter ? letter + ' - ' : `${k + 1} - `}${fileSafe(s.name)}.R`;
    if (!files.some((f) => f.name === fname)) files.push({ name: fname, content: graphScript(s, { project, panel: letter || undefined }) });
    const W = layout.widthMm, H = layout.heightMm, h = itemHeight(it);
    // graphs drawn exactly as in Tessera are scaled to the panel like Tessera scales them (text and lines too)
    const scale = !s.graph.rPlot?.code ? it.w / (exactInches(s).width * 25.4) : 1;
    panels.push(`  list(file = ${q(fname)}, letter = ${q(letterOf(layout, it))}, x = ${(it.x / W).toFixed(4)}, y = ${(1 - it.y / H).toFixed(4)}, w = ${(it.w / W).toFixed(4)}, h = ${(h / H).toFixed(4)}, scale = ${scale.toFixed(4)})`);
  });
  const others = layout.items.filter((i) => i.type !== 'graph').length;
  files.unshift({
    name: 'figure.R', content: `# ${layout.name} — reproducible R script exported from Tessera ${VERSION} on ${new Date().toISOString().slice(0, 10)}${project ? ` (project: ${project})` : ''}.
#
# Each graph panel has its own script in this folder (data, statistics and ggplot2 code). This script runs them
# and places the graphs on a ${layout.widthMm} × ${layout.heightMm} mm page where they are in Tessera, with their panel letters.
# Run it with this folder as the working directory, e.g. setwd("path/to/this/folder"); source("figure.R")
${others ? `# The figure also has ${others} image${others === 1 ? '' : 's'}, text box${others === 1 ? '' : 'es'} or shape${others === 1 ? '' : 's'}, which are in the exported picture but not drawn here.\n` : ''}
library(ggplot2)
library(grid)

panels <- list(
${panels.join(',\n')}
)

draw_figure <- function() {
  grid.newpage()
  for (pn in panels) {
    e <- new.env()
    assign("in_figure", TRUE, envir = e)
    assign("panel_scale", pn$scale, envir = e)
    sys.source(pn$file, envir = e)
    print(e$p, vp = viewport(x = pn$x, y = pn$y, width = pn$w, height = pn$h, just = c("left", "top")))
    if (nzchar(pn$letter)) grid.text(pn$letter, x = unit(pn$x, "npc") + unit(1, "mm"), y = unit(pn$y, "npc") - unit(1, "mm"),
                                     just = c("left", "top"), gp = gpar(fontsize = ${layout.letterSize}, fontface = "bold"))
  }
}

pdf(${q(fileSafe(layout.name) + '.pdf')}, width = ${(layout.widthMm / 25.4).toFixed(3)}, height = ${(layout.heightMm / 25.4).toFixed(3)})
draw_figure()
dev.off()
draw_figure()  # and show it in the plot window
`
  });
  return files;
}
