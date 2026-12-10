import { ALL_CELLS, N_CELLS, N_LAT, N_LON, cellCol, cellRow, type Grid } from './grid';

/**
 * Aggregations used by the secondary views.
 *
 * All spatial means are weighted by cos(latitude), because a 4°×4° cell near the pole
 * covers a much smaller area than one at the equator. Missing values (NaN) are ignored.
 *
 * Cell lists stored in Zustand are immutable arrays, so their identity can be used as a
 * cache key (WeakMap): a series is only recomputed when the selection / group changes.
 */

export function meanSeries(grid: Grid, cells: readonly number[]): Float32Array {
  const ny = grid.nYears;
  const sum = new Float64Array(ny);
  const wsum = new Float64Array(ny);
  const { values, weights } = grid;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const w = weights[c];
    const base = c * ny;
    for (let y = 0; y < ny; y++) {
      const v = values[base + y];
      if (v === v) {
        sum[y] += v * w;
        wsum[y] += w;
      }
    }
  }
  const out = new Float32Array(ny);
  for (let y = 0; y < ny; y++) out[y] = wsum[y] > 0 ? sum[y] / wsum[y] : NaN;
  return out;
}

const seriesCache = new WeakMap<readonly number[], Float32Array>();

/** Memoised mean series of an immutable cell list. */
export function cachedMeanSeries(grid: Grid, cells: readonly number[]): Float32Array {
  if (cells === ALL_CELLS) return grid.globalSeries;
  let s = seriesCache.get(cells);
  if (!s) {
    s = meanSeries(grid, cells);
    seriesCache.set(cells, s);
  }
  return s;
}

const rowSeriesCache = new Map<number, Float32Array>();

/** Mean anomaly of a whole latitude band (one grid row) per year. */
export function rowSeries(grid: Grid, row: number): Float32Array {
  let s = rowSeriesCache.get(row);
  if (!s) {
    const cells: number[] = [];
    for (let c = 0; c < N_LON; c++) cells.push(row * N_LON + c);
    s = meanSeries(grid, cells);
    rowSeriesCache.set(row, s);
  }
  return s;
}

/** Raw values of one latitude row for one year, indexed by column. */
export function rowProfile(grid: Grid, row: number, yearIdx: number): Float32Array {
  const out = new Float32Array(N_LON);
  for (let c = 0; c < N_LON; c++) out[c] = grid.values[(row * N_LON + c) * grid.nYears + yearIdx];
  return out;
}

/** Mean anomaly per longitude column, over the given cells, for one year. */
export function lonProfile(grid: Grid, cells: readonly number[], yearIdx: number): Float32Array {
  const sum = new Float64Array(N_LON);
  const wsum = new Float64Array(N_LON);
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const v = grid.values[c * grid.nYears + yearIdx];
    if (v === v) {
      const w = grid.weights[c];
      const col = cellCol(c);
      sum[col] += v * w;
      wsum[col] += w;
    }
  }
  const out = new Float32Array(N_LON);
  for (let col = 0; col < N_LON; col++) out[col] = wsum[col] > 0 ? sum[col] / wsum[col] : NaN;
  return out;
}

const matrixCache = new WeakMap<readonly number[], Float32Array>();

/**
 * Year × latitude matrix: matrix[row * nYears + y] = mean over the cells of that row
 * (restricted to the given cells). Memoised by cell-list identity.
 */
export function latYearMatrix(grid: Grid, cells: readonly number[]): Float32Array {
  let m = matrixCache.get(cells);
  if (m) return m;
  const ny = grid.nYears;
  const sum = new Float64Array(N_LAT * ny);
  const cnt = new Float64Array(N_LAT * ny);
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const row = cellRow(c);
    const base = c * ny;
    for (let y = 0; y < ny; y++) {
      const v = grid.values[base + y];
      if (v === v) {
        sum[row * ny + y] += v;
        cnt[row * ny + y] += 1;
      }
    }
  }
  m = new Float32Array(N_LAT * ny);
  for (let k = 0; k < m.length; k++) m[k] = cnt[k] > 0 ? sum[k] / cnt[k] : NaN;
  matrixCache.set(cells, m);
  return m;
}

/** Least-squares warming trend (°C per decade) of a series between two years. */
export function linearTrend(grid: Grid, series: ArrayLike<number>, fromYear: number, toYear: number): number {
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let year = fromYear; year <= toYear; year++) {
    const v = series[year - grid.firstYear];
    if (!Number.isFinite(v)) continue;
    n++;
    sx += year;
    sy += v;
    sxx += year * year;
    sxy += year * v;
  }
  if (n < 3) return NaN;
  const den = n * sxx - sx * sx;
  return den === 0 ? NaN : ((n * sxy - sx * sy) / den) * 10;
}

/** Centred moving average, ignoring NaN values. */
export function movingAverage(series: ArrayLike<number>, window: number): Float32Array {
  const half = Math.floor(window / 2);
  const out = new Float32Array(series.length);
  for (let i = 0; i < series.length; i++) {
    let s = 0, n = 0;
    for (let k = i - half; k <= i + half; k++) {
      if (k < 0 || k >= series.length) continue;
      const v = series[k];
      if (Number.isFinite(v)) {
        s += v;
        n++;
      }
    }
    out[i] = n > 0 && Number.isFinite(series[i]) ? s / n : NaN;
  }
  return out;
}

export function cellValue(grid: Grid, cell: number, yearIdx: number): number {
  if (cell < 0 || cell >= N_CELLS) return NaN;
  return grid.values[cell * grid.nYears + yearIdx];
}

/** Area-weighted mean of a cell list for one year. */
export function meanAt(grid: Grid, cells: readonly number[], yearIdx: number): number {
  return cachedMeanSeries(grid, cells)[yearIdx];
}
