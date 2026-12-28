// Click-built linear, generalized and mixed models (LM, GLM, LMM, GLMM): no formula typing needed.
import type { AnalysisRequest, Sheet } from '../types';
import { FAMILIES, describeModel, guessFamily, formulaOf, modelRequest, modelTable, suggestModel, type ModelSpec } from '../model/modelSpec';
import { useCodeMode } from './CodeBox';
import Tip from './Tip';

export default function ModelBuilder({ sheet, a, set }: { sheet: Sheet; a: AnalysisRequest | null; set: (p: Partial<AnalysisRequest>) => void }) {
  const code = useCodeMode();
  const t = modelTable(sheet);
  const labels = (t.labels ?? []).map((l) => l.name);
  const nums = t.vars;
  const m: ModelSpec = a?.modelSpec ?? suggestModel(sheet);
  const put = (p: Partial<ModelSpec>) => { const n = { ...m, ...p }; set(modelRequest(n, a)); };
  const fixedNames = m.fixed.map((f) => f.name);
  const randomNames = m.random.map((r) => r.group);
  const explainers = [...labels, ...nums.filter((v) => v !== m.y)].filter((n) => !randomNames.includes(n));
  const toggleFixed = (n: string) => put({ fixed: fixedNames.includes(n) ? m.fixed.filter((f) => f.name !== n) : [...m.fixed, { name: n, category: labels.includes(n) }] });
  const catFactors = m.fixed.filter((f) => f.category).map((f) => f.name);
  const groupChoices = labels.filter((n) => !fixedNames.includes(n));
  const single = sheet.data.kind !== 'multivar';

  return (
    <div className="model-builder">
      <div className="mb-row">
        <span className="mb-q">1. Outcome</span>
        {single ? <span className="mb-fixed">Value <span className="muted small">(the numbers in the table)</span></span> : (
          <select value={m.y} onChange={(e) => put({ y: e.target.value, family: guessFamily(t, e.target.value, m.family), fixed: m.fixed.filter((f) => f.name !== e.target.value) })}>{nums.map((v) => <option key={v}>{v}</option>)}</select>
        )}
      </div>

      <div className="mb-row">
        <span className="mb-q">2. It is…</span>
        <div className="mb-cards">
          {FAMILIES.map((f) => (
            <button key={f.v} className={`mb-card${m.family === f.v ? ' on' : ''}`} onClick={() => put({ family: f.v })} title={f.sub}>
              <b>{f.title}</b><span>{f.sub}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mb-row">
        <span className="mb-q">3. Explained by</span>
        <div className="mb-chips">
          {explainers.map((n) => {
            const f = m.fixed.find((x) => x.name === n);
            return (
              <span key={n} className={`chip${f ? ' on' : ''}`} onClick={() => toggleFixed(n)}>
                {n}
                {f && !labels.includes(n) && (
                  <button className="mb-kind" title="Treat this column as numbers or as categories" onClick={(e) => { e.stopPropagation(); put({ fixed: m.fixed.map((x) => (x.name === n ? { ...x, category: !x.category } : x)) }); }}>{f.category ? 'categories' : 'numbers'}</button>
                )}
              </span>
            );
          })}
          {!explainers.length && <span className="muted small">No other columns. Add text columns (e.g. Group, Mouse) to the table.</span>}
        </div>
      </div>

      {m.fixed.length > 1 && (
        <div className="mb-row">
          <span className="mb-q">Combined</span>
          <div className="seg mb-seg">
            <button className={m.interact === 'none' ? 'on' : ''} onClick={() => put({ interact: 'none' })}>Each on its own</button>
            <button className={m.interact === 'all' ? 'on' : ''} onClick={() => put({ interact: 'all' })}>Effects can depend on each other</button>
            {m.fixed.length > 2 && <button className={m.interact === 'pairs' ? 'on' : ''} onClick={() => put({ interact: 'pairs' })}>Only pairs</button>}
          </div>
          <Tip line="“Depend on each other” adds interactions">With interactions the effect of one variable can be different at each level of another (for example, the drug works on day 3 but not day 1). Two-way and higher interactions are included.</Tip>
        </div>
      )}

      <div className="mb-row">
        <span className="mb-q">4. Repeated on</span>
        <div className="mb-random">
          {m.random.map((r, i) => (
            <div key={i} className="mb-re">
              <select value={r.group} onChange={(e) => put({ random: m.random.map((x, j) => (j === i ? { ...x, group: e.target.value } : x)) })}>
                {[r.group, ...groupChoices.filter((g) => g !== r.group && !randomNames.includes(g))].map((g) => <option key={g}>{g}</option>)}
              </select>
              {m.fixed.length > 0 && (
                <span className="mb-slopes"><span className="muted small">own slope for</span>
                  {m.fixed.map((f) => (
                    <label key={f.name} className="check"><input type="checkbox" checked={r.slopes.includes(f.name)} onChange={() => put({ random: m.random.map((x, j) => (j === i ? { ...x, slopes: x.slopes.includes(f.name) ? x.slopes.filter((s) => s !== f.name) : [...x.slopes, f.name] } : x)) })} /> {f.name}</label>
                  ))}
                </span>
              )}
              <button className="link" onClick={() => put({ random: m.random.filter((_, j) => j !== i) })} title="Remove">✕</button>
            </div>
          ))}
          {groupChoices.some((g) => !randomNames.includes(g)) && (
            <button className="link" onClick={() => put({ random: [...m.random, { group: groupChoices.find((g) => !randomNames.includes(g))!, slopes: [] }] })}>
              {m.random.length ? '+ another grouping' : '+ the same animal, cell or subject was measured more than once'}
            </button>
          )}
          {!m.random.length && !groupChoices.length && <span className="muted small">Nothing left to group by.</span>}
        </div>
        <Tip line="Turns it into a mixed model">Values from the same mouse (or cell, slice, patient…) are more alike than values from different ones. Choosing it here gives each one its own baseline (a random intercept), so it is not counted as independent data. “Own slope” also lets each one respond differently.</Tip>
      </div>

      {catFactors.length > 0 && (
        <div className="mb-row">
          <span className="mb-q">5. Compare</span>
          <select value={a?.modelCompare ?? catFactors[0]} onChange={(e) => set({ modelCompare: e.target.value, modelBy: a?.modelBy === e.target.value ? undefined : a?.modelBy })}>{catFactors.map((n) => <option key={n}>{n}</option>)}</select>
          {catFactors.length > 1 && (<>
            <span className="muted small">within each</span>
            <select value={a?.modelBy ?? ''} onChange={(e) => set({ modelBy: e.target.value || undefined })}>
              <option value="">— (overall)</option>
              {catFactors.filter((n) => n !== (a?.modelCompare ?? catFactors[0])).map((n) => <option key={n}>{n}</option>)}
            </select>
          </>)}
          <select value={a?.modelAdjust ?? 'tukey'} onChange={(e) => set({ modelAdjust: e.target.value })} title="Correction for multiple comparisons">
            <option value="tukey">Tukey</option><option value="holm">Holm</option><option value="sidak">Šidák</option><option value="bonferroni">Bonferroni</option><option value="fdr">False discovery rate</option><option value="none">No correction</option>
          </select>
        </div>
      )}

      <div className="mb-summary">
        <span>{describeModel(m)}</span>
        {code ? (
          <input className="mono mb-formula" value={a?.formula ?? formulaOf(m)} onChange={(e) => set({ formula: e.target.value })} title="Type to change the model; clicking a choice above writes it again" />
        ) : <code className="mb-formula-ro">{a?.formula ?? formulaOf(m)}</code>}
      </div>
    </div>
  );
}
