// The R code shown with a result names the data ("d[["Control"]]") instead of copying the numbers into the code.
// Here are the R expressions that read each column; the engine puts them into the code it writes (it never runs them).
import type { TableData } from '../types';

const q = (s: string) => JSON.stringify(s ?? '');

/** tables entered as mean, SD (or SEM) and N: values with exactly that mean, SD and N give the same test results */
export const FROM_SUMMARY = `# the table holds means, errors and Ns: these are values with exactly that mean, SD and N
from_summary <- function(mean, sd, n) if (n < 2) mean else mean + sd * as.vector(scale(seq_len(n)))`;

/** how R reads each column a column test works on */
export function columnRefs(d: TableData, n: number): string[] {
  if (d.kind === 'column') {
    if (d.summary) return d.groups.map((_, i) => `from_summary(d$mean[${i + 1}], ${d.summary!.error === 'sem' ? `d$sem[${i + 1}] * sqrt(d$n[${i + 1}])` : `d$sd[${i + 1}]`}, d$n[${i + 1}])`);
    // two columns with the same name can only be told apart by position
    return d.groups.map((g, i) => (d.groups.indexOf(g) === d.groups.lastIndexOf(g) ? `d[[${q(g)}]]` : `d[[${i + 1}]]`));
  }
  if (d.kind === 'grouped') {
    const cell = (r: number, c: number) => (d.reps > 1 ? `unlist(d[${r + 1}, c(${Array.from({ length: d.reps }, (_, k) => q(`${d.cols[c]}_${k + 1}`)).join(', ')})])` : `d[${r + 1}, ${q(d.cols[c])}]`);
    return d.rows.length === 1 ? d.cols.map((_, c) => cell(0, c)) : d.rows.map((_, r) => cell(r, 0));
  }
  return Array(n).fill('');
}

/** the columns of `d` that hold one data set of an XY table (its replicates) */
export function xyColumns(d: TableData, s: number): string[] {
  if (d.kind !== 'xy') return [];
  return d.reps > 1 ? Array.from({ length: d.reps }, (_, k) => `${d.series[s]}_${k + 1}`) : [d.series[s]];
}

/** Two factors tables entered as means: rebuild values from the summary. Otherwise the engine uses `long`. */
export function groupedDatCode(d: TableData): string | undefined {
  if (d.kind !== 'grouped' || !d.summary) return undefined;
  const E = d.summary.error.toUpperCase();
  const sd = d.summary.error === 'sem' ? `d[[paste0(s, " (${E})")]][i] * sqrt(d[[paste0(s, " (N)")]][i])` : `d[[paste0(s, " (${E})")]][i]`;
  return `${FROM_SUMMARY}
sets <- c(${d.cols.map(q).join(', ')})
dat <- do.call(rbind, lapply(sets, function(s) do.call(rbind, lapply(seq_len(nrow(d)), function(i)
  data.frame(row = d$row[i], col = s, value = from_summary(d[[s]][i], ${sd}, d[[paste0(s, " (N)")]][i]))))))
dat$col <- factor(dat$col, levels = sets)`;
}
