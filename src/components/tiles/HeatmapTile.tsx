import { useEffect, useMemo, useRef, useState } from 'react';
import { latYearMatrix } from '../../data/aggregate';
import { anomalyColor } from '../../data/colorScale';
import { cellRow, formatAnomaly, formatLat, latToRow, N_LAT, rowLat } from '../../data/grid';
import { clearActiveGesture, setActiveGesture } from '../../lib/gestureRegistry';
import { prepareCanvas } from '../../lib/scale';
import { MODE_COLOR, modeFromEvent, type SelectMode } from '../../lib/selection';
import { useElementSize } from '../../lib/useElementSize';
import { useAppStore } from '../../store/appStore';
import { useFocusCells, useGrid } from '../../store/selectors';
import { useUiStore } from '../../store/uiStore';

const M = { l: 34, r: 8, t: 6, b: 20 };

/**
 * Year × latitude heatmap (canvas: 146 × 45 rectangles) of the focus cells.
 * Gestures: click -> set year; horizontal drag -> scrub the year; vertical drag -> brush a
 * latitude band, which selects those latitudes on the map (modifier keys apply).
 */
export function HeatmapTile() {
  const grid = useGrid();
  const year = useAppStore((s) => s.year);
  const latLines = useAppStore((s) => s.doc.latLines);
  const hasSelection = useAppStore((s) => s.doc.selection.length > 0);
  const focus = useFocusCells();
  // Two primitive selectors (a selector must not return a new object on every call).
  const echoRow = useUiStore((s) => {
    const h = s.highlight;
    if (!h || h.source === 'heatmap') return -1;
    return h.cell !== undefined && h.cell >= 0 ? cellRow(h.cell) : (h.latRow ?? -1);
  });
  const echoYear = useUiStore((s) => (s.highlight && s.highlight.source !== 'heatmap' ? (s.highlight.year ?? -1) : -1));
  const [ref, { width, height }] = useElementSize<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<{ row: number; year: number; x: number; y: number } | null>(null);
  const [brush, setBrush] = useState<{ r0: number; r1: number; mode: SelectMode } | null>(null);

  const matrix = useMemo(() => latYearMatrix(grid, focus), [grid, focus]);
  const plotW = Math.max(1, width - M.l - M.r);
  const plotH = Math.max(1, height - M.t - M.b);
  const cw = plotW / grid.nYears;
  const rh = plotH / N_LAT;
  const xOfYear = (yr: number) => M.l + (yr - grid.firstYear) * cw;
  const yOfRow = (row: number) => M.t + (N_LAT - 1 - row) * rh;
  const yearAt = (px: number) => grid.firstYear + Math.max(0, Math.min(grid.nYears - 1, Math.floor((px - M.l) / cw)));
  const rowAt = (py: number) => Math.max(0, Math.min(N_LAT - 1, N_LAT - 1 - Math.floor((py - M.t) / rh)));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width === 0 || height === 0) return;
    const ctx = prepareCanvas(canvas, width, height);
    if (!ctx) return;
    for (let r = 0; r < N_LAT; r++) {
      for (let yi = 0; yi < grid.nYears; yi++) {
        ctx.fillStyle = anomalyColor(matrix[r * grid.nYears + yi]) ?? '#ececef';
        ctx.fillRect(M.l + yi * cw, yOfRow(r), cw + 0.6, rh + 0.6);
      }
    }
    // axes
    ctx.fillStyle = '#52525b';
    ctx.font = '10px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const lat of [-60, -30, 0, 30, 60]) ctx.fillText(formatLat(lat), M.l - 4, yOfRow(latToRow(lat)) + rh / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (let yr = 1880; yr <= grid.lastYear; yr += width < 380 ? 40 : 20) ctx.fillText(String(yr), xOfYear(yr), height - 6);
    // latitude lines
    for (const l of latLines) {
      const yy = yOfRow(latToRow(l.lat));
      ctx.strokeStyle = l.color;
      ctx.lineWidth = 2;
      ctx.strokeRect(M.l, yy, plotW, rh);
    }
    // echoed highlight (hovered cell row / year from another view)
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 1.5;
    if (echoRow >= 0) ctx.strokeRect(M.l, yOfRow(echoRow), plotW, rh);
    if (echoYear >= 0) {
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(xOfYear(echoYear) + cw / 2, M.t);
      ctx.lineTo(xOfYear(echoYear) + cw / 2, M.t + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // current year
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xOfYear(year) + cw / 2, M.t);
    ctx.lineTo(xOfYear(year) + cw / 2, M.t + plotH);
    ctx.stroke();
    // brush
    if (brush) {
      const top = yOfRow(Math.max(brush.r0, brush.r1));
      const bottom = yOfRow(Math.min(brush.r0, brush.r1)) + rh;
      ctx.fillStyle = `${MODE_COLOR[brush.mode]}33`;
      ctx.fillRect(M.l, top, plotW, bottom - top);
      ctx.strokeStyle = MODE_COLOR[brush.mode];
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(M.l, top, plotW, bottom - top);
      ctx.setLineDash([]);
    }
    // the drawing helpers are derived from width/height/grid, listed below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matrix, width, height, year, latLines, echoRow, echoYear, brush, grid]);

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const s = useAppStore.getState();
    const startYear = s.year;
    const r0 = rowAt(sy);
    let axis: 'year' | 'rows' | null = null;
    let current = { r0, r1: r0, mode: modeFromEvent(e) };
    s.setPlaying(false);
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;
      if (!axis) {
        if (Math.hypot(x - sx, y - sy) < 5) return;
        axis = Math.abs(x - sx) > Math.abs(y - sy) ? 'year' : 'rows';
      }
      if (axis === 'year') useAppStore.getState().setYear(yearAt(x));
      else {
        current = { r0, r1: rowAt(y), mode: modeFromEvent(ev) };
        setBrush(current);
      }
    };
    const up = () => {
      finish();
      const st = useAppStore.getState();
      if (!axis) st.setYear(yearAt(sx));
      else if (axis === 'rows') {
        const lo = Math.min(current.r0, current.r1);
        const hi = Math.max(current.r0, current.r1);
        const picked = focus.filter((c) => {
          const r = cellRow(c);
          return r >= lo && r <= hi;
        });
        st.selectCells(picked, current.mode, `Latitude brush ${formatLat(rowLat(lo) - 2)}-${formatLat(rowLat(hi) + 2)}`);
      }
    };
    const cancel = () => {
      finish();
      useAppStore.getState().setYear(startYear);
    };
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

  const onHover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < M.l || x > width - M.r || y < M.t || y > height - M.b) return onLeave();
    const row = rowAt(y);
    const yr = yearAt(x);
    setHover({ row, year: yr, x, y });
    useUiStore.getState().setHighlight({ source: 'heatmap', latRow: row, year: yr });
  };
  const onLeave = () => {
    setHover(null);
    useUiStore.getState().clearHighlight('heatmap');
  };

  return (
    <div className="tile-content">
      <div className="tile-toolbar">
        <span className="focus-pill">{hasSelection ? `Selection · ${focus.length} cells` : 'Whole globe'}</span>
      </div>
      <div ref={ref} className="chart">
        <canvas ref={canvasRef} className="chart-canvas" onPointerDown={onPointerDown} onPointerMove={onHover} onPointerLeave={onLeave} />
        {hover && !brush && (
          <div className="chart-tip" style={hover.x > width / 2 ? { right: width - hover.x + 10, top: hover.y } : { left: hover.x + 10, top: hover.y }}>
            <b>
              {formatLat(rowLat(hover.row))} · {hover.year}
            </b>
            <div>{formatAnomaly(matrix[hover.row * grid.nYears + hover.year - grid.firstYear])}</div>
          </div>
        )}
      </div>
      <p className="tile-help">Click / drag sideways: set the year · Drag up-down: select a latitude band.</p>
    </div>
  );
}
