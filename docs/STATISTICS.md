# Statistics in Tessera

Every analysis runs in R. Tessera sends the table to a bundled R process, which runs the engine scripts in [`engine/`](../engine), and shows the result with the R code that reproduces it. The code reads the experiment's data by name, and exports save the data file with the script; `tests/rscript-run.test.ts` runs about 60 such exports in plain R and compares the P values with the ones Tessera reports. This page lists what each analysis does and which R functions do the work.

## Comparing groups (Groups tables, and Two factors tables with one row or one column)

| Analysis | R | Notes |
|---|---|---|
| Unpaired t test, Welch's t test | `t.test()` | Welch is the default when SDs may differ |
| Paired t test | `t.test(paired = TRUE)` | the k-th value in each column is the same subject |
| One-sample t test | `t.test(mu = …)` | e.g. a discrimination index against 0 |
| Mann-Whitney, Wilcoxon signed-rank (paired and one-sample) | `wilcox.test()` | exact P when there are no ties and n < 50 |
| One-way ANOVA | `aov()` | post tests: Tukey (`ptukey`), Šídák, Holm-Šídák, Bonferroni, Fisher LSD, Dunnett (`mvtnorm`) |
| Welch's ANOVA | `oneway.test()` | Games-Howell or Tamhane's T2 post tests |
| Kruskal-Wallis | `kruskal.test()` | Dunn's post tests |
| Repeated-measures one-way ANOVA | `aov(… + Error(subject/group))` | Geisser-Greenhouse corrected. The post tests don't assume sphericity either: each comparison uses only its own two columns (n − 1 degrees of freedom), with Tukey's, Šídák's, Holm-Šídák's or Bonferroni's correction. This is the method of Maxwell and Delaney, also used by `emmeans` on a multivariate model. Before version 1.3.3 the post tests used the pooled error. |
| Friedman test | `friedman.test()` | Dunn's post tests |
| Equal variances | Brown-Forsythe, `bartlett.test()` | reported with every one-way ANOVA |

## Two factors tables

| Analysis | R | Notes |
|---|---|---|
| Two-way ANOVA | `lm()` / `aov()` | Type III sums of squares; comparisons within rows or within columns, with the residual variation of the ANOVA. Šídák, Holm-Šídák and Bonferroni correct for all comparisons together, Tukey within each row (or column) on its own |
| Two-way repeated-measures ANOVA | `aov(… + Error(subject/row))` | rows repeated (the k-th subcolumn is the same subject in every row), or both factors repeated; Geisser-Greenhouse corrected. Comparisons within each row or within each column: Welch's t tests (different subjects) or paired t tests (the same subjects), with the same corrections as after an ordinary two-way ANOVA. The mixed-effects model compares with the fitted model. |
| Aligned rank transform (ART) ANOVA | ranks + `aov()` | nonparametric two-way ANOVA that keeps the interaction (Wobbrock et al., 2011); results match the ARTool package. Not corrected for sphericity. |
| Three-way ANOVA | `lm()` | name the column groups "B level / C level" |
| Multiple t tests, one per row | `t.test()` / `wilcox.test()` per row | choose which pairs of data sets to compare; each pair is corrected across the rows (Holm-Šídák, Holm, FDR or none) |
| One-sample t test or Wilcoxon per cell | `t.test()` / `wilcox.test()` | every group in every row against a value |
| Normality of residuals | `shapiro.test()` on the residuals of `lm(value ~ row * col (+ subject))` | shown under every two-way ANOVA, with a QQ plot |

## Models

| Analysis | R |
|---|---|
| Linear and generalised linear models | `lm()`, `glm()` |
| Linear mixed models (LMM) | `lme4::lmer()` with `lmerTest` (Satterthwaite df) |
| Generalised linear mixed models (GLMM) | `lme4::glmer()` |
| Estimated marginal means and contrasts | `emmeans` |
| Nested t test / nested ANOVA | `lmer()` with the nesting factor as a random effect |

The model builder writes the formula for you (for example `Score ~ Group * Day + (1 | Mouse)`) and shows it, so you can check it or copy it.

## Normality

- Per group: D'Agostino-Pearson, Anderson-Darling, Shapiro-Wilk (`shapiro.test()`) and Kolmogorov-Smirnov, optionally on the log scale (lognormality), with a QQ plot for each group.
- For ANOVAs, Tessera also tests the residuals. That is the actual assumption: the residuals should be normal, not necessarily each group on its own. With many small groups, a few fail a normality test by chance.

## Curves, regression and correlation

- Linear regression with comparison of slopes and intercepts; Deming regression; Pearson and Spearman correlation (`cor.test()`).
- Nonlinear regression: 60 equations (dose-response, binding, enzyme kinetics, exponential, growth, Gaussian, sigmoid and more) fitted with `nls()` (and `optim()` as a fallback). Global fitting with parameters shared between data sets; extra-sum-of-squares F test and AICc to compare models; interpolation of unknowns.
- LOWESS (`lowess()`), area under the curve, simple logistic regression.

## Other tables

- Counts: Fisher's exact test (`fisher.test()`), chi-square (`chisq.test()`), odds ratio and relative risk.
- Survival: Kaplan-Meier (`survival::survfit()`), log-rank and Peto-Peto (`survdiff()`), Cox hazard ratio (`coxph()`), median survival.
- Many measures: multiple linear and logistic regression, correlation matrix, PCA (`prcomp()`), k-means (`kmeans()`) and hierarchical clustering (`hclust()`).
- Also: ROC curves, Bland-Altman, outlier identification (ROUT, Grubbs), descriptive statistics.

## Simulation and power

Data sets can be simulated from group means and SDs, or from a curve with noise. Monte Carlo power analysis repeats the chosen test on many simulated data sets and reports the fraction with P < α.

## Significance symbols

You set what the symbols on graphs mean for the whole project in **Format → significance**:

- **Cut-offs:** by default * P ≤ 0.05, ** ≤ 0.01, *** ≤ 0.001 and **** ≤ 0.0001. You can change them, and choose ≤ or <.
- **Which P:** for multiple comparisons, whether symbols come from the multiplicity-adjusted P (the default and recommended) or the unadjusted P. Result tables always show both.
- **Symbol per analysis:** tests against a value use # by default and comparisons between groups use *; you can change this for each analysis.
- **Key:** "Add the key to the graph" places a movable text box listing what each symbol means.

## Suggested tests

Tessera suggests a test for each table, but never runs one by itself. The suggestion comes from:

- **Shape:** the number of groups, rows and replicates.
- **Names:**
  - rows like "Day 1 … Day 5" or "Trial 1 …" suggest repeated measures;
  - pairs such as Stable/Moving, Novel/Familiar, Left/Right or Pre/Post suggest paired tests;
  - names like DI, index or preference suggest a one-sample test against chance.
- **Values:** for example, values between −1 and 1 suggest an index.
- **Graph type.**

The reason for the suggestion is shown next to it. You choose the test.

## Validation

The test suite (`npm test`) checks the engine against:

- **Base R:** the same test run directly in R.
- **Published reference values:** for example textbook ANOVA tables.
- **Independent implementations:** for example ARTool for the aligned rank transform, and `power.t.test()` for the Monte Carlo power estimate.

Rendering tests draw every graph type for every table type. If you find a result that differs from another program, please open an issue with the data. It is the most useful report there is.
