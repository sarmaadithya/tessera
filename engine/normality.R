# Normality and lognormality tests: D'Agostino-Pearson omnibus K2, Anderson-Darling,
# Shapiro-Wilk and Kolmogorov-Smirnov (Lilliefors / Dallal-Wilkinson P values). Base R only.

dagostino_k2 <- function(x) {
  n <- length(x); m <- mean(x)
  m2 <- mean((x - m)^2); m3 <- mean((x - m)^3); m4 <- mean((x - m)^4)
  b1 <- m3 / m2^1.5; b2 <- m4 / m2^2
  y <- b1 * sqrt((n + 1) * (n + 3) / (6 * (n - 2)))
  beta2 <- 3 * (n^2 + 27 * n - 70) * (n + 1) * (n + 3) / ((n - 2) * (n + 5) * (n + 7) * (n + 9))
  W2 <- -1 + sqrt(2 * (beta2 - 1)); delta <- 1 / sqrt(log(sqrt(W2))); a <- sqrt(2 / (W2 - 1))
  zs <- delta * log(y / a + sqrt((y / a)^2 + 1))
  E <- 3 * (n - 1) / (n + 1)
  varb2 <- 24 * n * (n - 2) * (n - 3) / ((n + 1)^2 * (n + 3) * (n + 5))
  xk <- (b2 - E) / sqrt(varb2)
  sb1 <- 6 * (n^2 - 5 * n + 2) / ((n + 7) * (n + 9)) * sqrt(6 * (n + 3) * (n + 5) / (n * (n - 2) * (n - 3)))
  A <- 6 + 8 / sb1 * (2 / sb1 + sqrt(1 + 4 / sb1^2))
  q <- (1 - 2 / A) / (1 + xk * sqrt(2 / (A - 4)))
  zk <- ((1 - 2 / (9 * A)) - sign(q) * abs(q)^(1 / 3)) / sqrt(2 / (9 * A))
  K2 <- zs^2 + zk^2
  list(K2 = K2, p = pchisq(K2, 2, lower.tail = FALSE), skewness = b1, kurtosis = b2 - 3)
}

anderson_darling <- function(x) {
  n <- length(x); x <- sort(x); z <- (x - mean(x)) / sd(x)
  h <- (2 * seq_len(n) - 1) * (pnorm(z, log.p = TRUE) + rev(pnorm(-z, log.p = TRUE)))
  A <- -n - mean(h)
  AA <- (1 + 0.75 / n + 2.25 / n^2) * A
  p <- if (AA < 0.2) 1 - exp(-13.436 + 101.14 * AA - 223.73 * AA^2)
       else if (AA < 0.34) 1 - exp(-8.318 + 42.796 * AA - 59.938 * AA^2)
       else if (AA < 0.6) exp(0.9177 - 4.279 * AA - 1.38 * AA^2)
       else if (AA < 10) exp(1.2937 - 5.709 * AA + 0.0186 * AA^2)
       else 3.7e-24
  list(A2 = A, p = min(1, max(0, p)))
}

# Kolmogorov-Smirnov with estimated mean and SD. As is usual for this test, P values above 0.10 are reported as "> 0.10".
lilliefors <- function(x) {
  n <- length(x); x <- sort(x); p <- pnorm((x - mean(x)) / sd(x))
  K <- max(seq_len(n) / n - p, p - (seq_len(n) - 1) / n)
  Kd <- if (n <= 100) K else K * (n / 100)^0.49
  nd <- min(n, 100)
  pv <- exp(-7.01256 * Kd^2 * (nd + 2.78019) + 2.99587 * Kd * sqrt(nd + 2.78019) - 0.122119 + 0.974598 / sqrt(nd) + 1.67997 / nd)
  if (pv > 0.1) list(distance = K, p = 0.1, p_gt = TRUE) else list(distance = K, p = pv, p_gt = FALSE)
}

normality_one <- function(v, tests) {
  n <- length(v)
  out <- list(n = n)
  if ("dagostino" %in% tests) out$dagostino <- if (n >= 8) dagostino_k2(v) else list(error = "Needs at least 8 values")
  if ("anderson" %in% tests) out$anderson <- if (n >= 8) anderson_darling(v) else list(error = "Needs at least 8 values")
  if ("shapiro" %in% tests) out$shapiro <- if (n >= 3 && n <= 5000 && sd(v) > 0) { s <- shapiro.test(v); list(W = unname(s$statistic), p = s$p.value) } else list(error = "Needs 3 to 5000 values that are not all identical")
  if ("ks" %in% tests) out$ks <- if (n >= 5) lilliefors(v) else list(error = "Needs at least 5 values")
  ps <- unlist(lapply(out[tests], function(t) t$p))
  out$passed <- if (length(ps)) all(ps >= 0.05) else NA
  out
}

normality_test <- function(labels, vals, args, refs = vapply(vals, vec_code, "")) {
  tests <- unlist(args$tests %||% list("dagostino", "anderson", "shapiro", "ks"))
  lognormal <- isTRUE(args$lognormal)
  rows <- lapply(seq_along(labels), function(i) {
    v <- vals[[i]]
    r <- list(name = labels[i], normal = normality_one(v, tests), qq = qq_points(v))
    if (lognormal) r$lognormal <- if (all(v > 0)) normality_one(log(v), tests) else list(error = "Lognormality needs all values to be positive")
    # headline statistic for side-by-side comparisons: the first test that ran
    first <- r$normal[intersect(c("shapiro", "dagostino", "anderson", "ks"), tests)]
    first <- Filter(function(t) !is.null(t$p), first)
    if (length(first)) { t <- first[[1]]; r$stat_name <- setdiff(names(t), c("p", "p_gt", "skewness", "kurtosis"))[1]; r$stat <- t[[r$stat_name]]; r$p <- t$p }
    r
  })
  code <- paste0("# Normality tests. Tessera computes them in base R; the same tests are available in packages:\n",
    "#   D'Agostino-Pearson: fBasics::dagoTest(x)   Anderson-Darling: nortest::ad.test(x)\n",
    "#   Kolmogorov-Smirnov (Lilliefors): nortest::lillie.test(x)\n",
    paste(vapply(seq_along(labels), function(i) paste0("# ", labels[i], "\nx <- ", refs[i], "\nshapiro.test(x)\n",
      if (lognormal) "shapiro.test(log(x))  # lognormality\n" else ""), ""), collapse = ""))
  list(kind = "column", special = "normality", test = "normality", test_label = if (lognormal) "Normality and lognormality tests" else "Normality tests",
       tests = as.list(tests), lognormal = lognormal, rows = rows, rcode = code)
}


# points of a normal QQ plot: theoretical normal quantiles (x) against the sorted values (y), and the reference line
# through the first and third quartiles (as qqline() in R)
qq_points <- function(v) {
  v <- sort(v[is.finite(v)]); n <- length(v)
  if (n < 3) return(NULL)
  x <- qnorm(ppoints(n))
  yq <- quantile(v, c(0.25, 0.75), names = FALSE); xq <- qnorm(c(0.25, 0.75))
  slope <- diff(yq) / diff(xq); int <- yq[1] - slope * xq[1]
  list(x = x, y = v, slope = slope, intercept = int)
}
