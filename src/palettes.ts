// Colour palettes. All palettes here are original or from openly licensed, colour-blind-safe schemes.
// If the R package ggprism is installed, its palettes are added at startup as well.

export interface Palette {
  name: string;
  label: string;
  colors: string[];
  source?: string;
  /** 'user' palettes are made in Tessera and saved with projects */
  kind?: 'categorical' | 'sequential' | 'user';
}

export const builtinPalettes: Palette[] = [
  { name: 'classic', label: 'Classic', colors: ['#2f6fb0', '#d1495b', '#3e9a5a', '#edae49', '#7b4fa0', '#00a6a6', '#8d6e63', '#555555'] },
  { name: 'okabe_ito', label: 'Colour-blind safe (Okabe–Ito)', colors: ['#0072B2', '#E69F00', '#009E73', '#D55E00', '#56B4E9', '#CC79A7', '#F0E442', '#000000'] },
  { name: 'greys', label: 'Black & grey', colors: ['#ffffff', '#bdbdbd', '#737373', '#252525', '#f0f0f0', '#969696', '#525252', '#000000'] },
  { name: 'ocean', label: 'Ocean', colors: ['#03256c', '#2541b2', '#1768ac', '#06bee1', '#7fd8e6', '#b8e8f0'] },
  { name: 'sunset', label: 'Sunset', colors: ['#ffb000', '#fe6100', '#dc267f', '#785ef0', '#648fff', '#3a2e6e'] },
  { name: 'pastel', label: 'Pastel', colors: ['#a6cee3', '#fbb4ae', '#b3de69', '#fdd99b', '#cab2d6', '#8dd3c7', '#fccde5', '#d9d9d9'] },
  { name: 'vivid', label: 'Vivid', colors: ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#bfef45'] },
  { name: 'earth', label: 'Earth', colors: ['#7f5539', '#b08968', '#ddb892', '#606c38', '#283618', '#bc6c25', '#dda15e'] },
  { name: 'viridis', label: 'Viridis', colors: ['#440154', '#414487', '#2a788e', '#22a884', '#7ad151', '#fde725'] },
  { name: 'magma', label: 'Magma', colors: ['#000004', '#3b0f70', '#8c2981', '#de4968', '#fe9f6d', '#fcfdbf'] },
  { name: 'wt_ko', label: 'Control vs treatment', colors: ['#ffffff', '#e4572e', '#29335c', '#f3a712', '#a8c686', '#669bbc'] },
  { name: 'mono_blue', label: 'Blues', colors: ['#deebf7', '#9ecae1', '#6baed6', '#3182bd', '#08519c', '#08306b'] },
  { name: 'mono_red', label: 'Reds', colors: ['#fee0d2', '#fc9272', '#fb6a4a', '#de2d26', '#a50f15', '#67000d'] },
  // colour-blind-friendly schemes published by Paul Tol (free to use)
  { name: 'tol_bright', label: 'Tol bright', colors: ['#4477AA', '#EE6677', '#228833', '#CCBB44', '#66CCEE', '#AA3377', '#BBBBBB'] },
  { name: 'tol_muted', label: 'Tol muted', colors: ['#332288', '#88CCEE', '#44AA99', '#117733', '#999933', '#DDCC77', '#CC6677', '#882255', '#AA4499'] },
  { name: 'tol_vibrant', label: 'Tol vibrant', colors: ['#0077BB', '#33BBEE', '#009988', '#EE7733', '#CC3311', '#EE3377', '#BBBBBB'] },
  { name: 'ten', label: 'Ten distinct', colors: ['#4e79a7', '#f28e2b', '#e15759', '#76b7b2', '#59a14f', '#edc948', '#b07aa1', '#ff9da7', '#9c755f', '#bab0ac'] },
  { name: 'journal', label: 'Journal', colors: ['#3C5488', '#E64B35', '#4DBBD5', '#00A087', '#F39B7F', '#8491B4', '#91D1C2', '#7E6148'] },
  { name: 'teal_coral', label: 'Teal & coral', colors: ['#1b9aaa', '#ef476f', '#06d6a0', '#ffc43d', '#5c4d7d', '#f78c6b'] },
  { name: 'lavender', label: 'Lavender', colors: ['#5e4fa2', '#8f7cc4', '#c2b5e3', '#f4a6b7', '#e0607e', '#a23b72'] },
  { name: 'forest', label: 'Forest', colors: ['#264027', '#3c6e47', '#7fa66d', '#c5d86d', '#e3b23c', '#8c4f2b'] },
  { name: 'candy', label: 'Candy', colors: ['#ff6b6b', '#feca57', '#48dbfb', '#ff9ff3', '#1dd1a1', '#5f27cd', '#54a0ff'] },
  { name: 'neon', label: 'Neon on dark', colors: ['#00f5d4', '#00bbf9', '#fee440', '#f15bb5', '#9b5de5', '#fb5607'] },
  { name: 'slate', label: 'Slate & accent', colors: ['#2b2d42', '#8d99ae', '#edf2f4', '#ef233c', '#d90429'] },
  { name: 'cividis', label: 'Cividis', kind: 'sequential', colors: ['#00204d', '#31446b', '#666970', '#958f78', '#cbba69', '#ffea46'] },
  { name: 'plasma', label: 'Plasma', kind: 'sequential', colors: ['#0d0887', '#6a00a8', '#b12a90', '#e16462', '#fca636', '#f0f921'] },
  { name: 'mono_green', label: 'Greens', kind: 'sequential', colors: ['#e5f5e0', '#a1d99b', '#74c476', '#31a354', '#006d2c', '#00441b'] },
  { name: 'mono_purple', label: 'Purples', kind: 'sequential', colors: ['#efedf5', '#bcbddc', '#9e9ac8', '#807dba', '#6a51a3', '#3f007d'] },
  { name: 'grey_ramp', label: 'Grey ramp', kind: 'sequential', colors: ['#f0f0f0', '#d0d0d0', '#a8a8a8', '#787878', '#484848', '#1a1a1a'] }
];
for (const p of builtinPalettes) if (!p.kind) p.kind = ['viridis', 'magma', 'mono_blue', 'mono_red'].includes(p.name) ? 'sequential' : 'categorical';

let extra: Palette[] = [];
let user: Palette[] = [];
export function registerPalettes(p: Palette[]) { extra = p; }
export function allPalettes(): Palette[] { return [...user, ...builtinPalettes, ...extra]; }

// ---- palettes made by the user: kept in this computer's library and saved inside projects that use them
const LIB = 'tessera-palettes';
export function userPalettes(): Palette[] { return user; }
export function loadUserPalettes(fromProject: Palette[] = []): Palette[] {
  let lib: Palette[] = [];
  try { lib = JSON.parse(localStorage.getItem(LIB) ?? '[]'); } catch { /* none saved */ }
  const byName = new Map<string, Palette>();
  for (const p of [...lib, ...fromProject]) if (p && p.name && Array.isArray(p.colors) && p.colors.length) byName.set(p.name, { ...p, kind: 'user' });
  user = Array.from(byName.values());
  persist();
  return user;
}
export function saveUserPalette(p: Palette) { user = [...user.filter((x) => x.name !== p.name), { ...p, kind: 'user' }]; persist(); }
export function deleteUserPalette(name: string) { user = user.filter((x) => x.name !== name); persist(); }
function persist() { try { localStorage.setItem(LIB, JSON.stringify(user)); } catch { /* storage unavailable */ } }

export function paletteColors(name: string): string[] {
  return (allPalettes().find((p) => p.name === name) ?? builtinPalettes[0]).colors;
}

export function groupColor(palette: string, overrides: Record<string, string>, name: string, index: number): string {
  if (overrides[name]) return overrides[name];
  const c = paletteColors(palette);
  return c[index % c.length];
}

/** Darken a hex colour by a fraction (0..1). */
export function darken(hex: string, f = 0.45): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * (1 - f)));
  return '#' + ch.map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** Mix a hex colour with white by a fraction (0..1). */
export function lighten(hex: string, f = 0.5): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex); if (!m) return hex;
  const n = parseInt(m[1], 16); return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * f).toString(16).padStart(2, '0')).join('');
}

export function isLight(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 200;
}

/** Whether a symbol in this colour can be seen on a light button (contrast with #e9ebf0 of at least 1.8 : 1). */
export function seenOnLight(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex); if (!m) return true;
  const lum = (h: string) => [0, 2, 4].reduce((a, k, i) => { const v = parseInt(h.slice(k, k + 2), 16) / 255; return a + (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i]; }, 0);
  return (lum('e9ebf0') + 0.05) / (lum(m[1]) + 0.05) >= 1.8;
}
