/**
 * Diverging blue -> white -> red scale (ColorBrewer RdBu), like the NASA maps.
 * Values are clamped to [-COLOR_DOMAIN, +COLOR_DOMAIN] °C. A 256-entry lookup table
 * avoids interpolating colours for the 4,050 cells on every frame.
 */
const STOPS = [
  '#053061', '#2166ac', '#4393c3', '#92c5de', '#d1e5f0', '#f7f7f7',
  '#fddbc7', '#f4a582', '#d6604d', '#b2182b', '#67001f',
];

export const COLOR_DOMAIN = 4;
export const NA_COLOR = '#d4d4d8';
export const LEGEND_GRADIENT = `linear-gradient(to right, ${STOPS.join(', ')})`;

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const RGB = STOPS.map(hexToRgb);
const LUT: string[] = [];
for (let i = 0; i < 256; i++) {
  const pos = (i / 255) * (RGB.length - 1);
  const k = Math.min(RGB.length - 2, Math.floor(pos));
  const t = pos - k;
  const [r0, g0, b0] = RGB[k];
  const [r1, g1, b1] = RGB[k + 1];
  LUT.push(
    `rgb(${Math.round(r0 + (r1 - r0) * t)},${Math.round(g0 + (g1 - g0) * t)},${Math.round(b0 + (b1 - b0) * t)})`,
  );
}

/** CSS colour of an anomaly, or null when the value is missing. */
export function anomalyColor(v: number): string | null {
  if (!Number.isFinite(v)) return null;
  const c = Math.max(-COLOR_DOMAIN, Math.min(COLOR_DOMAIN, v));
  return LUT[Math.round(((c + COLOR_DOMAIN) / (2 * COLOR_DOMAIN)) * 255)];
}

/** Readable text colour on top of an anomaly colour. */
export function textColorFor(v: number): string {
  return Math.abs(v) > 2.4 ? '#ffffff' : '#111827';
}
