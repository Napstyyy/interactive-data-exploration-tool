import type { StateCreator } from 'zustand';
import { DEFAULT_VIEWPORT, clampViewport, zoomViewportAt } from '../components/map/viewport';
import type { AppState } from './appStore';
import type { TileId, TileLayout, Tool, Viewport } from './types';

export const DEFAULT_TILES: TileLayout[] = [
  { id: 'timeseries', visible: true, span: 6, height: 300 },
  { id: 'compare', visible: true, span: 6, height: 300 },
  { id: 'longitude', visible: true, span: 6, height: 280 },
  { id: 'heatmap', visible: true, span: 6, height: 280 },
];

export const TILE_TITLES: Record<TileId, string> = {
  timeseries: 'Mean anomaly per year',
  longitude: 'Anomaly by longitude',
  heatmap: 'Year × latitude heatmap',
  compare: 'Group comparison',
};

export const TILE_MIN_SPAN = 3;
export const TILE_MIN_HEIGHT = 180;
export const TILE_MAX_HEIGHT = 720;

/**
 * View slice: navigation state (year, camera, tool) and the tile layout.
 * Not part of the undo history (moving through time or panning is not a "manipulation"
 * of the data), but persisted with the workspace.
 */
export interface ViewSlice {
  year: number;
  playing: boolean;
  tool: Tool;
  viewport: Viewport;
  mapSize: { w: number; h: number };
  tiles: TileLayout[];

  setYear: (year: number) => void;
  stepYear: (delta: number) => void;
  setPlaying: (playing: boolean) => void;
  togglePlaying: () => void;
  setTool: (tool: Tool) => void;
  setViewport: (vp: Viewport) => void;
  setMapSize: (w: number, h: number) => void;
  zoomBy: (factor: number, px?: number, py?: number) => void;
  resetViewport: () => void;
  toggleTile: (id: TileId) => void;
  moveTile: (id: TileId, targetId: TileId, before: boolean) => void;
  resizeTile: (id: TileId, span: number, height: number) => void;
  resetLayout: () => void;
}

export const createViewSlice: StateCreator<AppState, [['zustand/persist', unknown]], [], ViewSlice> = (
  set,
  get,
) => {
  const yearBounds = () => {
    const g = get().grid;
    return g ? [g.firstYear, g.lastYear] : [1880, 2025];
  };
  return {
    year: 2025,
    playing: false,
    tool: 'select',
    viewport: DEFAULT_VIEWPORT,
    mapSize: { w: 0, h: 0 },
    tiles: DEFAULT_TILES,

    setYear: (year) => {
      const [lo, hi] = yearBounds();
      const y = Math.round(Math.min(hi, Math.max(lo, year)));
      if (y !== get().year) set({ year: y });
    },
    stepYear: (delta) => get().setYear(get().year + delta),
    setPlaying: (playing) => set({ playing }),
    togglePlaying: () => {
      const [lo, hi] = yearBounds();
      if (!get().playing && get().year >= hi) set({ year: lo });
      set({ playing: !get().playing });
    },
    setTool: (tool) => set({ tool }),
    setViewport: (vp) => {
      const { w, h } = get().mapSize;
      set({ viewport: clampViewport(vp, w, h) });
    },
    setMapSize: (w, h) => set((s) => ({ mapSize: { w, h }, viewport: clampViewport(s.viewport, w, h) })),
    zoomBy: (factor, px, py) => {
      const { viewport, mapSize } = get();
      set({ viewport: zoomViewportAt(viewport, mapSize.w, mapSize.h, factor, px, py) });
    },
    resetViewport: () => set({ viewport: DEFAULT_VIEWPORT }),

    toggleTile: (id) => set((s) => ({ tiles: s.tiles.map((t) => (t.id === id ? { ...t, visible: !t.visible } : t)) })),
    moveTile: (id, targetId, before) =>
      set((s) => {
        if (id === targetId) return s;
        const moving = s.tiles.find((t) => t.id === id);
        if (!moving) return s;
        const rest = s.tiles.filter((t) => t.id !== id);
        const idx = rest.findIndex((t) => t.id === targetId);
        if (idx < 0) return s;
        rest.splice(before ? idx : idx + 1, 0, moving);
        return { tiles: rest };
      }),
    resizeTile: (id, span, height) =>
      set((s) => ({ tiles: s.tiles.map((t) => (t.id === id ? { ...t, span, height } : t)) })),
    resetLayout: () => set({ tiles: DEFAULT_TILES }),
  };
};
