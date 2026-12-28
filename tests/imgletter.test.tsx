import { test, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LayoutSVG } from '../src/components/LayoutView';
import { newLayout, newItem, letterOf } from '../src/model/layout';
test('image letters', () => {
  const L = newLayout('Fig');
  const img = newItem('image', 0, 0, { src: 'data:image/png;base64,iVBORw0KGgo=', w: 40, h: 30, x: 5, y: 5 });
  const img2 = newItem('image', 0, 0, { src: 'data:image/png;base64,iVBORw0KGgo=', w: 40, h: 30, x: 60, y: 5, label: 'C' });
  const old = { ...newItem('image', 0, 0, { src: 'data:image/png;base64,iVBORw0KGgo=', w: 40, h: 30, x: 60, y: 60 }), letter: undefined };
  L.items = [img, img2, old];
  const html = renderToStaticMarkup(<LayoutSVG layout={L} sheets={[]} forExport />);
  console.log(html.match(/<text[^>]*>[^<]*<\/text>/g));
  console.log(letterOf(L, img), letterOf(L, img2), JSON.stringify(letterOf(L, old)));
  expect(html).toContain('>A</text>'); expect(html).toContain('>C</text>');
});
