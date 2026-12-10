import { useEffect, useMemo } from 'react';
import { cachedMeanSeries, linearTrend } from '../../data/aggregate';
import { formatAnomaly } from '../../data/grid';
import { acceptsPayload, registerDropTarget } from '../../lib/dnd';
import { useSortable } from '../../lib/useSortable';
import { useAppStore } from '../../store/appStore';
import { useGrid, useYearIndex } from '../../store/selectors';
import type { Group } from '../../store/types';
import { useUiStore } from '../../store/uiStore';
import { LineChart, type ChartSeries } from './LineChart';

/**
 * Comparison tile: a drop zone that receives named groups (dragged from the Groups panel)
 * or the current map selection (dragged off the map), and compares them in one chart.
 * The list of compared groups can be reordered by drag (animated insertion preview).
 */
export function CompareTile() {
  const grid = useGrid();
  const yearIdx = useYearIndex();
  const comparison = useAppStore((s) => s.doc.comparison);
  const groups = useAppStore((s) => s.doc.groups);
  const reorderComparison = useAppStore((s) => s.reorderComparison);
  const removeFromComparison = useAppStore((s) => s.removeFromComparison);
  const drag = useUiStore((s) => s.drag);
  const hoveredGroup = useUiStore((s) => s.highlight?.groupId);

  const items = useMemo(
    () => comparison.map((id) => groups.find((g) => g.id === id)).filter((g): g is Group => !!g),
    [comparison, groups],
  );
  const series: ChartSeries[] = items.map((g) => ({
    id: g.id,
    label: g.name,
    color: g.color,
    values: cachedMeanSeries(grid, g.cells),
    width: hoveredGroup === g.id ? 3.2 : 2,
  }));

  const { containerRef, onPointerDown, itemStyle, draggingId } = useSortable({
    ids: items.map((g) => g.id),
    onReorder: reorderComparison,
  });

  useEffect(
    () =>
      registerDropTarget('compare', {
        accepts: (p) => p.kind === 'group' || (p.kind === 'selection' && useAppStore.getState().doc.selection.length > 0),
        drop: (p) => {
          const s = useAppStore.getState();
          const ui = useUiStore.getState();
          if (p.kind === 'selection') {
            if (s.compareSelection()) ui.showToast('Selection added to the comparison as a new group');
          } else if (p.kind === 'group') {
            const g = s.doc.groups.find((x) => x.id === p.groupId);
            if (!s.addToComparison(p.groupId)) ui.showToast(`"${g?.name}" is already compared`);
          }
        },
      }),
    [],
  );

  const ready = drag ? acceptsPayload('compare', drag.payload) : false;
  const over = drag?.over === 'compare';

  return (
    <div className={`tile-content compare ${ready ? 'drop-zone-ready' : ''} ${over ? 'drop-zone-over' : ''}`} data-drop-target="compare">
      <div className="compare-layout">
        <div className="compare-list" ref={containerRef}>
          {items.map((g) => {
            const v = cachedMeanSeries(grid, g.cells)[yearIdx];
            const trend = linearTrend(grid, cachedMeanSeries(grid, g.cells), 1980, grid.lastYear);
            return (
              <div
                key={g.id}
                data-sort-id={g.id}
                className={`compare-item ${draggingId === g.id ? 'is-dragging' : ''}`}
                style={itemStyle(g.id)}
                onPointerDown={onPointerDown(g.id)}
                onPointerEnter={() => useUiStore.getState().setHighlight({ source: 'compare', groupId: g.id })}
                onPointerLeave={() => useUiStore.getState().clearHighlight('compare')}
                title="Drag to reorder"
              >
                <span className="grip" aria-hidden>⋮⋮</span>
                <i className="swatch" style={{ background: g.color }} />
                <span className="compare-name">
                  {g.name}
                  <small>
                    {formatAnomaly(v)} · {Number.isFinite(trend) ? `${trend >= 0 ? '+' : ''}${trend.toFixed(2)} °C/dec.` : '-'}
                  </small>
                </span>
                <button className="icon-btn" onClick={() => removeFromComparison(g.id)} title="Remove from comparison" aria-label={`Remove ${g.name}`}>
                  ✕
                </button>
              </div>
            );
          })}
          <div className="compare-drop-hint">
            {over ? 'Release to compare' : items.length === 0 ? 'Drag a group from the sidebar, or drag the map selection here' : '+ drop more groups'}
          </div>
        </div>
        <LineChart series={series} years={grid.years} source="compare" emptyText="No group compared yet" />
      </div>
    </div>
  );
}
