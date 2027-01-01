// Results as cards: a plain-language headline first, the reporting line underneath, and the full tables,
// settings and R code one click away.
import { suggestTests } from '../model/suggest';
import { useEffect, useRef, useState } from 'react';
import { Draft } from './TestSelect';
import type { AnalysisRequest, GraphMark, Sheet } from '../types';
import { allSlots, MAIN, markable, slotSheet } from '../model/slots';
import { plainSummary } from '../model/plain';
import ResultsView, { testTitle } from './ResultsView';
import { advise, fitPostHoc, postHocsFor, shortName, withPostHoc } from '../model/posthoc';
import Icon from './Icon';
import { openContextMenu } from './ContextMenu';
import { useSpringCards } from '../Look';
import { PBadge, splitLine, StatText } from './StatText';

/** Scrolls to the results, or to “Add an analysis” when there are none, and lets the card light up for a moment. */
export function showAnalysis() {
  const card = document.querySelector<HTMLElement>('.cards .card'); if (!card) return;
  let box: HTMLElement | null = card.parentElement;
  while (box && !(box.scrollHeight > box.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm');
  if (box) box.scrollTo({ top: box.scrollTop + card.getBoundingClientRect().top - box.getBoundingClientRect().top - 14, behavior: calm ? 'auto' : 'smooth' });
  card.classList.remove('found'); void card.offsetWidth; card.classList.add('found'); window.setTimeout(() => card.classList.remove('found'), 1800);
}

/** True when the table holds at least one number (an empty new table has none yet). */
function hasValues(x: unknown): boolean {
  if (typeof x === 'number') return Number.isFinite(x);
  if (Array.isArray(x)) return x.some(hasValues);
  if (x && typeof x === 'object') return Object.entries(x).some(([k, v]) => (Array.isArray(v) || (typeof v === 'object' && v !== null)) && k !== 'excluded' && hasValues(v));
  return false;
}

interface Props {
  sheet: Sheet;
  running: Record<string, boolean>;
  open: string | null;
  setOpen: (id: string | null) => void;
  onChangeAnalysis: (slotId: string, a: AnalysisRequest | null) => void;
  onMark: (slotId: string, m: Partial<GraphMark>) => void;
  onRun: (slotId: string) => void;
  onAdd: (a: AnalysisRequest) => void;
  /** the list of all tests is open: a new analysis is being set up, and nothing has run yet */
  choosing: boolean;
  setChoosing: (on: boolean) => void;
  /** the user moved a card: the new order of analysis ids */
  onReorder?: (ids: string[]) => void;
}

const SYMBOLS = ['*', '#', '†', '‡', '§', '$', '&', 'p'];

export default function ResultCards({ sheet, running, open, setOpen, onChangeAnalysis, onMark, onRun, onAdd, choosing, setChoosing, onReorder }: Props) {
  const all = allSlots(sheet).filter((l) => l.analysis);
  // cards in the order the user arranged them (new analyses go at the end)
  const order = sheet.cardOrder ?? [];
  const rank = (id: string) => { const k = order.indexOf(id); return k < 0 ? 1000 + all.findIndex((l) => l.id === id) : k; };
  const slots = [...all].sort((a, b) => rank(a.id) - rank(b.id));
  const ids = slots.map((l) => l.id);
  const moveTo = (id: string, to: number) => { const o = ids.filter((x) => x !== id); o.splice(Math.max(0, Math.min(o.length, to)), 0, id); onReorder?.(o); };
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const cardMenu = (e: React.MouseEvent, id: string, i: number) => {
    if ((e.target as HTMLElement).closest('.card-detail')) return;
    e.preventDefault();
    openContextMenu(e.clientX, e.clientY, [
      ...(!onReorder || slots.length < 2 ? [] : [{ heading: 'Order of the results' },
      { label: 'Move to the top', disabled: i === 0, onClick: () => moveTo(id, 0) },
      { label: 'Move up', disabled: i === 0, onClick: () => moveTo(id, i - 1) },
      { label: 'Move down', disabled: i === slots.length - 1, onClick: () => moveTo(id, i + 1) },
      { label: 'Move to the bottom', disabled: i === slots.length - 1, onClick: () => moveTo(id, slots.length - 1) }]),
      { label: 'Remove analysis', danger: true, onClick: () => onChangeAnalysis(id, null) }
    ]);
  };
  const [symFor, setSymFor] = useState<string | null>(null);
  const kind = sheet.data.kind;
  const graphable = kind === 'column' || kind === 'grouped' || kind === 'nested';
  // best guesses for this table, best first; nothing runs until one is clicked
  const quick = suggestTests(sheet);
  // a new analysis: first the test, then its settings, and only then Run
  const [draft, setDraft] = useState<AnalysisRequest | null>(null);
  const addCard = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null); useSpringCards(list);
  useEffect(() => { setDraft(null); if (choosing) requestAnimationFrame(() => addCard.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); }, [choosing, sheet.id]);

  return (
    <div className="cards" data-tour="results" ref={list}>
      {slots.map((l, i) => {
        const view = slotSheet(sheet, l.id);
        const busy = running[`${sheet.id}:${l.id}`] || (!view.result && !view.resultError);
        const pl = !hasValues(view.data) ? { headline: 'Waiting for your data', lines: ['Type or paste values into the table and this analysis runs by itself.'], tone: 'info' as const } : plainSummary(view.result, view.resultError);
        const isOpen = open === l.id;
        return (
          <div key={l.id} data-card={l.id} className={`card tone-${busy ? 'info' : pl.tone}${isOpen ? ' open' : ''}${dragId === l.id ? ' dragging' : ''}${overId === l.id && dragId && dragId !== l.id ? ' drop-here' : ''}`} style={{ animationDelay: `${i * 60}ms` }}
            onContextMenu={(e) => cardMenu(e, l.id, i)}
            onDragOver={(e) => { if (dragId) { e.preventDefault(); setOverId(l.id); } }}
            onDragLeave={() => setOverId((o) => (o === l.id ? null : o))}
            onDrop={(e) => { e.preventDefault(); if (dragId && dragId !== l.id) moveTo(dragId, i); setDragId(null); setOverId(null); }}>
            <div className="card-top">
              {onReorder && slots.length > 1 && <span className="card-grip" draggable title="Drag to change the order of the results (or right-click the card)"
                onDragStart={(e) => { setDragId(l.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', l.id); const card = (e.currentTarget as HTMLElement).closest('.card'); if (card) e.dataTransfer.setDragImage(card, 20, 20); }}
                onDragEnd={() => { setDragId(null); setOverId(null); }}>⠿</span>}
              <span className="card-test">{view.result?.test_label ?? testTitle(view.analysis?.test)}</span>
              {graphable && markable(view.analysis?.test) && (
                <span className="card-mark">
                  <button className={`sym${l.mark.show ? ' on' : ''}`} title={l.mark.show ? 'Shown on the graph — click to hide' : 'Not on the graph — click to show'} onClick={() => onMark(l.id, { show: !l.mark.show })}>{l.mark.symbol === 'p' ? 'P' : l.mark.symbol}</button>
                  <button className="sym-more" title="Choose the graph symbol" onClick={() => setSymFor(symFor === l.id ? null : l.id)}>▾</button>
                  {symFor === l.id && (
                    <span className="sym-pick" onMouseLeave={() => setSymFor(null)}>
                      {SYMBOLS.map((s) => <button key={s} className={l.mark.symbol === s ? 'on' : ''} onClick={() => { onMark(l.id, { symbol: s, show: true }); setSymFor(null); }}>{s === 'p' ? 'P' : s}</button>)}
                    </span>
                  )}
                </span>
              )}
              <span style={{ flex: 1 }} />
              <button className={`ghost small card-more${isOpen ? ' open' : ''}`} onClick={() => setOpen(isOpen ? null : l.id)}>{isOpen ? 'Hide details' : 'Details & settings'}<svg width="9" height="9" viewBox="0 0 10 10"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
              <button className="card-x" title="Remove this analysis" aria-label={`Remove analysis: ${view.result?.test_label ?? testTitle(view.analysis?.test)}`} onClick={(e) => { if (e.detail < 2) onChangeAnalysis(l.id, null); /* a double click must not remove the next card too */ }}><svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></button>
            </div>
            <div className="card-body">
              <div className="card-main">
                {busy ? <div className="card-head shimmer">Running in R…</div> : <div className="card-head">{pl.headline}</div>}
                {!busy && pl.lines.length > 0 && (
                  <div className="card-lines">
                    {pl.lines.map((t, k) => { const sp = splitLine(t, view.result?.test_label); return sp.label
                      ? <div key={k} className="cl-row"><span className="cl-label">{sp.label}</span><span className="cl-value"><StatText text={sp.value} warn={view.result?.special === 'normality'} /></span></div>
                      : <div key={k} className="cl-row wide"><span className="cl-value"><StatText text={sp.value} warn={view.result?.special === 'normality'} /></span></div>; })}
                  </div>
                )}
                {!busy && view.result?.posthoc && view.analysis && postHocsFor(view.analysis).length > 0 && (
                  <button className="ph-chip" title="Choose another post hoc test" aria-haspopup="menu" onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect(), an = view.analysis!, best = advise(view, an)?.v;
                    openContextMenu(r.left, r.bottom + 4, [{ heading: 'Post hoc test' }, ...postHocsFor(an).map((p) => ({ label: p.label, hint: p.note, shortcut: p.v === best ? 'Recommended' : undefined, checked: p.v === view.result.posthoc, onClick: () => { if (p.v !== view.result.posthoc) onChangeAnalysis(l.id, withPostHoc(an, p.v)); } })), ...(an.family === 'control' && ['anova1', 'rm_anova'].includes(an.test) ? ['sep' as const, { label: 'Compare every pair instead (Tukey)', onClick: () => onChangeAnalysis(l.id, { ...an, family: 'all', control: undefined, posthoc: 'tukey' }) }] : [])]);
                  }}>Post hoc test: <b>{shortName[view.result.posthoc] ?? view.result.posthoc}</b><svg width="9" height="9" viewBox="0 0 10 10"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
                )}
              </div>
              {!busy && pl.tone !== 'error' && <PBadge lines={pl.lines} special={view.result?.special} symbol={l.mark.symbol} failed={view.result?.special === 'normality' ? ([] as { normal?: { passed?: boolean } }[]).concat(view.result?.rows ?? []).filter((x) => x.normal?.passed === false).length : undefined} />}
            </div>
            {isOpen && (
              <div className="card-detail">
                <ResultsView sheet={view} running={!!running[`${sheet.id}:${l.id}`]} onChangeAnalysis={(a) => onChangeAnalysis(l.id, a)} onRun={() => onRun(l.id)} />
              </div>
            )}
          </div>
        );
      })}
      <div className={`card add-card${choosing ? ' choosing' : ''}`} data-card="add" ref={addCard}>
        <div className="card-top">
          <span className="card-test">{!choosing && <Icon name="plus" size={12} />} {!choosing ? 'Add an analysis' : draft ? 'New analysis' : 'Choose a test'}</span>
          {choosing && <><span style={{ flex: 1 }} /><button className="ghost small" onClick={() => setChoosing(false)}>Cancel</button></>}
        </div>
        {choosing ? (
          <Draft.Provider value={true}>
            <p className="muted small">{draft ? 'Check the settings, then press Run. Nothing has run yet.' : 'These are all the tests for this table. Nothing runs until you press Run.'}</p>
            <ResultsView sheet={{ ...sheet, analysis: draft, result: null, resultError: null, extra: undefined }} running={false} onChangeAnalysis={setDraft} onRun={() => { if (draft) { onAdd(draft); setChoosing(false); } }} />
          </Draft.Provider>
        ) : (
          <>
            <div className="quick">
              {quick.map((q, i) => <button key={q.label} className={i === 0 && q.why ? 'suggested' : ''} title={q.why} onClick={() => onAdd(q.a.posthoc ? fitPostHoc(sheet, { ...q.a, posthoc: advise(sheet, q.a)?.v }) : q.a)}>{i === 0 && q.why && <span className="sug-tag">Suggested</span>}{q.label}</button>)}
              <button onClick={() => setChoosing(true)}>Choose a test…</button>
            </div>
            {quick[0]?.why && <p className="muted small sug-why">Suggested because: {quick[0].why[0].toLowerCase() + quick[0].why.slice(1)}</p>}
            <p className="muted small">Or press ⌘K and type, e.g. “one sample t test vs 0”.</p>
          </>
        )}
      </div>
      {slots.length === 0 && MAIN && null}
    </div>
  );
}
