// Checks the R engine against reference results computed directly in R.
// Run with: npm run test:engine
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const { REngine, findRscript } = require('../engine/rbridge.cjs');

const engine = new REngine({ engineDir: path.join(here, '..', 'engine') });
let failures = 0;
const close = (a, b, tol = 1e-8) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
function check(name, got, want, tol) {
  const ok = close(got, want, tol);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: got ${got}, expected ${want}`);
}
function rRef(code) {
  const f = path.join(os.tmpdir(), 'tessera-ref.R'); fs.writeFileSync(f, code); // a file: Windows loses quotes in -e
  return JSON.parse(execFileSync(findRscript(), ['--vanilla', f]).toString());
}

const ctl = [4.2, 5.1, 3.9, 4.8, 5.0, 4.4];
const drugA = [6.1, 6.8, 5.9, 7.2, 6.5, 6.0];
const drugB = [5.0, 5.6, 4.9, 6.1, 5.2, 5.8];
const groups = [
  { name: 'Control', values: ctl },
  { name: 'Drug A', values: drugA },
  { name: 'Drug B', values: [...drugB, null] }
];
const rvec = (v) => `c(${v.join(',')})`;

await engine.start();
console.log('R engine ready');

// unpaired t
let r = await engine.call('column_test', { groups, test: 'unpaired_t', columns: [0, 1] });
let ref = rRef(`tt<-t.test(${rvec(ctl)},${rvec(drugA)},var.equal=TRUE);cat(jsonlite::toJSON(list(t=unname(tt$statistic),p=tt$p.value),digits=NA,auto_unbox=TRUE))`);
check('unpaired t: t', r.summary.stat, ref.t);
check('unpaired t: p', r.summary.p, ref.p);

// Welch
r = await engine.call('column_test', { groups, test: 'welch_t', columns: [0, 2] });
ref = rRef(`tt<-t.test(${rvec(ctl)},${rvec(drugB)});cat(jsonlite::toJSON(list(t=unname(tt$statistic),p=tt$p.value),digits=NA,auto_unbox=TRUE))`);
check('Welch t: p (missing value dropped)', r.summary.p, ref.p);

// Mann-Whitney
r = await engine.call('column_test', { groups, test: 'mann_whitney', columns: [0, 1] });
ref = rRef(`w<-wilcox.test(${rvec(ctl)},${rvec(drugA)},exact=TRUE);cat(jsonlite::toJSON(list(p=w$p.value),digits=NA,auto_unbox=TRUE))`);
check('Mann-Whitney: p', r.summary.p, ref.p);

// one-way ANOVA + Tukey
r = await engine.call('column_test', { groups, test: 'anova1', posthoc: 'tukey' });
ref = rRef(`d<-data.frame(g=factor(rep(c("C","A","B"),c(6,6,6)),levels=c("C","A","B")),v=c(${ctl},${drugA},${drugB}));f<-aov(v~g,d);s<-summary(f)[[1]];tk<-TukeyHSD(f)$g;cat(jsonlite::toJSON(list(F=s[1,4],p=s[1,5],tk=unname(tk[,4]),d=unname(tk[,1])),digits=NA,auto_unbox=TRUE))`);
check('ANOVA: F', r.summary.stat, ref.F);
check('ANOVA: p', r.summary.p, ref.p);
r.comparisons.forEach((c, i) => {
  check(`Tukey ${c.a} vs ${c.b}: p`, c.p_adj, ref.tk[i], 1e-5);
  check(`Tukey ${c.a} vs ${c.b}: diff`, c.diff, -ref.d[i]);
});

// Kruskal-Wallis
r = await engine.call('column_test', { groups, test: 'kruskal' });
ref = rRef(`k<-kruskal.test(list(${rvec(ctl)},${rvec(drugA)},${rvec(drugB)}));cat(jsonlite::toJSON(list(p=k$p.value),digits=NA,auto_unbox=TRUE))`);
check('Kruskal-Wallis: p', r.summary.p, ref.p);

// Two-way ANOVA + Sidak within rows, checked against emmeans
const rows = ['Day 1', 'Day 2', 'Day 3'];
const cols = ['WT', 'KO'];
const values = [
  [[10.1, 11.2, 9.8, 10.5], [12.3, 13.1, 12.0, 12.8]],
  [[14.2, 15.0, 13.8], [18.9, 19.5, 18.1, 20.0]],
  [[16.0, 16.8, 15.5, 17.1], [24.1, 25.3, 23.8, 24.6]]
];
r = await engine.call('grouped_test', { rows, cols, values, posthoc: 'sidak', rowFactor: 'Day', colFactor: 'Genotype' });
const flat = []; const fr = []; const fc = [];
values.forEach((row, i) => row.forEach((cell, j) => cell.forEach((v) => { flat.push(v); fr.push(rows[i]); fc.push(cols[j]); })));
ref = rRef(`options(contrasts=c("contr.sum","contr.poly"));d<-data.frame(r=factor(c(${fr.map((x) => `"${x}"`)}),levels=c(${rows.map((x) => `"${x}"`)})),c=factor(c(${fc.map((x) => `"${x}"`)}),levels=c(${cols.map((x) => `"${x}"`)})),v=c(${flat}));f<-lm(v~r*c,d);a<-drop1(f,.~.,test="F");em<-as.data.frame(summary(emmeans::emmeans(f,pairwise~c|r,adjust="none")$contrasts));m<-nrow(em);cat(jsonlite::toJSON(list(pint=a["r:c","Pr(>F)"],prow=a["r","Pr(>F)"],pcol=a["c","Pr(>F)"],praw=em$p.value,psid=1-(1-em$p.value)^m),digits=NA,auto_unbox=TRUE))`);
const byTerm = Object.fromEntries(r.anova_table.map((t) => [t.term, t]));
check('Two-way: interaction p', byTerm['row:col'].p, ref.pint);
check('Two-way: row p', byTerm.row.p, ref.prow);
check('Two-way: column p', byTerm.col.p, ref.pcol);
r.comparisons.forEach((c, i) => {
  check(`Sidak ${c.within}: raw p (vs emmeans)`, c.p, ref.praw[i], 1e-6);
  check(`Sidak ${c.within}: adjusted p`, c.p_adj, ref.psid[i], 1e-6);
});


// repeated-measures ANOVA vs aov with Error term; Friedman vs friedman.test
{
  const A = [10, 12, 9, 14, 11, 13], B = [12, 15, 10, 17, 12, 16], C = [15, 16, 14, 19, 15, 20];
  const g = [{ name: 'Pre', values: A }, { name: 'Mid', values: B }, { name: 'Post', values: C }];
  let rr = await engine.call('column_test', { groups: g, test: 'rm_anova', sphericity: true });
  let rf = rRef(`l<-data.frame(s=factor(rep(1:6,3)),g=factor(rep(c("A","B","C"),each=6)),v=c(${A},${B},${C}));a<-summary(aov(v~g+Error(s/g),l));t<-a[["Error: s:g"]][[1]];fr<-friedman.test(cbind(${rvec(A)},${rvec(B)},${rvec(C)}));cat(jsonlite::toJSON(list(F=t[1,4],p=t[1,5],fp=fr$p.value),digits=NA,auto_unbox=TRUE))`);
  check('RM ANOVA: F', rr.summary.stat, rf.F);
  check('RM ANOVA (sphericity assumed): p', rr.summary.p, rf.p);
  rr = await engine.call('column_test', { groups: g, test: 'rm_anova' });
  console.log(`      Geisser-Greenhouse epsilon = ${rr.epsilon.toFixed(4)}, corrected p = ${rr.summary.p}`);
  rr = await engine.call('column_test', { groups: g, test: 'friedman' });
  check('Friedman: p', rr.summary.p, rf.fp);
}

// nonlinear 4PL fit vs nls with SSfpl (LogEC50 = xmid, Hill = 1/(scal*ln10))
{
  const x = [-9, -8.5, -8, -7.5, -7, -6.5, -6, -5.5, -5];
  const y = [[2.1, 3.0], [4.8, 6.2], [11.9, 13.5], [30.2, 27.9], [55.1, 52.0], [77.6, 80.3], [90.4, 92.2], [96.0, 97.8], [98.9, 99.5]];
  const r = await engine.call('xy_test', { x, series: [{ name: 'Agonist', values: y }], analysis: 'nonlinear', model: 'fpl' });
  const xs = x.flatMap((v, i) => y[i].map(() => v)), ys = y.flat();
  const ref = rRef(`f<-nls(y~SSfpl(x,A,B,xmid,scal),data.frame(x=${rvec(xs)},y=${rvec(ys)}));co<-coef(f);cat(jsonlite::toJSON(list(xmid=co[["xmid"]],hill=1/(co[["scal"]]*log(10)),bot=co[["A"]],top=co[["B"]]),digits=NA,auto_unbox=TRUE))`);
  const P = Object.fromEntries(r.series[0].params.map((p) => [p.name, p.estimate]));
  check('4PL: LogEC50', P.LogEC50, ref.xmid, 1e-4);
  check('4PL: HillSlope', P.HillSlope, ref.hill, 1e-4);
  check('4PL: Bottom', P.Bottom, ref.bot, 1e-4);
  check('4PL: Top', P.Top, ref.top, 1e-4);
  const lin = await engine.call('xy_test', { x: [1, 2, 3, 4, 5], series: [{ name: 'A', values: [[2.1], [3.9], [6.2], [7.8], [10.1]] }, { name: 'B', values: [[1], [1.5], [2.2], [2.4], [3.1]] }], analysis: 'linear' });
  const lref = rRef(`f<-lm(y~x,data.frame(x=1:5,y=c(2.1,3.9,6.2,7.8,10.1)));cat(jsonlite::toJSON(list(b=coef(f)[[2]],r2=summary(f)$r.squared),digits=NA,auto_unbox=TRUE))`);
  check('Linear regression: slope', lin.series[0].params[0].estimate, lref.b);
  check('Linear regression: R squared', lin.series[0].r2, lref.r2);
  console.log(`      slopes differ: p = ${lin.comparison.slopes.p}`);
}

// contingency
{
  const r = await engine.call('contingency_test', { rows: ['Treated', 'Control'], cols: ['Responder', 'Non-responder'], counts: [[18, 7], [9, 16]] });
  const ref = rRef(`cat(jsonlite::toJSON(list(p=fisher.test(matrix(c(18,9,7,16),2))$p.value),digits=NA,auto_unbox=TRUE))`);
  check("Fisher's exact: p", r.summary.p, ref.p);
  check('Odds ratio', r.effects[0].estimate, (18 * 16) / (7 * 9));
  const c = await engine.call('contingency_test', { rows: ['A', 'B', 'C'], cols: ['x', 'y'], counts: [[20, 10], [15, 15], [8, 22]], test: 'chisq' });
  const cref = rRef(`cat(jsonlite::toJSON(list(p=chisq.test(matrix(c(20,15,8,10,15,22),3))$p.value),digits=NA,auto_unbox=TRUE))`);
  check('Chi-square: p', c.summary.p, cref.p);
}

// survival
{
  const time = [3, 5, 6, 8, 10, 12, 14, 15, 18, 20, 4, 7, 9, 11, 16, 22, 25, 28, 30, 30];
  const values = time.map((_, i) => (i < 10 ? [[1, 1, 0, 1, 1, 1, 0, 1, 1, 1][i], null] : [null, [1, 0, 1, 1, 0, 1, 1, 0, 0, 0][i - 10]]));
  const r = await engine.call('survival_test', { groups: ['WT', 'KO'], time, values });
  const ev = values.map((v) => (v[0] ?? v[1]));
  const ref = rRef(`library(survival);d<-data.frame(t=${rvec(time)},e=${rvec(ev)},g=rep(c("WT","KO"),each=10));s<-survdiff(Surv(t,e)~g,d);cat(jsonlite::toJSON(list(chisq=s$chisq),digits=NA,auto_unbox=TRUE))`);
  check('Log-rank: chi-square', r.logrank.chisq, ref.chisq);
  console.log(`      median survival: ${r.medians.map((m) => `${m.name} ${m.median}`).join(', ')}; HR ${r.hazard_ratio.estimate.toFixed(3)}`);
}


// ---- part 3: remaining analyses
{
  const g = [{ name: 'Control', values: [52, 31, 47, 58, 43, 49] }, { name: 'Treated', values: [84, 95, 68, 79, 91] }, { name: 'Treated+Antagonist', values: [47, 41, 53, 46, 52, 57] }];
  // reference values computed directly in R (aov, bartlett.test, TukeyHSD)
  const r = await engine.call('column_test', { groups: g, test: 'anova1', posthoc: 'tukey' });
  const gv = (k) => rvec(g[k].values);
  const aref = rRef(`d<-data.frame(v=c(${gv(0)},${gv(1)},${gv(2)}),g=factor(rep(c("Control","Treated","Treated+Antagonist"),c(6,5,6)),levels=c("Control","Treated","Treated+Antagonist")));f<-aov(v~g,d);tk<-TukeyHSD(f)$g;cat(jsonlite::toJSON(list(F=summary(f)[[1]][1,"F value"],b=unname(bartlett.test(v~g,d)$statistic),p=tk["Treated+Antagonist-Control","p adj"]),digits=NA,auto_unbox=TRUE))`);
  check('One-way ANOVA: F', r.summary.stat, aref.F);
  check('One-way ANOVA: Bartlett statistic', r.bartlett.stat, aref.b);
  check('One-way ANOVA: Tukey Control vs T+A p', r.comparisons[1].p_adj, aref.p);
  const cld = Object.fromEntries(r.cld.map((c) => [c.name, c.letters]));
  console.log(`      compact letters: ${JSON.stringify(cld)}`);
  if (!(cld.Treated !== cld.Control && cld.Control === cld['Treated+Antagonist'])) { failures++; console.log('FAIL  compact letter display'); }
  const os = await engine.call('column_test', { groups: g, test: 'one_sample', mu: 50 });
  const ref = rRef(`cat(jsonlite::toJSON(list(p=t.test(c(52,31,47,58,43,49),mu=50)$p.value),digits=NA,auto_unbox=TRUE))`);
  check('One sample t: p', os.rows[0].p, ref.p);
  const roc = await engine.call('column_test', { groups: g, test: 'roc', columns: [0, 1] });
  const rr = rRef(`a<-c(52,31,47,58,43,49);b<-c(84,95,68,79,91);cat(jsonlite::toJSON(list(auc=unname(wilcox.test(b,a,exact=FALSE)$statistic)/(length(a)*length(b))),digits=NA,auto_unbox=TRUE))`);
  check('ROC: AUC vs Mann-Whitney U', roc.auc, rr.auc);
  const ba = await engine.call('column_test', { groups: [{ name: 'A', values: [10, 12, 14, 9, 11] }, { name: 'B', values: [11, 12, 13, 10, 12] }], test: 'bland_altman', columns: [0, 1] });
  check('Bland-Altman bias', ba.bias, -0.4);
}
{
  const o = await engine.call('outliers', { method: 'grubbs', level: 5, groups: [{ name: 'A', values: [10, 11, 9, 10.5, 9.8, 10.2, 25] }] });
  console.log(`      Grubbs flags index ${JSON.stringify(o.groups[0].outliers)} (expect [6])`);
  if (JSON.stringify(o.groups[0].outliers) !== '[6]') { failures++; console.log('FAIL  Grubbs'); }
  const ro = await engine.call('outliers', { method: 'rout', level: 1, groups: [{ name: 'A', values: [10, 11, 9, 10.5, 9.8, 10.2, 25] }] });
  if (JSON.stringify(ro.groups[0].outliers) !== '[6]') { failures++; console.log('FAIL  ROUT', JSON.stringify(ro.groups[0].outliers)); } else console.log('PASS  ROUT flags the outlier');
}
{
  const rows = ['T1', 'T2', 'T3'], cols = ['WT', 'KO'];
  const values = [[[5, 6, 5.5, 6.2], [5.1, 6.3, 5.4, 6.0]], [[7, 8, 7.2, 8.1], [9, 10.2, 9.5, 10.1]], [[9, 10, 9.4, 10.3], [13, 14.1, 13.6, 14.4]]];
  const rm = await engine.call('grouped_test', { rows, cols, values, rm: true });
  const ref = rRef(`d<-data.frame(row=factor(rep(rep(c("T1","T2","T3"),each=8))),col=factor(rep(rep(c("WT","KO"),each=4),3),levels=c("WT","KO")),subject=factor(rep(c(paste0("WT",1:4),paste0("KO",1:4)),3)),value=c(5,6,5.5,6.2,5.1,6.3,5.4,6.0,7,8,7.2,8.1,9,10.2,9.5,10.1,9,10,9.4,10.3,13,14.1,13.6,14.4));s<-summary(aov(value~row*col+Error(subject/row),d))[["Error: subject:row"]][[1]];cat(jsonlite::toJSON(list(p=s[grepl("row:col",rownames(s)),5]),digits=NA,auto_unbox=TRUE))`);
  const inter = rm.anova_table.find((t) => t.term === 'row:col');
  check('Two-way RM: interaction p (mixed model vs aov, complete data)', inter.p, ref.p, 1e-6);
  const mt = await engine.call('grouped_test', { rows, cols, values, test: 'multiple_t', correction: 'fdr' });
  console.log(`      multiple t tests q values: ${mt.rows.map((x) => x.p_adj.toExponential(2)).join(', ')}`);
}
{
  const groups = [{ name: 'Control', units: [{ name: 'R1', values: [10, 11, 10.5] }, { name: 'R2', values: [12, 12.5, 11.8] }, { name: 'R3', values: [9.5, 10, 9.8] }] },
                  { name: 'Drug', units: [{ name: 'R4', values: [14, 14.5, 13.8] }, { name: 'R5', values: [15, 15.2, 14.7] }, { name: 'R6', values: [13, 13.4, 12.9] }] }];
  const n = await engine.call('nested_test', { groups });
  const means = [10.5, (12 + 12.5 + 11.8) / 3, (9.5 + 10 + 9.8) / 3]; const means2 = [(14 + 14.5 + 13.8) / 3, (15 + 15.2 + 14.7) / 3, (13 + 13.4 + 12.9) / 3];
  const ref = rRef(`cat(jsonlite::toJSON(list(p=t.test(c(${means}),c(${means2}),var.equal=TRUE)$p.value),digits=NA,auto_unbox=TRUE))`);
  check('Nested t test (balanced) equals t test on subcolumn means', n.summary.p, ref.p, 1e-6);
}
{
  const vars = ['Age', 'Weight', 'Dose', 'Response'];
  const values = [[30, 45, 52, 28, 61, 39, 47, 55, 33, 42], [70, 82, 90, 65, 95, 75, 80, 88, 72, 77], [1, 2, 3, 1, 3, 2, 2, 3, 1, 2], [12, 20, 27, 10, 31, 17, 21, 28, 13, 18]];
  const mr = await engine.call('multivar_test', { vars, values, analysis: 'multiple_regression', y: 3, x: [0, 1, 2] });
  const ref = rRef(`d<-data.frame(a=c(${values[0]}),w=c(${values[1]}),s=c(${values[2]}),r=c(${values[3]}));cat(jsonlite::toJSON(list(r2=summary(lm(r~a+w+s,d))$r.squared),digits=NA,auto_unbox=TRUE))`);
  check('Multiple regression: R squared', mr.r2, ref.r2);
  const pc = await engine.call('multivar_test', { vars, values, analysis: 'pca' });
  console.log(`      PCA: PC1 explains ${pc.pct[0].toFixed(1)}%`);
  const cm = await engine.call('multivar_test', { vars, values, analysis: 'correlation_matrix' });
  check('Correlation matrix r(Age, Response)', cm.r[0][3], rRef(`cat(jsonlite::toJSON(cor(c(${values[0]}),c(${values[3]})),digits=NA))`)[0]);
  const km = await engine.call('multivar_test', { vars, values, analysis: 'kmeans', k: 2 });
  console.log(`      k-means cluster sizes: ${km.sizes}`);
}
{
  const x = [0, 1, 2, 4, 6, 8]; const y = [[0], [4], [7], [9], [6], [3]];
  const a = await engine.call('xy_test', { x, series: [{ name: 'Conc', values: y }], analysis: 'auc' });
  check('AUC (trapezoid)', a.series[0].total, 2 + 5.5 + 16 + 15 + 9);
  const lin = await engine.call('xy_test', { x: [1, 2, 3, 4], series: [{ name: 'S', values: [[2], [4], [6], [8]] }], analysis: 'linear', unknowns: [5] });
  check('Interpolation from a standard line', lin.series[0].interpolated.x[0], 2.5);
  const dm = await engine.call('xy_test', { x: [1, 2, 3, 4, 5], series: [{ name: 'S', values: [[1.1], [2.3], [2.8], [4.2], [5.1]] }], analysis: 'deming' });
  console.log(`      Deming slope ${dm.series[0].params[0].estimate.toFixed(4)}`);
}

{
  const rows = ['Male', 'Female'], cols = ['WT / Veh', 'WT / Drug', 'KO / Veh', 'KO / Drug'];
  const values = [[[10, 11, 12], [14, 15, 13], [9, 10, 8], [20, 22, 21]], [[11, 12, 10], [16, 15, 17], [10, 9, 11], [18, 19, 20]]];
  const r = await engine.call('grouped_test', { rows, cols, values, test: 'anova3' });
  const ref = rRef(`options(contrasts=c("contr.sum","contr.poly"));d<-expand.grid(rep=1:3,col=1:4,row=1:2);v<-c(${values.flat(2)});d$value<-v;d$A<-factor(c("M","F")[d$row]);d$B<-factor(c("WT","WT","KO","KO")[d$col]);d$C<-factor(c("V","D","V","D")[d$col]);a<-drop1(lm(value~A*B*C,d),.~.,test="F");cat(jsonlite::toJSON(list(p=a["B:C","Pr(>F)"]),digits=NA,auto_unbox=TRUE))`);
  check('Three-way ANOVA: B×C interaction p', r.anova_table.find((t) => t.term === 'B:C').p, ref.p);
}

// error handling
try {
  await engine.call('column_test', { groups, test: 'unpaired_t' });
  failures++; console.log('FAIL  expected an error for a t test with 3 columns');
} catch (e) { console.log('PASS  clear error for t test with 3 columns:', e.message); }

// normality tests: Shapiro-Wilk against base R; D'Agostino-Pearson against fBasics::dagoTest (reference values stored here)
{
  const xs = [0.7552,1.1816,0.1457,0.1398,0.4361,2.895,1.2296,0.5397,0.9566,0.147,1.3907,0.762,1.2376,4.4239,1.0545,1.0352,1.876,0.6547,0.3369,0.5885,2.3645,0.6419,0.2941,0.5659,0.1061,0.0594,0.5787,3.9589,1.1733,0.9968];
  const nr = await engine.call('column_test', { groups: [{ name: 'x', values: xs }], test: 'normality', tests: ['dagostino', 'anderson', 'shapiro', 'ks'] });
  const row = [].concat(nr.rows)[0].normal;
  const sw = rRef(`s<-shapiro.test(${rvec(xs)});cat(jsonlite::toJSON(list(W=unname(s$statistic),p=s$p.value),digits=NA,auto_unbox=TRUE))`);
  check('normality: Shapiro-Wilk W', row.shapiro.W, sw.W);
  check('normality: Shapiro-Wilk P', row.shapiro.p, sw.p);
  check("normality: D'Agostino K2 (fBasics)", row.dagostino.K2, 20.563906, 1e-6);
  check("normality: D'Agostino P (fBasics)", row.dagostino.p, 3.424559e-05, 1e-5);
}

// v0.8: mixed model vs lmerTest directly, power vs power.t.test, effect size, own R code
{
  const score = [10.1, 10.9, 11.4, 9.2, 9.8, 10.7, 12.0, 12.6, 13.1, 13.0, 13.9, 14.2, 11.1, 11.8, 12.2, 10.5, 11.0, 11.9];
  const mouse = ['a', 'a', 'a', 'b', 'b', 'b', 'c', 'c', 'c', 'd', 'd', 'd', 'e', 'e', 'e', 'f', 'f', 'f'];
  const grp = mouse.map((m) => (['a', 'b', 'e'].includes(m) ? 'Ctrl' : 'Drug'));
  const day = [1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 2, 3];
  const mm = await engine.call('multivar_test', { analysis: 'mixed', vars: ['Score', 'Day'], values: [score, day], labels: [{ name: 'Group', values: grp }, { name: 'Mouse ID', values: mouse }], factors: [], formula: 'Score ~ Group + Day + (1 | Mouse ID)', family: 'gaussian' });
  const ref = rRef(`d<-data.frame(s=${rvec(score)},day=${rvec(day)},g=factor(c(${grp.map((x) => `"${x}"`).join(',')})),m=factor(c(${mouse.map((x) => `"${x}"`).join(',')})));a<-anova(lmerTest::lmer(s~g+day+(1|m),d),type=3);cat(jsonlite::toJSON(list(p=a["g","Pr(>F)"]),digits=NA,auto_unbox=TRUE))`);
  check('mixed model: Group p (lmerTest)', [].concat(mm.terms).find((t) => t.term === 'Group').p, ref.p);
  const pw = await engine.call('power', { design: 'two_sample', solve: 'n', d: 0.8, power: 0.8, alpha: 0.05 });
  check('power: n per group for d = 0.8', pw.n, rRef(`cat(power.t.test(delta=.8,sd=1,power=.8)$n)`), 1e-5);
  const tt = await engine.call('column_test', { groups: [{ name: 'A', values: [1, 2, 3, 4, 5] }, { name: 'B', values: [3, 4, 5, 6, 8] }], test: 'unpaired_t', columns: [0, 1] });
  check("effect size: Cohen's d", [].concat(tt.effects)[0].value, rRef(`a<-1:5;b<-c(3,4,5,6,8);cat((mean(a)-mean(b))/sqrt((var(a)+var(b))/2))`), 1e-5);
  const run = await engine.call('run_r', { code: 'cat(mean(d$x))', columns: [{ name: 'x', values: [1, 2, 3] }] });
  check('own R code runs on the table', Number(run.output), 2);

  // formulas and equations come from project files: they must not be able to run other R code
  const refused = async (label, cmd, args) => {
    let msg = '';
    try { await engine.call(cmd, args); } catch (e) { msg = String(e.message ?? e); }
    check(`${label} is refused`, /doesn't allow|Unknown model family/.test(msg) ? 1 : 0, 1);
  };
  const xs = [1, 2, 3, 4, 5, 6], ys = [[5.1], [3.2], [2.0], [1.3], [0.9], [0.6]];
  await refused('equation calling system()', 'xy_test', { x: xs, series: [{ name: 'A', values: ys }], analysis: 'nonlinear', model: 'custom', equation: "Y = A * exp(-K * X) + system('echo hacked')" });
  await refused('equation calling base::system()', 'xy_test', { x: xs, series: [{ name: 'A', values: ys }], analysis: 'nonlinear', model: 'custom', equation: "Y = A * exp(-K * X) + base::system('echo hacked')" });
  await refused('formula calling system()', 'multivar_test', { analysis: 'mixed', vars: ['Score', 'Day'], values: [score, day], labels: [{ name: 'Group', values: grp }, { name: 'Mouse ID', values: mouse }], factors: [], formula: "Score ~ Group + system('echo hacked') + (1 | Mouse ID)", family: 'gaussian' });
  await refused('a non-family function as the model family', 'multivar_test', { analysis: 'mixed', vars: ['Score', 'Day'], values: [score, day], labels: [{ name: 'Group', values: grp }, { name: 'Mouse ID', values: mouse }], factors: [], formula: 'Score ~ Group + (1 | Mouse ID)', family: 'quit' });
  const okEq = await engine.call('xy_test', { x: xs, series: [{ name: 'A', values: ys }], analysis: 'nonlinear', model: 'custom', equation: 'Y = A * exp(-K * X) + C' });
  check('a normal custom equation still fits', [].concat(okEq.fits ?? okEq.series ?? [okEq]).length > 0 ? 1 : 0, 1);
}

// ---- the R console: its own R process, a workspace that persists, and tessera_*() functions that ask the app for changes
{
  const con = new REngine({ engineDir: path.join(here, '..', 'engine'), script: 'console_engine.R' });
  const state = { key: 'k1', current: 'a', experiments: [
    { id: 'a', name: 'Weights', kind: 'column', columns: [{ name: 'Control', values: [1, 2, 3] }, { name: 'KO', values: [4, 5, 6] }], long: { group: ['Control', 'Control', 'Control', 'KO', 'KO', 'KO'], value: [1, 2, 3, 4, 5, 6] } },
    { id: 'b', name: 'Dose', kind: 'xy', columns: [{ name: 'x', values: [1, 2] }, { name: 'y', values: [3, 5] }] }] };
  const ev = (code, s = null) => con.call('console_eval', { code, state: s });
  check('console: the data on screen is d', Number((await ev('cat(mean(d$KO))', state)).output), 5);
  await ev('keep <- 41');
  check('console: variables stay between commands', Number((await ev('cat(keep + 1)')).output), 42);
  check('console: rm(list = ls()) does not break it', (await ev('rm(list = ls()); cat(mean(tessera_data("dose")$y))')).output.trim() === '4' ? 1 : 0, 1);
  check('console: unfinished code asks for more', (await ev('f <- function(x) {')).incomplete ? 1 : 0, 1);
  const err = await ev('stop("nope")');
  check('console: errors are reported', err.error === 'nope' ? 1 : 0, 1);
  const acts = (await ev('tessera_graph(type = "box"); tessera_analyse("anova1", posthoc = "tukey"); tessera_new(data.frame(a = 1:3), "New")')).actions;
  check('console: tessera_*() functions ask the app for changes', acts.map((a) => a.type).join(',') === 'graph,analyse,new' ? 1 : 0, 1);
  const a2 = (await ev('tessera_new(data.frame(a = 1:3), "New"); tessera_graph(type = "box"); tessera_rename("Newer"); tessera_transform("log10", name = "Logs"); tessera_figure(c("Weights", "Logs")); tessera_set_value(NA, 1, "a"); tessera_exclude(c(1, 2), "a", experiment = "Dose")')).actions;
  check('console: what the same code makes is meant by the commands after it', JSON.stringify([a2.map((a) => a.type).join(','), a2[1].experiment, a2[4].experiments, a2[5].value, a2[6].rows, a2[6].experiment]) === JSON.stringify(['new,graph,rename,calculate,figure,set_value,exclude', null, ['a', 'Logs'], null, [1, 2], 'b']) ? 1 : 0, 1);
  const names = (await ev('cat(ls("tessera", pattern = "^tessera_"))')).output.trim().split(' '), help = (await ev('tessera_help()')).output, missing = names.filter((n) => !help.includes(n + '(') && !['tessera_analyze', 'tessera_normalise', 'tessera_help'].includes(n));
  check(`console: tessera_help() lists every command (${names.length})${missing.length ? ': missing ' + missing.join(', ') : ''}`, missing.length, 0);
  check('console: plots come back as pictures', (await ev('plot(1:10)')).image ? 1 : 0, 1);
  con.stop();
}

// Two-way repeated measures: every post hoc test, both directions, against the same numbers worked out here in R, and against the R code that is shown with the result
{
  const rows = ['d1', 'd2', 'd3'], cols = ['wt', 'ko', 'het'];
  const V = [[[5, 6, 7, 6.5], [8, 9, 7.5, 9.1], [6, 7.2, 6.1, 8]], [[4, 5.5, 5, 6.1], [9, 8.2, 10, 7.9], [7, 6.4, 8, 7.7]], [[6, 7, 8.5, 7.7], [11, 10.2, 12, 9.7], [7.1, 9, 8.2, 8.8]]];
  const long = (v) => { const o = { r: [], c: [], s: [], v: [] }; v.forEach((row, i) => row.forEach((cell, j) => cell.forEach((x, k) => { if (x !== null) { o.r.push(`"${rows[i]}"`); o.c.push(`"${cols[j]}"`); o.s.push(k + 1); o.v.push(x); } }))); return `long<-data.frame(row=factor(c(${o.r}),levels=c(${rows.map((x) => `"${x}"`)})),col=factor(c(${o.c}),levels=c(${cols.map((x) => `"${x}"`)})),subject=factor(c(${o.s})),value=c(${o.v}));`; };
  const gaps = V.map((r, i) => r.map((c, j) => c.map((x, k) => (i === 1 && j === 0 && k === 3 ? null : x))));
  for (const [name, extra, val] of [['one factor repeated', { rm: true }, V], ['both repeated', { rm: true, rm_both: true }, V], ['mixed model', { rm: true, rm_method: 'reml' }, gaps], ['not repeated', {}, V], ['not repeated, a gap', {}, gaps]])
    for (const family of ['within_rows', 'within_cols']) for (const posthoc of ['sidak', 'tukey', 'holm_sidak', 'bonferroni', 'none']) {
      const at = `${name}, ${family}, ${posthoc}`, x = await engine.call('grouped_test', { rows, cols, values: val, test: 'anova2', rowFactor: 'Day', colFactor: 'Geno', posthoc, family, ...extra });
      check(`${at}: family`, Number(x.family === family && x.posthoc === posthoc && x.comparisons.length === 9), 1);
      const shown = rRef(`options(warn=-1);${long(val)}sink(tempfile());${x.rcode.replace(/library\(lmerTest\)/g, 'suppressMessages(library(lmerTest))')}\nsink();cat(jsonlite::toJSON(as.numeric(tests$p_adjusted),digits=NA))`);
      x.comparisons.forEach((c, i) => check(`${at}: R code ${i + 1}`, c.p_adj, shown[i], 1e-7));
      if (name === 'one factor repeated' || name === 'both repeated') {
        const paired = name === 'both repeated' || family === 'within_cols', w = family === 'within_rows';
        const p = rRef(`${long(val)}o<-c();for(a in levels(long$${w ? 'row' : 'col'}))for(pr in combn(3,2,simplify=FALSE)){z<-long[long$${w ? 'row' : 'col'}==a,];g<-levels(z$${w ? 'col' : 'row'});t<-t.test(z$value[z$${w ? 'col' : 'row'}==g[pr[1]]],z$value[z$${w ? 'col' : 'row'}==g[pr[2]]],paired=${paired ? 'TRUE' : 'FALSE'});o<-c(o,t$p.value)};cat(jsonlite::toJSON(o,digits=NA))`);
        x.comparisons.forEach((c, i) => { check(`${at}: P ${i + 1}`, c.p, p[i], 1e-8); if (c.ci_low !== null && c.ci_low !== undefined && posthoc !== 'holm_sidak') check(`${at}: interval and P agree ${i + 1}`, Number(c.ci_low > 0 || c.ci_high < 0), Number(c.p_adj < 0.05)); });
      }
    }
}

engine.stop();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
