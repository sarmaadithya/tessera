# Nonlinear regression (curve fitting) with an equation library, constraints, shared parameters (global fits),
# weighting, confidence/prediction bands, residuals, runs test, interpolation and model comparison.

`%||%` <- function(a, b) if (is.null(a)) b else a

# data summary used to guess starting values
cf_summary <- function(x, y) {
  o <- order(x); x <- x[o]; y <- y[o]
  mx <- tapply(y, x, mean); ux <- as.numeric(names(mx)); my <- as.numeric(mx)
  lo <- min(my); hi <- max(my); rng <- max(1e-9, diff(range(ux)))
  mid <- ux[which.min(abs(my - (lo + hi) / 2))]
  rising <- isTRUE(suppressWarnings(cor(ux, my)) >= 0)
  list(ux = ux, my = my, lo = lo, hi = hi, rng = rng, mid = mid, rising = rising, x0 = min(ux), x1 = max(ux),
       y0 = my[1], yn = my[length(my)], peak = ux[which.max(abs(my - median(my)))], ymax_x = ux[which.max(my)])
}

eq <- function(label, group, params, f, formula, start, derived = NULL) list(label = label, group = group, params = params, f = f, formula = formula, start = start, derived = derived)
ln2 <- log(2)

cf_models <- list(
  # ---------------------------------------------------------------- dose-response: stimulation
  fpl = eq("log(agonist) vs. response, variable slope (four parameters)", "Dose-response: stimulation", c("Bottom", "Top", "LogEC50", "HillSlope"),
    function(x, p) p[1] + (p[2] - p[1]) / (1 + 10^((p[3] - x) * p[4])), "Y = Bottom + (Top - Bottom) / (1 + 10^((LogEC50 - X) * HillSlope))",
    function(S) lapply(c(0.5, 1, 2), function(h) c(S$lo, S$hi, S$mid, if (S$rising) h else -h)),
    function(p, xlog) list(c(if (xlog) "EC50" else "10^LogEC50", "exp10", 3), c("Span", "span", 1, 2))),
  tpl = eq("log(agonist) vs. response, Hill slope = 1 (three parameters)", "Dose-response: stimulation", c("Bottom", "Top", "LogEC50"),
    function(x, p) p[1] + (p[2] - p[1]) / (1 + 10^(p[3] - x)), "Y = Bottom + (Top - Bottom) / (1 + 10^(LogEC50 - X))",
    function(S) list(if (S$rising) c(S$lo, S$hi, S$mid) else c(S$hi, S$lo, S$mid)),
    function(p, xlog) list(c(if (xlog) "EC50" else "10^LogEC50", "exp10", 3))),
  fpl_norm = eq("log(agonist) vs. normalized response, variable slope", "Dose-response: stimulation", c("LogEC50", "HillSlope"),
    function(x, p) 100 / (1 + 10^((p[1] - x) * p[2])), "Y = 100 / (1 + 10^((LogEC50 - X) * HillSlope))",
    function(S) lapply(c(0.5, 1, 2), function(h) c(S$mid, h)),
    function(p, xlog) list(c(if (xlog) "EC50" else "10^LogEC50", "exp10", 1))),
  agonist_lin = eq("Agonist vs. response (X not logged), variable slope", "Dose-response: stimulation", c("Bottom", "Top", "EC50", "HillSlope"),
    function(x, p) p[1] + (p[2] - p[1]) * x^p[4] / (p[3]^p[4] + x^p[4]), "Y = Bottom + (Top - Bottom) * X^HillSlope / (EC50^HillSlope + X^HillSlope)",
    function(S) lapply(c(0.7, 1, 2), function(h) c(S$lo, S$hi, max(S$mid, 1e-9), h))),
  fivepl = eq("Asymmetric sigmoidal, five parameters (log X)", "Dose-response: stimulation", c("Bottom", "Top", "LogXb", "HillSlope", "S"),
    function(x, p) p[1] + (p[2] - p[1]) / (1 + 10^((p[3] - x) * p[4]))^p[5], "Y = Bottom + (Top - Bottom) / (1 + 10^((LogXb - X) * HillSlope))^S",
    function(S) lapply(c(0.7, 1, 1.5), function(s) c(S$lo, S$hi, S$mid, if (S$rising) 1 else -1, s)),
    function(p, xlog) list(c("LogEC50", "logec50_5pl", 3, 4, 5))),
  biphasic = eq("Biphasic dose-response (log X)", "Dose-response: stimulation", c("Bottom", "Top", "Frac", "LogEC50_1", "LogEC50_2", "nH1", "nH2"),
    function(x, p) p[1] + (p[2] - p[1]) * (p[3] / (1 + 10^((p[4] - x) * p[6])) + (1 - p[3]) / (1 + 10^((p[5] - x) * p[7]))),
    "Y = Bottom + (Top - Bottom) * (Frac / (1 + 10^((LogEC50_1 - X) * nH1)) + (1 - Frac) / (1 + 10^((LogEC50_2 - X) * nH2)))",
    function(S) list(c(S$lo, S$hi, 0.5, S$mid - S$rng / 4, S$mid + S$rng / 4, 1, 1), c(S$lo, S$hi, 0.5, S$mid - S$rng / 6, S$mid + S$rng / 6, 1, -1))),
  # ---------------------------------------------------------------- dose-response: inhibition
  inh_fpl = eq("log(inhibitor) vs. response, variable slope (four parameters)", "Dose-response: inhibition", c("Bottom", "Top", "LogIC50", "HillSlope"),
    function(x, p) p[1] + (p[2] - p[1]) / (1 + 10^((x - p[3]) * p[4])), "Y = Bottom + (Top - Bottom) / (1 + 10^((X - LogIC50) * HillSlope))",
    function(S) lapply(c(0.5, 1, 2), function(h) c(S$lo, S$hi, S$mid, if (S$rising) -h else h)),
    function(p, xlog) list(c(if (xlog) "IC50" else "10^LogIC50", "exp10", 3), c("Span", "span", 1, 2))),
  inh_tpl = eq("log(inhibitor) vs. response, Hill slope = 1 (three parameters)", "Dose-response: inhibition", c("Bottom", "Top", "LogIC50"),
    function(x, p) p[1] + (p[2] - p[1]) / (1 + 10^(x - p[3])), "Y = Bottom + (Top - Bottom) / (1 + 10^(X - LogIC50))",
    function(S) list(if (S$rising) c(S$hi, S$lo, S$mid) else c(S$lo, S$hi, S$mid)),
    function(p, xlog) list(c(if (xlog) "IC50" else "10^LogIC50", "exp10", 3))),
  inh_norm = eq("log(inhibitor) vs. normalized response, variable slope", "Dose-response: inhibition", c("LogIC50", "HillSlope"),
    function(x, p) 100 / (1 + 10^((x - p[1]) * p[2])), "Y = 100 / (1 + 10^((X - LogIC50) * HillSlope))",
    function(S) lapply(c(0.5, 1, 2), function(h) c(S$mid, h)),
    function(p, xlog) list(c(if (xlog) "IC50" else "10^LogIC50", "exp10", 1))),
  inh_lin = eq("Inhibitor vs. response (X not logged), variable slope", "Dose-response: inhibition", c("Bottom", "Top", "IC50", "HillSlope"),
    function(x, p) p[1] + (p[2] - p[1]) / (1 + (x / p[3])^p[4]), "Y = Bottom + (Top - Bottom) / (1 + (X / IC50)^HillSlope)",
    function(S) lapply(c(0.7, 1, 2), function(h) c(S$lo, S$hi, max(S$mid, 1e-9), h))),
  # ---------------------------------------------------------------- binding
  one_site_specific = eq("One site — specific binding", "Binding: saturation", c("Bmax", "Kd"),
    function(x, p) p[1] * x / (p[2] + x), "Y = Bmax * X / (Kd + X)", function(S) list(c(S$hi * 1.2, max(S$mid, 1e-9)))),
  one_site_total = eq("One site — total binding (specific + nonspecific)", "Binding: saturation", c("Bmax", "Kd", "NS", "Background"),
    function(x, p) p[1] * x / (p[2] + x) + p[3] * x + p[4], "Y = Bmax * X / (Kd + X) + NS * X + Background",
    function(S) list(c(S$hi, max(S$mid, 1e-9), 0, S$lo))),
  two_site_specific = eq("Two sites — specific binding", "Binding: saturation", c("Bmax1", "Kd1", "Bmax2", "Kd2"),
    function(x, p) p[1] * x / (p[2] + x) + p[3] * x / (p[4] + x), "Y = Bmax1 * X / (Kd1 + X) + Bmax2 * X / (Kd2 + X)",
    function(S) list(c(S$hi / 2, max(S$mid, 1e-9) / 5, S$hi / 2, max(S$mid, 1e-9) * 5))),
  specific_hill = eq("Specific binding with Hill slope", "Binding: saturation", c("Bmax", "Kd", "h"),
    function(x, p) p[1] * x^p[3] / (p[2]^p[3] + x^p[3]), "Y = Bmax * X^h / (Kd^h + X^h)", function(S) lapply(c(1, 2), function(h) c(S$hi * 1.1, max(S$mid, 1e-9), h))),
  comp_two_site = eq("Competitive binding, two sites (log X)", "Binding: competitive", c("Bottom", "Top", "Fraction", "LogIC50_1", "LogIC50_2"),
    function(x, p) p[1] + (p[2] - p[1]) * (p[3] / (1 + 10^(x - p[4])) + (1 - p[3]) / (1 + 10^(x - p[5]))),
    "Y = Bottom + (Top - Bottom) * (Fraction / (1 + 10^(X - LogIC50_1)) + (1 - Fraction) / (1 + 10^(X - LogIC50_2)))",
    function(S) list(c(S$lo, S$hi, 0.5, S$mid - 1, S$mid + 1))),
  # ---------------------------------------------------------------- enzyme kinetics
  michaelis = eq("Michaelis-Menten", "Enzyme kinetics", c("Vmax", "Km"), function(x, p) p[1] * x / (p[2] + x), "Y = Vmax * X / (Km + X)",
    function(S) list(c(S$hi * 1.2, max(S$mid, 1e-9)))),
  substrate_inhibition = eq("Substrate inhibition", "Enzyme kinetics", c("Vmax", "Km", "Ki"),
    function(x, p) p[1] * x / (p[2] + x * (1 + x / p[3])), "Y = Vmax * X / (Km + X * (1 + X / Ki))",
    function(S) list(c(S$hi * 1.5, max(S$ymax_x, 1e-9) / 2, max(S$ymax_x, 1e-9) * 2))),
  allosteric = eq("Allosteric sigmoidal", "Enzyme kinetics", c("Vmax", "Khalf", "h"),
    function(x, p) p[1] * x^p[3] / (p[2]^p[3] + x^p[3]), "Y = Vmax * X^h / (Khalf^h + X^h)", function(S) lapply(c(1, 2), function(h) c(S$hi * 1.1, max(S$mid, 1e-9), h))),
  # ---------------------------------------------------------------- exponential
  exp_decay = eq("One-phase decay", "Exponential", c("Y0", "Plateau", "K"),
    function(x, p) (p[1] - p[2]) * exp(-p[3] * x) + p[2], "Y = (Y0 - Plateau) * exp(-K * X) + Plateau",
    function(S) lapply(c(1, 3, 10), function(m) c(S$y0, S$yn, m / S$rng)),
    function(p, xlog) list(c("Half-life", "ln2_over", 3), c("Tau", "inv", 3))),
  two_phase_decay = eq("Two-phase decay", "Exponential", c("Y0", "Plateau", "PercentFast", "KFast", "KSlow"),
    function(x, p) p[2] + (p[1] - p[2]) * p[3] / 100 * exp(-p[4] * x) + (p[1] - p[2]) * (100 - p[3]) / 100 * exp(-p[5] * x),
    "Y = Plateau + SpanFast * exp(-KFast * X) + SpanSlow * exp(-KSlow * X), SpanFast = (Y0 - Plateau) * PercentFast / 100",
    function(S) list(c(S$y0, S$yn, 50, 10 / S$rng, 1 / S$rng), c(S$y0, S$yn, 70, 20 / S$rng, 2 / S$rng)),
    function(p, xlog) list(c("Half-life (fast)", "ln2_over", 4), c("Half-life (slow)", "ln2_over", 5))),
  one_phase_assoc = eq("One-phase association", "Exponential", c("Y0", "Plateau", "K"),
    function(x, p) p[1] + (p[2] - p[1]) * (1 - exp(-p[3] * x)), "Y = Y0 + (Plateau - Y0) * (1 - exp(-K * X))",
    function(S) lapply(c(1, 3, 10), function(m) c(S$y0, S$yn, m / S$rng)),
    function(p, xlog) list(c("Half-time", "ln2_over", 3), c("Tau", "inv", 3))),
  two_phase_assoc = eq("Two-phase association", "Exponential", c("Y0", "Plateau", "PercentFast", "KFast", "KSlow"),
    function(x, p) p[1] + (p[2] - p[1]) * p[3] / 100 * (1 - exp(-p[4] * x)) + (p[2] - p[1]) * (100 - p[3]) / 100 * (1 - exp(-p[5] * x)),
    "Y = Y0 + SpanFast * (1 - exp(-KFast * X)) + SpanSlow * (1 - exp(-KSlow * X))",
    function(S) list(c(S$y0, S$yn, 50, 10 / S$rng, 1 / S$rng)),
    function(p, xlog) list(c("Half-time (fast)", "ln2_over", 4), c("Half-time (slow)", "ln2_over", 5))),
  exp_growth = eq("Exponential growth", "Exponential", c("Y0", "K"), function(x, p) p[1] * exp(p[2] * x), "Y = Y0 * exp(K * X)",
    function(S) { y0 <- if (S$y0 > 0) S$y0 else max(1e-6, S$hi / 100); lapply(c(0.5, 1, 2), function(m) c(y0, m * log(max(S$hi / y0, 1.01)) / S$rng)) },
    function(p, xlog) list(c("Doubling time", "ln2_over", 2))),
  logistic_growth = eq("Logistic growth", "Exponential", c("YM", "Y0", "K"),
    function(x, p) p[1] * p[2] / ((p[1] - p[2]) * exp(-p[3] * x) + p[2]), "Y = YM * Y0 / ((YM - Y0) * exp(-K * X) + Y0)",
    function(S) lapply(c(2, 5, 10), function(m) c(S$hi * 1.05, max(S$y0, S$hi / 100), m / S$rng))),
  gompertz = eq("Gompertz growth", "Exponential", c("YM", "Y0", "K"),
    function(x, p) p[1] * (p[2] / p[1])^exp(-p[3] * x), "Y = YM * (Y0 / YM)^exp(-K * X)",
    function(S) lapply(c(2, 5), function(m) c(S$hi * 1.05, max(S$y0, S$hi / 100), m / S$rng))),
  # ---------------------------------------------------------------- lines and polynomials
  line = eq("Straight line", "Lines and polynomials", c("Intercept", "Slope"), function(x, p) p[1] + p[2] * x, "Y = Intercept + Slope * X",
    function(S) { b <- coef(lm(S$my ~ S$ux)); list(unname(b)) }),
  quadratic = eq("Second order polynomial (quadratic)", "Lines and polynomials", c("B0", "B1", "B2"), function(x, p) p[1] + p[2] * x + p[3] * x^2, "Y = B0 + B1*X + B2*X^2",
    function(S) list(unname(coef(lm(S$my ~ S$ux + I(S$ux^2)))))),
  cubic = eq("Third order polynomial (cubic)", "Lines and polynomials", c("B0", "B1", "B2", "B3"), function(x, p) p[1] + p[2] * x + p[3] * x^2 + p[4] * x^3, "Y = B0 + B1*X + B2*X^2 + B3*X^3",
    function(S) list(unname(coef(lm(S$my ~ S$ux + I(S$ux^2) + I(S$ux^3)))))),
  quartic = eq("Fourth order polynomial", "Lines and polynomials", c("B0", "B1", "B2", "B3", "B4"), function(x, p) p[1] + p[2] * x + p[3] * x^2 + p[4] * x^3 + p[5] * x^4, "Y = B0 + B1*X + B2*X^2 + B3*X^3 + B4*X^4",
    function(S) list(unname(coef(lm(S$my ~ S$ux + I(S$ux^2) + I(S$ux^3) + I(S$ux^4)))))),
  segmental = eq("Segmental linear regression (two lines)", "Lines and polynomials", c("Y0", "Slope1", "Slope2", "X0"),
    function(x, p) ifelse(x < p[4], p[1] + p[2] * (x - p[4]), p[1] + p[3] * (x - p[4])), "Y = Y0 + Slope1 * (X - X0) for X < X0, else Y0 + Slope2 * (X - X0)",
    function(S) list()),
  power = eq("Power series (Y = A * X^B)", "Lines and polynomials", c("A", "B"), function(x, p) p[1] * x^p[2], "Y = A * X^B",
    function(S) { ok <- S$ux > 0 & S$my > 0; if (sum(ok) >= 2) { b <- coef(lm(log(S$my[ok]) ~ log(S$ux[ok]))); list(c(exp(b[[1]]), b[[2]])) } else list(c(S$hi, 1)) }),
  # ---------------------------------------------------------------- peaks and sigmoids
  gaussian = eq("Gaussian (bell-shaped)", "Peaks and sigmoids", c("Amplitude", "Mean", "SD"),
    function(x, p) p[1] * exp(-0.5 * ((x - p[2]) / p[3])^2), "Y = Amplitude * exp(-0.5 * ((X - Mean) / SD)^2)",
    function(S) list(c(S$hi, S$ymax_x, S$rng / 4), c(S$hi, S$ymax_x, S$rng / 8))),
  lorentzian = eq("Lorentzian", "Peaks and sigmoids", c("Amplitude", "Center", "Width"),
    function(x, p) p[1] / (1 + ((x - p[2]) / p[3])^2), "Y = Amplitude / (1 + ((X - Center) / Width)^2)",
    function(S) list(c(S$hi, S$ymax_x, S$rng / 8))),
  cumulative_gaussian = eq("Cumulative Gaussian", "Peaks and sigmoids", c("Amplitude", "Mean", "SD"),
    function(x, p) p[1] * pnorm(x, p[2], abs(p[3])), "Y = Amplitude * (cumulative normal distribution at X with Mean and SD)",
    function(S) list(c(S$hi, S$mid, S$rng / 4))),
  boltzmann = eq("Boltzmann sigmoid", "Peaks and sigmoids", c("Bottom", "Top", "V50", "Slope"),
    function(x, p) p[1] + (p[2] - p[1]) / (1 + exp((p[3] - x) / p[4])), "Y = Bottom + (Top - Bottom) / (1 + exp((V50 - X) / Slope))",
    function(S) lapply(c(10, 5), function(d) c(S$lo, S$hi, S$mid, (if (S$rising) 1 else -1) * S$rng / d))),
  sine = eq("Sine wave", "Peaks and sigmoids", c("Amplitude", "Wavelength", "PhaseShift", "Baseline"),
    function(x, p) p[1] * sin(2 * pi * x / p[2] + p[3]) + p[4], "Y = Amplitude * sin(2*pi*X / Wavelength + PhaseShift) + Baseline",
    function(S) unlist(lapply(c(1, 0.5, 1 / 3, 0.25), function(f) lapply(c(0, pi / 2, pi, 3 * pi / 2), function(ph) c((S$hi - S$lo) / 2, S$rng * f, ph, mean(S$my)))), recursive = FALSE))
)
# the segmental start above is awkward; replace with a clear version
cf_models$segmental$start <- function(S) lapply(c(0.33, 0.5, 0.67), function(f) {
  x0 <- S$x0 + f * S$rng; y0 <- approx(S$ux, S$my, x0, ties = mean)$y
  l <- S$ux < x0; r <- !l
  s1 <- if (sum(l) >= 2) coef(lm(S$my[l] ~ S$ux[l]))[[2]] else 0
  s2 <- if (sum(r) >= 2) coef(lm(S$my[r] ~ S$ux[r]))[[2]] else 0
  c(y0, s1, s2, x0) })


# ---------------------------------------------------------------- more standard equations (v0.9.1)
# `constants`: parameters that are normally known and held constant (the app fills them in; the user can change them)
more <- list(
  ec_anything = eq("log(agonist) vs. response — find ECanything (F held constant)", "Dose-response: stimulation", c("Bottom", "Top", "LogECF", "HillSlope", "F"),
    function(x, p) { lec50 <- p[3] - (1 / p[4]) * log10(p[5] / (100 - p[5])); p[1] + (p[2] - p[1]) / (1 + 10^((lec50 - x) * p[4])) },
    "Y = Bottom + (Top - Bottom) / (1 + 10^((LogEC50 - X) * HillSlope)), LogEC50 = LogECF - (1/HillSlope) * log10(F / (100 - F))",
    function(S) lapply(c(0.7, 1, 1.5), function(h) c(S$lo, S$hi, S$mid + (if (S$rising) 0.6 else -0.6) / h, if (S$rising) h else -h, 80))),
  bell_shaped = eq("Bell-shaped dose-response (log X)", "Dose-response: special", c("Dip", "Plateau1", "Plateau2", "LogEC50_1", "LogEC50_2", "nH1", "nH2"),
    function(x, p) p[1] + (p[2] - p[1]) / (1 + 10^((p[4] - x) * p[6])) + (p[3] - p[1]) / (1 + 10^((x - p[5]) * p[7])),
    "Y = Dip + (Plateau1 - Dip) / (1 + 10^((LogEC50_1 - X) * nH1)) + (Plateau2 - Dip) / (1 + 10^((X - LogEC50_2) * nH2))",
    function(S) list(c(S$hi, S$lo, S$lo, S$ymax_x - S$rng / 4, S$ymax_x + S$rng / 4, 1, 1), c(S$lo, S$hi, S$hi, S$x0 + S$rng / 3, S$x0 + 2 * S$rng / 3, -1, -1))),
  comp_one_site_ki = eq("Competitive binding, one site — fit logKi (hot ligand nM and Kd held constant)", "Binding: competitive", c("Bottom", "Top", "logKi", "HotNM", "HotKdNM"),
    function(x, p) p[1] + (p[2] - p[1]) / (1 + 10^(x - log10(10^p[3] * (1 + p[4] / p[5])))),
    "Y = Bottom + (Top - Bottom) / (1 + 10^(X - LogEC50)), LogEC50 = log10(10^logKi * (1 + HotNM / HotKdNM))",
    function(S) list(c(S$lo, S$hi, S$mid - 0.3, 1, 1), c(S$hi, S$lo, S$mid - 0.3, 1, 1))),
  assoc_kinetics = eq("Association kinetics, one ligand concentration (HotNM held constant)", "Binding: kinetics", c("Kon", "Koff", "Bmax", "HotNM"),
    function(x, p) { kob <- p[4] * 1e-9 * p[1] + p[2]; kd <- p[2] / p[1]; ymax <- p[3] * p[4] / (p[4] + kd * 1e9); ymax * (1 - exp(-kob * x)) },
    "Y = Ymax * (1 - exp(-Kob * X)), Kob = HotNM * 1e-9 * Kon + Koff, Ymax = Bmax * HotNM / (HotNM + Koff/Kon * 1e9)",
    function(S) lapply(c(1, 3, 10), function(m) { k <- m / S$rng; c(k / 2 / 1e-9, k / 2, S$hi * 2, 1) })),
  dissociation = eq("Dissociation kinetics, one phase", "Binding: kinetics", c("Y0", "NS", "K"),
    function(x, p) (p[1] - p[2]) * exp(-p[3] * x) + p[2], "Y = (Y0 - NS) * exp(-K * X) + NS",
    function(S) lapply(c(1, 3, 10), function(m) c(S$y0, S$yn, m / S$rng)),
    function(p, xlog) list(c("Half-life", "ln2_over", 3))),
  kcat = eq("Michaelis-Menten with kcat (enzyme concentration Et held constant)", "Enzyme kinetics", c("kcat", "Km", "Et"),
    function(x, p) p[3] * p[1] * x / (p[2] + x), "Y = Et * kcat * X / (Km + X)",
    function(S) list(c(S$hi * 1.2, max(S$mid, 1e-9), 1))),
  enz_competitive = eq("Competitive enzyme inhibition (inhibitor concentration I held constant)", "Enzyme kinetics", c("Vmax", "Km", "Ki", "I"),
    function(x, p) p[1] * x / (p[2] * (1 + p[4] / p[3]) + x), "Y = Vmax * X / (Km * (1 + I/Ki) + X)",
    function(S) list(c(S$hi * 1.2, max(S$mid, 1e-9) / 2, 1, 0))),
  enz_noncompetitive = eq("Noncompetitive enzyme inhibition (I held constant)", "Enzyme kinetics", c("Vmax", "Km", "Ki", "I"),
    function(x, p) (p[1] / (1 + p[4] / p[3])) * x / (p[2] + x), "Y = (Vmax / (1 + I/Ki)) * X / (Km + X)",
    function(S) list(c(S$hi * 1.2, max(S$mid, 1e-9), 1, 0))),
  enz_uncompetitive = eq("Uncompetitive enzyme inhibition (I held constant)", "Enzyme kinetics", c("Vmax", "Km", "Ki", "I"),
    function(x, p) { f <- 1 + p[4] / p[3]; (p[1] / f) * x / (p[2] / f + x) }, "Y = (Vmax / (1 + I/Ki)) * X / (Km / (1 + I/Ki) + X)",
    function(S) list(c(S$hi * 1.2, max(S$mid, 1e-9), 1, 0))),
  exp_plateau = eq("Exponential plateau (growth to a maximum)", "Exponential", c("YM", "Y0", "K"),
    function(x, p) p[1] - (p[1] - p[2]) * exp(-p[3] * x), "Y = YM - (YM - Y0) * exp(-K * X)",
    function(S) lapply(c(1, 3, 10), function(m) c(S$yn, S$y0, m / S$rng))),
  exp_growth_doubling = eq("Exponential growth with doubling time", "Exponential", c("Y0", "Doubling"),
    function(x, p) p[1] * 2^(x / p[2]), "Y = Y0 * 2^(X / Doubling)",
    function(S) { y0 <- if (S$y0 > 0) S$y0 else max(1e-6, S$hi / 100); lapply(c(0.5, 1, 2), function(m) c(y0, S$rng / max(m * log2(max(S$hi / y0, 1.01)), 1e-6))) }),
  plateau_decay = eq("Plateau followed by one-phase decay", "Exponential", c("X0", "Y0", "Plateau", "K"),
    function(x, p) ifelse(x < p[1], p[2], p[3] + (p[2] - p[3]) * exp(-p[4] * (x - p[1]))), "Y = Y0 for X < X0, else Plateau + (Y0 - Plateau) * exp(-K * (X - X0))",
    function(S) lapply(c(0.1, 0.25, 0.4), function(f) c(S$x0 + f * S$rng, S$y0, S$yn, 5 / S$rng))),
  plateau_assoc = eq("Plateau followed by one-phase association", "Exponential", c("X0", "Y0", "Plateau", "K"),
    function(x, p) ifelse(x < p[1], p[2], p[2] + (p[3] - p[2]) * (1 - exp(-p[4] * (x - p[1])))), "Y = Y0 for X < X0, else Y0 + (Plateau - Y0) * (1 - exp(-K * (X - X0)))",
    function(S) lapply(c(0.1, 0.25, 0.4), function(f) c(S$x0 + f * S$rng, S$y0, S$yn, 5 / S$rng))),
  three_phase_decay = eq("Three-phase decay", "Exponential", c("Y0", "Plateau", "PercentFast", "PercentSlow", "KFast", "KMedium", "KSlow"),
    function(x, p) { sp <- p[1] - p[2]; p[2] + sp * p[3] / 100 * exp(-p[5] * x) + sp * (100 - p[3] - p[4]) / 100 * exp(-p[6] * x) + sp * p[4] / 100 * exp(-p[7] * x) },
    "Y = Plateau + SpanFast*exp(-KFast*X) + SpanMedium*exp(-KMedium*X) + SpanSlow*exp(-KSlow*X)",
    function(S) list(c(S$y0, S$yn, 33, 33, 30 / S$rng, 5 / S$rng, 1 / S$rng))),
  semilog_x = eq("Semi-log line (Y = Intercept + Slope × log10 X)", "Lines and polynomials", c("Intercept", "Slope"),
    function(x, p) p[1] + p[2] * log10(x), "Y = Intercept + Slope * log10(X)",
    function(S) { ok <- S$ux > 0; if (sum(ok) >= 2) list(unname(coef(lm(S$my[ok] ~ log10(S$ux[ok]))))) else list(c(S$y0, 1)) }),
  semilog_y = eq("Semi-log line, Y on a log scale (Y = 10^(Intercept + Slope × X))", "Lines and polynomials", c("Intercept", "Slope"),
    function(x, p) 10^(p[1] + p[2] * x), "Y = 10^(Intercept + Slope * X)",
    function(S) { ok <- S$my > 0; if (sum(ok) >= 2) list(unname(coef(lm(log10(S$my[ok]) ~ S$ux[ok])))) else list(c(0, 0.1)) }),
  log_line = eq("Logarithmic (Y = A + B × ln X)", "Lines and polynomials", c("A", "B"),
    function(x, p) p[1] + p[2] * log(x), "Y = A + B * ln(X)",
    function(S) { ok <- S$ux > 0; if (sum(ok) >= 2) list(unname(coef(lm(S$my[ok] ~ log(S$ux[ok]))))) else list(c(S$y0, 1)) }),
  power_offset = eq("Power series with offset (Y = A × X^B + C)", "Lines and polynomials", c("A", "B", "C"),
    function(x, p) p[1] * x^p[2] + p[3], "Y = A * X^B + C",
    function(S) lapply(c(0.5, 1, 2), function(b) c((S$hi - S$lo) / max(S$x1^b, 1e-9), b, S$lo))),
  quintic = eq("Fifth order polynomial", "Lines and polynomials", c("B0", "B1", "B2", "B3", "B4", "B5"),
    function(x, p) p[1] + p[2] * x + p[3] * x^2 + p[4] * x^3 + p[5] * x^4 + p[6] * x^5, "Y = B0 + B1*X + … + B5*X^5",
    function(S) list(unname(coef(lm(S$my ~ S$ux + I(S$ux^2) + I(S$ux^3) + I(S$ux^4) + I(S$ux^5)))))),
  gaussian_baseline = eq("Gaussian with baseline", "Peaks and sigmoids", c("Baseline", "Amplitude", "Mean", "SD"),
    function(x, p) p[1] + p[2] * exp(-0.5 * ((x - p[3]) / p[4])^2), "Y = Baseline + Amplitude * exp(-0.5 * ((X - Mean) / SD)^2)",
    function(S) list(c(S$lo, S$hi - S$lo, S$ymax_x, S$rng / 6), c(S$lo, S$hi - S$lo, S$ymax_x, S$rng / 12))),
  gaussian_sum = eq("Sum of two Gaussians", "Peaks and sigmoids", c("Amplitude1", "Mean1", "SD1", "Amplitude2", "Mean2", "SD2"),
    function(x, p) p[1] * exp(-0.5 * ((x - p[2]) / p[3])^2) + p[4] * exp(-0.5 * ((x - p[5]) / p[6])^2), "Y = Gaussian1 + Gaussian2",
    function(S) list(c(S$hi, S$x0 + S$rng / 3, S$rng / 8, S$hi / 2, S$x0 + 2 * S$rng / 3, S$rng / 8), c(S$hi, S$ymax_x, S$rng / 10, S$hi / 2, S$ymax_x + S$rng / 4, S$rng / 6))),
  lognormal_peak = eq("Lognormal peak", "Peaks and sigmoids", c("Amplitude", "GeoMean", "GeoSD"),
    function(x, p) (p[1] / x) * exp(-0.5 * (log(x / p[2]) / log(p[3]))^2), "Y = (Amplitude / X) * exp(-0.5 * (ln(X / GeoMean) / ln(GeoSD))^2)",
    function(S) list(c(S$hi * max(S$ymax_x, 1e-9), max(S$ymax_x, 1e-9), 2), c(S$hi * max(S$ymax_x, 1e-9), max(S$ymax_x, 1e-9), 1.5))),
  weibull_cdf = eq("Weibull cumulative", "Peaks and sigmoids", c("Top", "Lambda", "K"),
    function(x, p) p[1] * (1 - exp(-(pmax(x, 0) / p[2])^p[3])), "Y = Top * (1 - exp(-(X / Lambda)^K))",
    function(S) lapply(c(1, 2, 4), function(k) c(S$hi, max(S$mid, 1e-9), k))),
  damped_sine = eq("Damped sine wave", "Peaks and sigmoids", c("Amplitude", "Wavelength", "PhaseShift", "K", "Baseline"),
    function(x, p) p[1] * exp(-p[4] * x) * sin(2 * pi * x / p[2] + p[3]) + p[5], "Y = Amplitude * exp(-K * X) * sin(2*pi*X / Wavelength + PhaseShift) + Baseline",
    function(S) unlist(lapply(c(1, 0.5, 1 / 3, 0.25), function(f) lapply(c(0, pi / 2, pi, 3 * pi / 2), function(ph) c((S$hi - S$lo) / 2, S$rng * f, ph, 1 / S$rng, mean(S$my)))), recursive = FALSE))
)
more$ec_anything$constants <- list(F = 80)
more$comp_one_site_ki$constants <- list(HotNM = 1, HotKdNM = 1)
more$assoc_kinetics$constants <- list(HotNM = 1)
more$kcat$constants <- list(Et = 1)
for (k in c("enz_competitive", "enz_noncompetitive", "enz_uncompetitive")) more[[k]]$constants <- list(I = 0)
more$ec_anything$derived <- function(p, xlog) list(c(if (xlog) "ECF" else "10^LogECF", "exp10", 3))
more$comp_one_site_ki$derived <- function(p, xlog) list(c("Ki", "exp10", 3))
more$assoc_kinetics$derived <- function(p, xlog) list(c("Kd (M)", "ratio_koff_kon", 2, 1))
cf_models <- c(cf_models, more)

# a user's own equation: "Y = A * exp(-K * X) + C"; parameters are the names other than X
cf_custom <- function(txt, starts = NULL) {
  txt <- trimws(sub("^\\s*Y\\s*=", "", txt))
  if (!nzchar(txt)) stop("Write an equation, for example  Y = A * exp(-K * X) + C")
  ex <- tryCatch(parse(text = txt)[[1]], error = function(e) stop("Could not read the equation: ", conditionMessage(e)))
  check_names(ex, SAFE_MATH, "equation")  # a file can carry an equation: only arithmetic and maths functions may run
  fns <- c(all.names(ex, functions = TRUE)); vars <- all.vars(ex)
  params <- setdiff(vars, c("X", "x", "pi", "e"))
  if (!length(params)) stop("The equation has no parameters to fit (names other than X)")
  f <- function(x, p) { env <- as.list(setNames(p, params)); env$X <- x; env$x <- x; env$e <- exp(1); r <- eval(ex, env, safe_math_env()); if (length(r) == 1) rep(r, length(x)) else r }
  eq(paste0("Your equation: Y = ", txt), "Your own", params, f, paste("Y =", txt),
     function(S) { s0 <- num(starts %||% list()); base <- vapply(seq_along(params), function(i) if (i <= length(s0) && is.finite(s0[i])) s0[i] else 1, 0)
       list(base, base * 0.1 + (base == 0), base * 10) })
}

cf_derived <- function(kind, est, lo, hi, pars) {
  tr <- switch(kind, exp10 = function(v) 10^v, ln2_over = function(v) ln2 / v, inv = function(v) 1 / v, NULL)
  if (!is.null(tr)) { a <- tr(lo); b <- tr(hi); return(list(estimate = tr(est), ci_low = min(a, b), ci_high = max(a, b))) }
  NULL
}

# ------------------------------------------------------------------------------------------------ the fitting engine

# parameter layout across data sets: constant (no entry), shared (one entry) or per data set (one per set)
cf_layout <- function(np, ns, cons, setvals = NULL) {
  idx <- matrix(NA_integer_, ns, np); fixed <- matrix(NA_real_, ns, np); k <- 0
  for (j in seq_len(np)) {
    m <- cons[[j]]$mode %||% "fit"
    if (m == "constant") fixed[, j] <- as.numeric(cons[[j]]$value %||% 0)
    else if (m == "setname") {
      # a constant that differs per data set, read from the data set's name (e.g. "10 µM" -> 10)
      v <- setvals %||% rep(NA_real_, ns)
      if (any(!is.finite(v))) stop("To take ", cons[[j]]$param %||% "a constant", " from the data set names, every data set name must contain a number")
      fixed[, j] <- v
    }
    else if (m == "shared" && ns > 1) { k <- k + 1; idx[, j] <- k }
    else for (s in seq_len(ns)) { k <- k + 1; idx[s, j] <- k }
  }
  list(idx = idx, fixed = fixed, k = k)
}
cf_pars <- function(theta, L, s) { p <- L$fixed[s, ]; e <- !is.na(L$idx[s, ]); p[e] <- theta[L$idx[s, e]]; p }
setname_values <- function(pts) vapply(pts, function(p) { m <- regmatches(p$name, regexpr("-?[0-9]*\\.?[0-9]+([eE][-+]?[0-9]+)?", p$name)); if (length(m)) as.numeric(m) else NA_real_ }, 0)

cf_weights <- function(pts, scheme) {
  lapply(pts, function(p) {
    w <- switch(scheme %||% "none",
      none = rep(1, length(p$y)),
      y2 = 1 / pmax(p$y^2, 1e-12),
      y = 1 / pmax(abs(p$y), 1e-12),
      x2 = 1 / pmax(p$x^2, 1e-12),
      sd = { sds <- tapply(p$y, p$x, sd); v <- sds[as.character(p$x)]; if (any(!is.finite(v) | v <= 0)) stop("Weighting by 1/SD² needs at least two replicates with some scatter at every X"); 1 / v^2 },
      rep(1, length(p$y)))
    unname(w)
  })
}

cf_jac <- function(fun, theta) {
  f0 <- fun(theta)
  J <- matrix(0, length(f0), length(theta))
  for (k in seq_along(theta)) { h <- 1e-6 * max(abs(theta[k]), 1e-3); t1 <- theta; t1[k] <- t1[k] + h; t2 <- theta; t2[k] <- t2[k] - h; J[, k] <- (fun(t1) - fun(t2)) / (2 * h) }
  J
}

# fit one equation to one or more data sets at once, honouring constant and shared parameters
cf_fit_global <- function(M, pts, cons, wts, bounds = NULL) {
  ns <- length(pts); np <- length(M$params)
  L <- cf_layout(np, ns, cons, setname_values(pts))
  if (L$k == 0) stop("Every parameter is held constant: there is nothing to fit")
  y <- unlist(lapply(pts, `[[`, "y")); w <- unlist(wts)
  nobs <- length(y)
  if (nobs <= L$k) stop("There are more parameters (", L$k, ") than data points (", nobs, ")")
  fall <- function(theta) unlist(lapply(seq_len(ns), function(s) M$f(pts[[s]]$x, cf_pars(theta, L, s))))
  wss <- function(theta) { r <- (y - fall(theta)); v <- sum(w * r^2); if (is.finite(v)) v else 1e300 }
  # starting values: each data set's own guesses; shared ones averaged; a few alternatives
  per <- lapply(pts, function(p) M$start(cf_summary(p$x, p$y)))
  nst <- max(vapply(per, length, 1L))
  starts <- lapply(seq_len(nst), function(i) {
    th <- numeric(L$k)
    for (j in seq_len(np)) for (s in seq_len(ns)) if (!is.na(L$idx[s, j])) {
      g <- per[[s]][[min(i, length(per[[s]]))]][j]
      k <- L$idx[s, j]; th[k] <- if (L$idx[1, j] == L$idx[ns, j] && ns > 1) mean(vapply(per, function(ps) ps[[min(i, length(ps))]][j], 0)) else g
    }
    th[!is.finite(th)] <- 1; th })
  lower <- rep(-Inf, L$k); upper <- rep(Inf, L$k)
  for (j in seq_len(np)) { b <- bounds[[j]]; if (!is.null(b)) for (s in seq_len(ns)) if (!is.na(L$idx[s, j])) { if (is.finite(b[1])) lower[L$idx[s, j]] <- b[1]; if (is.finite(b[2])) upper[L$idx[s, j]] <- b[2] } }
  bounded <- any(is.finite(lower) | is.finite(upper))
  best <- NULL
  for (st in starts) {
    st <- pmin(pmax(st, ifelse(is.finite(lower), lower + 1e-9 * (1 + abs(lower)), -Inf)), ifelse(is.finite(upper), upper - 1e-9 * (1 + abs(upper)), Inf))
    th <- tryCatch({
      fit <- if (bounded) nls(y ~ fall(theta), start = list(theta = st), weights = w, algorithm = "port", lower = lower, upper = upper, control = nls.control(maxiter = 1000, warnOnly = FALSE))
             else nls(y ~ fall(theta), start = list(theta = st), weights = w, control = nls.control(maxiter = 1000, minFactor = 1e-10))
      unname(coef(fit))
    }, error = function(e) NULL)
    if (is.null(th)) {
      o <- tryCatch(if (bounded) optim(st, wss, method = "L-BFGS-B", lower = lower, upper = upper) else optim(st, wss, method = "Nelder-Mead", control = list(maxit = 20000, reltol = 1e-14)), error = function(e) NULL)
      if (!is.null(o)) {
        th <- tryCatch(unname(coef(if (bounded) nls(y ~ fall(theta), start = list(theta = o$par), weights = w, algorithm = "port", lower = lower, upper = upper) else nls(y ~ fall(theta), start = list(theta = o$par), weights = w, control = nls.control(maxiter = 1000, minFactor = 1e-12)))),
                       error = function(e) o$par)
      }
    }
    if (!is.null(th) && is.finite(wss(th)) && (is.null(best) || wss(th) < wss(best) - 1e-12 * abs(wss(best)))) best <- th
  }
  if (is.null(best)) stop("The curve fit did not converge. Try another equation, hold a parameter constant, or check the X values (dose-response models on log X need “fit against log(X)”).")
  ss <- wss(best); df <- nobs - L$k
  J <- cf_jac(fall, best)
  JW <- J * sqrt(w)
  V <- tryCatch(solve(crossprod(JW)) * (ss / max(df, 1)), error = function(e) matrix(NA_real_, L$k, L$k))
  ambiguous <- any(!is.finite(diag(V))) || any(diag(V) < 0)
  list(theta = best, V = V, ss = ss, df = df, nobs = nobs, L = L, fall = fall, ambiguous = ambiguous, M = M)
}

# runs test (Wald-Wolfowitz): are there too few runs of residuals with the same sign?
cf_runs <- function(x, r) {
  s <- sign(r[order(x)]); s <- s[s != 0]
  n1 <- sum(s > 0); n2 <- sum(s < 0); if (n1 == 0 || n2 == 0) return(list(runs = 1, p = NA_real_))
  runs <- 1 + sum(diff(s) != 0)
  pr <- function(R) { # probability of exactly R runs
    if (R %% 2 == 0) { k <- R / 2; 2 * choose(n1 - 1, k - 1) * choose(n2 - 1, k - 1) }
    else { k <- (R - 1) / 2; choose(n1 - 1, k) * choose(n2 - 1, k - 1) + choose(n1 - 1, k - 1) * choose(n2 - 1, k) } }
  p <- sum(vapply(2:runs, pr, 0)) / choose(n1 + n2, n1)
  list(runs = runs, p = min(1, p))
}

cf_interp <- function(fun, xs, ys, back) {
  g <- seq(min(xs), max(xs), length.out = 2000); fy <- fun(g)
  vapply(ys, function(yv) {
    d <- fy - yv; k <- which(diff(sign(d)) != 0)[1]
    if (is.na(k)) return(NA_real_)
    back(tryCatch(uniroot(function(x) fun(x) - yv, c(g[k], g[k + 1]))$root, error = function(e) g[k]))
  }, 0)
}

aicc <- function(ss, n, k) { K <- k + 1; n * log(ss / n) + 2 * K + 2 * K * (K + 1) / max(n - K - 1, 1) }

cf_report <- function(G, pts, xlog, grid, back, unknowns, bands) {
  M <- G$M; L <- G$L; ns <- length(pts); tq <- qt(0.975, max(G$df, 1))
  se_theta <- sqrt(pmax(diag(G$V), 0))
  res <- lapply(seq_len(ns), function(s) {
    p <- pts[[s]]; est <- cf_pars(G$theta, L, s)
    params <- lapply(seq_along(M$params), function(j) {
      k <- L$idx[s, j]
      if (is.na(k)) return(list(name = M$params[j], estimate = est[j], se = NULL, ci_low = NULL, ci_high = NULL, constant = TRUE))
      se <- se_theta[k]
      list(name = M$params[j], estimate = est[j], se = if (is.finite(se)) se else NULL, ci_low = if (is.finite(se)) est[j] - tq * se else NULL, ci_high = if (is.finite(se)) est[j] + tq * se else NULL,
           shared = ns > 1 && L$idx[1, j] == L$idx[ns, j])
    })
    if (!is.null(M$derived)) for (dv in M$derived(est, xlog)) {
      kind <- dv[2]; j <- as.integer(dv[3])
      if (kind == "span") { params[[length(params) + 1]] <- list(name = dv[1], estimate = est[as.integer(dv[4])] - est[j], derived = TRUE); next }
      if (kind == "ratio_koff_kon") { params[[length(params) + 1]] <- list(name = dv[1], estimate = est[j] / est[as.integer(dv[4])], derived = TRUE); next }
      if (kind == "logec50_5pl") { lx <- est[j]; h <- est[as.integer(dv[4])]; sS <- est[as.integer(dv[5])]; params[[length(params) + 1]] <- list(name = dv[1], estimate = lx - (1 / h) * log10(2^(1 / sS) - 1), derived = TRUE); next }
      pj <- params[[j]]
      d <- cf_derived(kind, pj$estimate, pj$ci_low %||% NA_real_, pj$ci_high %||% NA_real_)
      if (!is.null(d)) params[[length(params) + 1]] <- c(list(name = dv[1], derived = TRUE), d)
    }
    fun1 <- function(xx) M$f(xx, est)
    fit_y <- fun1(p$x); r <- p$y - fit_y
    ss_res <- sum(r^2); ss_tot <- sum((p$y - mean(p$y))^2)
    curve <- list(x = back(grid), y = fun1(grid))
    if (isTRUE(bands) && !G$ambiguous) {
      # delta method: variance of the curve from the parameters' covariance
      gfun <- function(theta) M$f(grid, cf_pars(theta, L, s))
      Jg <- cf_jac(gfun, G$theta)
      v <- rowSums((Jg %*% G$V) * Jg); s2 <- G$ss / max(G$df, 1)
      curve$lo <- curve$y - tq * sqrt(pmax(v, 0)); curve$hi <- curve$y + tq * sqrt(pmax(v, 0))
      curve$plo <- curve$y - tq * sqrt(pmax(v, 0) + s2); curve$phi <- curve$y + tq * sqrt(pmax(v, 0) + s2)
    }
    nk <- sum(!is.na(L$idx[s, ]) & !(ns > 1 & L$idx[1, ] == L$idx[ns, ]))
    dfs <- if (ns == 1) G$df else length(p$y) - nk
    list(name = p$name, n = length(p$y), params = params, r2 = 1 - ss_res / ss_tot, syx = sqrt(ss_res / max(dfs, 1)), df = dfs, ss = ss_res,
         curve = curve, residuals = list(x = back(p$x), y = r), runs = cf_runs(p$x, r),
         ambiguous = G$ambiguous,
         interpolated = if (length(unknowns)) list(y = as.list(unknowns), x = as.list(cf_interp(fun1, p$x, unknowns, back))) else NULL)
  })
  res
}

cf_rcode <- function(M, pts, xlog, cons, weighting, custom, est0 = NULL) {
  body_txt <- if (!is.null(custom)) sub("^\\s*Y\\s*=\\s*", "", custom) else {
    b <- deparse1(body(M$f)); for (i in rev(seq_along(M$params))) b <- gsub(paste0("p[", i, "]"), M$params[i], b, fixed = TRUE); gsub("\\bx\\b", "X", b, perl = TRUE) }
  head <- paste0("# ", M$label, "\n# ", M$formula, "\n")
  w <- switch(weighting %||% "none", y2 = ", weights = 1 / Y^2", y = ", weights = 1 / abs(Y)", x2 = ", weights = 1 / X^2", sd = ", weights = w  # 1/SD^2 at each X", "")
  consts <- Filter(function(i) (cons[[i]]$mode %||% "fit") == "constant", seq_along(M$params))
  fitp <- setdiff(seq_along(M$params), consts)
  fitline <- paste0("fit <- nls(Y ~ ", body_txt_c(body_txt, M$params, consts, cons), ",\n           start = list(", paste(paste0(M$params[fitp], " = ", if (length(est0) == length(M$params)) signif(est0[fitp], 4) else 1), collapse = ", "), ")", w, ")\nsummary(fit)\nconfint.default(fit)\n")
  data <- paste(vapply(pts, function(p) paste0("\n# ", p$name, "\nX <- ", vec_code(signif(p$x, 6)), if (xlog) "  # log10 of the X values" else "", "\nY <- ", vec_code(p$y), "\n", fitline), ""), collapse = "")
  paste0(head, data,
         if (any(vapply(cons, function(c) identical(c$mode, "shared"), TRUE))) "# Shared parameters: Tessera fits all data sets together, with one value of each shared parameter\n" else "")
}

# the equation with constant parameters replaced by their values
body_txt_c <- function(b, params, consts, cons) { for (i in consts) b <- gsub(paste0("\\b", params[i], "\\b"), as.character(cons[[i]]$value %||% 0), b, perl = TRUE); b }

# --------------------------------------------------------------------------------------- entry point for "nonlinear"
curve_fit <- function(args, pts, xlog, grid, back, unknowns) {
  model <- args$model %||% "fpl"
  M <- if (model == "custom") cf_custom(args$equation %||% "", args$eqStarts) else cf_models[[model]]
  if (is.null(M)) stop("Unknown equation: ", model)
  np <- length(M$params)
  cin <- args$constraints %||% list()
  cons <- lapply(M$params, function(nm) { c0 <- Filter(function(c) identical(c$param, nm), cin); if (length(c0)) c0[[1]] else list(mode = "fit") })
  bounds <- lapply(cons, function(c) c(if (identical(c$mode, "gt")) as.numeric(c$value) else -Inf, if (identical(c$mode, "lt")) as.numeric(c$value) else Inf))
  for (j in seq_along(cons)) if (cons[[j]]$mode %in% c("gt", "lt")) cons[[j]]$mode <- "fit"
  wts <- cf_weights(pts, args$weighting)
  shared <- any(vapply(cons, function(c) identical(c$mode, "shared"), TRUE)) && length(pts) > 1
  bands <- !isFALSE(args$bands)
  out <- list(test_label = M$label, formula = M$formula, model = model, params_order = M$params, weighting = args$weighting %||% "none", global = shared)
  if (shared) {
    G <- cf_fit_global(M, pts, cons, wts, bounds)
    out$series <- cf_report(G, pts, xlog, grid, back, unknowns, bands)
    out$global_fit <- list(ss = G$ss, df = G$df, n = G$nobs)
  } else {
    fits <- list()
    out$series <- lapply(seq_along(pts), function(s) {
      G <- tryCatch(cf_fit_global(M, pts[s], cons, wts[s], bounds), error = function(e) e)
      if (inherits(G, "error")) return(list(name = pts[[s]]$name, error = conditionMessage(G)))
      fits[[s]] <<- G
      cf_report(G, pts[s], xlog, grid, back, unknowns, bands)[[1]]
    })
  }
  ok <- Filter(function(s) is.null(s$error), out$series)
  # does one curve fit all the data sets?
  if (length(ok) >= 2 && length(ok) == length(pts) && !shared) {
    allc <- lapply(cons, function(c) if (c$mode %in% c("constant", "setname")) c else list(mode = "shared"))
    g <- tryCatch(cf_fit_global(M, pts, allc, wts, bounds), error = function(e) NULL)
    if (!is.null(g)) {
      ss_sep <- sum(vapply(fits, function(G) G$ss, 0)); df_sep <- sum(vapply(fits, function(G) G$df, 0))
      Fv <- ((g$ss - ss_sep) / (g$df - df_sep)) / (ss_sep / df_sep)
      if (is.finite(Fv) && g$df > df_sep) out$comparison <- list(curves = list(F = Fv, df1 = g$df - df_sep, df2 = df_sep, p = pf(Fv, g$df - df_sep, df_sep, lower.tail = FALSE)))
    }
  }
  # chosen comparison
  cmp <- args$compare %||% list()
  if (identical(cmp$kind, "param") && length(pts) >= 2 && !is.null(cmp$param) && cmp$param %in% M$params) {
    j <- match(cmp$param, M$params)
    sep <- cons; sep[[j]] <- list(mode = "fit")
    sh <- cons; sh[[j]] <- list(mode = "shared")
    a <- tryCatch(cf_fit_global(M, pts, sep, wts, bounds), error = function(e) NULL)
    b <- tryCatch(cf_fit_global(M, pts, sh, wts, bounds), error = function(e) NULL)
    if (!is.null(a) && !is.null(b) && b$df > a$df) {
      Fv <- ((b$ss - a$ss) / (b$df - a$df)) / (a$ss / a$df)
      out$param_test <- list(param = cmp$param, F = Fv, df1 = b$df - a$df, df2 = a$df, p = pf(Fv, b$df - a$df, a$df, lower.tail = FALSE),
                             aicc_diff = aicc(b$ss, b$nobs, b$L$k) - aicc(a$ss, a$nobs, a$L$k))
    }
  }
  if (identical(cmp$kind, "model") && !is.null(cmp$model2)) {
    M2 <- if (cmp$model2 == "custom") cf_custom(cmp$equation2 %||% "") else cf_models[[cmp$model2]]
    if (!is.null(M2)) {
      free <- lapply(M2$params, function(x) list(mode = "fit"))
      out$model_test <- lapply(seq_along(pts), function(s) {
        A <- tryCatch(cf_fit_global(M, pts[s], cons, wts[s], bounds), error = function(e) NULL)
        B <- tryCatch(cf_fit_global(M2, pts[s], free, wts[s]), error = function(e) NULL)
        if (is.null(A) || is.null(B)) return(list(name = pts[[s]]$name, error = "One of the equations could not be fitted"))
        aA <- aicc(A$ss, A$nobs, A$L$k); aB <- aicc(B$ss, B$nobs, B$L$k)
        d <- aB - aA; probA <- 1 / (1 + exp(-0.5 * d))
        simple <- if (A$L$k <= B$L$k) A else B; complex <- if (A$L$k <= B$L$k) B else A
        Ft <- if (complex$L$k > simple$L$k && simple$ss >= complex$ss) { Fv <- ((simple$ss - complex$ss) / (simple$df - complex$df)) / (complex$ss / complex$df); list(F = Fv, df1 = simple$df - complex$df, df2 = complex$df, p = pf(Fv, simple$df - complex$df, complex$df, lower.tail = FALSE), simpler = if (identical(simple, A)) "A" else "B") } else NULL
        list(name = pts[[s]]$name, ss_a = A$ss, ss_b = B$ss, k_a = A$L$k, k_b = B$L$k, aicc_a = aA, aicc_b = aB, prob_a = probA, ftest = Ft,
             curve_b = list(x = back(grid), y = M2$f(grid, cf_pars(B$theta, B$L, 1))))
      })
      out$model2_label <- M2$label
    }
  }
  est0 <- if (length(ok)) vapply(ok[[1]]$params[seq_len(np)], function(q) as.numeric(q$estimate), 0) else NULL
  out$rcode <- cf_rcode(M, pts, xlog, cons, args$weighting, if (model == "custom") args$equation else NULL, est0)
  out
}

# list of equations for the app
curve_equations <- function(args) lapply(names(cf_models), function(k) list(v = k, label = cf_models[[k]]$label, group = cf_models[[k]]$group, params = cf_models[[k]]$params, formula = cf_models[[k]]$formula, constants = cf_models[[k]]$constants))
