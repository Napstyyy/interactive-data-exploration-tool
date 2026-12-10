import { useState } from 'react';
import { cachedMeanSeries, linearTrend } from '../../data/aggregate';
import { ALL_CELLS, formatAnomaly } from '../../data/grid';
import { modeFromEvent } from '../../lib/selection';
import { useAppStore } from '../../store/appStore';
import { useGrid, useYearIndex } from '../../store/selectors';

/** Summary of the selection + selection commands + "select by threshold" query. */
export function SelectionPanel() {
  const grid = useGrid();
  const yearIdx = useYearIndex();
  const year = useAppStore((s) => s.year);
  const selection = useAppStore((s) => s.doc.selection);
  const createGroup = useAppStore((s) => s.createGroupFromSelection);
  const compareSelection = useAppStore((s) => s.compareSelection);
  const clearSelection = useAppStore((s) => s.clearSelection);
  const invertSelection = useAppStore((s) => s.invertSelection);
  const selectAll = useAppStore((s) => s.selectAll);
  // Text being typed in a form field: local state until the user applies it.
  const [threshold, setThreshold] = useState('2');

  const has = selection.length > 0;
  const series = cachedMeanSeries(grid, has ? selection : ALL_CELLS);
  const mean = series[yearIdx];
  const trend = linearTrend(grid, series, 1980, grid.lastYear);

  const selectByThreshold = (e: React.MouseEvent, above: boolean) => {
    const t = Number(threshold);
    if (!Number.isFinite(t)) return;
    const picked: number[] = [];
    for (let c = 0; c < ALL_CELLS.length; c++) {
      const v = grid.values[c * grid.nYears + yearIdx];
      if (Number.isFinite(v) && (above ? v >= t : v <= t)) picked.push(c);
    }
    useAppStore.getState().selectCells(picked, modeFromEvent(e), `Cells ${above ? '≥' : '≤'} ${t} °C in ${year}`);
  };

  return (
    <section className="panel">
      <h2>Selection</h2>
      <div className="stats">
        <div>
          <strong>{has ? selection.length : 'None'}</strong>
          <span>{has ? 'cells' : '(globe shown)'}</span>
        </div>
        <div>
          <strong>{formatAnomaly(mean)}</strong>
          <span>mean {year}</span>
        </div>
        <div>
          <strong>{Number.isFinite(trend) ? `${trend >= 0 ? '+' : ''}${trend.toFixed(2)}` : '—'}</strong>
          <span>°C/decade since 1980</span>
        </div>
      </div>
      <div className="btn-row">
        <button className="btn primary" disabled={!has} onClick={() => createGroup()} title="Create a named group from the selection (G)">
          New group <kbd>G</kbd>
        </button>
        <button className="btn" disabled={!has} onClick={() => compareSelection()} title="Add the selection to the comparison tile (C)">
          Compare <kbd>C</kbd>
        </button>
      </div>
      <div className="btn-row">
        <button className="btn small" onClick={selectAll} title="Select all cells (Ctrl+A)">All</button>
        <button className="btn small" onClick={invertSelection} title="Invert the selection (Ctrl+I)">Invert</button>
        <button className="btn small" disabled={!has} onClick={clearSelection} title="Clear the selection (Esc)">Clear</button>
      </div>
      <div className="threshold" title="Select cells by value for the current year. Hold Shift to add, Alt to subtract, Ctrl to invert.">
        <span>Cells with anomaly</span>
        <button className="btn small" onClick={(e) => selectByThreshold(e, true)}>≥</button>
        <button className="btn small" onClick={(e) => selectByThreshold(e, false)}>≤</button>
        <input type="number" step="0.5" value={threshold} onChange={(e) => setThreshold(e.target.value)} aria-label="Threshold in °C" />
        <span>°C</span>
      </div>
    </section>
  );
}
