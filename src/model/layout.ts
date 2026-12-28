// Multi-panel figure layouts (the "Illustrator" layer): live graphs plus text, shapes, arrows and images on a page.

export const MM = 3.7795; // px per mm at 96 dpi

export type LayoutItemType = 'graph' | 'text' | 'rect' | 'ellipse' | 'line' | 'arrow' | 'image' | 'bracket' | 'icon';

export interface LayoutItem {
  id: string;
  type: LayoutItemType;
  x: number; // mm from the left of the page
  y: number; // mm from the top
  w: number; // mm (for graphs: displayed width; height follows the graph's aspect)
  h: number; // mm
  sheetId?: string;
  text?: string;
  fontSize?: number; // pt
  bold?: boolean;
  color?: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number; // pt
  src?: string; // image data URL
  locked?: boolean;
  label?: string; // panel letter: replaces the automatic one ('' hides it)
  /** images: gets a panel letter, like graphs */
  letter?: boolean;
  /** panel letter moved from its usual corner (mm) */
  labelDx?: number;
  labelDy?: number;
  /** moves with this graph item */
  attachTo?: string;
  /** items with the same group id are selected and moved together */
  group?: string;
  /** images: size in pixels, crop (fractions cut from each side), brightness (−0.5…0.5), contrast (×) */
  pxW?: number;
  pxH?: number;
  crop?: { l: number; t: number; r: number; b: number };
  brightness?: number;
  contrast?: number;
  /** images: µm per image pixel, and the scale bar to draw (µm) */
  umPerPx?: number;
  scaleBarUm?: number;
  scaleBarColor?: string;
  /** icons from the built-in library */
  icon?: string;
}

export interface FigureLayout {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  background: string;
  panelLetters: boolean;
  letterSize: number; // pt
  letterStyle: 'upper' | 'lower' | 'upper-paren';
  items: LayoutItem[];
  /** snap moves to a grid of this many mm */
  grid?: { on: boolean; mm: number };
  /** when the figure was last exported, and the fingerprint of each panel's data and settings at that moment */
  exported?: { time: string; prints: Record<string, string> };
}

export const presets: { name: string; w: number; h: number }[] = [
  { name: 'Single column (85 mm)', w: 85, h: 100 },
  { name: '1.5 columns (114 mm)', w: 114, h: 120 },
  { name: 'Double column (174 mm)', w: 174, h: 160 },
  { name: 'Full page (174 × 234 mm)', w: 174, h: 234 },
  { name: 'A4 portrait', w: 210, h: 297 },
  { name: 'A4 landscape', w: 297, h: 210 },
  { name: 'US Letter', w: 215.9, h: 279.4 },
  { name: 'Slide 16:9 (338 × 190 mm)', w: 338.7, h: 190.5 },
  { name: 'Poster A0 portrait', w: 841, h: 1189 },
  { name: 'Poster 48 × 36 in', w: 1219.2, h: 914.4 }
];

const rid = () => Math.random().toString(36).slice(2, 10);

export function newLayout(name: string): FigureLayout {
  return { id: rid(), name, widthMm: 174, heightMm: 160, background: '#ffffff', panelLetters: true, letterSize: 12, letterStyle: 'upper', items: [] };
}

export function newItem(type: LayoutItemType, x: number, y: number, extra: Partial<LayoutItem> = {}): LayoutItem {
  const base: LayoutItem = { id: rid(), type, x, y, w: 40, h: 20, stroke: '#111111', strokeWidth: 1, fill: 'none', color: '#111111', fontSize: 10 };
  if (type === 'text') Object.assign(base, { w: 50, h: 8, text: 'Text', fontSize: 10 });
  if (type === 'line' || type === 'arrow') Object.assign(base, { w: 30, h: 0 });
  if (type === 'graph') Object.assign(base, { w: 80, h: 60 });
  if (type === 'image') Object.assign(base, { letter: true });
  if (type === 'bracket') Object.assign(base, { w: 20, h: 3, text: '*', fontSize: 10 });
  if (type === 'icon') Object.assign(base, { w: 12, h: 12, color: '#333333' });
  return { ...base, ...extra };
}

/** graphs, and images with "Panel letter" on, get letters A, B, C… in the order they were added */
export const hasLetter = (it: LayoutItem) => it.type === 'graph' || (it.type === 'image' && !!it.letter);
export function autoLetterOf(layout: FigureLayout, it: LayoutItem) {
  return panelLetter(Math.max(0, layout.items.filter(hasLetter).findIndex((x) => x.id === it.id)), layout.letterStyle);
}
/** the letter shown for this item ('' = none) */
export function letterOf(layout: FigureLayout, it: LayoutItem) {
  if (!layout.panelLetters || !hasLetter(it)) return '';
  return it.label ?? autoLetterOf(layout, it);
}

export function panelLetter(i: number, style: FigureLayout['letterStyle']) {
  const L = String.fromCharCode(65 + (i % 26));
  return style === 'lower' ? L.toLowerCase() : style === 'upper-paren' ? `(${L})` : L;
}
