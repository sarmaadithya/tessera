# Tessera analyses, part 3: the rest of the toolbox.
# One-sample tests, ROC, Bland-Altman, compact letter display, outliers (ROUT, Grubbs),
# multiple t tests, two-way repeated measures, nested designs, multiple-variable analyses
# (correlation matrix, multiple linear and logistic regression, PCA, clustering) and
# extra XY analyses (area under the curve, standard-curve interpolation, Deming, logistic, LOWESS).

has_pkg <- function(p) requireNamespace(p, quietly = TRUE)

# ---------------------------------------------------------------- compact letter display
# Insert-and-absorb algorithm (Piepho 2004): groups that share a letter are not significantly different.
cld_letters <- function(labels, means, comps, alpha = 0.05) {
  k <- length(labels)
  if (k < 2 || !length(comps)) return(NULL)
  sets <- list(seq_len(k))
  for (c in comps) {
    p <- c$p_adj %||% c$p
    if (is.null(p) || is.na(p) || p >= alpha) next
    i <- match(c$a, labels); j <- match(c$b, labels)
    if (is.na(i) || is.na(j)) next
    new <- list()
    for (s in sets) {
      if (i %in% s && j %in% s) { new[[length(new) + 1]] <- setdiff(s, i); new[[length(new) + 1]] <- setdiff(s, j) }
      else new[[length(new) + 1]] <- s
    }
    new <- new[vapply(new, length, 1L) > 0]
    keep <- vapply(seq_along(new), function(a) !any(vapply(seq_along(new), function(b) b != a && all(new[[a]] %in% new[[b]]) && (length(new[[b]]) > length(new[[a]]) || b < a), TRUE)), TRUE)
    sets <- new[keep]
  }
  ord <- order(-vapply(sets, function(s) max(means[s]), 0))
  sets <- sets[ord]
  lett <- rep("", k)
  for (q in seq_along(sets)) for (g in sets[[q]]) lett[g] <- paste0(lett[g], letters[((q - 1) %% 26) + 1])
  lapply(seq_len(k), function(g) list(name = labels[g], letters = lett[g]))
}

# ---------------------------------------------------------------- special column analyses

special_column <- function(args) {
  g <- parse_groups(args)
  test <- args$test
  sel <- if (!is.null(args$columns) && length(args$columns)) num(args$columns) + 1 else seq_along(g$names)
  labels <- g$names[sel]; vals <- lapply(g$values[sel], function(v) v[is.finite(v)])
  refs <- group_refs(args, sel, vals); setup <- ref_setup(args)
  if (test == "normality") return(normality_test(labels, vals, args, refs))
  if (test == "describe") {
    # column statistics, every row
    rows <- lapply(seq_along(labels), function(i) {
      v <- vals[[i]]; n <- length(v)
      if (!n) return(list(name = labels[i], n = 0))
      b <- describe1(v)
      q <- unname(quantile(v, c(0.10, 0.25, 0.75, 0.90), type = 6))
      m2 <- sum((v - b$mean)^2) / n; m3 <- sum((v - b$mean)^3) / n; m4 <- sum((v - b$mean)^4) / n
      skew <- if (n > 2 && m2 > 0) (sqrt(n * (n - 1)) / (n - 2)) * m3 / m2^1.5 else NA_real_
      kurt <- if (n > 3 && m2 > 0) ((n + 1) * (m4 / m2^2 - 3) + 6) * (n - 1) / ((n - 2) * (n - 3)) else NA_real_
      pos <- all(v > 0)
      gm <- if (pos) exp(mean(log(v))) else NA_real_
      gsd <- if (pos && n > 1) exp(sd(log(v))) else NA_real_
      gci <- if (pos && n > 1) exp(mean(log(v)) + c(-1, 1) * qt(0.975, n - 1) * sd(log(v)) / sqrt(n)) else c(NA_real_, NA_real_)
      c(list(name = labels[i]), b, list(
        p10 = q[1], p90 = q[4], range = b$max - b$min, iqr = q[3] - q[2],
        skewness = skew, kurtosis = kurt,
        geomean = gm, geosd = gsd, geo_ci_low = gci[1], geo_ci_high = gci[2],
        harmonic = if (pos) n / sum(1 / v) else NA_real_, quadratic = sqrt(mean(v^2)),
        mad = median(abs(v - b$median))))
    })
    return(list(kind = "column", special = "describe", test = test, test_label = "Descriptive statistics", rows = rows,
                rcode = paste0("for (v in list(\n", paste0("  ", q(labels), " = ", refs, collapse = ",\n"), "\n)) {\n  v <- v[is.finite(v)]\n",
                  "  print(c(n = length(v), mean = mean(v), sd = sd(v), median = median(v)))\n  print(quantile(v, c(0.1, 0.25, 0.75, 0.9), type = 6))\n}\n")))
  }
  if (test == "frequency") {
    allv <- unlist(vals)
    if (!length(allv)) stop("No values")
    w <- suppressWarnings(as.numeric(args$bin %||% NA))
    if (!is.finite(w) || w <= 0) { k <- min(20, max(5, round(sqrt(length(allv) / length(vals))))); raw <- diff(range(allv)) / k; if (raw <= 0) raw <- 1; p10 <- 10^floor(log10(raw)); w <- c(1, 2, 2.5, 5, 10)[which(c(1, 2, 2.5, 5, 10) * p10 >= raw)[1]] * p10 }
    st <- suppressWarnings(as.numeric(args$start %||% NA)); if (!is.finite(st)) st <- floor(min(allv) / w) * w
    nb <- floor((max(allv) - st) / w + 1e-9) + 1
    edges <- st + (0:nb) * w
    counts <- lapply(vals, function(v) tabulate(floor((v - st) / w + 1e-9) + 1, nbins = nb))
    return(list(kind = "column", special = "frequency", test = test, test_label = "Frequency distribution", bin = w, start = st,
                bins = lapply(seq_len(nb), function(k) list(from = edges[k], to = edges[k + 1], centre = (edges[k] + edges[k + 1]) / 2)),
                rows = lapply(seq_along(labels), function(i) list(name = labels[i], n = length(vals[[i]]), counts = counts[[i]],
                  percent = 100 * counts[[i]] / max(1, length(vals[[i]])), cumulative = 100 * cumsum(counts[[i]]) / max(1, length(vals[[i]])))),
                rcode = paste0("v <- ", refs[1], "\nh <- hist(v, breaks = seq(", st, ", ", edges[nb + 1], ", by = ", w, "), right = FALSE, plot = FALSE)\nh$counts\n")))
  }
  if (test == "ks2") {
    if (length(vals) < 2) stop("Choose two columns")
    a <- vals[[1]]; b <- vals[[2]]
    if (length(a) < 2 || length(b) < 2) stop("Each column needs at least two values")
    kt <- suppressWarnings(ks.test(a, b, exact = if (anyDuplicated(c(a, b))) FALSE else NULL))
    return(list(kind = "column", special = "ks2", test = test, test_label = "Kolmogorov-Smirnov test (compare cumulative distributions)",
                a = labels[1], b = labels[2], n_a = length(a), n_b = length(b), D = unname(kt$statistic), p = kt$p.value,
                exact = isTRUE(grepl("exact", kt$method, ignore.case = TRUE)),
                rcode = paste0("a <- ", refs[1], "\nb <- ", refs[2], "\nks.test(a, b)\n")))
  }
  if (test %in% c("one_sample", "one_sample_wilcoxon")) {
    mu <- as.numeric(args$mu %||% 0)
    res <- lapply(seq_along(labels), function(i) {
      v <- vals[[i]]
      if (length(v) < 2) return(list(name = labels[i], error = "Needs at least two values"))
      if (test == "one_sample") {
        if (no_spread(v)) return(list(name = labels[i], n = length(v), mean = mean(v), error = "All values are the same, so there is no t test"))
        tt <- t.test(v, mu = mu)
        list(name = labels[i], n = length(v), mean = mean(v), diff = mean(v) - mu, ci_low = tt$conf.int[1], ci_high = tt$conf.int[2],
             stat_name = "t", stat = unname(tt$statistic), df = unname(tt$parameter), p = tt$p.value, d = (mean(v) - mu) / sd(v))
      } else {
        wt <- suppressWarnings(wilcox.test(v, mu = mu, exact = anyDuplicated(v) == 0 && !any(v == mu) && length(v) < 50))
        if (!is.finite(wt$p.value)) return(list(name = labels[i], n = length(v), mean = median(v), error = "All values are equal to the hypothetical value"))
        list(name = labels[i], n = length(v), mean = median(v), diff = median(v) - mu, ci_low = NA_real_, ci_high = NA_real_,
             stat_name = "W", stat = unname(wt$statistic), df = NA_real_, p = wt$p.value)
      }
    })
    return(list(kind = "column", special = "one_sample", test = test, mu = mu,
                test_label = if (test == "one_sample") "One sample t test" else "Wilcoxon signed-rank test (one sample)",
                rows = res, rcode = paste0(setup, paste(vapply(seq_along(labels), function(i) paste0("# ", labels[i], "\n",
                  if (test == "one_sample") "t.test(" else "wilcox.test(", refs[i], ", mu = ", mu, ")\n"), ""), collapse = ""))))
  }
  if (length(vals) < 2) stop("Choose two columns")
  a <- vals[[1]]; b <- vals[[2]]
  if (test == "roc") {
    # column A = controls, column B = patients; higher values indicate disease
    n0 <- length(a); n1 <- length(b)
    if (n0 < 2 || n1 < 2) stop("ROC needs at least two controls and two patients")
    thr <- sort(unique(c(-Inf, a, b, Inf)))
    sens <- vapply(thr, function(t) mean(b >= t), 0); spec <- vapply(thr, function(t) mean(a < t), 0)
    U <- sum(outer(b, a, ">")) + 0.5 * sum(outer(b, a, "=="))
    auc <- U / (n0 * n1)
    q1 <- auc / (2 - auc); q2 <- 2 * auc^2 / (1 + auc)
    se <- sqrt((auc * (1 - auc) + (n1 - 1) * (q1 - auc^2) + (n0 - 1) * (q2 - auc^2)) / (n0 * n1))
    z <- (auc - 0.5) / se
    J <- sens + spec - 1; best <- which.max(J)
    return(list(kind = "column", special = "roc", test = "roc", test_label = "ROC curve",
                auc = auc, se = se, ci_low = max(0, auc - 1.96 * se), ci_high = min(1, auc + 1.96 * se), p = 2 * pnorm(-abs(z)),
                n_controls = n0, n_patients = n1, controls = labels[1], patients = labels[2],
                curve = list(fpr = 100 * (1 - spec), tpr = 100 * sens),
                best = list(threshold = thr[best], sensitivity = 100 * sens[best], specificity = 100 * spec[best]),
                rcode = paste0("controls <- na.omit(", refs[1], ")\npatients <- na.omit(", refs[2], ")\n# AUC = P(patient > control)\nwilcox.test(patients, controls)$statistic / (length(patients) * length(controls))\n# or: pROC::roc(c(rep(0, length(controls)), rep(1, length(patients))), c(controls, patients))\n")))
  }
  if (test == "bland_altman") {
    A <- g$values[[sel[1]]]; B <- g$values[[sel[2]]]
    L <- min(length(A), length(B)); A <- A[seq_len(L)]; B <- B[seq_len(L)]
    ok <- is.finite(A) & is.finite(B); A <- A[ok]; B <- B[ok]
    if (length(A) < 3) stop("Bland-Altman needs at least three pairs")
    d <- A - B; m <- (A + B) / 2
    bias <- mean(d); s <- sd(d)
    return(list(kind = "column", special = "bland_altman", test = "bland_altman", test_label = "Bland-Altman method comparison",
                a = labels[1], b = labels[2], n = length(d), bias = bias, sd = s, loa_low = bias - 1.96 * s, loa_high = bias + 1.96 * s,
                points = list(mean = m, diff = d),
                rcode = paste0("a <- ", refs[1], "\nb <- ", refs[2], "\ndiffs <- a - b\nbias <- mean(diffs, na.rm = TRUE); loa <- bias + c(-1.96, 1.96) * sd(diffs, na.rm = TRUE)\nc(bias = bias, lower = loa[1], upper = loa[2])\nplot((a + b) / 2, diffs); abline(h = c(bias, loa), lty = c(1, 2, 2))\n")))
  }
  stop("Unknown test: ", test)
}

# ---------------------------------------------------------------- outliers

rout_one <- function(v, Q = 0.01) {
  idx <- which(is.finite(v)); x <- v[idx]; n <- length(x)
  if (n < 3) return(integer(0))
  # robust centre: minimise the Lorentzian (Cauchy) loss, as in the ROUT method (Motulsky & Brown 2006)
  s0 <- mad(x); if (s0 == 0) s0 <- sd(x); if (!is.finite(s0) || s0 == 0) return(integer(0))
  ctr <- optimize(function(m) sum(log(1 + ((x - m) / s0)^2)), range(x))$minimum
  r <- abs(x - ctr)
  rsdr <- unname(quantile(r, 0.6827, type = 7)) * n / (n - 1)
  if (rsdr == 0) return(integer(0))
  o <- order(r, decreasing = TRUE)
  p <- 2 * pt(r[o] / rsdr, n - 1, lower.tail = FALSE)
  # Benjamini-Hochberg on the largest residuals, stepping down
  out <- integer(0)
  for (k in seq_along(o)) { thr <- Q * (n - k + 1) / n; if (p[k] < thr) out <- c(out, o[k]) else break }
  idx[sort(out)]
}

grubbs_one <- function(v, alpha = 0.05) {
  idx <- which(is.finite(v)); out <- integer(0)
  repeat {
    keep <- setdiff(idx, out); x <- v[keep]; n <- length(x)
    if (n < 3 || sd(x) == 0) break
    g <- abs(x - mean(x)) / sd(x); j <- which.max(g)
    tcrit <- qt(1 - alpha / (2 * n), n - 2)
    gcrit <- (n - 1) / sqrt(n) * sqrt(tcrit^2 / (n - 2 + tcrit^2))
    if (g[j] > gcrit) out <- c(out, keep[j]) else break
  }
  sort(out)
}

outliers <- function(args) {
  method <- args$method %||% "rout"
  lvl <- as.numeric(args$level %||% (if (method == "rout") 1 else 5)) / 100
  res <- lapply(args$groups, function(gr) {
    v <- num(gr$values)
    o <- if (method == "rout") rout_one(v, lvl) else grubbs_one(v, lvl)
    list(name = as.character(gr$name), n = sum(is.finite(v)), outliers = as.list(o - 1), values = as.list(v[o]))
  })
  list(kind = "outliers", method = method, level = lvl * 100,
       test_label = if (method == "rout") paste0("ROUT outlier test (Q = ", lvl * 100, "%)") else paste0("Grubbs' outlier test (alpha = ", lvl, ")"),
       groups = res)
}

# ---------------------------------------------------------------- grouped: multiple t tests, repeated measures

multiple_t_code <- function(args, cn, pairs, paired, np, welch, method) {
  reps <- max(1, vapply(args$values, function(r) max(c(0L, vapply(r, length, 1L))), 1L))
  cols <- function(s) chr_code(if (reps > 1) paste0(cn[s], "_", seq_len(reps)) else cn[s])
  call <- if (np) paste0("wilcox.test(a, b", if (paired) ", paired = TRUE" else "", ")") else paste0("t.test(a, b", if (paired) ", paired = TRUE" else if (!welch) ", var.equal = TRUE" else "", ")")
  adj <- switch(method, fdr = "p.adjust(p, method = \"BH\")", none = "p", holm = "p.adjust(p, method = \"holm\")", bonferroni = "p.adjust(p, method = \"bonferroni\")",
    sidak = "1 - (1 - p)^sum(!is.na(p))", holm_sidak = "{ o <- order(p); m <- sum(!is.na(p)); k <- seq_len(m); replace(p, o[k], cummax(1 - (1 - p[o[k]])^(m - k + 1))) }", "p")
  paste0("# one test per row", if (paired) ": the k-th value of each data set comes from the same subject" else "", "\n",
    "test_row <- function(a, b) tryCatch(", call, "$p.value, error = function(e) NA)\n",
    paste(vapply(pairs, function(pp) paste0("\n# ", cn[pp[1] + 1], " vs. ", cn[pp[2] + 1], "\nA <- as.matrix(d[, ", cols(pp[1] + 1), "]); B <- as.matrix(d[, ", cols(pp[2] + 1), "])\n",
      "p <- sapply(seq_len(nrow(d)), function(i) test_row(A[i, ], B[i, ]))\n",
      "p_adj <- ", adj, "  # corrected across the rows\n",
      "data.frame(row = d$row, p = p, p_adjusted = p_adj)\n"), ""), collapse = ""))
}

# t tests need some spread: with identical values (or identical differences) there is no t, so that test is left out
no_spread <- function(...) { v <- list(...); all(vapply(v, function(x) { s <- sd(x); !is.finite(s) || s < 10 * .Machine$double.eps * max(abs(x), 1e-300) }, TRUE)) }

multiple_t <- function(args) {
  rn <- vapply(args$rows, as.character, ""); cn <- vapply(args$cols, as.character, "")
  if (length(cn) < 2) stop("Multiple t tests compare two column groups (data sets)")
  method <- args$correction %||% "holm_sidak"
  welch <- !identical(args$welch, FALSE)
  paired <- isTRUE(args$paired)
  np <- isTRUE(args$nonparametric) # Wilcoxon matched-pairs (paired) or Mann-Whitney per row, instead of t tests
  # which data sets to compare: pairs of 0-based column indices (default: the first two)
  pairs <- if (length(args$pairs)) lapply(args$pairs, function(x) as.integer(unlist(x))) else list(c(0L, 1L))
  pairs <- Filter(function(x) length(x) == 2 && all(x >= 0 & x < length(cn)) && x[1] != x[2], pairs)
  if (!length(pairs)) stop("Choose two different data sets to compare")
  rows <- list(); comps <- list()
  for (pp in pairs) {
    A <- pp[1] + 1; B <- pp[2] + 1; pl <- paste0(cn[A], " vs. ", cn[B])
    one <- lapply(seq_along(rn), function(i) {
      a <- num(args$values[[i]][[A]]); b <- num(args$values[[i]][[B]])
      if (paired) { n <- min(length(a), length(b)); a <- a[seq_len(n)]; b <- b[seq_len(n)]; ok <- is.finite(a) & is.finite(b); a <- a[ok]; b <- b[ok] }
      else { a <- a[is.finite(a)]; b <- b[is.finite(b)] }
      if (length(a) < 2 || length(b) < 2) return(list(row = rn[i], pair = pl, error = "too few values"))
      if (np) {
        d <- if (paired) a - b else NULL
        ex <- if (paired) anyDuplicated(abs(d)) == 0 && !any(d == 0) && length(d) < 50 else anyDuplicated(c(a, b)) == 0 && length(a) + length(b) < 50
        wt <- suppressWarnings(wilcox.test(a, b, paired = paired, exact = ex))
        if (!is.finite(wt$p.value)) return(list(row = rn[i], pair = pl, error = if (paired) "no differences" else "no variation"))
        return(list(row = rn[i], pair = pl, a = cn[A], b = cn[B], mean_a = median(a), mean_b = median(b), diff = if (paired) median(d) else median(a) - median(b), ci_low = NA_real_, ci_high = NA_real_,
             t = unname(wt$statistic), df = NA_real_, p = wt$p.value, fold = NA_real_))
      }
      if (if (paired) no_spread(a - b) else no_spread(a, b)) return(list(row = rn[i], pair = pl, error = if (paired) "all differences are the same" else "no variation"))
      tt <- if (paired) t.test(a, b, paired = TRUE) else t.test(a, b, var.equal = !welch)
      list(row = rn[i], pair = pl, a = cn[A], b = cn[B], mean_a = mean(a), mean_b = mean(b), diff = mean(a) - mean(b), ci_low = tt$conf.int[1], ci_high = tt$conf.int[2],
           t = unname(tt$statistic), df = unname(tt$parameter), p = tt$p.value, fold = if (mean(a) != 0) mean(b) / mean(a) else NA_real_)
    })
    # each comparison is corrected across the rows (as if it were its own multiple-t analysis)
    ok <- vapply(one, function(r) is.null(r$error), TRUE)
    p <- vapply(one[ok], `[[`, 0, "p")
    padj <- switch(method, fdr = p.adjust(p, "BH"), none = p, adjust_p(p, method))
    k <- 0
    for (i in which(ok)) { k <- k + 1; one[[i]]$p_adj <- padj[k]; one[[i]]$discovery <- padj[k] < 0.05 }
    # the same tests as brackets on the graph: the two data sets within each row
    comps <- c(comps, lapply(which(ok), function(i) list(within = rn[i], a = cn[A], b = cn[B], ai = A - 1, bi = B - 1, wi = i - 1, diff = one[[i]]$diff,
      ci_low = one[[i]]$ci_low, ci_high = one[[i]]$ci_high, t = one[[i]]$t, p = one[[i]]$p, p_adj = one[[i]]$p_adj)))
    rows <- c(rows, one)
  }
  what <- if (length(pairs) == 1) paste0(cn[pairs[[1]][1] + 1], " vs. ", cn[pairs[[1]][2] + 1]) else paste0(length(pairs), " comparisons")
  list(kind = "grouped", special = "multiple_t", test = "multiple_t", family = "within_rows", comparisons = comps, paired = paired, npairs = length(pairs), nonparametric = np,
       test_label = if (np) paste0(if (paired) "Multiple Wilcoxon matched-pairs tests" else "Multiple Mann-Whitney tests", ", one per row (", what, ")")
                    else paste0("Multiple ", if (paired) "paired " else if (welch) "Welch " else "", "t tests, one per row (", what, ")"),
       correction = method, rows = rows,
       rcode = multiple_t_code(args, cn, pairs, paired, np, welch, method))
}

# one-sample t test in every cell of a grouped table (e.g. each group on each day against chance)
grouped_one_sample <- function(args) {
  rn <- vapply(args$rows, as.character, ""); cn <- vapply(args$cols, as.character, "")
  mu <- as.numeric(args$mu %||% 0)
  wil <- identical(args$test, "one_sample_wilcoxon")
  rows <- list(); code <- character()
  for (i in seq_along(rn)) for (j in seq_along(cn)) {
    v <- num(args$values[[i]][[j]]); v <- v[is.finite(v)]
    nm <- if (length(cn) == 1 && !nzchar(cn[1])) rn[i] else paste0(rn[i], ", ", cn[j])
    if (length(v) < 2) { rows[[length(rows) + 1]] <- list(name = nm, ri = i - 1, ci = j - 1, n = length(v), error = "too few values"); next }
    if (wil) {
      wt <- suppressWarnings(wilcox.test(v, mu = mu, exact = anyDuplicated(v) == 0 && !any(v == mu) && length(v) < 50))
      if (!is.finite(wt$p.value)) { rows[[length(rows) + 1]] <- list(name = nm, ri = i - 1, ci = j - 1, n = length(v), error = "all values equal the hypothetical value"); next }
      rows[[length(rows) + 1]] <- list(name = nm, ri = i - 1, ci = j - 1, n = length(v), mean = median(v), diff = median(v) - mu, ci_low = NA_real_, ci_high = NA_real_,
        stat_name = "W", stat = unname(wt$statistic), df = NA_real_, p = wt$p.value)
    } else {
      if (no_spread(v)) { rows[[length(rows) + 1]] <- list(name = nm, ri = i - 1, ci = j - 1, n = length(v), error = "all values are the same"); next }
      tt <- t.test(v, mu = mu)
      rows[[length(rows) + 1]] <- list(name = nm, ri = i - 1, ci = j - 1, n = length(v), mean = mean(v), diff = mean(v) - mu, ci_low = tt$conf.int[1], ci_high = tt$conf.int[2],
        stat_name = "t", stat = unname(tt$statistic), df = unname(tt$parameter), p = tt$p.value, d = (mean(v) - mu) / sd(v))
    }
    code <- c(code, paste0("# ", nm, "\n", if (wil) "wilcox.test(" else "t.test(", grouped_cell_code(args, rn[i], cn[j]), ", mu = ", mu, ")"))
  }
  list(kind = "column", special = "one_sample", test = if (wil) "one_sample_wilcoxon" else "one_sample", mu = mu, cells = TRUE,
       test_label = if (wil) "Wilcoxon signed-rank test, one sample (each group in each row)" else "One sample t test (each group in each row)", rows = rows,
       rcode = paste0(paste(code, collapse = "\n"), "\n"))
}

# Comparisons after a two-way repeated-measures ANOVA: between the data sets within each row (by = "rows"), or between the rows within
# each data set (by = "cols"). Sphericity is not assumed, so each uses only its own two cells: Welch's t test for different subjects,
# a paired t test when the same subjects are in both.
rm_pair_tests <- function(d, rn, cn, paired, by, method) {
  rows <- by == "rows"; outer <- if (rows) rn else cn; inner <- if (rows) cn else rn
  dout <- if (rows) d$row else d$col; din <- if (rows) d$col else d$row
  raw <- list()
  for (i in seq_along(outer)) for (pr in pairs_for(length(inner), "all", NULL)) {
    x <- d[dout == outer[i] & din == inner[pr[1]], ]; y <- d[dout == outer[i] & din == inner[pr[2]], ]
    if (paired) { id <- intersect(x$subject, y$subject); a <- x$value[match(id, x$subject)]; b <- y$value[match(id, y$subject)] } else { a <- x$value; b <- y$value }
    if (length(a) < 2 || length(b) < 2) next
    flat <- if (paired) no_spread(a - b) else no_spread(a, b)
    tt <- if (flat) NULL else t.test(a, b, paired = paired)
    raw[[length(raw) + 1]] <- list(i = i, pr = pr, diff = mean(a) - mean(b), se = if (flat) NA_real_ else tt$stderr, t = if (flat) NA_real_ else unname(tt$statistic),
                                   df = if (flat) NA_real_ else unname(tt$parameter), p = if (flat) NA_real_ else tt$p.value)
  }
  rm_adjust(raw, outer, inner, method)
}
# the correction and the confidence intervals: Tukey for each row (or data set) on its own, the others for every comparison made
rm_adjust <- function(raw, outer, inner, method) {
  if (!length(raw)) return(list())
  get <- function(n) vapply(raw, `[[`, 0, n)
  p <- get("p"); tt <- get("t"); df <- get("df"); ok <- is.finite(p); m <- max(1, sum(ok)); k <- length(inner)
  padj <- rep(NA_real_, length(raw))
  if (method == "tukey") { padj[ok] <- ptukey(abs(tt[ok]) * sqrt(2), k, df[ok], lower.tail = FALSE); crit <- qtukey(0.95, k, df) / sqrt(2) }
  else {
    padj[ok] <- if (method == "sidak") -expm1(m * log1p(-p[ok])) else adjust_p(p[ok], method)
    crit <- switch(method, none = qt(0.975, df), bonferroni = qt(1 - 0.025 / m, df), sidak = qt(1 - (1 - 0.95^(1 / m)) / 2, df), rep(NA_real_, length(raw)))
  }
  lapply(seq_along(raw), function(q) { z <- raw[[q]]
    list(within = outer[z$i], a = inner[z$pr[1]], b = inner[z$pr[2]], ai = z$pr[1] - 1, bi = z$pr[2] - 1, wi = z$i - 1, diff = z$diff,
         ci_low = z$diff - crit[q] * z$se, ci_high = z$diff + crit[q] * z$se, t = z$t, df = z$df, p = z$p, p_adj = padj[q]) })
}
rm_method <- function(args) { m <- args$posthoc %||% "sidak"; if (m %in% c("sidak", "tukey", "holm_sidak", "bonferroni", "none")) m else "sidak" }
rm_by <- function(args) if (identical(args$family, "within_cols")) "cols" else "rows"
rm_pair_label <- function(method, paired, by) paste0(posthoc_label[[method]], " (", if (paired) "paired t tests" else "Welch's t tests", " within each ", if (by == "rows") "row" else "group", ", sphericity not assumed)")
rm_adjust_code <- function(method, k, t = "tests$t", df = "tests$df", p = "tests$p", out = "tests$p_adjusted") paste0(out, " <- ", switch(method,
  tukey = paste0("ptukey(abs(", t, ") * sqrt(2), ", k, ", ", df, ", lower.tail = FALSE)  # Tukey, for each family of ", k, " means on its own"),
  none = paste0(p, "  # Fisher's LSD: no correction"),
  bonferroni = paste0("p.adjust(", p, ", \"bonferroni\")  # for all comparisons together"),
  holm_sidak = paste0("{ p <- ", p, "; o <- order(p); m <- sum(!is.na(p)); k <- seq_len(m); replace(p, o[k], cummax(1 - (1 - p[o[k]])^(m - k + 1))) }  # Holm-Sidak, for all comparisons together"),
  paste0("1 - (1 - ", p, ")^sum(!is.na(", p, "))  # Sidak, for all comparisons together")), "\n")
rm_pair_code <- function(paired, by, method, k) { o <- if (by == "rows") "row" else "col"; i <- if (by == "rows") "col" else "row"
  paste0("# comparisons between the ", if (by == "rows") "data sets within each row" else "rows within each data set", if (paired) ": paired t tests" else ": Welch's t tests", "\n",
  "tests <- do.call(rbind, lapply(split(dat, dat$", o, "), function(s) { cb <- combn(levels(droplevels(s$", i, ")), 2); data.frame(", o, " = s$", o, "[1], pair = apply(cb, 2, paste, collapse = \" - \"), t(apply(cb, 2, function(g) {\n",
  if (paired) paste0("  w <- merge(s[s$", i, " == g[1], ], s[s$", i, " == g[2], ], by = \"subject\"); r <- tryCatch(t.test(w$value.x, w$value.y, paired = TRUE), error = function(e) NULL)\n")
  else paste0("  r <- tryCatch(t.test(s$value[s$", i, " == g[1]], s$value[s$", i, " == g[2]]), error = function(e) NULL)\n"),
  "  if (is.null(r)) c(t = NA, df = NA, p = NA) else c(t = unname(r$statistic), df = unname(r$parameter), p = r$p.value) }))) }))\n",
  rm_adjust_code(method, k), "tests\n") }
# the mixed model's comparisons
model_pair_tests <- function(fit, rn, cn, by, method) {
  rows <- by == "rows"; outer <- if (rows) rn else cn; inner <- if (rows) cn else rn
  con <- update(emmeans::contrast(emmeans::emmeans(fit, if (rows) ~ col | row else ~ row | col), "pairwise"), by.vars = NULL)
  s <- as.data.frame(summary(con, infer = c(FALSE, TRUE), adjust = "none")); i <- 0; raw <- list()
  for (w in seq_along(outer)) for (pr in pairs_for(length(inner), "all", NULL)) { i <- i + 1
    raw[[i]] <- list(i = w, pr = pr, diff = s$estimate[i], se = s$SE[i], t = s$t.ratio[i], df = s$df[i], p = s$p.value[i]) }
  rm_adjust(raw, outer, inner, method)
}
model_pair_code <- function(by, method, k) paste0("# comparisons from the model\ntests <- as.data.frame(summary(update(emmeans::contrast(emmeans::emmeans(fit, ", if (by == "rows") "~ col | row" else "~ row | col",
  "), \"pairwise\"), by.vars = NULL), adjust = \"none\"))\n", rm_adjust_code(method, k, "tests$t.ratio", "tests$df", "tests$p.value"), "tests\n")

# both factors repeated: subject k (the k-th subcolumn) is measured in every row and every column
grouped_rm_both <- function(args) {
  rn <- vapply(args$rows, as.character, ""); cn <- vapply(args$cols, as.character, "")
  r <- length(rn); cc <- length(cn)
  nk <- max(vapply(args$values, function(rw) max(vapply(rw, function(x) length(num(x)), 1L)), 1L))
  A <- array(NA_real_, c(nk, r, cc))
  for (i in seq_len(r)) for (j in seq_len(cc)) { v <- num(args$values[[i]][[j]]); if (length(v)) A[seq_along(v), i, j] <- v }
  keep <- apply(A, 1, function(m) all(is.finite(m)))
  dropped <- which(!keep & apply(A, 1, function(m) any(is.finite(m))))
  A <- A[keep, , , drop = FALSE]; n <- dim(A)[1]
  if (n < 2) stop("Repeated measures on both factors needs at least two subjects with a value in every cell")
  rowf <- args$rowFactor %||% "Row factor"; colf <- args$colFactor %||% "Column factor"
  orth <- function(m) qr.Q(qr(cbind(1, contr.poly(m))))[, -1, drop = FALSE]
  Y <- matrix(A, n, r * cc) # column index: row varies fastest, then column
  test <- function(lbl, term, Cm) {
    Z <- Y %*% Cm; q <- ncol(Z)
    m <- colMeans(Z); E <- crossprod(sweep(Z, 2, m)); S <- E / (n - 1)
    ss <- n * sum(m^2); sse <- sum(diag(E)); df1 <- q; df2 <- (n - 1) * q
    eps <- if (q > 1 && !isTRUE(args$sphericity)) min(1, max(1 / q, sum(diag(S))^2 / (q * sum(S * S)))) else 1
    f <- (ss / df1) / (sse / df2)
    list(source = lbl, term = term, ss = ss, df = df1 * eps, df2 = df2 * eps, ms = ss / df1, F = f, p = pf(f, df1 * eps, df2 * eps, lower.tail = FALSE), pct = NA_real_, epsilon = eps)
  }
  Jr <- matrix(1 / sqrt(r), r, 1); Jc <- matrix(1 / sqrt(cc), cc, 1)
  tab <- list(test("Interaction", "row:col", kronecker(orth(cc), orth(r))),
              test(paste0(rowf, " (repeated)"), "row", kronecker(Jc, orth(r))),
              test(paste0(colf, " (repeated)"), "col", kronecker(orth(cc), Jr)))
  dl <- data.frame(row = rep(rep(rn, each = n), cc), col = rep(cn, each = n * r), subject = rep(seq_len(n), r * cc), value = as.vector(A))
  by <- rm_by(args); method <- rm_method(args); inner <- if (by == "rows") cc else r
  cmp <- if (inner > 1) rm_pair_tests(dl, rn, cn, TRUE, by, method) else list()
  list(kind = "grouped", special = "rm2", test = "anova2_rm", rowFactor = rowf, colFactor = colf,
       test_label = if (isTRUE(args$sphericity)) "Two-way ANOVA, repeated measures on both factors" else "Two-way ANOVA, repeated measures on both factors (Geisser-Greenhouse corrected)",
       anova_table = tab, comparisons = cmp, family = paste0("within_", by), posthoc = if (length(cmp)) method, posthoc_label = if (length(cmp)) rm_pair_label(method, TRUE, by),
       warnings = if (length(dropped)) list(paste0(length(dropped), " subject(s) with a missing value were left out")) else list(),
       rcode = paste0(rm_dat_code(TRUE), "summary(aov(value ~ row * col + Error(subject / (row * col)), data = dat))\n# Tessera also corrects the degrees of freedom (Geisser-Greenhouse epsilon):\n", "# each subject's r x c values, orthonormal contrasts per effect; F = (n * sum(colMeans(Z)^2) / q) / (tr(E) / ((n - 1) q)), df x Geisser-Greenhouse epsilon\n", if (inner > 1) rm_pair_code(TRUE, by, method, inner) else ""))
}

grouped_rm <- function(args) {
  if (isTRUE(args$rm_both)) return(grouped_rm_both(args))
  rn <- vapply(args$rows, as.character, ""); cn <- vapply(args$cols, as.character, "")
  long <- list()
  for (i in seq_along(rn)) for (j in seq_along(cn)) {
    v <- num(args$values[[i]][[j]])
    for (k in seq_along(v)) if (is.finite(v[k])) long[[length(long) + 1]] <- data.frame(row = rn[i], col = cn[j], subject = paste0(cn[j], ":", k), value = v[k])
  }
  d <- do.call(rbind, long)
  d$row <- factor(d$row, levels = rn); d$col <- factor(d$col, levels = cn); d$subject <- factor(d$subject)
  complete <- all(table(d$subject) == nlevels(d$row))
  dropped <- character(0)
  if (!complete && !identical(args$rm_method, "reml")) {
    # the classic repeated-measures ANOVA uses only subjects with a value in every row
    full <- names(which(table(d$subject) == nlevels(d$row)))
    if (length(full) >= 2 && length(unique(d$col[d$subject %in% full])) == nlevels(d$col)) {
      dropped <- setdiff(levels(d$subject), full)
      d <- droplevels(d[d$subject %in% full, ]); d$col <- factor(d$col, levels = cn)
      complete <- TRUE
    }
  }
  rowf <- args$rowFactor %||% "Row factor"; colf <- args$colFactor %||% "Column factor"
  out <- list(kind = "grouped", special = "rm2", test = "anova2_rm", rowFactor = rowf, colFactor = colf)
  by <- rm_by(args); method <- rm_method(args); inner <- if (by == "rows") nlevels(d$col) else nlevels(d$row)
  if (complete && nlevels(d$row) > 1) {
    # complete subjects: classic repeated-measures ANOVA, type III (unweighted means) and Geisser-Greenhouse corrected,
    # computed with the general linear model method (orthonormal contrasts of the repeated measures)
    w <- reshape(d[, c("subject", "col", "row", "value")], idvar = c("subject", "col"), timevar = "row", direction = "wide")
    Y <- as.matrix(w[, paste0("value.", rn), drop = FALSE]); g <- droplevels(factor(w$col, levels = cn))
    k <- ncol(Y); n <- nrow(Y); G <- nlevels(g)
    C <- qr.Q(qr(cbind(1, contr.poly(k))))[, -1, drop = FALSE]
    Z <- Y %*% C
    X <- if (G > 1) model.matrix(~ g, contrasts.arg = list(g = "contr.sum")) else matrix(1, n, 1)
    XtXi <- solve(crossprod(X)); B <- XtXi %*% crossprod(X, Z)
    E <- crossprod(Z - X %*% B); dfe <- n - G
    ss_err <- sum(diag(E)); df_err <- dfe * (k - 1)
    hyp <- function(idx) { L <- matrix(0, length(idx), ncol(X)); L[cbind(seq_along(idx), idx)] <- 1; LB <- L %*% B; sum(diag(t(LB) %*% solve(L %*% XtXi %*% t(L)) %*% LB)) }
    S <- E / dfe
    eps <- if (k > 2 && !isTRUE(args$sphericity)) min(1, max(1 / (k - 1), sum(diag(S))^2 / ((k - 1) * sum(S * S)))) else 1
    row_t <- function(lbl, term, ss, df1) { f <- (ss / df1) / (ss_err / df_err)
      list(source = lbl, term = term, ss = ss, df = df1 * eps, df2 = df_err * eps, ms = ss / df1, F = f, p = pf(f, df1 * eps, df_err * eps, lower.tail = FALSE), pct = NA_real_) }
    tab <- list()
    if (G > 1) tab[[length(tab) + 1]] <- row_t("Interaction", "row:col", hyp(2:G), (G - 1) * (k - 1))
    tab[[length(tab) + 1]] <- row_t(paste0(rowf, " (repeated)"), "row", hyp(1), k - 1)
    if (G > 1) {
      sm <- rowSums(Y) / sqrt(k); ab <- anova(lm(sm ~ g, contrasts = list(g = "contr.sum")))
      tab[[length(tab) + 1]] <- list(source = colf, term = "col", ss = ab[1, "Sum Sq"], df = ab[1, "Df"], df2 = ab[2, "Df"], ms = ab[1, "Mean Sq"], F = ab[1, "F value"], p = ab[1, "Pr(>F)"], pct = NA_real_)
    }
    out$test_label <- if (k > 2 && !isTRUE(args$sphericity)) "Two-way repeated-measures ANOVA (Geisser-Greenhouse corrected)" else "Two-way repeated-measures ANOVA"
    out$epsilon <- eps
    out$anova_table <- tab
    if (isTRUE(args$sphericity) && has_pkg("lmerTest") && has_pkg("emmeans")) {
      pooled <- TRUE
      if (inner > 1) { out$comparisons <- model_pair_tests(lmerTest::lmer(if (G > 1) value ~ row * col + (1 | subject) else value ~ row + (1 | subject), data = d), rn, cn, by, method); out$posthoc_label <- posthoc_label[[method]] }
    } else { pooled <- FALSE
      # the rows are the same subjects, the data sets are different ones
      if (inner > 1) { out$comparisons <- rm_pair_tests(d, rn, cn, by == "cols", by, method); out$posthoc_label <- rm_pair_label(method, by == "cols", by) } }
    if (length(out$comparisons)) { out$family <- paste0("within_", by); out$posthoc <- method }
    out$rcode <- paste0(rm_dat_code(FALSE), "summary(aov(value ~ row * col + Error(subject / row), data = dat))\n# Geisser-Greenhouse epsilon from the pooled within-column covariance of the repeated measures; df multiplied by epsilon (", signif(eps, 4), ")\n", if (inner > 1) { if (pooled) paste0("fit <- lmerTest::lmer(value ~ row * col + (1 | subject), data = dat)\n", model_pair_code(by, method, inner)) else rm_pair_code(by == "cols", by, method, inner) } else "")
  } else if (has_pkg("lmerTest")) {
    fit <- lmerTest::lmer(value ~ row * col + (1 | subject), data = d)
    a <- anova(fit)
    tab <- lapply(rownames(a), function(t) list(source = c(row = paste0(rowf, " (repeated)"), col = colf, `row:col` = "Interaction")[[t]], term = t,
                                                ss = a[t, "Sum Sq"], df = a[t, "NumDF"], df2 = a[t, "DenDF"], ms = a[t, "Mean Sq"], F = a[t, "F value"], p = a[t, "Pr(>F)"], pct = NA_real_))
    out$test_label <- "Two-way repeated-measures ANOVA (mixed-effects model, Satterthwaite df)"
    # mixed-effects analysis: Geisser-Greenhouse epsilon (from the subjects with every value) on the repeated terms
    full <- names(which(table(d$subject) == nlevels(d$row)))
    dc <- droplevels(d[d$subject %in% full, ])
    k <- nlevels(d$row); G <- nlevels(droplevels(dc$col)); nc <- length(full)
    if (!isTRUE(args$sphericity) && k > 2 && nc > G && G == nlevels(d$col)) {
      w <- reshape(dc[, c("subject", "col", "row", "value")], idvar = c("subject", "col"), timevar = "row", direction = "wide")
      Y <- as.matrix(w[, paste0("value.", rn), drop = FALSE]); Yc <- Y - apply(Y, 2, function(v) ave(v, w$col))
      S <- crossprod(Yc) / (nc - G); C <- qr.Q(qr(cbind(1, contr.poly(k))))[, -1, drop = FALSE]; V <- t(C) %*% S %*% C
      eps <- min(1, max(1 / (k - 1), sum(diag(V))^2 / ((k - 1) * sum(V * V))))
      tab <- lapply(tab, function(x) { if (x$term %in% c("row", "row:col")) { x$df <- x$df * eps; x$df2 <- (k - 1) * (nc - G) * eps; x$p <- pf(x$F, x$df, x$df2, lower.tail = FALSE) }; x })
      out$epsilon <- eps
      out$test_label <- "Two-way repeated-measures ANOVA (mixed-effects model, Geisser-Greenhouse corrected)"
    }
    out$anova_table <- tab
    if (has_pkg("emmeans")) {
      out$comparisons <- model_pair_tests(fit, rn, cn, by, method)
      out$family <- paste0("within_", by); out$posthoc <- method
      out$posthoc_label <- paste0(posthoc_label[[method]], " (mixed model)")
    }
    out$rcode <- paste0("library(lmerTest)\n", rm_dat_code(FALSE, FALSE), "fit <- lmer(value ~ row * col + (1 | subject), data = dat)\nanova(fit)\n", if (inner > 1) model_pair_code(by, method, inner) else "")
  } else {
    if (!complete) stop("Missing values: repeated-measures ANOVA needs complete subjects (install the lmerTest package to fit a mixed model instead)")
    s <- summary(aov(value ~ row * col + Error(subject / row), data = d))
    get <- function(stratum, term) { t <- s[[stratum]][[1]]; rn2 <- trimws(rownames(t)); i <- match(term, rn2); if (is.na(i)) NULL else t[i, ] }
    mk <- function(lbl, term, stratum) { r <- get(stratum, term); if (is.null(r)) return(NULL); list(source = lbl, term = term, ss = r[["Sum Sq"]], df = r[["Df"]], ms = r[["Mean Sq"]], F = r[["F value"]], p = r[["Pr(>F)"]], pct = NA_real_) }
    out$test_label <- "Two-way repeated-measures ANOVA (sphericity assumed)"
    out$anova_table <- Filter(Negate(is.null), list(mk(paste0(rowf, " (repeated)"), "row", "Error: subject:row"), mk(colf, "col", "Error: subject"), mk("Interaction", "row:col", "Error: subject:row")))
    out$rcode <- paste0(rm_dat_code(FALSE), "summary(aov(value ~ row * col + Error(subject / row), data = dat))\n")
  }
  out$comparisons <- out$comparisons %||% list()
  out$warnings <- if (length(dropped)) list(paste0(length(dropped), " subject(s) with a missing value were left out (", paste(dropped, collapse = ", "), "); choose the mixed-effects model to use every value")) else list()
  out
}

# ---------------------------------------------------------------- nested

nested_test <- function(args) {
  groups <- args$groups # list of {name, units: [{name, values}]}
  long <- list()
  for (gi in seq_along(groups)) for (ui in seq_along(groups[[gi]]$units)) {
    u <- groups[[gi]]$units[[ui]]; v <- num(u$values); v <- v[is.finite(v)]
    if (length(v)) long[[length(long) + 1]] <- data.frame(group = as.character(groups[[gi]]$name), unit = paste0(groups[[gi]]$name, ":", u$name), value = v)
  }
  if (!length(long)) stop("The table has no values")
  d <- do.call(rbind, long)
  gn <- unique(d$group); d$group <- factor(d$group, levels = gn); d$unit <- factor(d$unit)
  if (nlevels(d$group) < 2) stop("Nested analyses compare at least two groups")
  um <- aggregate(value ~ unit + group, d, mean)
  out <- list(kind = "nested", test_label = if (nlevels(d$group) == 2) "Nested t test" else "Nested one-way ANOVA", groups = gn,
              unit_means = lapply(seq_len(nrow(um)), function(i) list(unit = as.character(um$unit[i]), group = as.character(um$group[i]), mean = um$value[i])))
  if (has_pkg("lmerTest")) {
    fit <- lmerTest::lmer(value ~ group + (1 | unit), data = d)
    a <- anova(fit)
    vc <- as.data.frame(lme4::VarCorr(fit))
    vu <- vc$vcov[vc$grp == "unit"]; ve <- vc$vcov[vc$grp == "Residual"]
    out$summary <- list(stat_name = "F", stat = a[1, "F value"], df1 = a[1, "NumDF"], df2 = a[1, "DenDF"], p = a[1, "Pr(>F)"])
    out$icc <- vu / (vu + ve)
    out$method <- "Mixed-effects model: value ~ group + (1 | subcolumn), Satterthwaite df"
    if (has_pkg("emmeans")) {
      em <- as.data.frame(summary(emmeans::emmeans(fit, pairwise ~ group, adjust = if (nlevels(d$group) > 2) "tukey" else "none")$contrasts, infer = TRUE))
      out$comparisons <- lapply(seq_len(nrow(em)), function(i) { pr <- strsplit(as.character(em$contrast[i]), " - ")[[1]]
        list(a = pr[1], b = pr[2], ai = match(pr[1], gn) - 1, bi = match(pr[2], gn) - 1, diff = em$estimate[i], ci_low = em$lower.CL[i], ci_high = em$upper.CL[i], p = em$p.value[i], p_adj = em$p.value[i]) })
    }
    out$rcode <- "library(lmerTest)\ndat <- long\ndat$unit <- interaction(dat$group, dat$row, drop = TRUE)  # each animal (subcolumn) of each group\nfit <- lmer(value ~ group + (1 | unit), data = dat)\nanova(fit)\nemmeans::emmeans(fit, pairwise ~ group)\n"
  } else {
    s <- summary(aov(value ~ group + Error(unit), data = d))[["Error: unit"]][[1]]
    out$summary <- list(stat_name = "F", stat = s[1, "F value"], df1 = s[1, "Df"], df2 = s[2, "Df"], p = s[1, "Pr(>F)"])
    out$method <- "ANOVA with subcolumns as error stratum (equivalent to the mixed model for balanced data)"
    out$rcode <- "dat <- long\ndat$unit <- interaction(dat$group, dat$row, drop = TRUE)  # each animal (subcolumn) of each group\nsummary(aov(value ~ group + Error(unit), data = dat))\n"
  }
  out$comparisons <- out$comparisons %||% list()
  if (length(out$comparisons) > 1) out$cld <- cld_letters(gn, tapply(d$value, d$group, mean), out$comparisons)
  out
}

# ---------------------------------------------------------------- multiple variables

multivar_frame <- function(args) {
  vars <- vapply(args$vars, as.character, "")
  cols <- lapply(args$values, num)
  L <- max(vapply(cols, length, 1L), 0L)
  m <- sapply(cols, function(v) c(v, rep(NA_real_, L - length(v))))
  if (is.null(dim(m))) m <- matrix(m, ncol = length(vars))
  colnames(m) <- make.unique(vars)
  as.data.frame(m)
}

multivar_test <- function(args) {
  if (identical(args$analysis, "mixed")) return(mixed_model(args))
  d <- multivar_frame(args)
  vars <- colnames(d)
  a <- args$analysis %||% "correlation_matrix"
  pick <- function(ix) if (is.null(ix) || !length(ix)) seq_along(vars) else num(ix) + 1
  if (a == "correlation_matrix") {
    use <- pick(args$x)
    method <- args$method %||% "pearson"
    k <- length(use)
    R <- matrix(NA_real_, k, k); P <- matrix(NA_real_, k, k)
    for (i in seq_len(k)) for (j in seq_len(k)) {
      ok <- is.finite(d[[use[i]]]) & is.finite(d[[use[j]]])
      if (sum(ok) >= 3) { ct <- suppressWarnings(cor.test(d[[use[i]]][ok], d[[use[j]]][ok], method = method, exact = FALSE)); R[i, j] <- ct$estimate; P[i, j] <- if (i == j) NA else ct$p.value }
    }
    return(list(kind = "multivar", analysis = a, method = method, test_label = paste0("Correlation matrix (", if (method == "pearson") "Pearson" else "Spearman", ")"),
                vars = vars[use], r = lapply(seq_len(k), function(i) R[i, ]), p = lapply(seq_len(k), function(i) P[i, ]),
                rcode = paste0("cor(d[, ", chr_code(vars[use]), "], use = \"pairwise\", method = \"", method, "\")\n")))
  }
  if (a %in% c("multiple_regression", "logistic")) {
    y <- num(args$y) + 1; xs <- pick(args$x); xs <- setdiff(xs, y)
    if (!length(y) || !length(xs)) stop("Choose a dependent (Y) variable and at least one independent (X) variable")
    dd <- d[, c(y, xs), drop = FALSE]; names(dd) <- make.names(names(dd))
    dd <- dd[stats::complete.cases(dd), , drop = FALSE]
    form <- as.formula(paste(names(dd)[1], "~", paste(names(dd)[-1], collapse = " + ")))
    if (a == "multiple_regression") {
      fit <- lm(form, dd); s <- summary(fit); ci <- confint(fit); fs <- s$fstatistic
      return(list(kind = "multivar", analysis = a, test_label = "Multiple linear regression", y = vars[y], n = nrow(dd),
                  coefficients = lapply(seq_len(nrow(s$coefficients)), function(i) list(name = c("Intercept", vars[xs])[i], estimate = s$coefficients[i, 1], se = s$coefficients[i, 2],
                                                                                         ci_low = ci[i, 1], ci_high = ci[i, 2], t = s$coefficients[i, 3], p = s$coefficients[i, 4])),
                  r2 = s$r.squared, adj_r2 = s$adj.r.squared, syx = s$sigma, F = unname(fs[1]), df1 = unname(fs[2]), df2 = unname(fs[3]), p = pf(fs[1], fs[2], fs[3], lower.tail = FALSE),
                  fitted = unname(fitted(fit)), actual = dd[[1]], rcode = paste0("dat <- setNames(d, make.names(names(d)))\nsummary(lm(", deparse1(form), ", data = dat))\n")))
    }
    if (!all(dd[[1]] %in% c(0, 1))) stop("Logistic regression needs Y coded as 0 and 1")
    fit <- glm(form, dd, family = binomial); s <- summary(fit)
    z <- qnorm(0.975)
    pr <- fitted(fit); yy <- dd[[1]]
    auc <- if (length(unique(yy)) == 2) { pos <- pr[yy == 1]; neg <- pr[yy == 0]; (sum(outer(pos, neg, ">")) + 0.5 * sum(outer(pos, neg, "=="))) / (length(pos) * length(neg)) } else NA_real_
    return(list(kind = "multivar", analysis = a, test_label = "Multiple logistic regression", y = vars[y], n = nrow(dd),
                coefficients = lapply(seq_len(nrow(s$coefficients)), function(i) { b <- s$coefficients[i, 1]; se <- s$coefficients[i, 2]
                  list(name = c("Intercept", vars[xs])[i], estimate = b, se = se, odds_ratio = exp(b), ci_low = exp(b - z * se), ci_high = exp(b + z * se), z = s$coefficients[i, 3], p = s$coefficients[i, 4]) }),
                tjur_r2 = mean(pr[yy == 1]) - mean(pr[yy == 0]), auc = auc, aic = AIC(fit),
                lr = list(chisq = fit$null.deviance - fit$deviance, df = fit$df.null - fit$df.residual, p = pchisq(fit$null.deviance - fit$deviance, fit$df.null - fit$df.residual, lower.tail = FALSE)),
                rcode = paste0("dat <- setNames(d, make.names(names(d)))\nfit <- glm(", deparse1(form), ", data = dat, family = binomial)\nsummary(fit)\nexp(cbind(OR = coef(fit), confint.default(fit)))\n")))
  }
  if (a == "pca") {
    use <- pick(args$x)
    dd <- d[, use, drop = FALSE]; dd <- dd[stats::complete.cases(dd), , drop = FALSE]
    if (ncol(dd) < 2 || nrow(dd) < 3) stop("PCA needs at least two variables and three complete rows")
    pc <- prcomp(dd, center = TRUE, scale. = TRUE)
    ev <- pc$sdev^2
    return(list(kind = "multivar", analysis = a, test_label = "Principal component analysis (standardized variables)", vars = vars[use], n = nrow(dd),
                eigenvalues = ev, pct = 100 * ev / sum(ev), cum_pct = cumsum(100 * ev / sum(ev)),
                loadings = lapply(seq_len(nrow(pc$rotation)), function(i) unname(pc$rotation[i, ])),
                scores = list(pc1 = unname(pc$x[, 1]), pc2 = unname(pc$x[, 2])), kaiser = sum(ev > 1),
                rcode = paste0("pc <- prcomp(na.omit(d[, ", chr_code(vars[use]), "]), center = TRUE, scale. = TRUE)\nsummary(pc)\npc$rotation\n")))
  }
  if (a %in% c("kmeans", "hclust")) {
    use <- pick(args$x)
    dd <- d[, use, drop = FALSE]; keep <- stats::complete.cases(dd); X <- scale(dd[keep, , drop = FALSE])
    k <- as.integer(args$k %||% 3)
    if (nrow(X) <= k) stop("Need more complete rows than clusters")
    cl <- if (a == "kmeans") { set.seed(1); kmeans(X, k, nstart = 25)$cluster } else cutree(hclust(dist(X), method = "ward.D2"), k)
    ord <- if (a == "hclust") hclust(dist(X), method = "ward.D2")$order else order(cl)
    return(list(kind = "multivar", analysis = a, test_label = if (a == "kmeans") paste0("K-means clustering (k = ", k, ", standardized)") else paste0("Hierarchical clustering (Ward, k = ", k, ")"),
                vars = vars[use], rows = which(keep) - 1, cluster = unname(cl), order = ord - 1,
                centers = lapply(seq_len(k), function(c) unname(colMeans(as.matrix(dd[keep, , drop = FALSE])[cl == c, , drop = FALSE]))),
                sizes = as.vector(table(factor(cl, levels = seq_len(k)))),
                rcode = paste0("X <- scale(na.omit(d[, ", chr_code(vars[use]), "]))  # complete rows, standardized\n", if (a == "kmeans") paste0("set.seed(1); kmeans(X, centers = ", k, ", nstart = 25)\n") else paste0("cutree(hclust(dist(X), method = \"ward.D2\"), k = ", k, ")\n"))))
  }
  stop("Unknown analysis: ", a)
}

# ---------------------------------------------------------------- extra XY analyses

xy_extra <- function(args, pts, xlog, back) {
  a <- args$analysis
  if (a == "auc") {
    base <- as.numeric(args$baseline %||% 0)
    return(list(kind = "xy", analysis = a, test_label = "Area under the curve (trapezoid rule, mean Y)", baseline = base, series = lapply(pts, function(p) {
      m <- tapply(p$y, p$x, mean); x <- as.numeric(names(m)); y <- as.numeric(m) - base
      if (length(x) < 2) return(list(name = p$name, error = "Needs at least two X values"))
      seg <- diff(x) * (head(y, -1) + tail(y, -1)) / 2
      pos <- sum(pmax(seg, 0)); neg <- sum(pmin(seg, 0))
      pk <- which.max(y)
      list(name = p$name, total = sum(seg), positive = pos, negative = neg, peak_x = back(x[pk]), peak_y = y[pk] + base, n = length(x))
    }), rcode = paste0("m <- tapply(y, x, mean) - ", base, "; xs <- as.numeric(names(m))  # mean Y at each X, minus the baseline\nsum(diff(xs) * (head(m, -1) + tail(m, -1)) / 2)\n")))
  }
  if (a == "deming") {
    lambda <- as.numeric(args$ratio %||% 1)
    return(list(kind = "xy", analysis = a, test_label = "Deming (Model II) linear regression", series = lapply(pts, function(p) {
      x <- p$x; y <- p$y; n <- length(x); if (n < 3) return(list(name = p$name, error = "Needs at least three points"))
      sxx <- var(x); syy <- var(y); sxy <- cov(x, y)
      b <- (syy - lambda * sxx + sqrt((syy - lambda * sxx)^2 + 4 * lambda * sxy^2)) / (2 * sxy)
      a0 <- mean(y) - b * mean(x)
      # jackknife standard errors
      jk <- t(vapply(seq_len(n), function(i) { xi <- x[-i]; yi <- y[-i]; sx <- var(xi); sy <- var(yi); sc <- cov(xi, yi)
        bi <- (sy - lambda * sx + sqrt((sy - lambda * sx)^2 + 4 * lambda * sc^2)) / (2 * sc); c(bi, mean(yi) - bi * mean(xi)) }, c(0, 0)))
      se <- sqrt((n - 1) / n * colSums((jk - matrix(colMeans(jk), n, 2, byrow = TRUE))^2)); tq <- qt(0.975, n - 2)
      xr <- range(x)
      list(name = p$name, n = n, params = list(list(name = "Slope", estimate = b, se = se[1], ci_low = b - tq * se[1], ci_high = b + tq * se[1]),
                                              list(name = "Y-intercept", estimate = a0, se = se[2], ci_low = a0 - tq * se[2], ci_high = a0 + tq * se[2])),
           curve = list(x = back(xr), y = a0 + b * xr), df = n - 2)
    }), rcode = paste0("# Deming regression, error ratio lambda\nl <- ", lambda, "\nb <- (var(y) - l*var(x) + sqrt((var(y) - l*var(x))^2 + 4*l*cov(x, y)^2)) / (2*cov(x, y))\nc(slope = b, intercept = mean(y) - b * mean(x))\n")))
  }
  if (a == "logistic") {
    return(list(kind = "xy", analysis = a, test_label = "Simple logistic regression", series = lapply(pts, function(p) {
      if (!all(p$y %in% c(0, 1))) return(list(name = p$name, error = "Y must be 0 or 1"))
      fit <- glm(y ~ x, data = data.frame(x = p$x, y = p$y), family = binomial); co <- summary(fit)$coefficients
      z <- qnorm(0.975); xr <- range(p$x); grid <- seq(xr[1], xr[2], length.out = 200)
      list(name = p$name, n = length(p$y), params = list(
        list(name = "β0 (intercept)", estimate = co[1, 1], se = co[1, 2], ci_low = co[1, 1] - z * co[1, 2], ci_high = co[1, 1] + z * co[1, 2]),
        list(name = "β1 (slope)", estimate = co[2, 1], se = co[2, 2], ci_low = co[2, 1] - z * co[2, 2], ci_high = co[2, 1] + z * co[2, 2]),
        list(name = "Odds ratio per unit X", estimate = exp(co[2, 1]), se = NA_real_, ci_low = exp(co[2, 1] - z * co[2, 2]), ci_high = exp(co[2, 1] + z * co[2, 2])),
        list(name = "X at 50% probability", estimate = back(-co[1, 1] / co[2, 1]), se = NA_real_, ci_low = NA_real_, ci_high = NA_real_)),
        p = co[2, 4], curve = list(x = back(grid), y = unname(predict(fit, data.frame(x = grid), type = "response"))))
    }), rcode = "summary(glm(y ~ x, family = binomial))\n"))
  }
  if (a == "lowess") {
    f <- as.numeric(args$span %||% 2 / 3)
    return(list(kind = "xy", analysis = a, test_label = "LOWESS smoothing curve", series = lapply(pts, function(p) {
      if (length(p$x) < 4) return(list(name = p$name, error = "Needs at least four points"))
      lw <- lowess(p$x, p$y, f = f); list(name = p$name, n = length(p$x), curve = list(x = back(lw$x), y = lw$y))
    }), rcode = paste0("lowess(x, y, f = ", signif(f, 6), ")\n")))
  }
  NULL
}

# Interpolate unknown Y values from a fitted standard curve (called after a nonlinear or linear fit)
interpolate_unknowns <- function(model, coefs, ys, xlog) {
  vapply(ys, function(yv) {
    x <- switch(model,
      linear = (yv - coefs[1]) / coefs[2],
      fpl = { b <- coefs[1]; t <- coefs[2]; l <- coefs[3]; h <- coefs[4]; r <- (t - b) / (yv - b) - 1; if (r <= 0) NA_real_ else l - log10(r) / h },
      tpl = { b <- coefs[1]; t <- coefs[2]; l <- coefs[3]; r <- (t - b) / (yv - b) - 1; if (r <= 0) NA_real_ else l - log10(r) },
      exp_decay = { y0 <- coefs[1]; pl <- coefs[2]; k <- coefs[3]; r <- (yv - pl) / (y0 - pl); if (r <= 0) NA_real_ else -log(r) / k },
      exp_growth = { r <- yv / coefs[1]; if (r <= 0) NA_real_ else log(r) / coefs[2] },
      michaelis = { if (yv >= coefs[1]) NA_real_ else coefs[2] * yv / (coefs[1] - yv) },
      NA_real_)
    if (xlog && is.finite(x)) 10^x else x
  }, 0)
}

# ---------------------------------------------------------------- three-way ANOVA
# Grouped table whose column groups are named "B level / C level" (e.g. "WT / Drug"); rows are factor A.
three_way <- function(args) {
  rn <- vapply(args$rows, as.character, ""); cn <- vapply(args$cols, as.character, "")
  parts <- strsplit(cn, "\\s*/\\s*")
  if (!all(vapply(parts, length, 1L) == 2)) stop("For three-way ANOVA name each column group \"level of factor B / level of factor C\", e.g. \"WT / Vehicle\", \"WT / Drug\", \"KO / Vehicle\", \"KO / Drug\"")
  b <- vapply(parts, `[`, "", 1); cc <- vapply(parts, `[`, "", 2)
  long <- list()
  for (i in seq_along(rn)) for (j in seq_along(cn)) {
    v <- num(args$values[[i]][[j]]); v <- v[is.finite(v)]
    if (length(v)) long[[length(long) + 1]] <- data.frame(A = rn[i], B = b[j], C = cc[j], value = v)
  }
  d <- do.call(rbind, long)
  d$A <- factor(d$A, levels = unique(rn)); d$B <- factor(d$B, levels = unique(b)); d$C <- factor(d$C, levels = unique(cc))
  if (nlevels(d$A) < 2 || nlevels(d$B) < 2 || nlevels(d$C) < 2) stop("Each of the three factors needs at least two levels")
  op <- options(contrasts = c("contr.sum", "contr.poly")); on.exit(options(op), add = TRUE)
  fit <- lm(value ~ A * B * C, data = d)
  if (df.residual(fit) < 1) stop("Not enough replicates for a three-way ANOVA with all interactions")
  a <- drop1(fit, . ~ ., test = "F")
  fa <- args$rowFactor %||% "Factor A"; fb <- args$factorB %||% "Factor B"; fc <- args$factorC %||% "Factor C"
  nm <- function(t) paste(vapply(strsplit(t, ":")[[1]], function(x) c(A = fa, B = fb, C = fc)[[x]], ""), collapse = " × ")
  sst <- sum((d$value - mean(d$value))^2)
  tab <- lapply(rownames(a)[-1], function(t) list(source = nm(t), term = t, ss = a[t, "Sum of Sq"], df = a[t, "Df"], ms = a[t, "Sum of Sq"] / a[t, "Df"], F = a[t, "F value"], p = a[t, "Pr(>F)"], pct = 100 * a[t, "Sum of Sq"] / sst))
  tab[[length(tab) + 1]] <- list(source = "Residual", term = "residual", ss = deviance(fit), df = df.residual(fit), ms = deviance(fit) / df.residual(fit), F = NA_real_, p = NA_real_, pct = NA_real_)
  list(kind = "grouped", test = "anova3", test_label = "Three-way ANOVA (Type III)", anova_table = tab, df_resid = df.residual(fit), comparisons = list(), warnings = list(),
       rcode = "# the names of the data sets hold two factors: level of B / level of C\nparts <- strsplit(as.character(long$col), \"\\\\s*/\\\\s*\")\ndat <- data.frame(A = long$row, B = factor(sapply(parts, `[`, 1)), C = factor(sapply(parts, `[`, 2)), value = long$value)\noptions(contrasts = c(\"contr.sum\", \"contr.poly\"))\nfit <- lm(value ~ A * B * C, data = dat)\ndrop1(fit, . ~ ., test = \"F\")\n")
}

# ---------------------------------------------------------------- mixed models (lme4 formulas on long-format data)

mixed_frame <- function(args) {
  d <- multivar_frame(args)
  for (l in args$labels %||% list()) {
    vals <- vapply(l$values, function(x) if (is.null(x)) NA_character_ else as.character(x), "")
    vals <- c(vals, rep(NA_character_, max(0, nrow(d) - length(vals))))
    if (length(vals) > nrow(d)) d <- rbind(d, as.data.frame(matrix(NA_real_, length(vals) - nrow(d), ncol(d), dimnames = list(NULL, names(d)))))
    # levels in the order they appear in the table (the first group is the reference), not alphabetical
    d[[make.unique(c(names(d), as.character(l$name)))[ncol(d) + 1]]] <- factor(vals, levels = unique(vals[!is.na(vals)]))
  }
  for (f in num(args$factors %||% list())) if (f + 1 <= ncol(d)) d[[f + 1]] <- factor(d[[f + 1]], levels = unique(d[[f + 1]][!is.na(d[[f + 1]])]))
  # syntactic names so formulas can refer to columns; keep a map for display
  orig <- names(d); names(d) <- make.names(orig, unique = TRUE)
  list(d = d, orig = orig)
}

mixed_model <- function(args) {
  fr <- mixed_frame(args); d <- fr$d
  ftxt <- trimws(args$formula %||% "")
  if (!nzchar(ftxt)) stop("Write a model formula, for example  Score ~ Group * Day + (1 | Mouse)")
  # let people type column names as they appear in the table
  for (i in order(-nchar(fr$orig))) if (fr$orig[i] != names(d)[i]) ftxt <- gsub(fr$orig[i], names(d)[i], ftxt, fixed = TRUE)
  form <- tryCatch(as.formula(ftxt), error = function(e) stop("Could not read the formula: ", conditionMessage(e)))
  check_names(form, SAFE_FORMULA, "formula")  # a file can carry a formula: only model terms and maths functions may run
  used <- all.vars(form)
  miss <- setdiff(used, names(d))
  if (length(miss)) stop("These names are not columns in the table: ", paste(miss, collapse = ", "), ". Columns: ", paste(fr$orig, collapse = ", "))
  dd <- d[stats::complete.cases(d[, used, drop = FALSE]), used, drop = FALSE]
  fam <- args$family %||% "gaussian"
  if (fam == "lognormal") fam <- "gaussian"
  # glm() looks the family up by name, so only real families may come from a file
  if (!fam %in% c("gaussian", "binomial", "poisson", "gamma", "negbin", "quasipoisson", "quasibinomial", "inverse.gaussian")) stop("Unknown model family: ", fam)
  has_re <- length(lme4::findbars(form)) > 0
  if (!has_pkg("lme4")) stop("The lme4 package is needed for mixed models")
  yv <- dd[[all.vars(form)[1]]]
  if (fam %in% c("poisson", "negbin") && any(yv < 0 | yv != round(yv), na.rm = TRUE)) stop("A count outcome needs whole numbers of 0 or more. Choose \"A measurement\" for other values.")
  if (fam == "binomial" && !all(yv %in% c(0, 1), na.rm = TRUE)) stop("A yes/no outcome must be coded 0 and 1.")
  if (fam == "gamma" && any(yv <= 0, na.rm = TRUE)) stop("A Gamma model needs values above 0.")
  if (grepl("^log\\(", deparse1(form[[2]])) && any(yv <= 0, na.rm = TRUE)) stop("The log scale needs values above 0.")
  famobj <- switch(fam, gamma = Gamma(link = "log"), fam)
  fit <- if (!has_re) {
           if (fam == "gaussian") lm(form, dd) else if (fam == "negbin") MASS::glm.nb(form, dd) else glm(form, dd, family = famobj)
         } else if (fam == "gaussian") { if (has_pkg("lmerTest")) lmerTest::lmer(form, dd) else lme4::lmer(form, dd) }
         else if (fam == "negbin") lme4::glmer.nb(form, dd)
         else lme4::glmer(form, dd, family = famobj)
  cf <- summary(fit)$coefficients
  pcol <- grep("^Pr\\(", colnames(cf))
  scol <- grep("^(t|z) value$", colnames(cf))[1]; if (is.na(scol)) scol <- 3
  # "GroupDrug" -> "Group [Drug]" so coefficient names are readable
  cnames <- rownames(cf)
  for (v in names(dd)[vapply(dd, is.factor, logical(1))]) for (l in levels(dd[[v]])) {
    k <- paste0(v, l); cnames <- gsub(paste0("(^|:)\\Q", k, "\\E(?=:|$)"), paste0("\\1", v, " [", l, "]"), cnames, perl = TRUE)
  }
  cnames <- gsub(":", " × ", cnames, fixed = TRUE)
  coefs <- lapply(seq_len(nrow(cf)), function(i) list(name = cnames[i], estimate = cf[i, 1], se = cf[i, 2],
    stat = cf[i, scol], df = if ("df" %in% colnames(cf)) cf[i, "df"] else NULL, p = if (length(pcol)) cf[i, pcol] else NULL))
  terms_tab <- NULL
  if (fam == "gaussian") {
    a <- tryCatch(if (has_re && has_pkg("lmerTest")) anova(fit, type = 3) else if (!has_re) anova(fit) else NULL, error = function(e) NULL)
    if (!is.null(a)) {
      fc <- grep("F value|^F$", colnames(a)); pc <- grep("^Pr\\(", colnames(a))
      dfn <- grep("NumDF|^Df$", colnames(a))[1]; dfd <- grep("DenDF", colnames(a))[1]
      rn <- rownames(a); keep <- rn != "Residuals"
      terms_tab <- lapply(which(keep), function(i) list(term = rn[i], F = a[i, fc[1]], df1 = a[i, dfn], df2 = if (!is.na(dfd)) a[i, dfd] else a["Residuals", "Df"], p = a[i, pc[1]]))
    }
  } else {
    a <- tryCatch(car_free_lrt(fit, dd), error = function(e) NULL); terms_tab <- a
  }
  re <- NULL
  if (has_re) {
    vc <- as.data.frame(lme4::VarCorr(fit))
    re <- lapply(seq_len(nrow(vc)), function(i) list(group = vc$grp[i], term = vc$var1[i] %||% "", var2 = if (is.na(vc$var2[i])) NULL else vc$var2[i], variance = vc$vcov[i], sd = vc$sdcor[i]))
  }
  # display names back to the table's names
  back <- function(x) { for (i in order(-nchar(names(d)))) x <- gsub(names(d)[i], fr$orig[i], x, fixed = TRUE); x }
  backq <- function(x) { for (i in order(-nchar(names(d)))) x <- gsub(names(d)[i], if (make.names(fr$orig[i]) == fr$orig[i]) fr$orig[i] else paste0("`", fr$orig[i], "`"), x, fixed = TRUE); x }
  coefs <- lapply(coefs, function(c) { c$name <- back(c$name); c })
  if (!is.null(terms_tab)) terms_tab <- lapply(terms_tab, function(t) { t$term <- gsub(":", " × ", back(t$term), fixed = TRUE); t })
  if (!is.null(re)) re <- lapply(re, function(r) { r$group <- back(r$group); r$term <- back(r$term); r })
  ng <- if (has_re) lapply(names(lme4::ngrps(fit)), function(g) list(group = back(g), n = unname(lme4::ngrps(fit)[g]))) else NULL
  sing <- has_re && isTRUE(lme4::isSingular(fit))
  notes <- character(0)
  if (fam == "binomial") { pr <- fitted(fit); if (mean(pr < 1e-6 | pr > 1 - 1e-6) > 0.5) notes <- c(notes, "The explanatory variables separate the yes and no outcomes (almost) perfectly, so the estimates and P values are not reliable. Use fewer explanatory variables.") }
  if (has_re) { cv <- fit@optinfo$conv$lme4$messages; if (length(cv)) notes <- c(notes, paste("The model had trouble converging:", paste(cv, collapse = "; "), "— try a simpler random-effects structure.")) }
  if (!has_re && fam != "gaussian" && !isTRUE(fit$converged)) notes <- c(notes, "The model did not converge.")
  # estimated marginal means for the first factor on the fixed side
  fixed_f <- Filter(function(v) is.factor(dd[[v]]), all.vars(lme4::nobars(form))[-1])
  # which factor to compare (and within which other factor), chosen by the person
  pick <- function(o) { if (is.null(o) || !nzchar(o)) return(NULL); i <- match(o, fr$orig); if (is.na(i)) NULL else names(d)[i] }
  cmp <- pick(args$compare); by <- pick(args$by)
  if (is.null(cmp) || !cmp %in% fixed_f) cmp <- if (length(fixed_f)) fixed_f[1] else NULL
  if (!is.null(by) && (!by %in% fixed_f || identical(by, cmp))) by <- NULL
  adj <- args$adjust %||% "tukey"
  emm <- NULL; means <- NULL
  if (!is.null(cmp) && has_pkg("emmeans")) {
    spec <- if (is.null(by)) paste("pairwise ~", cmp) else paste("pairwise ~", cmp, "|", by)
    em <- tryCatch(emmeans::emmeans(fit, as.formula(spec), type = "response", adjust = adj), error = function(e) NULL)
    if (!is.null(em)) {
      cs <- as.data.frame(summary(em$contrasts, infer = TRUE, adjust = adj))
      lo <- grep("lower|LCL", names(cs))[1]; hi <- grep("upper|UCL", names(cs))[1]
      ec <- match(TRUE, names(cs) %in% c("estimate", "ratio", "odds.ratio"), nomatch = 2)
      emm <- lapply(seq_len(nrow(cs)), function(i) list(a = back(as.character(cs[i, 1])), by = if (!is.null(by)) back(as.character(cs[[by]][i])) else NULL,
        diff = cs[i, ec], ci_low = cs[i, lo], ci_high = cs[i, hi], p = cs$p.value[i]))
      ms <- as.data.frame(summary(em$emmeans))
      mlo <- grep("lower|LCL", names(ms))[1]; mhi <- grep("upper|UCL", names(ms))[1]
      means <- lapply(seq_len(nrow(ms)), function(i) list(level = back(as.character(ms[[cmp]][i])), by = if (!is.null(by)) back(as.character(ms[[by]][i])) else NULL,
        mean = NA, se = ms$SE[i], ci_low = ms[i, mlo], ci_high = ms[i, mhi]))
      est_col <- setdiff(names(ms), c(cmp, by, "SE", "df", names(ms)[mlo], names(ms)[mhi]))[1]
      for (i in seq_along(means)) means[[i]]$mean <- ms[[est_col]][i]
    }
  }
  list(kind = "multivar", analysis = "mixed", test_label = if (!has_re) (if (fam == "gaussian") "Linear model" else "Generalized linear model") else if (fam == "gaussian") "Linear mixed model (REML)" else paste0("Generalized linear mixed model (", switch(fam, negbin = "negative binomial", gamma = "Gamma, log link", fam), ")"),
       formula = back(deparse1(form)), family = fam, n = nrow(dd), coefficients = coefs, terms = terms_tab, random = re, groups = ng, singular = sing, notes = as.list(notes),
       aic = AIC(fit), bic = BIC(fit), loglik = as.numeric(logLik(fit)), pairwise = emm, means = means, pairwise_factor = if (!is.null(cmp)) back(cmp) else NULL, pairwise_by = if (!is.null(by)) back(by) else NULL,
       fixed_factors = lapply(fixed_f, back), adjust = adj, ratio = fam %in% c("binomial", "poisson", "negbin", "gamma"),
       rcode = paste0(if (has_re) "library(lmerTest)\n" else "", args$dat_code %||% "dat <- d", "\n", "fit <- ", if (!has_re) (if (fam == "gaussian") "lm" else if (fam == "negbin") "MASS::glm.nb" else "glm") else if (fam == "gaussian") "lmer" else if (fam == "negbin") "glmer.nb" else "glmer",
                      "(", backq(deparse1(form)), ", data = dat", if (!fam %in% c("gaussian", "negbin")) paste0(", family = ", switch(fam, gamma = "Gamma(link = \"log\")", fam)) else "", ")\nsummary(fit)\n", if (fam == "gaussian") (if (has_re) "anova(fit, type = 3)\n" else "anova(fit)\n") else "drop1(fit, test = \"Chisq\")\n",
                      if (!is.null(cmp)) paste0("emmeans::emmeans(fit, pairwise ~ ", backq(cmp), if (!is.null(by)) paste0(" | ", backq(by)) else "", ", type = \"response\", adjust = \"", adj, "\")\n") else ""))
}

# likelihood-ratio test per fixed term for GLMMs (drop1 without car)
car_free_lrt <- function(fit, dd) {
  dr <- drop1(fit, test = "Chisq")
  rn <- rownames(dr); keep <- rn != "<none>"
  lapply(which(keep), function(i) list(term = rn[i], chisq = dr[i, "LRT"], df1 = dr[i, "npar"] %||% dr[i, "Df"], p = dr[i, "Pr(Chi)"]))
}

# ---------------------------------------------------------------- power and sample size

power_calc <- function(args) {
  design <- args$design %||% "two_sample"
  alpha <- num(args$alpha %||% 0.05); pw <- if (is.null(args$power)) NULL else num(args$power)
  n <- if (is.null(args$n)) NULL else num(args$n); d <- if (is.null(args$d)) NULL else num(args$d)
  solve <- args$solve %||% "n"
  if (solve == "n") n <- NULL else if (solve == "power") pw <- NULL else d <- NULL
  if (design %in% c("two_sample", "paired", "one_sample")) {
    type <- switch(design, two_sample = "two.sample", paired = "paired", one_sample = "one.sample")
    r <- power.t.test(n = n, delta = d, sd = 1, sig.level = alpha, power = pw, type = type, alternative = "two.sided")
    curve_n <- unique(round(seq(2, max(10, ceiling(r$n) * 2.5), length.out = 40)))
    curve <- lapply(curve_n, function(k) list(n = k, power = power.t.test(n = k, delta = r$delta, sd = 1, sig.level = alpha, type = type)$power))
    rc <- paste0("power.t.test(", if (solve != "n") paste0("n = ", signif(r$n, 4), ", ") else "", if (solve != "d") paste0("delta = ", signif(r$delta, 4), ", sd = 1, ") else "sd = 1, ",
                 "sig.level = ", alpha, if (solve != "power") paste0(", power = ", signif(r$power, 4)) else "", ", type = \"", type, "\")\n")
    return(list(kind = "power", design = design, n = r$n, d = r$delta, power = r$power, alpha = alpha, curve = curve, rcode = rc,
                n_label = if (design == "two_sample") "per group" else if (design == "paired") "pairs" else "in total"))
  }
  if (design == "anova") {
    k <- num(args$groups %||% 3); f <- if (is.null(d)) NULL else d
    if (solve == "n") n <- NULL
    # Cohen's f uses the population variance of the group means; power.anova.test uses var() (k - 1 denominator)
    r <- power.anova.test(groups = k, n = n, between.var = if (is.null(f)) NULL else f^2 * k / (k - 1), within.var = 1, sig.level = alpha, power = pw)
    fv <- sqrt(r$between.var * (k - 1) / k / r$within.var)
    curve_n <- unique(round(seq(2, max(10, ceiling(r$n) * 2.5), length.out = 40)))
    curve <- lapply(curve_n, function(m) list(n = m, power = power.anova.test(groups = k, n = m, between.var = fv^2 * k / (k - 1), within.var = 1, sig.level = alpha)$power))
    return(list(kind = "power", design = design, groups = k, n = r$n, d = fv, power = r$power, alpha = alpha, curve = curve, n_label = "per group",
                rcode = paste0("power.anova.test(groups = ", k, ", n = ", signif(r$n, 4), ", between.var = ", signif(fv^2 * k / (k - 1), 4), ", within.var = 1, sig.level = ", alpha, ")\n")))
  }
  if (design == "proportions") {
    p1 <- num(args$p1 %||% 0.5); p2 <- num(args$p2 %||% 0.3)
    r <- power.prop.test(n = n, p1 = p1, p2 = p2, sig.level = alpha, power = pw)
    curve_n <- unique(round(seq(5, max(20, ceiling(r$n) * 2.5), length.out = 40)))
    curve <- lapply(curve_n, function(m) list(n = m, power = power.prop.test(n = m, p1 = p1, p2 = p2, sig.level = alpha)$power))
    return(list(kind = "power", design = design, n = r$n, p1 = p1, p2 = p2, power = r$power, alpha = alpha, curve = curve, n_label = "per group",
                rcode = paste0("power.prop.test(p1 = ", p1, ", p2 = ", p2, ", sig.level = ", alpha, ", power = ", signif(r$power, 4), ")\n")))
  }
  stop("Unknown design")
}

# ---------------------------------------------------------------- adjust P values across analyses

adjust_p_list <- function(args) {
  p <- num(args$p); m <- args$method %||% "holm"
  list(kind = "adjust", method = m, p = p, adjusted = p.adjust(p, method = m))
}

# ---------------------------------------------------------------- run your own R code on the current table

run_user_r <- function(args) {
  env <- new.env(parent = globalenv())
  cols <- args$columns %||% list()
  L <- max(c(0L, vapply(cols, function(c) length(c$values), 1L)))
  d <- as.data.frame(lapply(cols, function(c) {
    v <- c$values
    if (isTRUE(c$text)) { x <- vapply(v, function(q) if (is.null(q)) NA_character_ else as.character(q), ""); x <- c(x, rep(NA, L - length(x))); factor(x, levels = unique(x[!is.na(x)])) }
    else { x <- vapply(v, function(q) if (is.null(q)) NA_real_ else as.numeric(q), 0); c(x, rep(NA_real_, L - length(x))) }
  }), check.names = FALSE)
  if (length(cols)) names(d) <- vapply(cols, function(c) as.character(c$name), "")
  assign("d", d, envir = env)
  # the code names the table as the console does: d <- experiments[["Weights"]]
  if (!is.null(args$name)) assign("experiments", stats::setNames(list(d), as.character(args$name)), envir = env)
  if (!is.null(args$long)) {
    lg <- args$long
    assign("long", data.frame(group = factor(vapply(lg$group, as.character, ""), levels = unique(vapply(lg$group, as.character, ""))),
                              value = vapply(lg$value, function(q) if (is.null(q)) NA_real_ else as.numeric(q), 0),
                              row = if (!is.null(lg$row)) { r <- vapply(lg$row, as.character, ""); factor(r, levels = unique(r)) } else NA, stringsAsFactors = FALSE), envir = env)
    # Two factors tables: the data set is also called col, and subject is the replicate number
    if (!is.null(lg$subject)) { l <- get("long", envir = env); l$col <- l$group; l$subject <- factor(vapply(lg$subject, as.character, ""), levels = unique(vapply(lg$subject, as.character, ""))); assign("long", l, envir = env) }
  }
  png_file <- tempfile(fileext = ".png")
  # plot size in inches (code mode draws graphs at their size on the page); 300 dpi so they print sharply
  wi <- num(args$width %||% 7); hi <- num(args$height %||% 5); res <- num(args$res %||% 200)
  grDevices::png(png_file, width = round(wi * res), height = round(hi * res), res = res)
  dev <- grDevices::dev.cur()
  setTimeLimit(elapsed = num(args$timeout %||% 60), transient = TRUE)
  on.exit(setTimeLimit(elapsed = Inf), add = TRUE)
  err <- NULL; val <- NULL
  out <- utils::capture.output({
    res <- tryCatch(withCallingHandlers({
      exprs <- parse(text = args$code %||% "")
      for (e in exprs) { val <- withVisible(eval(e, env)); if (val$visible) print(val$value) }
      NULL
    }, warning = function(w) { if (!grepl("built under R version", conditionMessage(w))) cat("Warning:", conditionMessage(w), "\n"); invokeRestart("muffleWarning") }),
    error = function(e) conditionMessage(e))
    if (is.character(res)) err <- res
  }, type = "output")
  plotted <- FALSE
  if (dev %in% grDevices::dev.list()) { grDevices::dev.off(dev) }
  img <- NULL
  if (file.exists(png_file) && file.info(png_file)$size > 1500) img <- jsonlite::base64_enc(readBin(png_file, "raw", file.info(png_file)$size))
  unlink(png_file)
  # code mode: a data frame called `marks` (group1, group2, p, optional row and label) becomes brackets on Tessera's graph
  marks <- NULL
  if (exists("marks", envir = env, inherits = FALSE)) {
    mk <- get("marks", envir = env)
    if (is.data.frame(mk) && all(c("group1", "group2") %in% names(mk)))
      marks <- lapply(seq_len(nrow(mk)), function(i) list(group1 = as.character(mk$group1[i]), group2 = as.character(mk$group2[i]),
        p = if ("p" %in% names(mk)) as.numeric(mk$p[i]) else NA_real_, row = if ("row" %in% names(mk)) as.character(mk$row[i]) else NULL,
        label = if ("label" %in% names(mk)) as.character(mk$label[i]) else NULL))
  }
  list(kind = "run_r", output = paste(out, collapse = "\n"), error = err, image = img, marks = marks, width = wi, height = hi)
}

# ---- grouped tables in long form: one value per row, data set and subject (subcolumn k)
grouped_long <- function(args, both = FALSE) {
  rn <- vapply(args$rows, as.character, ""); cn <- vapply(args$cols, as.character, "")
  long <- list()
  for (i in seq_along(rn)) for (j in seq_along(cn)) {
    v <- num(args$values[[i]][[j]])
    for (k in seq_along(v)) if (is.finite(v[k])) long[[length(long) + 1]] <- data.frame(row = rn[i], col = cn[j], subject = if (both) paste0("s", k) else paste0(cn[j], ":", k), value = v[k])
  }
  d <- do.call(rbind, long)
  d$row <- factor(d$row, levels = rn); d$col <- factor(d$col, levels = cn); d$subject <- factor(d$subject)
  d
}

# Shapiro-Wilk on the residuals of a two-way (repeated-measures) ANOVA: the normality the ANOVA actually assumes
residual_normality <- function(args) {
  rm <- isTRUE(args$rm); both <- isTRUE(args$rm_both)
  d <- tryCatch(grouped_long(args, both), error = function(e) NULL)
  if (is.null(d) || nrow(d) < 8) return(NULL)
  f <- tryCatch(if (rm) lm(value ~ row * col + subject, data = d) else lm(value ~ row * col, data = d), error = function(e) NULL)
  if (is.null(f)) return(NULL)
  r <- resid(f); r <- r[is.finite(r)]
  if (length(r) < 3 || sd(r) == 0) return(NULL)
  s <- shapiro.test(if (length(r) > 5000) sample(r, 5000) else r)
  list(n = length(r), W = unname(s$statistic), p = s$p.value, skew = mean((r - mean(r))^3) / sd(r)^3, passed = s$p.value > 0.05, qq = qq_points(r),
       rcode = paste0(if (rm) rm_dat_code(both, FALSE) else "dat <- long\n", "fit <- lm(value ~ row * col", if (rm) " + subject" else "", ", data = dat)\nshapiro.test(resid(fit))\nqqnorm(resid(fit)); qqline(resid(fit))\n"))
}

# Aligned rank transform ANOVA (Wobbrock et al. 2011): a rank-based two-way ANOVA that keeps the interaction.
# For each effect the data are aligned (everything but that effect removed), ranked, and the usual ANOVA is run on the
# ranks; only the effect it was aligned for is kept. Repeated measures as in the classic RM ANOVA (Error strata).
grouped_art <- function(args) {
  rm <- isTRUE(args$rm); both <- isTRUE(args$rm_both)
  rowf <- args$rowFactor %||% "Row factor"; colf <- args$colFactor %||% "Column factor"
  d <- grouped_long(args, both)
  if (nlevels(d$row) < 2 || nlevels(d$col) < 2) stop("The aligned rank transform ANOVA needs at least two rows and two data sets")
  if (rm) { full <- names(which(table(d$subject) == (if (both) nlevels(d$row) * nlevels(d$col) else nlevels(d$row)))); d <- droplevels(d[d$subject %in% full, ]) }
  gm <- mean(d$value)
  cell <- ave(d$value, d$row, d$col)
  mr <- ave(d$value, d$row); mc <- ave(d$value, d$col)
  res <- d$value - cell
  aligned <- list(row = res + mr - gm, col = res + mc - gm, `row:col` = res + cell - mr - mc + gm)
  form <- if (!rm) "y ~ row * col" else if (both) "y ~ row * col + Error(subject / (row * col))" else "y ~ row * col + Error(subject / row)"
  getrow <- function(sm, term) {
    for (st in sm) { tab <- if (is.list(st) && !is.data.frame(st)) st[[1]] else st; rn <- trimws(rownames(tab))
      i <- which(rn == term)
      # the term can show up in more than one stratum; take the one where it is tested against a residual
      if (length(i) && "F value" %in% colnames(tab) && is.finite(tab[i, "F value"])) { res_i <- which(rn == "Residuals"); return(list(F = tab[i, "F value"], df = tab[i, "Df"], df2 = if (length(res_i)) tab[res_i, "Df"] else NA_real_, p = tab[i, "Pr(>F)"])) } }
    NULL
  }
  label <- c(row = paste0(rowf, if (rm) " (repeated)" else ""), col = paste0(colf, if (both) " (repeated)" else ""), `row:col` = "Interaction")
  tab <- lapply(c("row:col", "row", "col"), function(term) {
    dd <- d; dd$y <- rank(aligned[[term]])
    sm <- summary(aov(as.formula(form), data = dd))
    x <- getrow(if (rm) sm else list(sm), term)
    if (is.null(x)) return(NULL)
    list(source = unname(label[term]), term = term, F = x$F, df = x$df, df2 = x$df2, p = x$p, ss = NA_real_, ms = NA_real_, pct = NA_real_)
  })
  tab <- Filter(Negate(is.null), tab)
  list(kind = "grouped", special = "rm2", test = "art", rowFactor = rowf, colFactor = colf,
       test_label = paste0("Aligned rank transform ANOVA (nonparametric two-way", if (rm) ", repeated measures" else "", ")"),
       anova_table = tab, comparisons = list(), family = "within_rows",
       note = "Rank-based check of the two-way ANOVA: main effects and interaction only (no post tests).",
       rcode = paste0("# Aligned rank transform ANOVA, the same as ARTool:\n", if (rm) rm_dat_code(both) else "dat <- long\n", "# library(ARTool)\n# m <- art(value ~ row * col + Error(subject", if (rm) (if (both) "/(row*col)" else "/row") else "", "), data = dat)\n# anova(m)\n"))
}


# ---- text from a project file that R evaluates (model formulas, custom equations) may only use these names,
# so a file someone sends you cannot run other code. Column names and numbers are always allowed.
SAFE_MATH <- c("+", "-", "*", "/", "^", "(", "exp", "log", "log10", "log2", "log1p", "expm1", "sqrt", "abs",
  "sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh", "pnorm", "qnorm", "dnorm", "plogis", "qlogis",
  "dlogis", "gamma", "lgamma", "beta", "lbeta", "pmin", "pmax", "min", "max", "ifelse", "floor", "ceiling", "round",
  "sign", "<", ">", "<=", ">=", "==", "!=", "&", "|", "!", "pi")
SAFE_FORMULA <- c(SAFE_MATH, "~", ":", "%in%", "||", "I", "scale", "poly", "factor", "as.factor", "as.numeric", "offset")
check_names <- function(ex, allowed, what) {
  bad <- setdiff(all.names(ex, functions = TRUE, unique = TRUE), c(allowed, all.vars(ex, functions = FALSE)))
  # a name that is called as a function must be allowed even if it is also a column name
  calls <- function(e) if (is.call(e)) c(if (is.name(e[[1]])) as.character(e[[1]]) else "<call>", unlist(lapply(as.list(e)[-1], calls))) else character()
  bad <- union(bad, setdiff(calls(ex), allowed))
  if (length(bad)) stop("The ", what, " uses something Tessera doesn't allow here: ", paste(unique(bad), collapse = ", "),
                         ". Only arithmetic, model terms and maths functions (log, exp, sqrt, …) can be used.")
  invisible(TRUE)
}
# an environment with only those maths functions (for evaluating custom equations and formula terms)
safe_math_env <- function() {
  fns <- intersect(SAFE_MATH, c(ls(baseenv(), all.names = TRUE), "pnorm", "qnorm", "dnorm", "plogis", "qlogis", "dlogis"))
  env <- new.env(parent = emptyenv())
  for (f in fns) assign(f, get(f, envir = asNamespace(if (f %in% c("pnorm", "qnorm", "dnorm", "plogis", "qlogis", "dlogis")) "stats" else "base")), envir = env)
  env
}
