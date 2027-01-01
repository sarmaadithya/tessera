# Tessera analyses: descriptive statistics, column tests and grouped (two-way) tests.
# Uses base R only (plus jsonlite for the transport), so the engine runs on any R install.

`%||%` <- function(a, b) if (is.null(a)) b else a

num <- function(x) {
  if (is.null(x) || length(x) == 0) return(numeric(0))
  vapply(x, function(v) if (is.null(v)) NA_real_ else suppressWarnings(as.numeric(v)), numeric(1))
}

q <- function(s) encodeString(as.character(s), quote = '"')
vec_code <- function(v) paste0("c(", paste(ifelse(is.na(v), "NA", as.character(v)), collapse = ", "), ")")
chr_code <- function(s) paste0("c(", paste(q(s), collapse = ", "), ")")

# ---- the R code shown with each result names the data instead of copying the numbers.
# The app sends, for each column, the R expression that reads it from the table (`d`, one column per data set) or its
# long form (`long`, one row per value). These texts only go into the code that is shown; the engine never runs them.
group_refs <- function(args, sel, vals) vapply(seq_along(sel), function(i) {
  r <- args$groups[[sel[i]]]$ref
  if (is.null(r) || !nzchar(r)) { v <- vals[[i]]; vec_code(v[is.finite(v)]) } else as.character(r)
}, "")
ref_setup <- function(args) if (is.null(args$ref_setup)) "" else paste0(args$ref_setup, "\n")
# one row per value (value, group) for the chosen columns
stack_code <- function(args, labels, sel, vals) {
  n <- length(args$groups)
  if (isTRUE(args$has_long)) {
    if (identical(as.numeric(sel), as.numeric(seq_len(n)))) return("dat <- long  # the table with one row per value (group, value)\n")
    return(paste0("dat <- subset(long, group %in% ", chr_code(labels), ")\ndat$group <- factor(dat$group, levels = ", chr_code(labels), ")\n"))
  }
  paste0(ref_setup(args), "dat <- stack(list(\n", paste0("  ", q(labels), " = ", group_refs(args, sel, vals), collapse = ",\n"), "\n))\nnames(dat) <- c(\"value\", \"group\")\n")
}
# rows x values matrix of the chosen columns, complete rows only
matrix_code <- function(args, labels, sel, vals)
  paste0(ref_setup(args), "Y <- na.omit(cbind(\n", paste0("  ", q(labels), " = ", group_refs(args, sel, vals), collapse = ",\n"), "\n))  # complete rows only: one row per subject\n")

engine_info <- function() {
  pk <- c("ggprism", "emmeans", "lme4", "glmmTMB", "drc")
  list(
    r_version = R.version.string,
    packages = as.list(setNames(vapply(pk, requireNamespace, logical(1), quietly = TRUE), pk))
  )
}

optional_palettes <- function() {
  if (!requireNamespace("ggprism", quietly = TRUE)) return(list(available = FALSE))
  pal <- ggprism::ggprism_data$colour_palettes
  list(available = TRUE, palettes = lapply(pal, unname))
}

# ---------------------------------------------------------------- descriptives

describe1 <- function(v) {
  v <- v[is.finite(v)]
  n <- length(v)
  if (n == 0) return(list(n = 0))
  m <- mean(v)
  s <- if (n > 1) sd(v) else NA_real_
  se <- if (n > 1) s / sqrt(n) else NA_real_
  tq <- if (n > 1) qt(0.975, n - 1) else NA_real_
  # type = 6 matches the percentile definition used by most biomedical graphing tools
  qs <- unname(quantile(v, c(0.25, 0.5, 0.75), type = 6))
  list(
    n = n, mean = m, sd = s, sem = se,
    ci_low = m - tq * se, ci_high = m + tq * se,
    median = qs[2], q1 = qs[1], q3 = qs[3],
    min = min(v), max = max(v), sum = sum(v),
    cv_pct = if (n > 1 && m != 0) 100 * s / abs(m) else NA_real_
  )
}

normality1 <- function(v) {
  v <- v[is.finite(v)]
  if (length(v) < 3 || length(v) > 5000 || sd(v) == 0)
    return(list(W = NA_real_, p = NA_real_, passed = NA, note = "Needs 3 or more values that are not all identical"))
  st <- shapiro.test(v)
  list(W = unname(st$statistic), p = st$p.value, passed = st$p.value >= 0.05, note = NULL)
}

parse_groups <- function(args) {
  g <- args$groups
  if (is.null(g) || length(g) == 0) stop("No data columns were supplied")
  list(
    names = vapply(g, function(x) as.character(x$name %||% ""), character(1)),
    values = lapply(g, function(x) num(x$values))
  )
}

describe_groups <- function(args) {
  g <- parse_groups(args)
  lapply(seq_along(g$names), function(i) c(list(name = g$names[i]), describe1(g$values[[i]])))
}

# ---------------------------------------------------------------- multiple comparison helpers

adjust_p <- function(p, method) {
  m <- length(p)
  if (m == 0) return(p)
  switch(method,
    none = p,
    bonferroni = pmin(1, p * m),
    holm = p.adjust(p, "holm"),
    sidak = 1 - (1 - p)^m,
    holm_sidak = {
      o <- order(p); adj <- numeric(m)
      run <- 0
      for (k in seq_along(o)) {
        val <- 1 - (1 - p[o[k]])^(m - k + 1)
        run <- max(run, val)
        adj[o[k]] <- min(1, run)
      }
      adj
    },
    # a correction made for another test (e.g. "paired_holm" after switching tests): use its base method
    if (grepl("^paired_", method)) adjust_p(p, sub("^paired_", "", method)) else if (method %in% c("tukey", "dunnett", "newman_keuls", "dunn")) adjust_p(p, "holm_sidak") else stop("Unknown multiple comparison correction: ", method)
  )
}

posthoc_label <- c(
  paired_holm = "Separate paired t tests (Holm correction)",
  paired_bonferroni = "Separate paired t tests (Bonferroni correction)",
  paired_none = "Separate paired t tests (no correction)",
  tukey = "Tukey's multiple comparisons test",
  bonferroni = "Bonferroni's multiple comparisons test",
  sidak = "Šídák's multiple comparisons test",
  holm_sidak = "Holm-Šídák's multiple comparisons test",
  holm = "Holm's multiple comparisons test",
  none = "Fisher's LSD test (no correction)",
  games_howell = "Games-Howell's multiple comparisons test",
  tamhane = "Tamhane's T2 multiple comparisons test",
  dunnett = "Dunnett's multiple comparisons test",
  newman_keuls = "Newman-Keuls multiple comparisons test",
  dunn = "Dunn's multiple comparisons test"
)

pairs_for <- function(k, family, control) {
  if (identical(family, "control")) {
    ctl <- (control %||% 0) + 1
    others <- setdiff(seq_len(k), ctl)
    return(lapply(others, function(j) c(ctl, j)))
  }
  if (k < 2) return(list())
  cb <- combn(k, 2)
  lapply(seq_len(ncol(cb)), function(i) cb[, i])
}

# pooled-variance comparisons used after ordinary ANOVA (one-way or two-way)
pooled_comparisons <- function(means, ns, labels, pairs, mse, df, method, k_tukey = length(means), orig = seq_along(means)) {
  if (length(pairs) == 0) return(list())
  m <- length(pairs)
  rows <- lapply(pairs, function(pr) {
    i <- pr[1]; j <- pr[2]
    d <- means[i] - means[j]
    se <- sqrt(mse * (1 / ns[i] + 1 / ns[j]))
    tval <- d / se
    list(i = i, j = j, diff = d, se = se, t = tval, p = 2 * pt(-abs(tval), df))
  })
  p <- vapply(rows, `[[`, numeric(1), "p")
  if (method == "dunnett" && requireNamespace("mvtnorm", quietly = TRUE)) {
    # exact Dunnett: the comparisons share the control, so their t statistics are correlated (multivariate t)
    ctl <- rows[[1]]$i
    R <- outer(seq_len(m), seq_len(m), function(a, b) ifelse(a == b, 1, {
      ia <- vapply(a, function(x) rows[[x]]$j, 1); ib <- vapply(b, function(x) rows[[x]]$j, 1)
      1 / sqrt((1 + ns[ctl] / ns[ia]) * (1 + ns[ctl] / ns[ib]))
    }))
    set.seed(1)
    padj <- vapply(rows, function(r) 1 - mvtnorm::pmvt(lower = rep(-abs(r$t), m), upper = rep(abs(r$t), m), df = df, corr = R, algorithm = mvtnorm::GenzBretz(abseps = 1e-5))[1], numeric(1))
    crit <- mvtnorm::qmvt(0.95, tail = "both.tails", df = df, corr = R)$quantile
  } else if (method == "newman_keuls") {
    # step-down by range: each pair is judged with the number of means spanned by it
    ord <- order(means); rk <- match(seq_along(means), ord)
    padj <- vapply(rows, function(r) { span <- abs(rk[r$i] - rk[r$j]) + 1; ptukey(abs(r$t) * sqrt(2), span, df, lower.tail = FALSE) }, numeric(1))
    crit <- NA_real_
  } else if (method == "tukey") {
    padj <- vapply(rows, function(r) ptukey(abs(r$t) * sqrt(2), k_tukey, df, lower.tail = FALSE), numeric(1))
    crit <- qtukey(0.95, k_tukey, df) / sqrt(2)
  } else {
    padj <- adjust_p(p, method)
    crit <- switch(method,
      none = qt(0.975, df),
      bonferroni = qt(1 - 0.025 / m, df),
      sidak = qt(1 - (1 - (0.95)^(1 / m)) / 2, df),
      NA_real_)
  }
  lapply(seq_along(rows), function(k) {
    r <- rows[[k]]
    list(a = labels[r$i], b = labels[r$j], ai = orig[r$i] - 1, bi = orig[r$j] - 1,
         diff = r$diff, ci_low = r$diff - crit * r$se, ci_high = r$diff + crit * r$se,
         t = r$t, p = r$p, p_adj = padj[k], d = r$diff / sqrt(mse))
  })
}

# ---------------------------------------------------------------- column tests

test_labels <- c(
  unpaired_t = "Unpaired t test",
  welch_t = "Unpaired t test with Welch's correction",
  paired_t = "Paired t test",
  mann_whitney = "Mann-Whitney test",
  wilcoxon = "Wilcoxon matched-pairs signed rank test",
  anova1 = "Ordinary one-way ANOVA",
  welch_anova = "Welch's ANOVA",
  kruskal = "Kruskal-Wallis test",
  rm_anova = "Repeated-measures one-way ANOVA",
  friedman = "Friedman test"
)

column_test <- function(args) {
  if (isTRUE(args$from_summary) && (args$test %||% "") %in% c("one_sample_wilcoxon", "roc", "bland_altman", "normality"))
    stop("This table holds means, SDs and Ns, not individual values, so this analysis cannot be run. One sample t tests, t tests and ANOVA work from the summary.")
  if (isTRUE(args$from_summary) && (args$test %||% "") %in% c("describe", "ks2", "frequency")) stop("This table holds means, SDs and Ns, not individual values, so this analysis cannot be run.")
  if ((args$test %||% "") %in% c("one_sample", "one_sample_wilcoxon", "roc", "bland_altman", "normality", "describe", "ks2", "frequency")) return(special_column(args))
  g <- parse_groups(args)
  test <- args$test %||% "auto"
  all_names <- g$names
  ncols <- length(all_names)

  # choose which columns take part
  sel <- if (!is.null(args$columns) && length(args$columns) > 0) num(args$columns) + 1 else seq_len(ncols)
  sel <- sel[sel >= 1 & sel <= ncols]
  left_out <- character(0)
  if (test == "auto") test <- if (length(sel) == 2) "unpaired_t" else "anova1"
  if (!test %in% names(test_labels)) stop("Unknown test: ", test)

  if (isTRUE(args$from_summary) && test %in% c("paired_t", "mann_whitney", "wilcoxon", "kruskal", "rm_anova", "friedman"))
    stop("This table holds means, SDs and Ns, not individual values. ", test_labels[[test]], " needs the individual values; t tests, Welch's t test and ANOVA work from the summary.")
  two_sample <- test %in% c("unpaired_t", "welch_t", "paired_t", "mann_whitney", "wilcoxon")
  paired <- test %in% c("paired_t", "wilcoxon", "rm_anova", "friedman")
  if (two_sample && length(sel) != 2) stop(test_labels[[test]], " compares exactly two columns. Choose two columns, or use a one-way test for three or more.")
  if (!two_sample && length(sel) < 2) stop("Choose at least two columns to compare")

  # a column with no values yet (added for later) does not take part in a comparison of all columns
  if (!two_sample && !paired && !(length(args$columns) > 0)) {
    none <- !vapply(g$values[sel], function(v) any(is.finite(v)), TRUE)
    if (any(none) && sum(!none) >= 2) { left_out <- all_names[sel][none]; sel <- sel[!none] }
  }
  raw <- g$values[sel]
  labels <- all_names[sel]
  vals <- if (paired) raw else lapply(raw, function(v) v[is.finite(v)])
  out <- list(kind = "column", test = test, test_label = test_labels[[test]], columns = sel - 1)
  warn <- if (length(left_out)) paste0("Left out because there are no values: ", paste(left_out, collapse = ", ")) else character(0)

  if (two_sample) {
    a <- vals[[1]]; b <- vals[[2]]
    if (paired) {
      if (length(a) != length(b)) { L <- max(length(a), length(b)); a <- c(a, rep(NA, L - length(a))); b <- c(b, rep(NA, L - length(b))) }
      keep <- is.finite(a) & is.finite(b)
      if (sum(!keep) > 0) warn <- c(warn, sprintf("%d row(s) with a missing value were left out of the paired test", sum(!keep)))
      a <- a[keep]; b <- b[keep]
      vals <- list(a, b)
    }
    if (length(a) < 2 || length(b) < 2) stop("Each column needs at least two values")
    refs <- group_refs(args, sel, vals)
    code_pre <- paste0(ref_setup(args), "a <- ", refs[1], "\n", "b <- ", refs[2], "\n")
    if (test %in% c("unpaired_t", "welch_t", "paired_t")) {
      tt <- t.test(a, b, var.equal = (test == "unpaired_t"), paired = paired)
      d <- if (paired) unname(tt$estimate) else unname(tt$estimate[1] - tt$estimate[2])
      tv <- unname(tt$statistic); dfv <- unname(tt$parameter)
      out$summary <- list(stat_name = "t", stat = tv, df1 = dfv, df2 = NULL, p = tt$p.value,
                          effect_name = "R squared (eta squared)", effect = tv^2 / (tv^2 + dfv))
      out$comparisons <- list(list(a = labels[1], b = labels[2], ai = sel[1] - 1, bi = sel[2] - 1,
        diff = d, ci_low = tt$conf.int[1], ci_high = tt$conf.int[2], p = tt$p.value, p_adj = tt$p.value))
      out$diff_label <- if (paired) "Mean of differences (A − B)" else "Difference between means (A − B)"
      out$effects <- effect_t(a, b, paired)
      out$rcode <- paste0(code_pre, "t.test(a, b", if (paired) ", paired = TRUE" else if (test == "unpaired_t") ", var.equal = TRUE" else "", ")\n")
      if (test == "unpaired_t") {
        ft <- var.test(a, b)
        out$variance_test <- list(name = "F test to compare variances", stat = unname(ft$statistic), p = ft$p.value)
        if (ft$p.value < 0.05) warn <- c(warn, "The variances differ significantly (F test). Consider Welch's t test.")
      }
    } else {
      # the signed-rank test ranks the differences, so for pairs only ties (or zeros) among those matter
      ties <- if (paired) anyDuplicated(abs(a - b)) > 0 || any(a == b) else anyDuplicated(c(a, b)) > 0
      exact <- !ties && (if (paired) length(a) else length(a) + length(b)) < 50
      wt <- suppressWarnings(wilcox.test(a, b, paired = paired, exact = exact, correct = TRUE))
      if (!is.finite(wt$p.value)) stop(if (paired) "All pairs have the same value in both columns, so there is no difference to test." else "All values are the same, so there is no difference to test.")
      out$summary <- list(stat_name = if (paired) "W" else "U", stat = unname(wt$statistic), df1 = NULL, df2 = NULL,
                          p = wt$p.value, exact = exact)
      d <- if (paired) median(a - b) else median(a) - median(b)
      out$comparisons <- list(list(a = labels[1], b = labels[2], ai = sel[1] - 1, bi = sel[2] - 1,
        diff = d, ci_low = NA_real_, ci_high = NA_real_, p = wt$p.value, p_adj = wt$p.value))
      out$diff_label <- if (paired) "Median of differences (A − B)" else "Difference between medians (A − B)"
      out$effects <- effect_rank(a, b, paired, unname(wt$statistic))
      out$rcode <- paste0(code_pre, "wilcox.test(a, b", if (paired) ", paired = TRUE" else "", ", exact = ", toupper(exact), ")\n")
      if (!exact) warn <- c(warn, "P value is approximate (normal approximation) because of ties or large samples.")
    }
  } else if (test %in% c("rm_anova", "friedman")) {
    r <- if (test == "rm_anova") rm_anova(vals, labels, sel, args) else friedman_test(vals, labels, sel, args)
    out$summary <- r$summary; out$comparisons <- r$comparisons; out$posthoc <- r$posthoc
    out$anova_table <- r$anova_table; out$epsilon <- r$epsilon; out$matching <- r$matching
    out$sphericity_assumed <- r$sphericity_assumed
    out$diff_label <- if (test == "friedman") "Rank sum difference / n (A − B)" else "Mean difference (A − B)"
    out$posthoc_label <- posthoc_label[[r$posthoc]]
    out$rcode <- paste0(matrix_code(args, labels, sel, raw), r$rcode_tail)
    warn <- c(warn, unlist(r$warnings))
    vals <- r$vals
  } else {
    ns <- vapply(vals, length, integer(1))
    if (any(ns < 1)) stop("Every selected column needs at least one value: ", paste(labels[ns < 1], collapse = ", "))
    if (sum(ns) - length(ns) < 1) stop("Not enough values to estimate the variability")
    dat <- data.frame(group = factor(rep(labels, times = ns), levels = labels), value = unlist(vals))
    means <- vapply(vals, mean, numeric(1))
    k <- length(labels)
    family <- args$family %||% "all"
    if (identical(family, "control") && !is.null(args$control) && !any(sel - 1 == args$control)) stop("The control column has no values. Choose another control, or fill it in.")
    pairs <- pairs_for(k, family, if (is.null(args$control)) NULL else which(sel - 1 == args$control) - 1)
    # the user can choose exactly which pairs to compare (column indices); the correction then covers only those
    custom <- NULL
    if (!is.null(args$pairs) && length(args$pairs) > 0) {
      custom <- lapply(args$pairs, function(pr) c(match(num(pr[[1]]) + 1, sel), match(num(pr[[2]]) + 1, sel)))
      custom <- Filter(function(pr) all(is.finite(pr)) && pr[1] != pr[2], custom)
      if (length(custom)) { pairs <- custom; family <- "custom" }
    }
    code <- stack_code(args, labels, sel, vals)

    if (test == "anova1") {
      fit <- aov(value ~ group, data = dat)
      s <- summary(fit)[[1]]
      mse <- s$`Mean Sq`[2]; dfr <- s$Df[2]
      out$summary <- list(stat_name = "F", stat = s$`F value`[1], df1 = s$Df[1], df2 = dfr, p = s$`Pr(>F)`[1],
                          effect_name = "R squared", effect = s$`Sum Sq`[1] / sum(s$`Sum Sq`))
      out$anova_table <- list(
        list(source = "Treatment (between columns)", ss = s$`Sum Sq`[1], df = s$Df[1], ms = s$`Mean Sq`[1], F = s$`F value`[1], p = s$`Pr(>F)`[1]),
        list(source = "Residual (within columns)", ss = s$`Sum Sq`[2], df = dfr, ms = mse, F = NA_real_, p = NA_real_),
        list(source = "Total", ss = sum(s$`Sum Sq`), df = sum(s$Df), ms = NA_real_, F = NA_real_, p = NA_real_)
      )
      # Brown-Forsythe test for equal variances: ANOVA on absolute deviations from group medians
      dev <- abs(dat$value - ave(dat$value, dat$group, FUN = median))
      bf <- summary(aov(dev ~ dat$group))[[1]]
      out$variance_test <- list(name = "Brown-Forsythe test", stat = bf$`F value`[1], p = bf$`Pr(>F)`[1])
      if (all(ns >= 2)) { bt <- bartlett.test(value ~ group, data = dat); out$bartlett <- list(name = "Bartlett's test", stat = unname(bt$statistic), df = unname(bt$parameter), p = bt$p.value) }
      if (is.finite(bf$`Pr(>F)`[1]) && bf$`Pr(>F)`[1] < 0.05) warn <- c(warn, "The standard deviations differ significantly (Brown-Forsythe). Consider Welch's ANOVA.")
      posthoc <- args$posthoc %||% (if (family %in% c("control", "custom")) "sidak" else "tukey")
      if (posthoc == "tukey" && family == "control") posthoc <- "dunnett"
      out$posthoc <- posthoc
      out$comparisons <- pooled_comparisons(means, ns, labels, pairs, mse, dfr, posthoc, orig = sel)
      out$diff_label <- "Mean difference (A − B)"
      # test for linear trend across the columns in their left-to-right order (post test for trend)
      if (k >= 3) {
        w <- seq_len(k) - mean(seq_len(k)); est <- sum(w * means); se_c <- sqrt(mse * sum(w^2 / ns))
        sslin <- est^2 / sum(w^2 / ns); fl <- sslin / mse
        out$trend <- list(slope = est / sum(w^2), F = fl, df1 = 1, df2 = dfr, p = pf(fl, 1, dfr, lower.tail = FALSE),
                          r2 = sslin / sum(s$`Sum Sq`), note = "Columns taken in their left-to-right order")
      }
      ssb <- s$`Sum Sq`[1]; sst <- sum(s$`Sum Sq`)
      out$effects <- list(
        list(name = "η² (eta squared)", value = ssb / sst),
        list(name = "ω² (omega squared)", value = (ssb - s$Df[1] * mse) / (sst + mse)),
        list(name = "Cohen's f", value = sqrt((ssb / sst) / (1 - ssb / sst))))
      out$rcode <- paste0(code, "fit <- aov(value ~ group, data = dat)\nsummary(fit)\n",
        if (posthoc == "tukey") "TukeyHSD(fit)\n" else paste0("# multiple comparisons use the pooled residual SD from the ANOVA (", posthoc, ")\n",
          "pairwise.t.test(dat$value, dat$group, pool.sd = TRUE, p.adjust.method = \"none\")  # raw p values\n"))
    } else if (test == "welch_anova") {
      if (any(ns < 2)) stop("Welch's ANOVA needs at least two values in every column")
      ow <- oneway.test(value ~ group, data = dat, var.equal = FALSE)
      out$summary <- list(stat_name = "W", stat = unname(ow$statistic), df1 = unname(ow$parameter[1]), df2 = unname(ow$parameter[2]), p = ow$p.value)
      vars <- vapply(vals, var, numeric(1))
      out$posthoc <- if (identical(args$posthoc, "tamhane")) "tamhane" else "games_howell"
      mT <- length(pairs)
      if (out$posthoc == "tamhane") out$comparisons <- lapply(pairs, function(pr) {
        # Tamhane's T2: Welch t tests, Šidák-adjusted
        i <- pr[1]; j <- pr[2]; d <- means[i] - means[j]
        se <- sqrt(vars[i] / ns[i] + vars[j] / ns[j])
        dfw <- (vars[i] / ns[i] + vars[j] / ns[j])^2 / ((vars[i] / ns[i])^2 / (ns[i] - 1) + (vars[j] / ns[j])^2 / (ns[j] - 1))
        tval <- d / se; p <- 2 * pt(-abs(tval), dfw); crit <- qt(1 - (1 - 0.95^(1 / mT)) / 2, dfw)
        list(a = labels[i], b = labels[j], ai = sel[i] - 1, bi = sel[j] - 1, diff = d, ci_low = d - crit * se, ci_high = d + crit * se,
             t = tval, df = dfw, p = p, p_adj = min(1, 1 - (1 - p)^mT))
      }) else out$comparisons <- lapply(pairs, function(pr) {
        i <- pr[1]; j <- pr[2]
        d <- means[i] - means[j]
        se <- sqrt(vars[i] / ns[i] + vars[j] / ns[j])
        dfw <- (vars[i] / ns[i] + vars[j] / ns[j])^2 / ((vars[i] / ns[i])^2 / (ns[i] - 1) + (vars[j] / ns[j])^2 / (ns[j] - 1))
        tval <- d / se
        crit <- qtukey(0.95, k, dfw) / sqrt(2)
        list(a = labels[i], b = labels[j], ai = sel[i] - 1, bi = sel[j] - 1, diff = d,
             ci_low = d - crit * se, ci_high = d + crit * se, t = tval, df = dfw,
             p = 2 * pt(-abs(tval), dfw), p_adj = ptukey(abs(tval) * sqrt(2), k, dfw, lower.tail = FALSE))
      })
      out$diff_label <- "Mean difference (A − B)"
      out$rcode <- paste0(code, "oneway.test(value ~ group, data = dat, var.equal = FALSE)\n")
    } else if (test == "kruskal") {
      kt <- kruskal.test(value ~ group, data = dat)
      out$summary <- list(stat_name = "H", stat = unname(kt$statistic), df1 = unname(kt$parameter), df2 = NULL, p = kt$p.value)
      # Dunn's test with tie correction
      r <- rank(dat$value)
      N <- length(r)
      rbar <- tapply(r, dat$group, mean)
      tt <- table(dat$value)
      tie <- sum(tt^3 - tt) / (12 * (N - 1))
      posthoc <- args$posthoc %||% "dunn"
      zs <- lapply(pairs, function(pr) {
        i <- pr[1]; j <- pr[2]
        se <- sqrt((N * (N + 1) / 12 - tie) * (1 / ns[i] + 1 / ns[j]))
        d <- rbar[[i]] - rbar[[j]]
        list(i = i, j = j, d = d, z = d / se, p = 2 * pnorm(-abs(d / se)))
      })
      p <- vapply(zs, `[[`, numeric(1), "p")
      padj <- if (posthoc == "dunn") pmin(1, p * length(p)) else adjust_p(p, posthoc)
      out$posthoc <- posthoc
      out$comparisons <- lapply(seq_along(zs), function(k2) {
        z <- zs[[k2]]
        list(a = labels[z$i], b = labels[z$j], ai = sel[z$i] - 1, bi = sel[z$j] - 1, diff = z$d,
             ci_low = NA_real_, ci_high = NA_real_, z = z$z, p = z$p, p_adj = padj[k2])
      })
      out$diff_label <- "Mean rank difference (A − B)"
      N2 <- sum(ns); out$effects <- list(list(name = "ε² (epsilon squared)", value = unname(kt$statistic) / ((N2^2 - 1) / (N2 + 1))))
      out$rcode <- paste0(code, "kruskal.test(value ~ group, data = dat)\n# Dunn's post hoc test: e.g. FSA::dunnTest(value ~ group, data = dat, method = \"bonferroni\")\n")
    }
    if (!is.null(out$posthoc)) out$posthoc_label <- posthoc_label[[out$posthoc]]
  }

  if (length(out$comparisons) > 1 && !identical(args$family, "control"))
    out$cld <- cld_letters(labels, vapply(vals, function(v) if (test %in% c("kruskal", "friedman")) median(v[is.finite(v)]) else mean(v[is.finite(v)]), 0), out$comparisons)
  out$descriptives <- lapply(seq_along(labels), function(i) c(list(name = labels[i]), describe1(vals[[i]])))
  out$normality <- lapply(seq_along(labels), function(i) c(list(name = labels[i]), normality1(vals[[i]])))
  out$warnings <- as.list(warn)
  out
}

# ---------------------------------------------------------------- grouped (two-way) tests

grouped_test <- function(args) {
  if (identical(args$test, "art")) return(grouped_art(args))
  out <- grouped_test0(args)
  # two-way ANOVAs: also check the normality of the residuals, which is what the ANOVA assumes
  if ((args$test %||% "anova2") %in% c("anova2", "anova2_rm") && is.list(out) && (is.null(out$special) || identical(out$special, "rm2")))
    out$residual_normality <- tryCatch(residual_normality(args), error = function(e) NULL)
  out
}

# the table with one row per value; row and col are the two factors
grouped_dat_code <- function(args) if (!is.null(args$dat_code)) paste0(args$dat_code, "\n") else "dat <- droplevels(long)  # one row per value: row, col (the data set) and subject (the replicate)\n"
grouped_cell_code <- function(args, row, col) paste0("long$value[long$row == ", q(row), " & long$col == ", q(col), "]")
# subjects of a repeated-measures design: the k-th replicate of a data set is the same subject in every row
rm_dat_code <- function(both, complete_only = TRUE) paste0("dat <- long  # one row per value: row, col (the data set) and subject (the replicate)\n",
  if (both) "dat$subject <- factor(dat$subject)\n" else "dat$subject <- interaction(dat$col, dat$subject, drop = TRUE)  # each data set has its own subjects\n",
  if (complete_only) paste0("n_each <- ", if (both) "nlevels(dat$row) * nlevels(dat$col)" else "nlevels(dat$row)", "\n",
    "dat <- droplevels(subset(dat, subject %in% names(which(table(dat$subject) == n_each))))  # subjects with every value\n") else "")

grouped_test0 <- function(args) {
  if (identical(args$test, "multiple_t")) return(multiple_t(args))
  if ((args$test %||% "") %in% c("one_sample", "one_sample_wilcoxon")) return(grouped_one_sample(args))
  if (identical(args$test, "normality")) {
    # every cell (row group x data set) on its own
    rn <- vapply(args$rows, as.character, ""); cn <- vapply(args$cols, as.character, "")
    labels <- character(); vals <- list(); refs <- character()
    for (i in seq_along(rn)) for (j in seq_along(cn)) {
      v <- num(args$values[[i]][[j]]); refs <- c(refs, grouped_cell_code(args, rn[i], cn[j])); labels <- c(labels, if (length(cn) == 1) rn[i] else if (length(rn) == 1) cn[j] else paste0(rn[i], ", ", cn[j])); vals[[length(vals) + 1]] <- v[is.finite(v)]
    }
    return(normality_test(labels, vals, args, refs))
  }
  if (identical(args$test, "anova3")) return(three_way(args))
  if (isTRUE(args$rm)) return(grouped_rm(args))
  rn <- vapply(args$rows %||% list(), as.character, character(1))
  cn <- vapply(args$cols %||% list(), as.character, character(1))
  if (length(rn) < 1 || length(cn) < 1) stop("The table needs at least one row and one column group")
  rowf <- args$rowFactor %||% "Row factor"
  colf <- args$colFactor %||% "Column factor"
  long <- list()
  for (i in seq_along(rn)) for (j in seq_along(cn)) {
    v <- num(args$values[[i]][[j]])
    v <- v[is.finite(v)]
    if (length(v)) long[[length(long) + 1]] <- data.frame(row = rn[i], col = cn[j], value = v)
  }
  if (!length(long)) stop("The table has no values")
  dat <- do.call(rbind, long)
  dat$row <- factor(dat$row, levels = rn)
  dat$col <- factor(dat$col, levels = cn)
  dat <- droplevels(dat)
  rn_used <- levels(dat$row); cn_used <- levels(dat$col)
  cell_n <- table(dat$row, dat$col)
  if (any(cell_n == 0)) stop("Every cell needs at least one value for two-way ANOVA. Empty cells: ",
    paste(apply(which(cell_n == 0, arr.ind = TRUE), 1, function(ix) paste0(rn_used[ix[1]], " / ", cn_used[ix[2]])), collapse = "; "))
  replicated <- any(cell_n > 1)
  has_row <- length(rn_used) > 1; has_col <- length(cn_used) > 1
  if (!has_col && !has_row) stop("Two-way ANOVA needs more than one row or column group")

  op <- options(contrasts = c("contr.sum", "contr.poly")); on.exit(options(op), add = TRUE)
  terms <- c(if (has_row) "row", if (has_col) "col")
  if (replicated && has_row && has_col) terms <- c(terms, "row:col")
  form <- as.formula(paste("value ~", paste(terms, collapse = " + ")))
  fit <- lm(form, data = dat)
  dfr <- df.residual(fit)
  if (dfr < 1) stop("Not enough replicates to estimate the residual variability")
  sse <- deviance(fit); mse <- sse / dfr
  sst <- sum((dat$value - mean(dat$value))^2)
  d1 <- drop1(fit, . ~ ., test = "F")
  src_label <- c(row = rowf, col = colf, `row:col` = "Interaction")
  tab <- lapply(rev(rownames(d1)[-1]), function(term) {
    ss <- d1[term, "Sum of Sq"]; df <- d1[term, "Df"]
    list(source = src_label[[term]], term = term, ss = ss, df = df, ms = ss / df, F = d1[term, "F value"],
         p = d1[term, "Pr(>F)"], pct = 100 * ss / sst)
  })
  tab[[length(tab) + 1]] <- list(source = "Residual", term = "residual", ss = sse, df = dfr, ms = mse, F = NA_real_, p = NA_real_, pct = NA_real_)

  posthoc <- args$posthoc %||% "sidak"
  family <- args$family %||% "within_rows"
  cmp <- list()
  if (family == "within_rows" && has_col) {
    k <- length(cn_used)
    all <- list()
    for (r in rn_used) {
      sub <- dat[dat$row == r, ]
      means <- tapply(sub$value, sub$col, mean); ns <- as.numeric(table(sub$col))
      for (pr in pairs_for(k, "all", NULL)) all[[length(all) + 1]] <- list(r = r, i = pr[1], j = pr[2], m = means, n = ns)
    }
  } else if (family == "within_cols" && has_row) {
    k <- length(rn_used)
    all <- list()
    for (cc in cn_used) {
      sub <- dat[dat$col == cc, ]
      means <- tapply(sub$value, sub$row, mean); ns <- as.numeric(table(sub$row))
      for (pr in pairs_for(k, "all", NULL)) all[[length(all) + 1]] <- list(r = cc, i = pr[1], j = pr[2], m = means, n = ns)
    }
  } else all <- list()

  if (length(all)) {
    lab <- if (family == "within_rows") cn_used else rn_used
    m <- length(all)
    raw <- lapply(all, function(x) {
      d <- x$m[[x$i]] - x$m[[x$j]]
      se <- sqrt(mse * (1 / x$n[x$i] + 1 / x$n[x$j]))
      list(x = x, d = d, se = se, t = d / se, p = 2 * pt(-abs(d / se), dfr))
    })
    p <- vapply(raw, `[[`, numeric(1), "p")
    if (posthoc == "tukey") {
      padj <- vapply(raw, function(z) ptukey(abs(z$t) * sqrt(2), k, dfr, lower.tail = FALSE), numeric(1))
      crit <- qtukey(0.95, k, dfr) / sqrt(2)
    } else {
      padj <- adjust_p(p, posthoc)
      crit <- switch(posthoc, none = qt(0.975, dfr), bonferroni = qt(1 - 0.025 / m, dfr),
                     sidak = qt(1 - (1 - 0.95^(1 / m)) / 2, dfr), NA_real_)
    }
    cmp <- lapply(seq_along(raw), function(k2) {
      z <- raw[[k2]]
      list(within = z$x$r, a = lab[z$x$i], b = lab[z$x$j],
           ai = match(lab[z$x$i], if (family == "within_rows") cn else rn) - 1,
           bi = match(lab[z$x$j], if (family == "within_rows") cn else rn) - 1,
           wi = match(z$x$r, if (family == "within_rows") rn else cn) - 1,
           diff = z$d, ci_low = z$d - crit * z$se, ci_high = z$d + crit * z$se, t = z$t, p = z$p, p_adj = padj[k2])
    })
  }

  cells <- list()
  for (r in rn_used) for (cc in cn_used) cells[[length(cells) + 1]] <- c(list(row = r, col = cc), describe1(dat$value[dat$row == r & dat$col == cc]))

  code <- paste0(
    grouped_dat_code(args),
    "options(contrasts = c(\"contr.sum\", \"contr.poly\"))  # Type III sums of squares\n",
    "fit <- lm(", deparse(form), ", data = dat)\n",
    "drop1(fit, . ~ ., test = \"F\")\n",
    if (length(cmp)) { k <- if (family == "within_cols") length(rn_used) else length(cn_used)
      paste0("# comparisons ", if (family == "within_cols") "of the rows within each data set" else "of the data sets within each row", ", with the residual variation of the ANOVA\n",
      "m <- tapply(dat$value, ", if (family == "within_cols") "dat[c(\"col\", \"row\")]" else "dat[c(\"row\", \"col\")]", ", mean); n <- table(", if (family == "within_cols") "dat[c(\"col\", \"row\")]" else "dat[c(\"row\", \"col\")]", "); df <- df.residual(fit); mse <- deviance(fit) / df\n",
      "tests <- do.call(rbind, lapply(rownames(m), function(r) { cb <- combn(colnames(m), 2); data.frame(within = r, pair = apply(cb, 2, paste, collapse = \" - \"), t = apply(cb, 2, function(g) (m[r, g[1]] - m[r, g[2]]) / sqrt(mse * sum(1 / n[r, g])))) }))\n",
      "tests$p <- 2 * pt(-abs(tests$t), df)\n", rm_adjust_code(posthoc, k, "tests$t", "df"), "tests\n") } else ""
  )

  list(
    kind = "grouped", test = "anova2",
    test_label = if (replicated) "Two-way ANOVA (full model with interaction)" else "Two-way ANOVA (no replicates: main effects only)",
    anova_table = tab, mse = mse, df_resid = dfr,
    effects = Filter(Negate(is.null), lapply(tab, function(t) if (!is.null(t$ss) && is.finite(t$F %||% NA_real_)) list(name = paste0("Partial η² — ", t$source), value = t$ss / (t$ss + mse * dfr)) else NULL)),
    posthoc = posthoc, posthoc_label = posthoc_label[[posthoc]], family = family,
    comparisons = cmp, diff_label = "Mean difference (A − B)",
    cells = cells, rcode = code,
    warnings = if (!replicated) list("Each cell has a single value, so the interaction cannot be tested.") else list()
  )
}


# ---- effect sizes
# Cohen's d (unpaired: pooled SD; Hedges' g corrects small-sample bias) or d_z (paired), with approximate 95% CI
effect_t <- function(a, b, paired) {
  if (paired) {
    d <- a - b; n <- length(d); dz <- mean(d) / sd(d); se <- sqrt(1 / n + dz^2 / (2 * n))
    return(list(list(name = "Cohen's d_z (paired)", value = dz, ci_low = dz - 1.96 * se, ci_high = dz + 1.96 * se)))
  }
  na <- length(a); nb <- length(b)
  sp <- sqrt(((na - 1) * var(a) + (nb - 1) * var(b)) / (na + nb - 2))
  d <- (mean(a) - mean(b)) / sp
  J <- 1 - 3 / (4 * (na + nb) - 9)
  se <- sqrt((na + nb) / (na * nb) + d^2 / (2 * (na + nb)))
  list(list(name = "Cohen's d", value = d, ci_low = d - 1.96 * se, ci_high = d + 1.96 * se),
       list(name = "Hedges' g", value = d * J, ci_low = (d - 1.96 * se) * J, ci_high = (d + 1.96 * se) * J))
}
# rank-biserial correlation for Mann-Whitney (from U) and Wilcoxon signed-rank (from V)
effect_rank <- function(a, b, paired, stat) {
  if (paired) { d <- (a - b)[a != b]; n <- length(d); tot <- n * (n + 1) / 2
    return(list(list(name = "Rank-biserial r (matched pairs)", value = 2 * stat / tot - 1))) }
  list(list(name = "Rank-biserial r", value = 2 * stat / (length(a) * length(b)) - 1))
}
