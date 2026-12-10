import { N_CELLS, N_LAT, N_LON, cellCol, cellRow } from '../data/grid';

/** How a gesture combines with the current selection (chosen with modifier keys). */
export type SelectMode = 'replace' | 'add' | 'subtract' | 'xor';

interface ModifierState {
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

/** Shift = add, Alt = subtract, Ctrl/⌘ = invert (toggle), no modifier = replace. */
export function modeFromEvent(e: ModifierState): SelectMode {
  if (e.ctrlKey || e.metaKey) return 'xor';
  if (e.altKey) return 'subtract';
  if (e.shiftKey) return 'add';
  return 'replace';
}

export const MODE_LABEL: Record<SelectMode, string> = {
  replace: 'Replace',
  add: 'Add (Shift)',
  subtract: 'Subtract (Alt)',
  xor: 'Invert (Ctrl/⌘)',
};

export const MODE_SYMBOL: Record<SelectMode, string> = {
  replace: '',
  add: '+',
  subtract: '−',
  xor: '±',
};

export const MODE_COLOR: Record<SelectMode, string> = {
  replace: '#2563eb',
  add: '#16a34a',
  subtract: '#dc2626',
  xor: '#9333ea',
};

const maskCache = new WeakMap<readonly number[], Uint8Array>();

/** Membership mask (one byte per cell) of an immutable cell list. Never mutate the result. */
export function toMask(cells: readonly number[]): Uint8Array {
  let m = maskCache.get(cells);
  if (!m) {
    m = new Uint8Array(N_CELLS);
    for (let i = 0; i < cells.length; i++) m[cells[i]] = 1;
    maskCache.set(cells, m);
  }
  return m;
}

export function maskToCells(mask: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < mask.length; i++) if (mask[i]) out.push(i);
  return out;
}

/** Combine the current selection with the cells picked by a gesture. Returns a sorted list. */
export function combine(current: readonly number[], picked: readonly number[], mode: SelectMode): number[] {
  const pickedMask = new Uint8Array(N_CELLS);
  for (let i = 0; i < picked.length; i++) pickedMask[picked[i]] = 1;
  if (mode === 'replace') return maskToCells(pickedMask);
  const m = toMask(current).slice();
  for (let i = 0; i < N_CELLS; i++) {
    if (!pickedMask[i]) continue;
    if (mode === 'add') m[i] = 1;
    else if (mode === 'subtract') m[i] = 0;
    else m[i] ^= 1;
  }
  return maskToCells(m);
}

export function sameCells(a: readonly number[], b: readonly number[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Allowed vertical shift [min, max] (in rows) so that every cell stays on the grid. */
export function rowShiftBounds(cells: readonly number[]): [number, number] {
  let lo = N_LAT, hi = -1;
  for (const c of cells) {
    const r = cellRow(c);
    if (r < lo) lo = r;
    if (r > hi) hi = r;
  }
  if (hi < 0) return [0, 0];
  return [-lo, N_LAT - 1 - hi];
}

/** Translate a cell set on the grid. Longitude wraps around the globe. */
export function shiftCells(cells: readonly number[], dRow: number, dCol: number): number[] {
  const m = new Uint8Array(N_CELLS);
  for (const c of cells) {
    const r = cellRow(c) + dRow;
    if (r < 0 || r >= N_LAT) continue;
    const col = (((cellCol(c) + dCol) % N_LON) + N_LON) % N_LON;
    m[r * N_LON + col] = 1;
  }
  return maskToCells(m);
}
