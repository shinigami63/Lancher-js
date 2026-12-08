import type {ColorFamily} from '../types';

export const COLOR_FAMILIES: {id: ColorFamily; label: string; swatch: string}[] = [
  {id: 'red', label: 'Red', swatch: '#ef4444'},
  {id: 'orange', label: 'Orange', swatch: '#f97316'},
  {id: 'yellow', label: 'Yellow', swatch: '#facc15'},
  {id: 'green', label: 'Green', swatch: '#22c55e'},
  {id: 'teal', label: 'Teal', swatch: '#14b8a6'},
  {id: 'blue', label: 'Blue', swatch: '#3b82f6'},
  {id: 'purple', label: 'Purple', swatch: '#8b5cf6'},
  {id: 'pink', label: 'Pink', swatch: '#ec4899'},
  {id: 'brown', label: 'Brown', swatch: '#92623a'},
  {id: 'white', label: 'White', swatch: '#f5f5f5'},
  {id: 'gray', label: 'Gray', swatch: '#8b8f98'},
  {id: 'black', label: 'Black', swatch: '#111111'},
];

/** Words people use for colours, mapped to our families. */
export const COLOR_WORDS: Record<string, ColorFamily> = {
  red: 'red', crimson: 'red', maroon: 'red',
  orange: 'orange', amber: 'orange',
  yellow: 'yellow', gold: 'yellow', golden: 'yellow',
  green: 'green', lime: 'green', mint: 'green',
  teal: 'teal', cyan: 'teal', turquoise: 'teal', aqua: 'teal',
  blue: 'blue', navy: 'blue', sky: 'blue',
  purple: 'purple', violet: 'purple', lilac: 'purple', lavender: 'purple',
  pink: 'pink', magenta: 'pink', rose: 'pink',
  brown: 'brown', beige: 'brown',
  white: 'white',
  gray: 'gray', grey: 'gray', silver: 'gray',
  black: 'black', dark: 'black',
};

export const PALETTE = [
  '#ef4444', '#f97316', '#f59e0b', '#facc15', '#84cc16', '#22c55e', '#10b981', '#14b8a6',
  '#06b6d4', '#0ea5e9', '#3b82f6', '#6366f1', '#8b5cf6', '#a855f7', '#d946ef', '#ec4899',
  '#f43f5e', '#78716c', '#64748b', '#111827', '#ffffff',
];

export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '');
  if (h.length === 3) {
    h = h.split('').map(x => x + x).join('');
  }
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** The same rgba() colour with another opacity. */
export function withAlpha(color: string, alpha: number): string {
  return color.replace(/[\d.]+\)$/, `${alpha})`);
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function readableOn(hex: string): string {
  return luminance(hex) > 0.45 ? '#111111' : '#ffffff';
}

export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const m = (x: number, y: number) => Math.round(x + (y - x) * t);
  return '#' + [m(r1, r2), m(g1, g2), m(b1, b2)].map(v => v.toString(16).padStart(2, '0')).join('');
}
