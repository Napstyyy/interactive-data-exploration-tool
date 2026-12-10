/**
 * The 4°×4° grid model.
 *
 * Every cell (an "item" of the application) is identified by an integer id:
 *   id = row * N_LON + col
 * where row 0 is the southern-most band (centre latitude -88°) and col 0 is the
 * western-most band (centre longitude -178°). This is exactly the order used in the
 * JSON snapshot, but the loader recomputes the id from lat/lon anyway.
 */
export const N_LAT = 45;
export const N_LON = 90;
export const N_CELLS = N_LAT * N_LON;
export const CELL_DEG = 4;

export const cellRow = (id: number) => Math.floor(id / N_LON);
export const cellCol = (id: number) => id % N_LON;
export const cellIdOf = (row: number, col: number) => row * N_LON + col;

/** Centre latitude / longitude of a row / column. */
export const rowLat = (row: number) => -88 + CELL_DEG * row;
export const colLon = (col: number) => -178 + CELL_DEG * col;

export const latToRow = (lat: number) =>
  Math.min(N_LAT - 1, Math.max(0, Math.floor((lat + 90) / CELL_DEG)));
export const lonToCol = (lon: number) =>
  Math.min(N_LON - 1, Math.max(0, Math.floor((lon + 180) / CELL_DEG)));

/** Snap any latitude to the centre of the grid row that contains it. */
export const snapLat = (lat: number) => rowLat(latToRow(lat));

/** All cell ids, shared constant used as the "focus" when nothing is selected. */
export const ALL_CELLS: readonly number[] = Array.from({ length: N_CELLS }, (_, i) => i);

export interface Grid {
  years: number[];
  firstYear: number;
  lastYear: number;
  nYears: number;
  /** values[cell * nYears + yearIndex]; NaN when the snapshot says "NA". */
  values: Float32Array;
  /** cos(latitude) area weight of each cell, used for every spatial mean. */
  weights: Float32Array;
  /** Area-weighted global mean anomaly per year. */
  globalSeries: Float32Array;
}

export function formatLat(lat: number): string {
  if (lat === 0) return '0°';
  return `${Math.abs(lat)}°${lat > 0 ? 'N' : 'S'}`;
}

export function formatLon(lon: number): string {
  if (lon === 0 || Math.abs(lon) === 180) return `${Math.abs(lon)}°`;
  return `${Math.abs(lon)}°${lon > 0 ? 'E' : 'W'}`;
}

export function formatAnomaly(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return 'n/a';
  const sign = v > 0 ? '+' : v < 0 ? '−' : '±';
  return `${sign}${Math.abs(v).toFixed(digits)} °C`;
}

export function describeCell(id: number): string {
  return `${formatLat(rowLat(cellRow(id)))}, ${formatLon(colLon(cellCol(id)))}`;
}
