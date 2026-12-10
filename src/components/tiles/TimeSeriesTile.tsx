import { useMemo, useState } from 'react';
import { cachedMeanSeries, movingAverage, rowSeries } from '../../data/aggregate';
import { describeCell, formatLat, latToRow, N_CELLS } from '../../data/grid';
import { useAppStore } from '../../store/appStore';
import { useGrid } from '../../store/selectors';
import { useUiStore } from '../../store/uiStore';
import { LineChart, type ChartSeries } from './LineChart';

/**
 * Curve of the mean anomaly per year: globe, current selection, every latitude line and
 * the cell hovered on the map. The smoothing toggle is LOCAL state (useState): it is a
 * pure presentation choice of this tile that no other component needs, nor undo.
 */
export function TimeSeriesTile() {
  const grid = useGrid();
  const selection = useAppStore((s) => s.doc.selection);
  const latLines = useAppStore((s) => s.doc.latLines);
  const hoverCell = useUiStore((s) => (s.highlight?.source === 'map' ? (s.highlight.cell ?? -1) : -1));
  const [smooth, setSmooth] = useState(false);

  const series = useMemo(() => {
    const f = (v: Float32Array) => (smooth ? movingAverage(v, 5) : v);
    const out: ChartSeries[] = [{ id: 'global', label: 'Globe', color: '#a1a1aa', values: f(grid.globalSeries), width: 1.4 }];
    for (const l of latLines) {
      out.push({ id: l.id, label: `Lat. ${formatLat(l.lat)}`, color: l.color, values: f(rowSeries(grid, latToRow(l.lat))), dashed: true, width: 1.4 });
    }
    if (selection.length > 0) {
      out.push({ id: 'sel', label: `Selection (${selection.length})`, color: '#111827', values: f(cachedMeanSeries(grid, selection)), width: 2.2 });
    }
    if (hoverCell >= 0 && hoverCell < N_CELLS) {
      const v = grid.values.subarray(hoverCell * grid.nYears, (hoverCell + 1) * grid.nYears);
      out.push({ id: 'hover', label: describeCell(hoverCell), color: '#f97316', values: f(v), width: 1.2, opacity: 0.85 });
    }
    return out;
  }, [grid, selection, latLines, hoverCell, smooth]);

  return (
    <div className="tile-content">
      <div className="tile-toolbar">
        <div className="chart-legend">
          {series.map((s) => (
            <span key={s.id}>
              <i style={{ background: s.color }} className={s.dashed ? 'dashed' : ''} /> {s.label}
            </span>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={smooth} onChange={(e) => setSmooth(e.target.checked)} /> 5-yr mean
        </label>
      </div>
      <LineChart series={series} years={grid.years} source="timeseries" />
      <p className="tile-help">Click or drag on the chart to set the year.</p>
    </div>
  );
}
