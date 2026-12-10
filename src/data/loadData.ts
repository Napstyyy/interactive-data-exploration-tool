// `?url` makes Vite serve the 29 MB snapshot as a static file (copied to dist/ on build)
// instead of inlining it in the JavaScript bundle. It is fetched from the local dev/preview
// server, so the demo never needs an internet connection.
import dataUrl from '../../DATA/tempanomaly_4x4grid_v2.json?url';
import { meanSeries } from './aggregate';
import { ALL_CELLS, N_CELLS, cellIdOf, cellRow, latToRow, lonToCol, rowLat, type Grid } from './grid';
import type { TempAnomalyData } from './types';

export async function loadGrid(): Promise<Grid> {
  const res = await fetch(dataUrl);
  if (!res.ok) throw new Error(`Could not load the data snapshot (HTTP ${res.status}).`);
  const raw = (await res.json()) as TempAnomalyData;
  return buildGrid(raw);
}

/**
 * Converts the verbose JSON (≈590,000 {year, value} objects) into one flat Float32Array.
 * This is done once; every view then reads typed arrays, which keeps the app smooth.
 */
export function buildGrid(raw: TempAnomalyData): Grid {
  const areas = raw.tempanomalies;
  if (!areas?.length) throw new Error('The data snapshot is empty.');
  const years = areas[0].data.map((d) => d.year);
  const nYears = years.length;
  const firstYear = years[0];
  const values = new Float32Array(N_CELLS * nYears).fill(NaN);

  for (const area of areas) {
    const base = cellIdOf(latToRow(area.lat), lonToCol(area.lon)) * nYears;
    for (const { year, value } of area.data) {
      const y = year - firstYear;
      if (y < 0 || y >= nYears) continue;
      values[base + y] = value === 'NA' ? NaN : value;
    }
  }

  const weights = new Float32Array(N_CELLS);
  for (let c = 0; c < N_CELLS; c++) weights[c] = Math.cos((rowLat(cellRow(c)) * Math.PI) / 180);

  const grid: Grid = {
    years,
    firstYear,
    lastYear: years[nYears - 1],
    nYears,
    values,
    weights,
    globalSeries: new Float32Array(nYears),
  };
  grid.globalSeries = meanSeries(grid, ALL_CELLS);
  return grid;
}
