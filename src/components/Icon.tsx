// Small line icons in the style of SF Symbols (drawn here, 16 × 16, stroke = currentColor).
const P: Record<string, string> = {
  table: 'M2.5 3.5h11v9h-11zM2.5 6.5h11M6.5 6.5v6M10 6.5v6',
  results: 'M3 2.5h10v11H3zM5.5 5.5h5M5.5 8h5M5.5 10.5h3',
  graph: 'M2.5 2.5v11h11M5 11V8M8 11V5M11 11V7',
  layout: 'M2.5 2.5h11v11h-11zM8 2.5v11M2.5 8H8',
  plus: 'M8 3v10M3 8h10',
  open: 'M2.5 4.5h4l1.5 1.5h5.5v7h-11z',
  save: 'M3 2.5h8l2 2v9H3zM5.5 2.5v3h5v-3M5 13.5v-4h6v4',
  import: 'M8 2.5v7M5 6.5l3 3 3-3M3 10.5v3h10v-3',
  undo: 'M5.5 4L3 6.5 5.5 9M3 6.5h6.5a3 3 0 010 6H7',
  redo: 'M10.5 4L13 6.5 10.5 9M13 6.5H6.5a3 3 0 000 6H9',
  sigma: 'M12 3H4l4.5 5L4 13h8',
  chevron: 'M5 6.5l3 3 3-3',
  copy: 'M5.5 5.5h7v8h-7zM3.5 10.5v-8h7',
  trash: 'M3.5 4.5h9M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9',
  play: 'M5 3.5v9l7-4.5z',
  sparkle: 'M8 2l1.3 4.7L14 8l-4.7 1.3L8 14l-1.3-4.7L2 8l4.7-1.3z',
  palette: 'M8 2.5a5.5 5.5 0 100 11c1 0 1.2-.8.8-1.5-.5-.8 0-1.8 1-1.8H11a2.5 2.5 0 002.5-2.5c0-2.9-2.5-5.2-5.5-5.2zM5 7.5h.01M7 5h.01M10 5.5h.01'
};
export default function Icon({ name, size = 16 }: { name: keyof typeof P | string; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.35} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={P[name] ?? ''} />
    </svg>
  );
}
