import type { StateCreator } from 'zustand';
import type { Grid } from '../data/grid';
import { loadGrid } from '../data/loadData';
import type { AppState } from './appStore';

/** Read-only data slice: the parsed temperature grid. Never persisted, never in history. */
export interface DataSlice {
  grid: Grid | null;
  loadStatus: 'idle' | 'loading' | 'ready' | 'error';
  loadError: string | null;
  loadData: () => Promise<void>;
}

export const createDataSlice: StateCreator<AppState, [['zustand/persist', unknown]], [], DataSlice> = (
  set,
  get,
) => ({
  grid: null,
  loadStatus: 'idle',
  loadError: null,
  loadData: async () => {
    const status = get().loadStatus;
    if (status === 'loading' || status === 'ready') return;
    set({ loadStatus: 'loading', loadError: null });
    try {
      const grid = await loadGrid();
      const year = Math.min(grid.lastYear, Math.max(grid.firstYear, get().year));
      set({ grid, year, loadStatus: 'ready' });
    } catch (e) {
      set({ loadStatus: 'error', loadError: e instanceof Error ? e.message : String(e) });
    }
  },
});
