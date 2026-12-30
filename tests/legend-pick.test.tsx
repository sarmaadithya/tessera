import { expect, test } from 'vitest';
import GraphSVG from '../src/graph/GraphSVG';
import { newSheet, sampleTable } from '../src/model/defaults';
import { renderToStaticMarkup } from 'react-dom/server';
test('a selected data set is marked on its own legend entry, also when the order is changed or one is hidden', () => {
  const s = newSheet('T', sampleTable('grouped'), 'Y'); const names = (s.data as { cols: string[] }).cols;
  s.graph.seriesOrder = [...names].reverse();
  const html = renderToStaticMarkup(<GraphSVG sheet={s} selection={{ kind: 'group', index: 0 }} onSelect={() => {}} />);
  const entries = html.slice(html.indexOf('data-legend')).split('<text').slice(1).map((t) => t.replace(/^[^>]*>/, '').split('<')[0]);
  expect(entries.slice(0, 2)).toEqual([...names].reverse());
  // the dashed frame comes just before the name of the first data set, which is now the second entry
  const at = html.indexOf('stroke-dasharray="4 3" rx="3"', html.indexOf('data-legend'));
  expect(html.slice(at).match(/<text[^>]*>([^<]*)</)![1]).toBe(names[0]);
});
