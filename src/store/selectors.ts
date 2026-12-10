import { ALL_CELLS, type Grid } from '../data/grid';
import { useAppStore } from './appStore';

/**
 * Fine-grained selector hooks: each component subscribes only to the slice of state it
 * renders, so e.g. hovering or panning does not re-render the charts.
 */
export function useGrid(): Grid {
  const grid = useAppStore((s) => s.grid);
  if (!grid) throw new Error('Grid not loaded');
  return grid;
}

export const useYearIndex = () => useAppStore((s) => (s.grid ? s.year - s.grid.firstYear : 0));

/** Cells aggregated by the secondary views: the selection, or every cell if it is empty. */
export function useFocusCells(): readonly number[] {
  const selection = useAppStore((s) => s.doc.selection);
  return selection.length > 0 ? selection : ALL_CELLS;
}
