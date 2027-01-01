// The post hoc tests that are valid after the chosen test, side by side, with the one that fits this experiment best marked.
import type { AnalysisRequest, Sheet } from '../types';
import { advise, postHocsFor, withPostHoc } from '../model/posthoc';

export default function PostHocPicker({ sheet, a, onChange }: { sheet: Sheet; a: AnalysisRequest; onChange: (a: AnalysisRequest) => void }) {
  const list = postHocsFor(a), tip = advise(sheet, a);
  if (!list.length || !tip) return null;
  const now = a.posthoc ?? tip.v, chosen = list.find((p) => p.v === now), better = tip.better;
  return (
    <div className="posthoc">
      <span className="ph-title" id="ph-title">Post hoc test</span>
      <div className="ph-list" role="radiogroup" aria-labelledby="ph-title">
        {[...list].sort((x, y) => Number(y.v === tip.v) - Number(x.v === tip.v)).map((p) => (
          <button key={p.v} role="radio" aria-checked={p.v === now} title={p.note} className={`ph${p.v === now ? ' on' : ''}${p.v === tip.v ? ' rec' : ''}`} onClick={() => { if (p.v !== now) onChange(withPostHoc(a, p.v)); }}>
            {p.label}{p.v === tip.v && <span className="ph-tag">Recommended</span>}
          </button>
        ))}
      </div>
      {chosen && now !== tip.v && <p className="ph-note"><b>{chosen.label}:</b> {chosen.note}</p>}
      <p className="ph-note"><b>{list.find((p) => p.v === tip.v)!.label}</b> is recommended because {tip.why}</p>
      {better && <p className="ph-note ph-better">{better.why} <button className="link" onClick={() => onChange({ ...a, test: better.test, posthoc: better.posthoc })}>{better.label}</button></p>}
    </div>
  );
}
