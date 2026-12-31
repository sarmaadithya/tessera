// Choosing a test. In a new analysis every test is listed and nothing runs; afterwards the same choice is a drop-down.
import { createContext, useContext } from 'react';
import type { AnalysisRequest } from '../types';

/** True while the user is setting up a new analysis that has not run yet. */
export const Draft = createContext(false);

export interface TestGroup { group?: string; items: { v: string; label: string }[] }

export function TestSelect({ label, value, groups, onPick }: { label: string; value: string; groups: TestGroup[]; onPick: (v: string) => void }) {
  const draft = useContext(Draft);
  if (draft && !value) {
    return (
      <div className="test-list" role="group" aria-label="All tests for this table">
        {groups.map((g, i) => (
          <div key={g.group ?? i} className="tl-group">
            {g.group && <h5>{g.group}</h5>}
            {g.items.map((t) => <button key={t.v} onClick={() => onPick(t.v)}>{t.label}</button>)}
          </div>
        ))}
      </div>
    );
  }
  const option = (t: { v: string; label: string }) => <option key={t.v} value={t.v}>{t.label}</option>;
  return (
    <label>{label}
      <select value={value} onChange={(e) => onPick(e.target.value)}>
        <option value="" disabled>Choose an analysis…</option>
        {groups.map((g, i) => (g.group ? <optgroup key={g.group} label={g.group}>{g.items.map(option)}</optgroup> : <Fragments key={i}>{g.items.map(option)}</Fragments>))}
      </select>
    </label>
  );
}
const Fragments = ({ children }: { children: React.ReactNode }) => <>{children}</>;

/** The buttons at the end of the bar: Run and Cancel for a new analysis, Re-run and Remove for one that exists. */
export function RunButtons({ a, running, ready = true, onRun, onRemove }: { a: AnalysisRequest | null; running: boolean; ready?: boolean; onRun: () => void; onRemove: () => void }) {
  const draft = useContext(Draft);
  if (draft) return a ? <><button className="primary" onClick={onRun} disabled={!ready}>Run</button><button className="link" onClick={onRemove}>Choose another test</button></> : null;
  return <><button className="primary" onClick={onRun} disabled={running || !ready}>{running ? 'Running…' : 'Re-run'}</button><button className="link" onClick={onRemove}>Remove analysis</button></>;
}
