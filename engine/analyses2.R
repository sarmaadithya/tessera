# Tessera analyses, part 2: repeated measures, XY (regression, correlation, curve fitting),
# contingency tables and survival analysis.

# ---------------------------------------------------------------- repeated measures (column tables, rows = subjects)

rm_matrix <- function(vals) {
  L <- max(vapply(vals, length, integer(1)))
  Y <- sapply(vals, function(v) c(v, rep(NA_real_, L - length(v))))
  if (is.null(dim(Y))) Y <- matrix(Y, nrow = 1)
  keep <- apply(Y, 1, function(r) all(is.finite(r)))
  list(Y = Y[keep, , drop = FALSE], dropped = sum(!keep & apply(Y, 1, function(r) any(is.finite(r)))))
}

rm_anova <- function(vals, labels, sel, args) {
  m <- rm_matrix(vals); Y <- m$Y
  n <- nrow(Y); k <- ncol(Y)
  if (n < 2) stop("Repeated-measures ANOVA needs at least two complete rows (subjects)")
  gm <- mean(Y)
  ss_treat <- n * sum((colMeans(Y) - gm)^2)
  ss_subj <- k * sum((rowMeans(Y) - gm)^2)
  ss_tot <- sum((Y - gm)^2)
  ss_res <- ss_tot - ss_treat - ss_subj
  df_t <- k - 1; df_s <- n - 1; df_r <- df_t * df_s
  ms_r <- ss_res / df_r
  Fv <- (ss_treat / df_t) / ms_r
  S <- cov(Y)
  Sc <- S - outer(rowMeans(S), rep(1, k)) - outer(rep(1, k), colMeans(S)) + mean(S)
  eps <- if (k > 2) min(1, sum(diag(Sc))^2 / ((k - 1) * sum(Sc^2))) else 1
  geisser <- !identical(args$sphericity, TRUE)
  p_unc <- pf(Fv, df_t, df_r, lower.tail = FALSE)
  p_gg <- pf(Fv, eps * df_t, eps * df_r, lower.tail = FALSE)
  F_subj <- (ss_subj / df_s) / ms_r
  posthoc <- args$posthoc %||% "tukey"
  pairs <- pairs_for(k, args$family %||% "all", if (is.null(args$control)) NULL else which(sel - 1 == args$control) - 1)
  warn <- character(0)
  if (m$dropped > 0) warn <- c(warn, sprintf("%d row(s) with a missing value were left out (repeated measures need complete rows)", m$dropped))
  if (!geisser && k > 2 && eps < 0.5 && !grepl("^paired_", posthoc))
    warn <- c(warn, sprintf("Sphericity is strongly violated (Geisser-Greenhouse epsilon = %.2f%s). The ANOVA is corrected for this, but post tests that pool the error are not: choose 'Separate paired t tests' as the multiple comparisons.", eps, if (n <= k) sprintf(", with only %d subjects for %d groups", n, k) else ""))
  list(
    summary = list(stat_name = "F", stat = Fv, df1 = if (geisser) eps * df_t else df_t, df2 = if (geisser) eps * df_r else df_r,
                   p = if (geisser) p_gg else p_unc, effect_name = "R squared", effect = ss_treat / (ss_treat + ss_res)),
    epsilon = eps, sphericity_assumed = !geisser,
    anova_table = list(
      list(source = "Treatment (between columns)", ss = ss_treat, df = df_t, ms = ss_treat / df_t, F = Fv, p = if (geisser) p_gg else p_unc),
      list(source = "Individual (between rows)", ss = ss_subj, df = df_s, ms = ss_subj / df_s, F = F_subj, p = pf(F_subj, df_s, df_r, lower.tail = FALSE)),
      list(source = "Residual", ss = ss_res, df = df_r, ms = ms_r, F = NA_real_, p = NA_real_),
      list(source = "Total", ss = ss_tot, df = n * k - 1, ms = NA_real_, F = NA_real_, p = NA_real_)
    ),
    matching = list(F = F_subj, p = pf(F_subj, df_s, df_r, lower.tail = FALSE)),
    posthoc = posthoc,
    comparisons = if (posthoc %in% c("paired_holm", "paired_bonferroni", "paired_none")) paired_comparisons(Y, labels, pairs, sub("^paired_", "", posthoc), sel)
                  else if (geisser) own_error_comparisons(Y, labels, pairs, posthoc, orig = sel)
                  else pooled_comparisons(colMeans(Y), rep(n, k), labels, pairs, ms_r, df_r, posthoc, orig = sel),
    vals = lapply(seq_len(k), function(j) Y[, j]),
    warnings = warn,
    rcode_tail = paste0(
      "dat <- data.frame(subject = factor(rep(seq_len(nrow(Y)), ncol(Y))), group = factor(rep(colnames(Y), each = nrow(Y)), levels = colnames(Y)), value = as.vector(Y))\n",
      "summary(aov(value ~ group + Error(subject/group), data = dat))\n",
      "# the same with the Geisser-Greenhouse correction (G-G Pr), as Tessera reports it\nanova(lm(Y ~ 1), X = ~ 1, test = \"Spherical\")\n",
      if (geisser) paste0("# each comparison uses only its own two columns (a paired t test), as sphericity is not assumed; the P values are then corrected (", sub("^paired_", "", posthoc), ")\n",
        "pairwise.t.test(dat$value, dat$group, paired = TRUE, p.adjust.method = \"none\")\n",
        if (posthoc == "tukey") "# Tukey: ptukey(abs(t) * sqrt(2), ncol(Y), nrow(Y) - 1, lower.tail = FALSE), with t of each paired t test\n" else ""))
  )
}

friedman_test <- function(vals, labels, sel, args) {
  m <- rm_matrix(vals); Y <- m$Y
  n <- nrow(Y); k <- ncol(Y)
  if (n < 2) stop("Friedman's test needs at least two complete rows (subjects)")
  ft <- friedman.test(Y)
  R <- t(apply(Y, 1, rank))
  rbar <- colMeans(R)
  se <- sqrt(k * (k + 1) / (6 * n))
  pairs <- pairs_for(k, args$family %||% "all", NULL)
  zs <- lapply(pairs, function(pr) { d <- rbar[pr[1]] - rbar[pr[2]]; list(i = pr[1], j = pr[2], d = d, z = d / se, p = 2 * pnorm(-abs(d / se))) })
  p <- vapply(zs, `[[`, numeric(1), "p")
  padj <- pmin(1, p * length(p))
  list(
    summary = list(stat_name = "Friedman statistic", stat = unname(ft$statistic), df1 = unname(ft$parameter), df2 = NULL, p = ft$p.value),
    posthoc = "dunn",
    comparisons = lapply(seq_along(zs), function(q) { z <- zs[[q]]
      list(a = labels[z$i], b = labels[z$j], ai = sel[z$i] - 1, bi = sel[z$j] - 1, diff = z$d, ci_low = NA_real_, ci_high = NA_real_, z = z$z, p = z$p, p_adj = padj[q]) }),
    vals = lapply(seq_len(k), function(j) Y[, j]),
    warnings = if (m$dropped > 0) list(sprintf("%d row(s) with a missing value were left out", m$dropped)) else list(),
    rcode_tail = "friedman.test(Y)\n"
  )
}

# ---------------------------------------------------------------- XY

xy_points <- function(args, s) {
  x <- num(args$x)
  ser <- args$series[[s]]
  xs <- c(); ys <- c()
  for (i in seq_along(x)) {
    reps <- num(ser$values[[i]])
    reps <- reps[is.finite(reps)]
    if (is.finite(x[i]) && length(reps)) { xs <- c(xs, rep(x[i], length(reps))); ys <- c(ys, reps) }
  }
  list(name = as.character(ser$name), x = xs, y = ys, cols = unlist(ser$cols), x_col = args$x_col)
}
# R code that reads one data set of an XY table: x and y, one pair per value
xy_code <- function(p, xlog, X = "x", Y = "y") {
  if (is.null(p$cols) || is.null(p$x_col)) return(paste0("\n# ", p$name, "\n", X, " <- ", vec_code(p$x), if (xlog) "  # log10 of the X values" else "", "\n", Y, " <- ", vec_code(p$y), "\n"))
  k <- length(p$cols); src <- paste0("d[[", q(p$x_col), "]]")
  if (k > 1) src <- paste0("rep(", src, ", times = ", k, ")")
  paste0("\n# ", p$name, "\n", X, " <- ", if (xlog) paste0("log10(", src, ")  # the analysis uses log10 of X") else src, "\n",
         Y, " <- ", if (k > 1) paste0("unlist(d[", chr_code(p$cols), "], use.names = FALSE)  # the replicates, one under another") else paste0("d[[", q(p$cols), "]]"), "\n",
         "ok <- is.finite(", X, ") & is.finite(", Y, "); ", X, " <- ", X, "[ok]; ", Y, " <- ", Y, "[ok]\n")
}

nl_models <- list(
  fpl = list(label = "Dose-response: log(agonist) vs. response, variable slope (four parameters)",
             params = c("Bottom", "Top", "LogEC50", "HillSlope"),
             f = function(x, p) p[1] + (p[2] - p[1]) / (1 + 10^((p[3] - x) * p[4])),
             formula = "Y = Bottom + (Top - Bottom) / (1 + 10^((LogEC50 - X) * HillSlope))"),
  tpl = list(label = "Dose-response: log(agonist) vs. response, standard slope (three parameters)",
             params = c("Bottom", "Top", "LogEC50"),
             f = function(x, p) p[1] + (p[2] - p[1]) / (1 + 10^(p[3] - x)),
             formula = "Y = Bottom + (Top - Bottom) / (1 + 10^(LogEC50 - X))"),
  exp_decay = list(label = "One-phase exponential decay",
             params = c("Y0", "Plateau", "K"),
             f = function(x, p) (p[1] - p[2]) * exp(-p[3] * x) + p[2],
             formula = "Y = (Y0 - Plateau) * exp(-K * X) + Plateau"),
  exp_growth = list(label = "Exponential growth",
             params = c("Y0", "K"),
             f = function(x, p) p[1] * exp(p[2] * x),
             formula = "Y = Y0 * exp(K * X)"),
  michaelis = list(label = "Michaelis-Menten",
             params = c("Vmax", "Km"),
             f = function(x, p) p[1] * x / (p[2] + x),
             formula = "Y = Vmax * X / (Km + X)")
)

nl_starts <- function(model, x, y) {
  o <- order(x); x <- x[o]; y <- y[o]
  mx <- tapply(y, x, mean); ux <- as.numeric(names(mx)); my <- as.numeric(mx)
  lo <- min(my); hi <- max(my); rng <- max(1e-9, diff(range(ux)))
  mid <- ux[which.min(abs(my - (lo + hi) / 2))]
  rising <- suppressWarnings(cor(ux, my)) >= 0
  switch(model,
    fpl = lapply(c(0.5, 1, 2), function(h) c(lo, hi, mid, if (rising) h else -h)),
    tpl = list(if (rising) c(lo, hi, mid) else c(hi, lo, mid)),
    exp_decay = lapply(c(1, 3, 10), function(m) c(my[1], my[length(my)], m / rng)),
    exp_growth = { y0 <- if (my[1] > 0) my[1] else max(1e-6, hi / 100); lapply(c(0.5, 1, 2), function(m) c(y0, m * log(max(hi / y0, 1.01)) / rng)) },
    michaelis = list(c(hi * 1.2, mid))
  )
}

fit_nl <- function(model, x, y) {
  M <- nl_models[[model]]
  if (length(unique(x)) < length(M$params)) stop("Too few distinct X values to fit ", length(M$params), " parameters")
  rss <- function(p) sum((y - M$f(x, p))^2)
  best <- NULL
  for (st in nl_starts(model, x, y)) {
    fit <- tryCatch({
      names(st) <- paste0("p", seq_along(st))
      form <- as.formula(paste0("y ~ M$f(x, c(", paste(names(st), collapse = ", "), "))"))
      nls(form, start = as.list(st), control = nls.control(maxiter = 500, warnOnly = FALSE, minFactor = 1e-10))
    }, error = function(e) NULL)
    if (is.null(fit)) {
      # fall back to a general optimiser, then polish with nls
      o <- tryCatch(optim(st, rss, method = "Nelder-Mead", control = list(maxit = 5000, reltol = 1e-12)), error = function(e) NULL)
      if (!is.null(o)) {
        st2 <- o$par; names(st2) <- paste0("p", seq_along(st2))
        form <- as.formula(paste0("y ~ M$f(x, c(", paste(names(st2), collapse = ", "), "))"))
        fit <- tryCatch(nls(form, start = as.list(st2), control = nls.control(maxiter = 500, minFactor = 1e-10)), error = function(e) NULL)
      }
    }
    if (!is.null(fit) && (is.null(best) || deviance(fit) < deviance(best))) best <- fit
  }
  if (is.null(best)) stop("The curve fit did not converge. Check the model and the X values (dose-response models expect log-transformed X).")
  best
}

xy_test <- function(args) {
  analysis <- args$analysis %||% "linear"
  xlog <- isTRUE(args$xLog)
  nser <- length(args$series)
  if (nser < 1) stop("No Y data sets")
  pts <- lapply(seq_len(nser), function(s) xy_points(args, s))
  if (xlog) pts <- lapply(pts, function(p) { bad <- p$x <= 0; if (any(bad)) stop("Log transform needs X values greater than 0 (", p$name, ")"); p$x <- log10(p$x); p })
  pts <- Filter(function(p) length(p$y) > 0, pts)
  if (!length(pts)) stop("The table has no XY pairs")
  allx <- unlist(lapply(pts, `[[`, "x"))
  xr <- range(allx)
  grid <- seq(xr[1], xr[2], length.out = 200)
  back <- function(v) if (xlog) 10^v else v
  out <- list(kind = "xy", analysis = analysis, xLog = xlog, series = list(), warnings = list())
  ex <- xy_extra(args, pts, xlog, back)
  if (!is.null(ex)) { ex$xLog <- xlog; ex$rcode <- sub("^\n", "", paste(vapply(pts, function(p) paste0(xy_code(p, xlog), ex$rcode), ""), collapse = "")); return(ex) }
  unknowns <- num(args$unknowns); unknowns <- unknowns[is.finite(unknowns)]

  if (analysis == "linear") {
    out$test_label <- "Simple linear regression"
    out$series <- lapply(pts, function(p) {
      if (length(unique(p$x)) < 2) return(list(name = p$name, error = "Needs at least two distinct X values"))
      fit <- lm(y ~ x, data = data.frame(x = p$x, y = p$y))
      s <- summary(fit); ci <- confint(fit)
      fs <- s$fstatistic
      list(name = p$name, n = length(p$y),
           params = list(
             list(name = "Slope", estimate = coef(fit)[[2]], se = s$coefficients[2, 2], ci_low = ci[2, 1], ci_high = ci[2, 2]),
             list(name = "Y-intercept", estimate = coef(fit)[[1]], se = s$coefficients[1, 2], ci_low = ci[1, 1], ci_high = ci[1, 2]),
             list(name = "X-intercept", estimate = -coef(fit)[[1]] / coef(fit)[[2]], se = NA_real_, ci_low = NA_real_, ci_high = NA_real_)),
           r2 = s$r.squared, syx = s$sigma, df = fit$df.residual,
           F = unname(fs[1]), p = if (is.null(fs)) NA_real_ else pf(fs[1], fs[2], fs[3], lower.tail = FALSE),
           curve = list(x = back(xr), y = unname(predict(fit, data.frame(x = xr)))),
           interpolated = if (length(unknowns)) list(y = as.list(unknowns), x = as.list(interpolate_unknowns("linear", unname(coef(fit)), unknowns, xlog))) else NULL)
    })
    if (length(pts) >= 2) {
      d <- do.call(rbind, lapply(pts, function(p) data.frame(x = p$x, y = p$y, s = p$name)))
      d$s <- factor(d$s, levels = vapply(pts, `[[`, "", "name"))
      a <- anova(lm(y ~ x + s, d), lm(y ~ x * s, d))
      b <- anova(lm(y ~ x, d), lm(y ~ x + s, d))
      out$comparison <- list(
        slopes = list(F = a$F[2], df1 = a$Df[2], df2 = a$Res.Df[2], p = a$`Pr(>F)`[2]),
        intercepts = list(F = b$F[2], df1 = b$Df[2], df2 = b$Res.Df[2], p = b$`Pr(>F)`[2]))
    }
    out$rcode <- paste0(paste(vapply(pts, function(p) paste0(xy_code(p, xlog), "summary(lm(y ~ x))\n"), ""), collapse = ""))
  } else if (analysis == "correlation") {
    out$test_label <- "Correlation"
    out$series <- lapply(pts, function(p) {
      if (length(p$y) < 3) return(list(name = p$name, error = "Needs at least three XY pairs"))
      pe <- cor.test(p$x, p$y, method = "pearson")
      sp <- suppressWarnings(cor.test(p$x, p$y, method = "spearman", exact = anyDuplicated(p$x) == 0 && anyDuplicated(p$y) == 0 && length(p$y) < 50))
      list(name = p$name, n = length(p$y),
           pearson = list(r = unname(pe$estimate), ci_low = if (!is.null(pe$conf.int)) pe$conf.int[1] else NA_real_, ci_high = if (!is.null(pe$conf.int)) pe$conf.int[2] else NA_real_, r2 = unname(pe$estimate)^2, p = pe$p.value),
           spearman = list(r = unname(sp$estimate), p = sp$p.value))
    })
    out$rcode <- paste0(paste(vapply(pts, function(p) paste0(xy_code(p, xlog), "cor.test(x, y)\ncor.test(x, y, method = \"spearman\")\n"), ""), collapse = ""))
  } else if (analysis == "nonlinear") {
    out <- c(out[c("kind", "analysis", "xLog", "warnings")], curve_fit(args, pts, xlog, grid, back, unknowns))
  } else stop("Unknown XY analysis: ", analysis)
  out
}

# ---------------------------------------------------------------- contingency

contingency_test <- function(args) {
  rn <- vapply(args$rows, as.character, ""); cn <- vapply(args$cols, as.character, "")
  M <- do.call(rbind, lapply(args$counts, num))
  if (is.null(M) || !length(M)) stop("The table is empty")
  M[!is.finite(M)] <- 0
  keep_r <- rowSums(M) > 0; keep_c <- colSums(M) > 0
  M <- M[keep_r, keep_c, drop = FALSE]; rn <- rn[keep_r]; cn <- cn[keep_c]
  if (nrow(M) < 2 || ncol(M) < 2) stop("Contingency tests need at least two rows and two columns with counts")
  if (any(M != round(M)) || any(M < 0)) stop("Counts must be whole numbers")
  dimnames(M) <- list(rn, cn)
  test <- args$test %||% (if (all(dim(M) == 2)) "fisher" else "chisq")
  is22 <- all(dim(M) == 2)
  cs <- suppressWarnings(chisq.test(M, correct = isTRUE(args$yates)))
  exp_ <- cs$expected
  warn <- character(0)
  out <- list(kind = "contingency", test = test, rows = rn, cols = cn, counts = lapply(seq_len(nrow(M)), function(i) M[i, ]),
              expected = lapply(seq_len(nrow(M)), function(i) unname(exp_[i, ])),
              row_pct = lapply(seq_len(nrow(M)), function(i) unname(100 * M[i, ] / sum(M[i, ]))))
  if (test == "fisher") {
    ft <- if (is22 || sum(M) <= 2000) tryCatch(fisher.test(M, workspace = 2e7), error = function(e) fisher.test(M, simulate.p.value = TRUE, B = 1e5)) else fisher.test(M, simulate.p.value = TRUE, B = 1e5)
    out$test_label <- "Fisher's exact test"
    out$summary <- list(stat_name = NULL, stat = NULL, p = ft$p.value)
  } else {
    out$test_label <- if (isTRUE(args$yates) && is22) "Chi-square test with Yates' correction" else "Chi-square test"
    out$summary <- list(stat_name = "Chi-square", stat = unname(cs$statistic), df1 = unname(cs$parameter), p = cs$p.value)
    if (any(exp_ < 5)) warn <- c(warn, "Some expected counts are below 5, so the chi-square approximation may be poor. Fisher's exact test is safer.")
  }
  if (is22) {
    a <- M[1, 1]; b <- M[1, 2]; c <- M[2, 1]; d <- M[2, 2]
    z <- qnorm(0.975)
    if (all(c(a, b, c, d) > 0)) {
      or <- (a * d) / (b * c); se <- sqrt(1 / a + 1 / b + 1 / c + 1 / d)
      rr <- (a / (a + b)) / (c / (c + d)); se2 <- sqrt(1 / a - 1 / (a + b) + 1 / c - 1 / (c + d))
      out$effects <- list(
        list(name = "Odds ratio", estimate = or, ci_low = exp(log(or) - z * se), ci_high = exp(log(or) + z * se)),
        list(name = "Relative risk", estimate = rr, ci_low = exp(log(rr) - z * se2), ci_high = exp(log(rr) + z * se2)),
        list(name = "Difference in proportions", estimate = a / (a + b) - c / (c + d), ci_low = NA_real_, ci_high = NA_real_))
    } else warn <- c(warn, "A zero count means the odds ratio and relative risk cannot be estimated.")
  }
  out$warnings <- as.list(warn)
  out$rcode <- paste0("M <- as.matrix(d[, -1])  # the counts\nrownames(M) <- d[[1]]\nM[is.na(M)] <- 0\nM <- M[rowSums(M) > 0, colSums(M) > 0]  # rows and columns with counts\n",
                      if (test == "fisher") "fisher.test(M)\n" else paste0("chisq.test(M, correct = ", toupper(isTRUE(args$yates)), ")\n"))
  out
}

# ---------------------------------------------------------------- survival

survival_test <- function(args) {
  if (!requireNamespace("survival", quietly = TRUE)) stop("The R package 'survival' is needed for survival analysis")
  gn <- vapply(args$groups, as.character, "")
  time <- num(args$time)
  rows <- list()
  for (i in seq_along(time)) {
    v <- num(args$values[[i]])
    for (g in seq_along(gn)) if (g <= length(v) && is.finite(v[g]) && is.finite(time[i]))
      rows[[length(rows) + 1]] <- data.frame(time = time[i], event = as.integer(v[g] != 0), group = gn[g])
  }
  if (!length(rows)) stop("Enter times in the X column and 1 (event) or 0 (censored) in a group column")
  d <- do.call(rbind, rows)
  d$group <- factor(d$group, levels = gn[gn %in% d$group])
  ng <- nlevels(d$group)
  fit <- survival::survfit(survival::Surv(time, event) ~ group, data = d)
  st <- if (ng > 1) summary(fit)$table else t(as.matrix(summary(fit)$table))
  strata <- if (ng > 1) rep(levels(d$group), fit$strata) else rep(levels(d$group), length(fit$time))
  curves <- lapply(levels(d$group), function(g) {
    i <- strata == g
    t0 <- fit$time[i]; s0 <- fit$surv[i]; ev <- fit$n.event[i]; cens <- fit$n.censor[i]
    list(name = g, time = c(0, t0), surv = c(1, s0), lower = c(1, fit$lower[i]), upper = c(1, fit$upper[i]),
         n_risk = c(sum(d$group == g), fit$n.risk[i]),
         censor_time = t0[cens > 0], censor_surv = s0[cens > 0])
  })
  med <- lapply(seq_len(nrow(st)), function(i) list(name = levels(d$group)[i], n = st[i, "n.start"] %||% st[i, "records"], events = st[i, "events"],
                                              median = st[i, "median"], ci_low = st[i, "0.95LCL"], ci_high = st[i, "0.95UCL"]))
  out <- list(kind = "survival", test_label = "Survival analysis (Kaplan-Meier)", curves = curves, medians = med)
  if (ng > 1) {
    lr <- survival::survdiff(survival::Surv(time, event) ~ group, data = d)
    gw <- survival::survdiff(survival::Surv(time, event) ~ group, data = d, rho = 1)
    out$logrank <- list(chisq = lr$chisq, df = ng - 1, p = pchisq(lr$chisq, ng - 1, lower.tail = FALSE), observed = unname(lr$obs), expected = unname(lr$exp))
    out$wilcoxon <- list(chisq = gw$chisq, df = ng - 1, p = pchisq(gw$chisq, ng - 1, lower.tail = FALSE))
    out$summary <- list(stat_name = "Log-rank chi-square", stat = lr$chisq, df1 = ng - 1, p = out$logrank$p)
    if (ng == 2) {
      cx <- survival::coxph(survival::Surv(time, event) ~ group, data = d)
      ci <- exp(confint(cx))
      out$hazard_ratio <- list(label = paste0(levels(d$group)[2], " vs. ", levels(d$group)[1]), estimate = exp(coef(cx))[[1]], ci_low = ci[1, 1], ci_high = ci[1, 2])
    }
  }
  out$rcode <- paste0("library(survival)\n# one row per subject: its time, whether the event happened (1) or not (0), and its group\n",
                      "dat <- do.call(rbind, lapply(names(d)[-1], function(g) data.frame(time = d[[1]], event = d[[g]], group = g)))\n",
                      "dat <- dat[is.finite(dat$time) & is.finite(dat$event), ]\ndat$event <- as.integer(dat$event != 0)\n",
                      "dat$group <- droplevels(factor(dat$group, levels = names(d)[-1]))\n",
                      "fit <- survfit(Surv(time, event) ~ group, data = dat)\nsummary(fit)$table\n",
                      if (ng > 1) "lr <- survdiff(Surv(time, event) ~ group, data = dat)    # log-rank\nlr\npchisq(lr$chisq, nlevels(dat$group) - 1, lower.tail = FALSE)  # its P value\ncoxph(Surv(time, event) ~ group, data = dat)             # hazard ratio\n" else "")
  out
}


# Comparisons after repeated measures without assuming sphericity (Maxwell & Delaney; the same as Prism, and as emmeans on a
# multivariate model): each pair uses only its own two columns (the paired t statistic, n - 1 df); Tukey and Dunnett then use
# their usual distributions with those df.
own_error_comparisons <- function(Y, labels, pairs, method, orig = seq_len(ncol(Y))) {
  if (!length(pairs)) return(list())
  n <- nrow(Y); k <- ncol(Y); m <- length(pairs); df <- n - 1
  rows <- lapply(pairs, function(pr) { d <- Y[, pr[1]] - Y[, pr[2]]; se <- sd(d) / sqrt(n); if (no_spread(d)) se <- 0
    list(i = pr[1], j = pr[2], diff = mean(d), se = se, sd = sd(d), t = mean(d) / se) })
  tt <- vapply(rows, `[[`, 0, "t"); p <- 2 * pt(-abs(tt), df); ok <- is.finite(tt)
  crit <- NA_real_; padj <- rep(NA_real_, m)
  if (method == "tukey") { padj <- ptukey(abs(tt) * sqrt(2), k, df, lower.tail = FALSE); crit <- qtukey(0.95, k, df) / sqrt(2) }
  else if (method == "newman_keuls") {
    rk <- match(seq_len(k), order(colMeans(Y))); padj <- vapply(rows, function(r) ptukey(abs(r$t) * sqrt(2), abs(rk[r$i] - rk[r$j]) + 1, df, lower.tail = FALSE), 0)
  } else if (method == "dunnett" && m > 1 && all(ok) && requireNamespace("mvtnorm", quietly = TRUE)) {
    R <- cor(sapply(pairs, function(pr) Y[, pr[1]] - Y[, pr[2]])); set.seed(1)
    padj <- vapply(tt, function(x) 1 - mvtnorm::pmvt(lower = rep(-abs(x), m), upper = rep(abs(x), m), df = df, corr = R, algorithm = mvtnorm::GenzBretz(abseps = 1e-5))[1], 0)
    crit <- mvtnorm::qmvt(0.95, tail = "both.tails", df = df, corr = R)$quantile
  } else {
    if (method == "dunnett") method <- "sidak"
    padj[ok] <- adjust_p(p[ok], method)
    crit <- switch(method, none = qt(0.975, df), bonferroni = qt(1 - 0.025 / m, df), sidak = qt(1 - (1 - 0.95^(1 / m)) / 2, df), NA_real_)
  }
  lapply(seq_along(rows), function(q) { r <- rows[[q]]
    list(a = labels[r$i], b = labels[r$j], ai = orig[r$i] - 1, bi = orig[r$j] - 1, diff = r$diff, ci_low = if (ok[q]) r$diff - crit * r$se else NA_real_, ci_high = if (ok[q]) r$diff + crit * r$se else NA_real_,
         t = if (ok[q]) r$t else NA_real_, df = df, p = if (ok[q]) p[q] else NA_real_, p_adj = padj[q], d = if (ok[q]) r$diff / r$sd else NA_real_) })
}

# post tests for repeated measures that do not assume sphericity: a paired t test for each pair, then a correction
paired_comparisons <- function(Y, labels, pairs, method, orig = seq_len(ncol(Y))) {
  if (!length(pairs)) return(list())
  rows <- lapply(pairs, function(pr) { tt <- t.test(Y[, pr[1]], Y[, pr[2]], paired = TRUE)
    list(i = pr[1], j = pr[2], diff = unname(tt$estimate), ci_low = tt$conf.int[1], ci_high = tt$conf.int[2], t = unname(tt$statistic), p = tt$p.value) })
  p <- vapply(rows, `[[`, 0, "p")
  padj <- switch(method, holm = p.adjust(p, "holm"), bonferroni = p.adjust(p, "bonferroni"), p)
  lapply(seq_along(rows), function(k) { r <- rows[[k]]
    list(a = labels[r$i], b = labels[r$j], ai = orig[r$i] - 1, bi = orig[r$j] - 1, diff = r$diff, ci_low = r$ci_low, ci_high = r$ci_high, t = r$t, p = r$p, p_adj = padj[k]) })
}
