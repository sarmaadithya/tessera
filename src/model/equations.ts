// The curve-fitting equation library (mirrors engine/curvefit.R).
export interface Equation { v: string; label: string; group: string; params: string[]; formula: string; constants?: Record<string, number> }

export const EQUATIONS: Equation[] = [
  {"v": "fpl", "label": "log(agonist) vs. response, variable slope (four parameters)", "group": "Dose-response: stimulation", "params": ["Bottom", "Top", "LogEC50", "HillSlope"], "formula": "Y = Bottom + (Top - Bottom) / (1 + 10^((LogEC50 - X) * HillSlope))"},
  {"v": "tpl", "label": "log(agonist) vs. response, Hill slope = 1 (three parameters)", "group": "Dose-response: stimulation", "params": ["Bottom", "Top", "LogEC50"], "formula": "Y = Bottom + (Top - Bottom) / (1 + 10^(LogEC50 - X))"},
  {"v": "fpl_norm", "label": "log(agonist) vs. normalized response, variable slope", "group": "Dose-response: stimulation", "params": ["LogEC50", "HillSlope"], "formula": "Y = 100 / (1 + 10^((LogEC50 - X) * HillSlope))"},
  {"v": "agonist_lin", "label": "Agonist vs. response (X not logged), variable slope", "group": "Dose-response: stimulation", "params": ["Bottom", "Top", "EC50", "HillSlope"], "formula": "Y = Bottom + (Top - Bottom) * X^HillSlope / (EC50^HillSlope + X^HillSlope)"},
  {"v": "fivepl", "label": "Asymmetric sigmoidal, five parameters (log X)", "group": "Dose-response: stimulation", "params": ["Bottom", "Top", "LogXb", "HillSlope", "S"], "formula": "Y = Bottom + (Top - Bottom) / (1 + 10^((LogXb - X) * HillSlope))^S"},
  {"v": "biphasic", "label": "Biphasic dose-response (log X)", "group": "Dose-response: stimulation", "params": ["Bottom", "Top", "Frac", "LogEC50_1", "LogEC50_2", "nH1", "nH2"], "formula": "Y = Bottom + (Top - Bottom) * (Frac / (1 + 10^((LogEC50_1 - X) * nH1)) + (1 - Frac) / (1 + 10^((LogEC50_2 - X) * nH2)))"},
  {"v": "inh_fpl", "label": "log(inhibitor) vs. response, variable slope (four parameters)", "group": "Dose-response: inhibition", "params": ["Bottom", "Top", "LogIC50", "HillSlope"], "formula": "Y = Bottom + (Top - Bottom) / (1 + 10^((X - LogIC50) * HillSlope))"},
  {"v": "inh_tpl", "label": "log(inhibitor) vs. response, Hill slope = 1 (three parameters)", "group": "Dose-response: inhibition", "params": ["Bottom", "Top", "LogIC50"], "formula": "Y = Bottom + (Top - Bottom) / (1 + 10^(X - LogIC50))"},
  {"v": "inh_norm", "label": "log(inhibitor) vs. normalized response, variable slope", "group": "Dose-response: inhibition", "params": ["LogIC50", "HillSlope"], "formula": "Y = 100 / (1 + 10^((X - LogIC50) * HillSlope))"},
  {"v": "inh_lin", "label": "Inhibitor vs. response (X not logged), variable slope", "group": "Dose-response: inhibition", "params": ["Bottom", "Top", "IC50", "HillSlope"], "formula": "Y = Bottom + (Top - Bottom) / (1 + (X / IC50)^HillSlope)"},
  {"v": "one_site_specific", "label": "One site — specific binding", "group": "Binding: saturation", "params": ["Bmax", "Kd"], "formula": "Y = Bmax * X / (Kd + X)"},
  {"v": "one_site_total", "label": "One site — total binding (specific + nonspecific)", "group": "Binding: saturation", "params": ["Bmax", "Kd", "NS", "Background"], "formula": "Y = Bmax * X / (Kd + X) + NS * X + Background"},
  {"v": "two_site_specific", "label": "Two sites — specific binding", "group": "Binding: saturation", "params": ["Bmax1", "Kd1", "Bmax2", "Kd2"], "formula": "Y = Bmax1 * X / (Kd1 + X) + Bmax2 * X / (Kd2 + X)"},
  {"v": "specific_hill", "label": "Specific binding with Hill slope", "group": "Binding: saturation", "params": ["Bmax", "Kd", "h"], "formula": "Y = Bmax * X^h / (Kd^h + X^h)"},
  {"v": "comp_two_site", "label": "Competitive binding, two sites (log X)", "group": "Binding: competitive", "params": ["Bottom", "Top", "Fraction", "LogIC50_1", "LogIC50_2"], "formula": "Y = Bottom + (Top - Bottom) * (Fraction / (1 + 10^(X - LogIC50_1)) + (1 - Fraction) / (1 + 10^(X - LogIC50_2)))"},
  {"v": "michaelis", "label": "Michaelis-Menten", "group": "Enzyme kinetics", "params": ["Vmax", "Km"], "formula": "Y = Vmax * X / (Km + X)"},
  {"v": "substrate_inhibition", "label": "Substrate inhibition", "group": "Enzyme kinetics", "params": ["Vmax", "Km", "Ki"], "formula": "Y = Vmax * X / (Km + X * (1 + X / Ki))"},
  {"v": "allosteric", "label": "Allosteric sigmoidal", "group": "Enzyme kinetics", "params": ["Vmax", "Khalf", "h"], "formula": "Y = Vmax * X^h / (Khalf^h + X^h)"},
  {"v": "exp_decay", "label": "One-phase decay", "group": "Exponential", "params": ["Y0", "Plateau", "K"], "formula": "Y = (Y0 - Plateau) * exp(-K * X) + Plateau"},
  {"v": "two_phase_decay", "label": "Two-phase decay", "group": "Exponential", "params": ["Y0", "Plateau", "PercentFast", "KFast", "KSlow"], "formula": "Y = Plateau + SpanFast * exp(-KFast * X) + SpanSlow * exp(-KSlow * X), SpanFast = (Y0 - Plateau) * PercentFast / 100"},
  {"v": "one_phase_assoc", "label": "One-phase association", "group": "Exponential", "params": ["Y0", "Plateau", "K"], "formula": "Y = Y0 + (Plateau - Y0) * (1 - exp(-K * X))"},
  {"v": "two_phase_assoc", "label": "Two-phase association", "group": "Exponential", "params": ["Y0", "Plateau", "PercentFast", "KFast", "KSlow"], "formula": "Y = Y0 + SpanFast * (1 - exp(-KFast * X)) + SpanSlow * (1 - exp(-KSlow * X))"},
  {"v": "exp_growth", "label": "Exponential growth", "group": "Exponential", "params": ["Y0", "K"], "formula": "Y = Y0 * exp(K * X)"},
  {"v": "logistic_growth", "label": "Logistic growth", "group": "Exponential", "params": ["YM", "Y0", "K"], "formula": "Y = YM * Y0 / ((YM - Y0) * exp(-K * X) + Y0)"},
  {"v": "gompertz", "label": "Gompertz growth", "group": "Exponential", "params": ["YM", "Y0", "K"], "formula": "Y = YM * (Y0 / YM)^exp(-K * X)"},
  {"v": "line", "label": "Straight line", "group": "Lines and polynomials", "params": ["Intercept", "Slope"], "formula": "Y = Intercept + Slope * X"},
  {"v": "quadratic", "label": "Second order polynomial (quadratic)", "group": "Lines and polynomials", "params": ["B0", "B1", "B2"], "formula": "Y = B0 + B1*X + B2*X^2"},
  {"v": "cubic", "label": "Third order polynomial (cubic)", "group": "Lines and polynomials", "params": ["B0", "B1", "B2", "B3"], "formula": "Y = B0 + B1*X + B2*X^2 + B3*X^3"},
  {"v": "quartic", "label": "Fourth order polynomial", "group": "Lines and polynomials", "params": ["B0", "B1", "B2", "B3", "B4"], "formula": "Y = B0 + B1*X + B2*X^2 + B3*X^3 + B4*X^4"},
  {"v": "segmental", "label": "Segmental linear regression (two lines)", "group": "Lines and polynomials", "params": ["Y0", "Slope1", "Slope2", "X0"], "formula": "Y = Y0 + Slope1 * (X - X0) for X < X0, else Y0 + Slope2 * (X - X0)"},
  {"v": "power", "label": "Power series (Y = A * X^B)", "group": "Lines and polynomials", "params": ["A", "B"], "formula": "Y = A * X^B"},
  {"v": "gaussian", "label": "Gaussian (bell-shaped)", "group": "Peaks and sigmoids", "params": ["Amplitude", "Mean", "SD"], "formula": "Y = Amplitude * exp(-0.5 * ((X - Mean) / SD)^2)"},
  {"v": "lorentzian", "label": "Lorentzian", "group": "Peaks and sigmoids", "params": ["Amplitude", "Center", "Width"], "formula": "Y = Amplitude / (1 + ((X - Center) / Width)^2)"},
  {"v": "cumulative_gaussian", "label": "Cumulative Gaussian", "group": "Peaks and sigmoids", "params": ["Amplitude", "Mean", "SD"], "formula": "Y = Amplitude * (cumulative normal distribution at X with Mean and SD)"},
  {"v": "boltzmann", "label": "Boltzmann sigmoid", "group": "Peaks and sigmoids", "params": ["Bottom", "Top", "V50", "Slope"], "formula": "Y = Bottom + (Top - Bottom) / (1 + exp((V50 - X) / Slope))"},
  {"v": "sine", "label": "Sine wave", "group": "Peaks and sigmoids", "params": ["Amplitude", "Wavelength", "PhaseShift", "Baseline"], "formula": "Y = Amplitude * sin(2*pi*X / Wavelength + PhaseShift) + Baseline"},
  {"v": "ec_anything", "label": "log(agonist) vs. response — find ECanything (F held constant)", "group": "Dose-response: stimulation", "params": ["Bottom", "Top", "LogECF", "HillSlope", "F"], "formula": "Y = Bottom + (Top - Bottom) / (1 + 10^((LogEC50 - X) * HillSlope)), LogEC50 = LogECF - (1/HillSlope) * log10(F / (100 - F))", "constants": {"F": 80}},
  {"v": "bell_shaped", "label": "Bell-shaped dose-response (log X)", "group": "Dose-response: special", "params": ["Dip", "Plateau1", "Plateau2", "LogEC50_1", "LogEC50_2", "nH1", "nH2"], "formula": "Y = Dip + (Plateau1 - Dip) / (1 + 10^((LogEC50_1 - X) * nH1)) + (Plateau2 - Dip) / (1 + 10^((X - LogEC50_2) * nH2))"},
  {"v": "comp_one_site_ki", "label": "Competitive binding, one site — fit logKi (hot ligand nM and Kd held constant)", "group": "Binding: competitive", "params": ["Bottom", "Top", "logKi", "HotNM", "HotKdNM"], "formula": "Y = Bottom + (Top - Bottom) / (1 + 10^(X - LogEC50)), LogEC50 = log10(10^logKi * (1 + HotNM / HotKdNM))", "constants": {"HotNM": 1, "HotKdNM": 1}},
  {"v": "assoc_kinetics", "label": "Association kinetics, one ligand concentration (HotNM held constant)", "group": "Binding: kinetics", "params": ["Kon", "Koff", "Bmax", "HotNM"], "formula": "Y = Ymax * (1 - exp(-Kob * X)), Kob = HotNM * 1e-9 * Kon + Koff, Ymax = Bmax * HotNM / (HotNM + Koff/Kon * 1e9)", "constants": {"HotNM": 1}},
  {"v": "dissociation", "label": "Dissociation kinetics, one phase", "group": "Binding: kinetics", "params": ["Y0", "NS", "K"], "formula": "Y = (Y0 - NS) * exp(-K * X) + NS"},
  {"v": "kcat", "label": "Michaelis-Menten with kcat (enzyme concentration Et held constant)", "group": "Enzyme kinetics", "params": ["kcat", "Km", "Et"], "formula": "Y = Et * kcat * X / (Km + X)", "constants": {"Et": 1}},
  {"v": "enz_competitive", "label": "Competitive enzyme inhibition (inhibitor concentration I held constant)", "group": "Enzyme kinetics", "params": ["Vmax", "Km", "Ki", "I"], "formula": "Y = Vmax * X / (Km * (1 + I/Ki) + X)", "constants": {"I": 0}},
  {"v": "enz_noncompetitive", "label": "Noncompetitive enzyme inhibition (I held constant)", "group": "Enzyme kinetics", "params": ["Vmax", "Km", "Ki", "I"], "formula": "Y = (Vmax / (1 + I/Ki)) * X / (Km + X)", "constants": {"I": 0}},
  {"v": "enz_uncompetitive", "label": "Uncompetitive enzyme inhibition (I held constant)", "group": "Enzyme kinetics", "params": ["Vmax", "Km", "Ki", "I"], "formula": "Y = (Vmax / (1 + I/Ki)) * X / (Km / (1 + I/Ki) + X)", "constants": {"I": 0}},
  {"v": "exp_plateau", "label": "Exponential plateau (growth to a maximum)", "group": "Exponential", "params": ["YM", "Y0", "K"], "formula": "Y = YM - (YM - Y0) * exp(-K * X)"},
  {"v": "exp_growth_doubling", "label": "Exponential growth with doubling time", "group": "Exponential", "params": ["Y0", "Doubling"], "formula": "Y = Y0 * 2^(X / Doubling)"},
  {"v": "plateau_decay", "label": "Plateau followed by one-phase decay", "group": "Exponential", "params": ["X0", "Y0", "Plateau", "K"], "formula": "Y = Y0 for X < X0, else Plateau + (Y0 - Plateau) * exp(-K * (X - X0))"},
  {"v": "plateau_assoc", "label": "Plateau followed by one-phase association", "group": "Exponential", "params": ["X0", "Y0", "Plateau", "K"], "formula": "Y = Y0 for X < X0, else Y0 + (Plateau - Y0) * (1 - exp(-K * (X - X0)))"},
  {"v": "three_phase_decay", "label": "Three-phase decay", "group": "Exponential", "params": ["Y0", "Plateau", "PercentFast", "PercentSlow", "KFast", "KMedium", "KSlow"], "formula": "Y = Plateau + SpanFast*exp(-KFast*X) + SpanMedium*exp(-KMedium*X) + SpanSlow*exp(-KSlow*X)"},
  {"v": "semilog_x", "label": "Semi-log line (Y = Intercept + Slope × log10 X)", "group": "Lines and polynomials", "params": ["Intercept", "Slope"], "formula": "Y = Intercept + Slope * log10(X)"},
  {"v": "semilog_y", "label": "Semi-log line, Y on a log scale (Y = 10^(Intercept + Slope × X))", "group": "Lines and polynomials", "params": ["Intercept", "Slope"], "formula": "Y = 10^(Intercept + Slope * X)"},
  {"v": "log_line", "label": "Logarithmic (Y = A + B × ln X)", "group": "Lines and polynomials", "params": ["A", "B"], "formula": "Y = A + B * ln(X)"},
  {"v": "power_offset", "label": "Power series with offset (Y = A × X^B + C)", "group": "Lines and polynomials", "params": ["A", "B", "C"], "formula": "Y = A * X^B + C"},
  {"v": "quintic", "label": "Fifth order polynomial", "group": "Lines and polynomials", "params": ["B0", "B1", "B2", "B3", "B4", "B5"], "formula": "Y = B0 + B1*X + … + B5*X^5"},
  {"v": "gaussian_baseline", "label": "Gaussian with baseline", "group": "Peaks and sigmoids", "params": ["Baseline", "Amplitude", "Mean", "SD"], "formula": "Y = Baseline + Amplitude * exp(-0.5 * ((X - Mean) / SD)^2)"},
  {"v": "gaussian_sum", "label": "Sum of two Gaussians", "group": "Peaks and sigmoids", "params": ["Amplitude1", "Mean1", "SD1", "Amplitude2", "Mean2", "SD2"], "formula": "Y = Gaussian1 + Gaussian2"},
  {"v": "lognormal_peak", "label": "Lognormal peak", "group": "Peaks and sigmoids", "params": ["Amplitude", "GeoMean", "GeoSD"], "formula": "Y = (Amplitude / X) * exp(-0.5 * (ln(X / GeoMean) / ln(GeoSD))^2)"},
  {"v": "weibull_cdf", "label": "Weibull cumulative", "group": "Peaks and sigmoids", "params": ["Top", "Lambda", "K"], "formula": "Y = Top * (1 - exp(-(X / Lambda)^K))"},
  {"v": "damped_sine", "label": "Damped sine wave", "group": "Peaks and sigmoids", "params": ["Amplitude", "Wavelength", "PhaseShift", "K", "Baseline"], "formula": "Y = Amplitude * exp(-K * X) * sin(2*pi*X / Wavelength + PhaseShift) + Baseline"},
];

export const eqGroups = [...new Set(EQUATIONS.map((e) => e.group))];

/** parameter names of a typed equation: the names other than X */
export function customParams(eq: string): string[] {
  const body = eq.replace(/^\s*Y\s*=/i, '');
  const fns = new Set(['exp', 'log', 'log10', 'log2', 'sqrt', 'sin', 'cos', 'tan', 'abs', 'pnorm', 'dnorm', 'ifelse', 'pi', 'e', 'X', 'x', 'min', 'max', 'pmin', 'pmax']);
  const names = body.match(/[A-Za-z_.][A-Za-z0-9_.]*/g) ?? [];
  return [...new Set(names.filter((n) => !fns.has(n)))];
}
