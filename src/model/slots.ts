// A data table can have several analyses: the main one (stored on the sheet itself, id 'main') plus extras.
// slotSheet() presents any of them as a Sheet so the results views, R calls and graphs can treat them alike.
import type { AnalysisRequest, AnalysisSlot, GraphMark, Sheet } from '../types';
import { modelComparisons } from './modelSpec';

export const MAIN = 'main';

export interface SlotView { id: string; analysis: AnalysisRequest | null; result: Sheet['result']; resultError: string | null; mark: GraphMark }

/** Default graph symbol for an analysis: # for comparisons against a hypothetical value, * otherwise. */
export function defaultSymbol(a: AnalysisRequest | null | undefined): string {
  return a && /^one_sample/.test(a.test) ? '#' : '*';
}

/** The main analysis is shown or hidden with the graph's "Show significance" switch. */
/** Whether an analysis's result can be drawn on a column graph (comparisons, or tests against a hypothetical value). */
export function markable(test: string | undefined): boolean {
  return !!test && !['normality', 'roc', 'bland_altman', 'fraction', 'multivar', 'xy', 'survival', 'fisher', 'chisq'].includes(test);
}

export function mainMark(s: Sheet): GraphMark {
  return { show: s.graph.showSig, symbol: s.mark?.symbol ?? defaultSymbol(s.analysis) };
}

export function allSlots(s: Sheet): SlotView[] {
  // brackets made by the user's own R code (code mode) replace the analysis's comparisons on the graph
  // a model's comparisons become brackets when they compare the graph's own groups
  const own = (a: AnalysisRequest | null, r: Sheet['result']) => {
    if (a?.codeMarks && r) return { ...r, comparisons: a.codeMarks };
    if (a?.test === 'mixed' && r && (r as any).analysis === 'mixed') { const m = modelComparisons(s, r); if (m) return { ...r, ...m }; }
    return r;
  };
  const main: SlotView = { id: MAIN, analysis: s.analysis, result: own(s.analysis, s.result), resultError: s.resultError, mark: mainMark(s) };
  return [main, ...(s.extra ?? []).map((e) => ({ id: e.id, analysis: e.analysis, result: own(e.analysis, e.result), resultError: e.resultError, mark: e.mark }))];
}

/** The sheet as seen by one analysis. */
export function slotSheet(s: Sheet, id: string): Sheet {
  if (id === MAIN) return s;
  const e = s.extra?.find((x) => x.id === id);
  if (!e) return s;
  return { ...s, analysis: e.analysis, result: e.result, resultError: e.resultError };
}

/** Apply a change made to slotSheet(s, id) back onto the real sheet. */
export function patchSlot(s: Sheet, id: string, patch: Partial<Pick<Sheet, 'analysis' | 'result' | 'resultError'>> & { mark?: GraphMark }): Partial<Sheet> {
  if (id === MAIN) return patch;
  return {
    extra: (s.extra ?? []).flatMap((e): AnalysisSlot[] => {
      if (e.id !== id) return [e];
      if (patch.analysis === null) return []; // removing the analysis
      // a new kind of test gets that test's usual symbol unless the user chose another one
      const mark = patch.analysis && patch.analysis.test !== e.analysis.test && e.mark.symbol === defaultSymbol(e.analysis) ? { ...e.mark, symbol: defaultSymbol(patch.analysis) } : e.mark;
      return [{ ...e, mark, ...(patch.analysis ? { analysis: patch.analysis } : {}), ...('result' in patch ? { result: patch.result ?? null } : {}), ...('resultError' in patch ? { resultError: patch.resultError ?? null } : {}), ...(patch.mark ? { mark: patch.mark } : {}) }];
    })
  };
}

export function newSlot(a: AnalysisRequest): AnalysisSlot {
  return { id: Math.random().toString(36).slice(2, 10), analysis: a, result: null, resultError: null, mark: { show: true, symbol: defaultSymbol(a) } };
}
