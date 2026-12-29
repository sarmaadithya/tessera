// R's own error messages, said in words that tell what to change in the table or the settings.
// The original message is kept behind the explanation, for anyone who wants to look it up.
const KNOWN: [RegExp, string][] = [
  [/essentially constant/, 'All values (or all differences between pairs) are the same, so there is no variation to test.'],
  [/factor level \[\d+\] is duplicated/, 'Two groups, rows or data sets have the same name (or no name). Give each one its own name.'],
  [/default method not implemented for type 'list'|invalid 'type' \(list\)|first argument must be a vector|incorrect number of dimensions|argument is of length zero|replacement has 0 rows/, 'There are not enough values in the table for this analysis.'],
  [/contrasts can be applied only|contrasts not defined for 0 degrees/, 'This analysis compares at least two groups and two rows, and here only one is left with complete values.'],
  [/objective in x0 returns NA|not a positive definite matrix|must be < number of observations|<= number of random effects|Downdated VtV/, 'There are too few values for each subject (or no variation between them) to estimate this model. Repeated measures and mixed models need several values from every subject.'],
  [/cannot rescale a constant|NA\/NaN\/Inf in foreign function call/, 'One of the variables has the same value in every row, or no usable values. Leave that variable out.'],
  [/undefined columns selected|subscript out of bounds/, 'A column this analysis needs is not in the table (any more). Choose the columns in the settings again.'],
  [/missing value where TRUE\/FALSE needed|need finite '[xy]lim' values|NaNs? produced/, 'The calculation met values it cannot use: no variation at all, or zero and negative values where a logarithm is needed.'],
  [/singular gradient|did not converge|step factor .* reduced below|number of iterations exceeded/, 'The curve or model could not be fitted to these values. Try starting values nearer to the data, hold a parameter constant, or choose a simpler equation.'],
  [/computationally singular|exactly singular|rank.deficien/, 'Two variables carry the same information (one can be calculated from the others). Leave one of them out.']
];

export function plainError(message: string): string {
  const hit = KNOWN.find(([re]) => re.test(message));
  return hit ? `${hit[1]} (R’s message: ${message.replace(/\s+/g, ' ').trim()})` : message;
}
