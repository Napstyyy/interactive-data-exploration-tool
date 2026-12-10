import { useMemo, useState } from 'react';
import { lonProfile, rowProfile } from '../../data/aggregate';
import { anomalyColor } from '../../data/colorScale';
import { cellCol, colLon, formatAnomaly, formatLat, formatLon, latToRow, N_LON } from '../../data/grid';
import { clearActiveGesture, setActiveGesture } from '../../lib/gestureRegistry';
import { linearScale, niceTicks } from '../../lib/scale';
import { MODE_COLOR, modeFromEvent, type SelectMode } from '../../lib/selection';
import { useElementSize } from '../../lib/useElementSize';
import { useAppStore } from '../../store/appStore';
import { useFocusCells, useGrid, useYearIndex } from '../../store/selectors';
import { useUiStore } from '../../store/uiStore';

const M = { l: 36, r: 8, t: 8, b: 22 };

/**
 * Histogram of the anomaly per longitude for the current year, over the focus cells.
 * Latitude lines are overlaid as step curves. Direct manipulation: click a bar or brush a
 * range of longitudes to select those cells on the map (with the same modifier keys).
 */
export function LongitudeTile() {
  const grid = useGrid();
  const yearIdx = useYearIndex();
  const year = useAppStore((s) => s.year);
  const latLines = useAppStore((s) => s.doc.latLines);
  const hasSelection = useAppStore((s) => s.doc.selection.length > 0);
  const focus = useFocusCells();
  const echoedCol = useUiStore((s) => {
    const h = s.highlight;
    if (!h || h.source === 'longitude') return -1;
    if (h.cell !== undefined && h.cell >= 0) return cellCol(h.cell);
    return h.lonCol ?? -1;
  });
  const [ref, { width, height }] = useElementSize<HTMLDivElement>();
  const [hoverCol, setHoverCol] = useState(-1);
  const [brush, setBrush] = useState<{ c0: number; c1: number; mode: SelectMode } | null>(null);

  const profile = useMemo(() => lonProfile(grid, focus, yearIdx), [grid, focus, yearIdx]);
  const lines = useMemo(
    () => latLines.map((l) => ({ line: l, values: rowProfile(grid, latToRow(l.lat), yearIdx) })),
    [grid, latLines, yearIdx],
  );

  let ext = 1;
  for (const v of profile) if (Number.isFinite(v)) ext = Math.max(ext, Math.abs(v));
  for (const { values } of lines) for (const v of values) if (Number.isFinite(v)) ext = Math.max(ext, Math.abs(v));
  ext *= 1.1;

  const plotW = Math.max(1, width - M.l - M.r);
  const bw = plotW / N_LON;
  const y = linearScale(-ext, ext, Math.max(M.t + 1, height - M.b), M.t);
  const colAt = (px: number) => Math.max(0, Math.min(N_LON - 1, Math.floor((px - M.l) / bw)));

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const c0 = colAt(e.clientX - rect.left);
    let current = { c0, c1: c0, mode: modeFromEvent(e) };
    let moved = false;
    setBrush(current);
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const c1 = colAt(ev.clientX - rect.left);
      moved = moved || c1 !== c0;
      current = { c0, c1, mode: modeFromEvent(ev) };
      setBrush(current);
    };
    const up = () => {
      finish();
      const lo = Math.min(current.c0, current.c1);
      const hi = Math.max(current.c0, current.c1);
      const picked = focus.filter((c) => {
        const col = cellCol(c);
        return col >= lo && col <= hi;
      });
      const label = moved
        ? `Longitude brush ${formatLon(colLon(lo) - 2)}–${formatLon(colLon(hi) + 2)}`
        : `Longitude bar ${formatLon(colLon(lo))}`;
      useAppStore.getState().selectCells(picked, current.mode, label);
    };
    const cancel = () => finish();
    function finish() {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      clearActiveGesture(cancel);
      setBrush(null);
    }
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    setActiveGesture(cancel);
  };

  const onHover = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    if (px < M.l || px > width - M.r) return onLeave();
    const col = colAt(px);
    setHoverCol(col);
    useUiStore.getState().setHighlight({ source: 'longitude', lonCol: col });
  };
  const onLeave = () => {
    setHoverCol(-1);
    useUiStore.getState().clearHighlight('longitude');
  };

  const yTicks = niceTicks(-ext, ext, Math.max(2, Math.floor(height / 45)));
  const markCol = hoverCol >= 0 ? hoverCol : echoedCol;

  return (
    <div className="tile-content">
      <div className="tile-toolbar">
        <span className="focus-pill">{hasSelection ? `Selection · ${focus.length} cells` : 'Whole globe'} · {year}</span>
        <div className="chart-legend">
          {lines.map(({ line }) => (
            <span key={line.id}>
              <i style={{ background: line.color }} /> {formatLat(line.lat)}
            </span>
          ))}
        </div>
      </div>
      <div ref={ref} className="chart">
        {width > 0 && height > 0 && (
          <svg width={width} height={height} className="chart-svg chart-svg--brush" onPointerDown={onPointerDown} onPointerMove={onHover} onPointerLeave={onLeave}>
            {yTicks.map((t) => (
              <g key={t}>
                <line x1={M.l} x2={width - M.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'axis-zero' : 'grid-line'} />
                <text x={M.l - 5} y={y(t)} className="axis-label" textAnchor="end" dominantBaseline="middle">
                  {t > 0 ? '+' : ''}
                  {t}
                </text>
              </g>
            ))}
            {Array.from(profile, (v, col) =>
              Number.isFinite(v) ? (
                <rect
                  key={col}
                  x={M.l + col * bw + 0.5}
                  width={Math.max(0.5, bw - 1)}
                  y={Math.min(y(0), y(v))}
                  height={Math.abs(y(v) - y(0))}
                  fill={anomalyColor(v)!}
                  stroke={col === markCol ? '#111827' : 'none'}
                  strokeWidth={1.5}
                />
              ) : null,
            )}
            {lines.map(({ line, values }) => {
              let d = '';
              let pen = false;
              values.forEach((v, col) => {
                if (!Number.isFinite(v)) {
                  pen = false;
                  return;
                }
                const x0 = M.l + col * bw;
                d += `${pen ? 'L' : 'M'}${x0.toFixed(1)},${y(v).toFixed(1)}H${(x0 + bw).toFixed(1)}`;
                pen = true;
              });
              return <path key={line.id} d={d} fill="none" stroke={line.color} strokeWidth={1.6} />;
            })}
            {[-180, -120, -60, 0, 60, 120, 180].map((lon) => (
              <text key={lon} x={M.l + ((lon + 180) / 4) * bw} y={height - 6} className="axis-label" textAnchor="middle">
                {formatLon(lon)}
              </text>
            ))}
            {brush && (
              <rect
                x={M.l + Math.min(brush.c0, brush.c1) * bw}
                width={(Math.abs(brush.c1 - brush.c0) + 1) * bw}
                y={M.t}
                height={height - M.t - M.b}
                fill={`${MODE_COLOR[brush.mode]}22`}
                stroke={MODE_COLOR[brush.mode]}
                strokeDasharray="5 3"
              />
            )}
          </svg>
        )}
        {hoverCol >= 0 && !brush && (
          <div className="chart-tip" style={M.l + hoverCol * bw > width / 2 ? { right: width - (M.l + hoverCol * bw) + 8 } : { left: M.l + (hoverCol + 1) * bw + 8 }}>
            <b>{formatLon(colLon(hoverCol))}</b>
            <div>Mean: {formatAnomaly(profile[hoverCol])}</div>
            {lines.map(({ line, values }) => (
              <div key={line.id}>
                <i style={{ background: line.color }} /> {formatLat(line.lat)}: {formatAnomaly(values[hoverCol])}
              </div>
            ))}
          </div>
        )}
      </div>
      <p className="tile-help">Click a bar or drag across bars to select those longitudes (Shift add · Alt subtract · Ctrl invert).</p>
    </div>
  );
}
