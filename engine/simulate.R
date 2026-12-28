# Simulated data and Monte Carlo power (simulate data and Monte Carlo analysis).

`%||%` <- function(a, b) if (is.null(a)) b else a

sim_seed <- function(args) if (!is.null(args$seed) && is.finite(as.numeric(args$seed))) set.seed(as.integer(args$seed))

# values for one group: normal, or lognormal with the requested mean and SD
sim_draw <- function(n, mean, sd, dist) {
  if (identical(dist, "lognormal")) {
    if (mean <= 0) stop("A lognormal distribution needs a positive mean")
    s2 <- log(1 + (sd / mean)^2); rlnorm(n, log(mean) - s2 / 2, sqrt(s2))
  } else if (identical(dist, "poisson")) rpois(n, mean)
  else rnorm(n, mean, sd)
}

simulate_column <- function(args) {
  sim_seed(args)
  gs <- args$groups
  list(groups = lapply(gs, function(g) list(name = g$name, values = as.list(signif(sim_draw(as.integer(g$n), as.numeric(g$mean), as.numeric(g$sd %||% 0), args$dist), 6)))))
}

simulate_xy <- function(args) {
  sim_seed(args)
  M <- if (identical(args$model, "custom")) cf_custom(args$equation %||% "") else cf_models[[args$model]]
  if (is.null(M)) stop("Unknown equation")
  from <- as.numeric(args$from); to <- as.numeric(args$to); n <- as.integer(args$n %||% 10)
  x <- if (isTRUE(args$logSpacing)) { if (from <= 0) stop("Log spacing needs X above 0"); 10^seq(log10(from), log10(to), length.out = n) } else seq(from, to, length.out = n)
  reps <- as.integer(args$reps %||% 1); sets <- args$sets
  out <- lapply(sets, function(s) {
    p <- vapply(M$params, function(nm) as.numeric(s$params[[nm]] %||% NA), 0)
    if (any(!is.finite(p))) stop("Give a value for every parameter of ", s$name)
    xin <- if (isTRUE(args$xLog)) log10(x) else x
    y <- M$f(xin, p)
    noise <- as.numeric(args$noise %||% 0)
    vals <- lapply(seq_along(x), function(i) as.list(signif(if (identical(args$noiseKind, "relative")) y[i] * (1 + rnorm(reps, 0, noise / 100)) else y[i] + rnorm(reps, 0, noise), 6)))
    list(name = s$name, values = vals)
  })
  list(x = as.list(signif(x, 6)), sets = out)
}

# Monte Carlo: simulate the experiment many times and run the test each time
monte_carlo <- function(args) {
  sim_seed(args)
  gs <- args$groups; nsim <- min(as.integer(args$nsim %||% 1000), 20000); alpha <- as.numeric(args$alpha %||% 0.05)
  test <- args$test %||% (if (length(gs) == 2) "t" else "anova")
  ps <- numeric(nsim); diffs <- numeric(nsim)
  for (k in seq_len(nsim)) {
    v <- lapply(gs, function(g) sim_draw(as.integer(g$n), as.numeric(g$mean), as.numeric(g$sd %||% 0), args$dist))
    ps[k] <- tryCatch(switch(test,
      t = t.test(v[[1]], v[[2]], var.equal = TRUE)$p.value,
      welch = t.test(v[[1]], v[[2]])$p.value,
      mw = suppressWarnings(wilcox.test(v[[1]], v[[2]])$p.value),
      anova = { d <- data.frame(y = unlist(v), g = factor(rep(seq_along(v), lengths(v)))); anova(lm(y ~ g, d))[["Pr(>F)"]][1] },
      kw = kruskal.test(v)$p.value,
      stop("Unknown test")), error = function(e) NA_real_)
    diffs[k] <- mean(v[[2]]) - mean(v[[1]])
  }
  ok <- is.finite(ps); power <- mean(ps[ok] < alpha)
  se <- sqrt(power * (1 - power) / sum(ok))
  h <- hist(ps[ok], breaks = seq(0, 1, by = 0.05), plot = FALSE)
  list(nsim = sum(ok), test = test, alpha = alpha, power = power, power_ci = c(max(0, power - 1.96 * se), min(1, power + 1.96 * se)),
       p_median = median(ps[ok]), p_hist = as.list(h$counts), diff_mean = mean(diffs), diff_q = as.list(unname(quantile(diffs, c(0.025, 0.975)))))
}
