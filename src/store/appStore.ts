import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { N_CELLS, snapLat } from '../data/grid';
import { createDataSlice, type DataSlice } from './dataSlice';
import { EMPTY_DOC, GROUP_COLORS, LINE_COLORS, createDocSlice, initialHistory, type DocSlice } from './docSlice';
import type { Doc, Group, LatLine, TileLayout, Tool, Viewport } from './types';
import { DEFAULT_TILES, createViewSlice, type ViewSlice } from './viewSlice';

/**
 * Main application store: ONE Zustand store composed of three slices.
 *  - data slice : the parsed grid (read-only)
 *  - doc slice  : selection, groups, latitude lines, comparison + undo/redo history
 *  - view slice : year, camera, tool, tile layout
 * Transient interaction state (hover, drag in progress, menus) lives in `uiStore.ts`.
 */
export type AppState = DataSlice & DocSlice & ViewSlice;

export interface PersistedWorkspace {
  doc: Doc;
  year: number;
  tool: Tool;
  viewport: Viewport;
  tiles: TileLayout[];
}

/** localStorage writes are debounced: panning the map must not serialise the doc 60×/s. */
function debouncedLocalStorage(delay = 400): StateStorage {
  const timers = new Map<string, number>();
  return {
    getItem: (name) => localStorage.getItem(name),
    setItem: (name, value) => {
      window.clearTimeout(timers.get(name));
      timers.set(name, window.setTimeout(() => localStorage.setItem(name, value), delay));
    },
    removeItem: (name) => localStorage.removeItem(name),
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const validCells = (v: unknown): number[] =>
  Array.isArray(v)
    ? [...new Set(v.filter((c): c is number => Number.isInteger(c) && c >= 0 && c < N_CELLS))].sort((a, b) => a - b)
    : [];

/** Validates any untrusted document (localStorage or imported JSON file). */
export function sanitizeDoc(raw: unknown): Doc {
  if (!isObj(raw)) return EMPTY_DOC;
  const groups: Group[] = (Array.isArray(raw.groups) ? raw.groups : []).filter(isObj).map((g, i) => ({
    id: typeof g.id === 'string' ? g.id : `g-import-${i}`,
    name: typeof g.name === 'string' && g.name.trim() ? g.name : `Group ${i + 1}`,
    color: typeof g.color === 'string' ? g.color : GROUP_COLORS[i % GROUP_COLORS.length],
    cells: validCells(g.cells),
    visible: g.visible !== false,
  }));
  const latLines: LatLine[] = (Array.isArray(raw.latLines) ? raw.latLines : [])
    .filter(isObj)
    .filter((l) => typeof l.lat === 'number' && Math.abs(l.lat) <= 90)
    .map((l, i) => ({
      id: typeof l.id === 'string' ? l.id : `l-import-${i}`,
      lat: snapLat(l.lat as number),
      color: typeof l.color === 'string' ? l.color : LINE_COLORS[i % LINE_COLORS.length],
    }));
  const ids = new Set(groups.map((g) => g.id));
  const comparison = (Array.isArray(raw.comparison) ? raw.comparison : []).filter(
    (id): id is string => typeof id === 'string' && ids.has(id),
  );
  return { selection: validCells(raw.selection), groups, latLines, comparison: [...new Set(comparison)] };
}

export function sanitizeTiles(raw: unknown): TileLayout[] {
  if (!Array.isArray(raw)) return DEFAULT_TILES;
  return DEFAULT_TILES.map((def) => {
    const t = raw.find((x) => isObj(x) && x.id === def.id) as Partial<TileLayout> | undefined;
    return t
      ? {
          id: def.id,
          visible: t.visible !== false,
          span: Number.isInteger(t.span) ? Math.min(12, Math.max(3, t.span as number)) : def.span,
          height: typeof t.height === 'number' ? Math.min(720, Math.max(180, t.height)) : def.height,
        }
      : def;
  }).sort((a, b) => {
    const ia = raw.findIndex((x) => isObj(x) && x.id === a.id);
    const ib = raw.findIndex((x) => isObj(x) && x.id === b.id);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
}

export const useAppStore = create<AppState>()(
  persist(
    (...a) => ({
      ...createDataSlice(...a),
      ...createDocSlice(...a),
      ...createViewSlice(...a),
    }),
    {
      name: 'global-temperature-viewer/workspace',
      version: 1,
      storage: createJSONStorage(() => debouncedLocalStorage()),
      // Only the workspace is saved: never the 29 MB grid, nor the history stack.
      partialize: (s): PersistedWorkspace => ({
        doc: s.doc,
        year: s.year,
        tool: s.tool,
        viewport: s.viewport,
        tiles: s.tiles,
      }),
      merge: (persisted, current) => {
        if (!isObj(persisted)) return current;
        const doc = sanitizeDoc(persisted.doc);
        const vp = persisted.viewport;
        return {
          ...current,
          doc,
          history: initialHistory(doc, 'Restored workspace'),
          year: typeof persisted.year === 'number' ? persisted.year : current.year,
          tool: persisted.tool === 'lasso' || persisted.tool === 'pan' ? persisted.tool : 'select',
          viewport:
            isObj(vp) && typeof vp.zoom === 'number' && typeof vp.cLon === 'number' && typeof vp.cLat === 'number'
              ? { zoom: vp.zoom, cLon: vp.cLon, cLat: vp.cLat }
              : current.viewport,
          tiles: sanitizeTiles(persisted.tiles),
        };
      },
    },
  ),
);
