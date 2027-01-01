// Plain-language summaries of analysis results: one headline sentence, then a few short lines.
// The full tables stay one click away; these are what a reader needs first.
import { formatP } from './stats';

export interface Plain { headline: string; lines: string[]; tone: 'sig' | 'ns' | 'info' | 'error' }

const arr = <T = any>(x: unknown): T[] => (Array.isArray(x) ? x : x === null || x === undefined ? [] : [x]) as T[];
const n = (x: number | null | undefined, d = 3) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : Math.abs(x) >= 1000 || (Math.abs(x) < 0.001 && x !== 0) ? x.toPrecision(d) : String(+x.toPrecision(d)));
const P = (p: number | null | undefined) => (p === null || p === undefined ? 'P = —' : p < 0.0001 ? 'P < 0.0001' : `P = ${formatP(p)}`);
const df = (a?: number | null, b?: number | null) => (a === null || a === undefined ? '' : b === null || b === undefined ? `(${n(a, 4)})` : `(${n(a, 4)}, ${n(b, 4)})`);
const sig = (p: number | null | undefined) => p !== null && p !== undefined && p < 0.05;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** Statistic in the usual reporting form, e.g. "t(18) = 6.91, P < 0.0001". */
function stat(s: { stat_name?: string | null; stat?: number | null; df1?: number | null; df2?: number | null; p?: number | null } | undefined) {
  if (!s) return '';
  const head = s.stat_name && s.stat !== null && s.stat !== undefined ? `${s.stat_name}${df(s.df1, s.df2)} = ${n(s.stat)}, ` : '';
  return head + P(s.p);
}

/** "Cohen's d = −3.08 (95% CI −4.91 to −1.25)" for the first effect size a result reports. */
function effectLine(r: any): string[] {
  const e = arr(r?.effects)[0];
  if (!e || e.value === null || e.value === undefined) return [];
  return [`Effect size: ${e.name} = ${n(e.value)}${e.ci_low !== undefined && e.ci_low !== null ? ` (95% CI ${n(e.ci_low)} to ${n(e.ci_high)})` : ''}.`];
}

/** After a two-way ANOVA: how many pairs differ with the post hoc test. */
function pairsOf(r: any): string[] {
  const c = arr(r.comparisons), k = c.filter((x: any) => sig(x.p_adj ?? x.p)).length;
  return c.length ? [`Pairs within each ${r.family === 'within_cols' ? 'group' : 'row'}: ${k ? `${k} of ${c.length} differ` : c.length === 1 ? 'no significant difference' : `none of ${c.length} differs`}.`] : [];
}

export function plainSummary(r: any, error?: string | null): Plain {
  const p0 = plainCore(r, error);
  if (r && !error && p0.tone !== 'error') p0.lines.push(...effectLine(r));
  return p0;
}

function plainCore(r: any, error?: string | null): Plain {
  if (error) return { headline: 'This analysis could not be run.', lines: [error], tone: 'error' };
  if (!r) return { headline: 'Running…', lines: [], tone: 'info' };
  const label = r.test_label ?? 'Analysis';

  // ---- against a hypothetical value
  if (r.special === 'one_sample') {
    const rows = arr(r.rows).filter((x: any) => x.p !== undefined);
    const diff = rows.filter((x: any) => sig(x.p)), same = rows.filter((x: any) => !sig(x.p));
    const dir = (x: any) => ((x.mean ?? 0) > (r.mu ?? 0) ? 'above' : 'below');
    const headline = !rows.length ? 'No columns could be tested.'
      : diff.length === rows.length ? `${rows.length === 1 ? rows[0].name + ' differs' : 'Every group differs'} from ${r.mu ?? 0}.`
      : !diff.length ? `No group differs from ${r.mu ?? 0}.`
      : `${list(diff.map((x: any) => x.name))} ${diff.length === 1 ? 'differs' : 'differ'} from ${r.mu ?? 0}; ${list(same.map((x: any) => x.name))} ${same.length === 1 ? 'does' : 'do'} not.`;
    return { headline, tone: diff.length ? 'sig' : 'ns', lines: rows.map((x: any) => `${x.name}: mean ${n(x.mean)}, ${sig(x.p) ? dir(x) + ' ' + (r.mu ?? 0) : 'not different'} (${x.stat !== undefined ? `${x.stat_name && x.stat_name !== 't' ? x.stat_name : `t${df(x.df)}`} = ${n(x.stat)}, ` : ''}${P(x.p)}${x.d !== undefined && x.d !== null ? `; d = ${n(x.d)}` : ''}).`) };
  }
  if (r.special === 'normality') {
    const rows = arr(r.rows);
    const failed = rows.filter((x: any) => x.normal && x.normal.passed === false).map((x: any) => x.name);
    return {
      headline: failed.length ? `${list(failed)} ${failed.length === 1 ? 'does' : 'do'} not look normally distributed.` : 'All columns are consistent with a normal (Gaussian) distribution.',
      tone: failed.length ? 'sig' : 'ns',
      lines: rows.map((x: any) => `${x.name}: ${x.stat_name === 'W' ? 'Shapiro-Wilk' : x.stat_name ?? 'test'} ${x.stat_name ?? ''} = ${n(x.stat)}, ${P(x.p)} (n = ${x.normal?.n ?? '—'}).`)
    };
  }
  if (r.special === 'describe') return { headline: `Descriptive statistics for ${arr(r.rows).length} column${arr(r.rows).length === 1 ? '' : 's'}.`, tone: 'info', lines: arr(r.rows).map((x: any) => `${x.name}: n = ${x.n}, mean ${n(x.mean)} ± ${n(x.sd)} (SD), median ${n(x.median)} (IQR ${n(x.q1)}–${n(x.q3)}).`) };
  if (r.special === 'frequency') return { headline: `Frequency distribution in bins of ${n(r.bin)}.`, tone: 'info', lines: arr(r.rows).map((x: any) => `${x.name}: ${x.n} values in ${arr(x.counts).filter((c: number) => c > 0).length} bins.`) };
  if (r.special === 'ks2') return { headline: sig(r.p) ? `The distributions of ${r.a} and ${r.b} differ.` : `The distributions of ${r.a} and ${r.b} do not differ significantly.`, tone: sig(r.p) ? 'sig' : 'ns', lines: [`Kolmogorov-Smirnov D = ${n(r.D)}, ${P(r.p)}.`] };
  if (r.special === 'roc') return { headline: `The area under the ROC curve is ${n(r.auc)} (95% CI ${n(r.ci_low)} to ${n(r.ci_high)}).`, tone: sig(r.p) ? 'sig' : 'ns', lines: [`${r.patients} vs ${r.controls}: ${P(r.p)}.`, r.best ? `Best cut-off ${n(r.best.threshold)}: sensitivity ${n(r.best.sensitivity)}%, specificity ${n(r.best.specificity)}%.` : ''].filter(Boolean) };
  if (r.special === 'bland_altman') return { headline: `On average ${r.a} and ${r.b} differ by ${n(r.bias)} (bias).`, tone: 'info', lines: [`95% limits of agreement: ${n(r.loa_low)} to ${n(r.loa_high)} (n = ${r.n}).`] };
  if (r.special === 'multiple_t') {
    const rows = arr(r.rows).filter((x: any) => !x.error);
    const hits = rows.filter((x: any) => x.discovery);
    return { headline: hits.length ? `${hits.length} of ${rows.length} ${(r.npairs ?? 1) > 1 ? 'tests' : 'rows'} differ: ${list(hits.map((x: any) => ((r.npairs ?? 1) > 1 ? `${x.row} (${x.a} vs ${x.b})` : x.row)))}.` : `None of the ${rows.length} rows differ after correcting for multiple comparisons.`, tone: hits.length ? 'sig' : 'ns', lines: rows.slice(0, 10).map((x: any) => `${(r.npairs ?? 1) > 1 ? `${x.pair}, ` : ''}${x.row}: difference ${n(x.diff)}, adjusted ${P(x.p_adj ?? x.p)} (unadjusted ${P(x.p)})${x.discovery ? ' — discovery' : ''}.`) };
  }

  // ---- column comparisons (t tests, ANOVA and nonparametric)
  if (r.kind === 'column' || r.kind === 'nested') {
    const comps = arr(r.comparisons);
    const p = r.summary?.p;
    const two = comps.length === 1 && !r.posthoc;
    if (two) {
      const c = comps[0];
      return {
        headline: sig(p) ? `${c.a} and ${c.b} differ.` : `${c.a} and ${c.b} do not differ significantly.`,
        tone: sig(p) ? 'sig' : 'ns',
        lines: [`${label}: ${stat(r.summary)}.`, c.diff !== null && c.diff !== undefined ? `${r.diff_label ?? 'Difference'}: ${n(c.diff)}${c.ci_low !== null && c.ci_low !== undefined ? ` (95% CI ${n(c.ci_low)} to ${n(c.ci_high)})` : ''}.` : ''].filter(Boolean)
      };
    }
    const hits = comps.filter((c: any) => sig(c.p_adj ?? c.p));
    return {
      headline: sig(p) ? 'The groups differ.' : 'No significant difference between the groups.',
      tone: sig(p) ? 'sig' : 'ns',
      lines: [`${label}: ${stat(r.summary)}.`, ...(hits.length ? [`${r.posthoc_label ?? 'Comparisons'}: ${hits.length} of ${comps.length} pairs differ:`, ...hits.slice(0, 6).map((c: any) => `   ${c.a} vs ${c.b}: ${P(c.p_adj ?? c.p)}${c.d !== undefined && c.d !== null ? ` (d = ${n(c.d)})` : ''}`)] : comps.length ? [`No pair differs (${r.posthoc_label ?? 'multiple comparisons'}).`] : [])]
    };
  }

  // ---- grouped (two- and three-way ANOVA)
  if (r.kind === 'grouped' && r.anova_table) {
    const terms = arr(r.anova_table).filter((t: any) => t.term !== 'residual' && t.p !== null && t.p !== undefined);
    const hits = terms.filter((t: any) => sig(t.p));
    const inter = terms.find((t: any) => /interaction|:|×/i.test(t.source ?? t.term));
    return {
      headline: inter && sig(inter.p) ? `The effect of one factor depends on the other (interaction ${P(inter.p)}).`
        : hits.length ? `${list(hits.map((t: any) => (t.source ?? t.term) || 'Column factor'))} ${hits.length === 1 ? 'has' : 'have'} a significant effect.` : 'No factor has a significant effect.',
      tone: hits.length ? 'sig' : 'ns',
      lines: [...terms.map((t: any) => `${t.source ?? t.term}: F${df(t.df, t.df2 ?? r.df_resid)} = ${n(t.F)}, ${P(t.p)}.`), ...pairsOf(r)]
    };
  }

  // ---- XY
  if (r.kind === 'xy') {
    const ser = arr(r.series).filter((s: any) => !s.error);
    if (r.analysis === 'correlation') return {
      headline: ser.length === 1 ? (sig(ser[0].pearson?.p ?? ser[0].p) ? `X and Y are correlated (r = ${n(ser[0].pearson?.r)}).` : `No significant correlation (r = ${n(ser[0].pearson?.r)}).`) : `Correlation for ${ser.length} data sets.`,
      tone: ser.some((s: any) => sig(s.pearson?.p ?? s.p)) ? 'sig' : 'ns',
      lines: ser.map((s: any) => `${s.name}: r = ${n(s.pearson?.r)}, ${P(s.pearson?.p ?? s.p)} (n = ${s.n}).`)
    };
    if (r.analysis === 'linear') return {
      headline: ser.length === 1 ? (sig(ser[0].p) ? `Y changes with X (slope ${n(ser[0].params?.[0]?.estimate)}).` : 'The slope does not differ from zero.') : r.comparison?.slopes ? (sig(r.comparison.slopes.p) ? 'The slopes differ between data sets.' : 'The slopes do not differ between data sets.') : 'Linear regression.',
      tone: ser.some((s: any) => sig(s.p)) ? 'sig' : 'ns',
      lines: ser.map((s: any) => `${s.name}: slope ${n(s.params?.[0]?.estimate)}, R² = ${n(s.r2)}, ${P(s.p)}.`)
    };
    return {
      headline: `${label}: fitted ${ser.length} curve${ser.length === 1 ? '' : 's'}.`,
      tone: 'info',
      lines: ser.map((s: any) => `${s.name}: ${arr(s.params).slice(0, 3).map((q: any) => `${q.name} = ${n(q.estimate)}`).join(', ')}; R² = ${n(s.r2)}.`).concat(r.comparison?.curves ? [`One curve for all data sets vs separate curves: ${P(r.comparison.curves.p)}.`] : [])
    };
  }
  if (r.kind === 'survival') {
    const med = arr(r.medians).map((m: any) => `${m.name ?? m.group}: median ${m.median === null || m.median === undefined ? 'not reached' : n(m.median)}`);
    return { headline: sig(r.logrank?.p) ? 'The survival curves differ.' : 'The survival curves do not differ significantly.', tone: sig(r.logrank?.p) ? 'sig' : 'ns', lines: [`Log-rank test: χ²(${r.logrank?.df ?? 1}) = ${n(r.logrank?.chisq)}, ${P(r.logrank?.p)}.`, ...(r.hazard_ratio ? [`Hazard ratio ${r.hazard_ratio.label}: ${n(r.hazard_ratio.estimate)} (95% CI ${n(r.hazard_ratio.ci_low)} to ${n(r.hazard_ratio.ci_high)}).`] : []), ...med] };
  }
  if (r.kind === 'contingency') {
    const p = r.summary?.p;
    return { headline: sig(p) ? `The outcome depends on the group (${label}).` : `No significant association between group and outcome (${label}).`, tone: sig(p) ? 'sig' : 'ns', lines: [`${stat(r.summary)}.`, ...arr(r.effects).slice(0, 2).map((e: any) => `${e.name}: ${n(e.estimate)}${e.ci_low !== undefined && e.ci_low !== null ? ` (95% CI ${n(e.ci_low)} to ${n(e.ci_high)})` : ''}.`)] };
  }
  if (r.kind === 'multivar' && r.analysis === 'mixed') {
    const terms = arr(r.terms).filter((t: any) => typeof t.p === 'number').map((t: any) => ({ ...t, term: String(t.term).replace(/:/g, ' × ') }));
    const hits = terms.filter((t: any) => sig(t.p));
    const pw = arr(r.pairwise).filter((c: any) => sig(c.p));
    return { tone: hits.length ? 'sig' : 'ns',
      headline: terms.length ? (hits.length ? `${hits.map((t: any) => t.term).join(', ')} ${hits.length === 1 ? 'has' : 'have'} a significant effect.` : 'No fixed effect is significant.') : `${r.test_label} fitted.`,
      lines: [
        ...terms.map((t: any) => `${t.term}: ${t.F !== undefined ? `F(${n(t.df1)}, ${n(t.df2)}) = ${n(t.F)}` : `χ²(${t.df1}) = ${n(t.chisq)}`}, ${P(t.p)}.`),
        ...pw.slice(0, 6).map((c: any) => `${c.by ? `${c.by}: ` : ''}${String(c.a).replace(' / ', ' ÷ ')}: ${r.ratio ? 'ratio' : 'difference'} ${n(c.diff)}, ${P(c.p)}.`),
        ...(r.singular ? ['The random-effect variance is close to zero (singular fit).'] : [])
      ] };
  }
  if (r.kind === 'multivar') {
    if (r.analysis === 'correlation_matrix') {
      const v = arr<string>(r.vars); const pairs: string[] = [];
      v.forEach((a, i) => v.forEach((b, j) => { if (j > i && sig(r.p?.[i]?.[j])) pairs.push(`${a} – ${b} (r = ${n(r.r[i][j])})`); }));
      return { headline: pairs.length ? `${pairs.length} pair${pairs.length === 1 ? ' is' : 's are'} significantly correlated.` : 'No pair of variables is significantly correlated.', tone: pairs.length ? 'sig' : 'ns', lines: pairs.slice(0, 8) };
    }
    return { headline: label, tone: 'info', lines: r.r2 !== undefined ? [`R² = ${n(r.r2)}, ${P(r.p)}.`] : [] };
  }
  if (r.kind === 'parts') return { headline: 'Fractions of the total.', tone: 'info', lines: [] };
  return { headline: label, tone: sig(r.summary?.p) ? 'sig' : 'info', lines: r.summary ? [`${stat(r.summary)}.`] : [] };
}
