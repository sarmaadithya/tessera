// A small library of lab icons for figures (drawn for Tessera on a 24 × 24 grid).
export interface LabIcon { name: string; label: string; d: string; stroke?: boolean }

export const ICONS: LabIcon[] = [
  { name: 'mouse', label: 'Mouse', d: 'M3 15c0-4 3-7 8-7 3 0 5 1 6.5 3l2.5-.5c1 0 1.5 1.5.5 2l-1.5.8c.3.6.5 1.2.5 1.7 0 1.4-1.3 2-3 2H6c-1.7 0-3-.8-3-2zM8 8.4a2 2 0 1 1 3-1.6M16.5 13.2a.8.8 0 1 0 0-1.6.8.8 0 0 0 0 1.6zM3.2 15.5C1.8 16 1 17.5 1.6 19' },
  { name: 'rat', label: 'Rat', d: 'M2 16c0-4.5 3.5-7.5 9-7.5 4 0 6.5 1.5 8 3.5l2.4.4c.9.2 1 1.4.1 1.8l-1.6.7c.1.4.1.8.1 1.1 0 1.2-1.1 2-2.6 2H5c-1.8 0-3-.8-3-2zM9 8.7a2.2 2.2 0 1 1 3.4-1.8M18 14a.8.8 0 1 0 0-1.6.8.8 0 0 0 0 1.6zM2.2 16.6C.6 17.8.4 20 2 21.5' },
  { name: 'neuron', label: 'Neuron', stroke: true, d: 'M12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM10 10l-4-5M6 5l-2 0M6 5l0-2.5M14 10l3.5-4.5M17.5 5.5l2.5-.5M10.2 13.8 5 17M5 17l-2.5-.5M14 13.5l2 3 5 2M16 16.5l-.5 3' },
  { name: 'brain', label: 'Brain', stroke: true, d: 'M12 5c-1-1.5-4-1.8-5.2.2C4.5 5.3 3.5 7.5 4.3 9.3 2.8 10.5 3 13 4.6 13.8c-.4 2 1 3.8 3 3.7.6 1.6 2.8 2.2 4.4.8V5zM12 5c1-1.5 4-1.8 5.2.2 2.3.1 3.3 2.3 2.5 4.1 1.5 1.2 1.3 3.7-.3 4.5.4 2-1 3.8-3 3.7-.6 1.6-2.8 2.2-4.4.8M8 9c1 0 2 .8 2 2M16 9c-1 0-2 .8-2 2M8 14.5c1-.5 2-.3 2.5.5M16 14.5c-1-.5-2-.3-2.5.5' },
  { name: 'syringe', label: 'Injection', stroke: true, d: 'M18 3l3 3M19.5 4.5 16 8M16 8l-9.5 9.5-2 .5.5-2L14.5 6.5zM12 9l1.5 1.5M10 11l1.5 1.5M8 13l1.5 1.5M4.5 19.5 2.5 21.5' },
  { name: 'pill', label: 'Drug / pill', stroke: true, d: 'M8.5 20.5a4.95 4.95 0 0 1-7-7l5-5a4.95 4.95 0 0 1 7 7zM6 11l7 7M15.5 3.5a4.5 4.5 0 0 1 5 5' },
  { name: 'dish', label: 'Petri dish', stroke: true, d: 'M2 12c0-2.2 4.5-4 10-4s10 1.8 10 4-4.5 4-10 4-10-1.8-10-4zM2 12v2c0 2.2 4.5 4 10 4s10-1.8 10-4v-2M8 11.5h.01M12 10.5h.01M15 12h.01M10 13h.01' },
  { name: 'tube', label: 'Tube', stroke: true, d: 'M9 2h6M10 2v15a2 2 0 0 0 4 0V2M10 11h4' },
  { name: 'flask', label: 'Flask', stroke: true, d: 'M9 2h6M10 2v6L4.5 18.5A2 2 0 0 0 6.3 21.5h11.4a2 2 0 0 0 1.8-3L14 8V2M7 15h10' },
  { name: 'microscope', label: 'Microscope', stroke: true, d: 'M6 21h12M9 21c-3 0-5-2.5-5-5.5M12 17a4 4 0 0 0 3.5-6M9 4l4-2 4 8-4 2zM11 11l-1.5 3' },
  { name: 'clock', label: 'Time', stroke: true, d: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7v5l3 2' },
  { name: 'bolt', label: 'Stimulus', d: 'M13 2 4 14h7l-1 8 9-12h-7z' },
  { name: 'light', label: 'Light / opto', stroke: true, d: 'M9 18h6M10 21h4M12 3a6 6 0 0 1 3.5 10.9c-.6.5-1 1.2-1 2V16h-5v-.1c0-.8-.4-1.5-1-2A6 6 0 0 1 12 3z' },
  { name: 'eye', label: 'Eye / vision', stroke: true, d: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z' },
  { name: 'dna', label: 'DNA', stroke: true, d: 'M7 2c0 6 10 8 10 14 0 2-.5 4-1 6M17 2c0 6-10 8-10 14 0 2 .5 4 1 6M8.5 6h7M7.5 10h9M7.5 14h9M8.5 18h7' },
  { name: 'cell', label: 'Cell', stroke: true, d: 'M12 3c5 0 9 3.6 9 8.5S17.5 21 12 21 3 16.5 3 11.5 7 3 12 3zM12 9a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z' },
  { name: 'maze', label: 'Maze', stroke: true, d: 'M3 3h18v18H3zM7 3v10M7 17h10M11 7h10M11 7v6M15 11v6' },
  { name: 'arrow', label: 'Arrow', d: 'M2 10.5h14V6l6 6-6 6v-4.5H2z' }
];

export const iconByName = (n?: string) => ICONS.find((i) => i.name === n) ?? ICONS[0];
