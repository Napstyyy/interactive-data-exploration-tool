import { CELL_DEG, N_LAT, cellIdOf, latToRow, lonToCol } from '../../data/grid';
import { clamp } from '../../lib/scale';
import type { Viewport } from '../../store/types';

/**
 * Equirectangular projection with a camera (zoom + centre).
 *   screenX = ox + (lon + 180) * s
 *   screenY = oy + (90 - lat) * s
 * where s is the number of CSS pixels per degree.
 */
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 16;

export interface MapGeom {
  w: number;
  h: number;
  s: number;
  ox: number;
  oy: number;
}

export const DEFAULT_VIEWPORT: Viewport = { zoom: 1, cLon: 0, cLat: 0 };

export const baseScale = (w: number, h: number) => Math.max(1e-6, Math.min(w / 360, h / 180));

export function geomFor(w: number, h: number, vp: Viewport): MapGeom {
  const s = baseScale(w, h) * vp.zoom;
  return { w, h, s, ox: w / 2 - (vp.cLon + 180) * s, oy: h / 2 - (90 - vp.cLat) * s };
}

/** Keeps the world inside the canvas (no panning into the void). */
export function clampViewport(vp: Viewport, w: number, h: number): Viewport {
  if (w <= 0 || h <= 0) return vp;
  const zoom = clamp(vp.zoom, MIN_ZOOM, MAX_ZOOM);
  const s = baseScale(w, h) * zoom;
  const hw = w / (2 * s);
  const hh = h / (2 * s);
  const cLon = hw >= 180 ? 0 : clamp(vp.cLon, -180 + hw, 180 - hw);
  const cLat = hh >= 90 ? 0 : clamp(vp.cLat, -90 + hh, 90 - hh);
  return { zoom, cLon, cLat };
}

/** Zoom by `factor` keeping the geographic point under (px, py) fixed on screen. */
export function zoomViewportAt(vp: Viewport, w: number, h: number, factor: number, px = w / 2, py = h / 2): Viewport {
  const g = geomFor(w, h, vp);
  const lon = screenToLon(g, px);
  const lat = screenToLat(g, py);
  const zoom = clamp(vp.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  const s = baseScale(w, h) * zoom;
  return clampViewport({ zoom, cLon: lon - (px - w / 2) / s, cLat: lat + (py - h / 2) / s }, w, h);
}

export const screenToLon = (g: MapGeom, x: number) => (x - g.ox) / g.s - 180;
export const screenToLat = (g: MapGeom, y: number) => 90 - (y - g.oy) / g.s;
export const lonToX = (g: MapGeom, lon: number) => g.ox + (lon + 180) * g.s;
export const latToY = (g: MapGeom, lat: number) => g.oy + (90 - lat) * g.s;

/** Cell under a screen point, or -1 outside the world. */
export function cellAtPoint(g: MapGeom, x: number, y: number): number {
  const lon = screenToLon(g, x);
  const lat = screenToLat(g, y);
  if (lon < -180 || lon >= 180 || lat < -90 || lat > 90) return -1;
  return cellIdOf(latToRow(lat), lonToCol(lon));
}

/** Screen rectangle of a cell (top-left corner and side). */
export function cellScreenRect(g: MapGeom, row: number, col: number) {
  const size = CELL_DEG * g.s;
  return { x: g.ox + col * size, y: g.oy + (N_LAT - 1 - row) * size, size };
}

/** Pixel size of one cell: drives the semantic zoom. */
export const cellPixels = (g: MapGeom) => CELL_DEG * g.s;

export type ZoomLevel = 'overview' | 'graticule' | 'values';

export function zoomLevel(g: MapGeom): ZoomLevel {
  const px = cellPixels(g);
  if (px >= 34) return 'values';
  if (px >= 13) return 'graticule';
  return 'overview';
}

export const ZOOM_LEVEL_LABEL: Record<ZoomLevel, string> = {
  overview: 'Overview',
  graticule: 'Graticule & labels',
  values: 'Cell values',
};
