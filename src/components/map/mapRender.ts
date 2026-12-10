import earthUrl from '../../assets/earth.png';
import { anomalyColor, textColorFor } from '../../data/colorScale';
import { N_CELLS, N_LAT, N_LON, cellCol, cellRow, formatLat, formatLon, rowLat, type Grid } from '../../data/grid';
import { MODE_COLOR, type SelectMode } from '../../lib/selection';
import type { Group, LatLine } from '../../store/types';
import type { Highlight } from '../../store/uiStore';
import { cellPixels, cellScreenRect, latToY, lonToX, zoomLevel, type MapGeom } from './viewport';

/** earth.png covers 180°W–180°E and 90°S–84°N (measured on the image). */
const IMAGE_TOP_LAT = 84;
const IMAGE_BOTTOM_LAT = -90;

let landPromise: Promise<HTMLCanvasElement> | null = null;

/**
 * Pre-processes earth.png once into a transparent overlay: a light shade on land and
 * dark coastlines, so the temperature colours stay readable underneath.
 */
export function loadLandOverlay(): Promise<HTMLCanvasElement> {
  if (!landPromise) {
    landPromise = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return reject(new Error('2D canvas unavailable'));
        ctx.drawImage(img, 0, 0);
        const src = ctx.getImageData(0, 0, w, h);
        const out = ctx.createImageData(w, h);
        const a = (x: number, y: number) => src.data[(y * w + x) * 4 + 3] > 127;
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            if (!a(x, y)) continue;
            const k = (y * w + x) * 4;
            const coast = !a(x - 1, y) || !a(x + 1, y) || !a(x, y - 1) || !a(x, y + 1);
            out.data[k] = out.data[k + 1] = out.data[k + 2] = coast ? 25 : 0;
            out.data[k + 3] = coast ? 230 : 26;
          }
        }
        ctx.putImageData(out, 0, 0);
        resolve(canvas);
      };
      img.onerror = () => reject(new Error('Could not load earth.png'));
      img.src = earthUrl;
    });
  }
  return landPromise;
}

export interface MapOverlay {
  rubber: { x0: number; y0: number; x1: number; y1: number } | null;
  lasso: [number, number][] | null;
  mode: SelectMode;
  /** Live preview of the selection during a gesture (replaces the selection rendering). */
  preview: Uint8Array | null;
  /** Translated copy of the selection while it is dragged. */
  moved: Uint8Array | null;
  activeLine: { id: string; lat: number; removing: boolean } | null;
  dropLineLat: number | null;
}

export interface MapRenderInput {
  grid: Grid;
  yearIdx: number;
  geom: MapGeom;
  selectionMask: Uint8Array;
  selectionCount: number;
  groups: Group[];
  latLines: LatLine[];
  highlight: Highlight | null;
  land: HTMLCanvasElement | null;
  hatch: CanvasPattern | null;
  overlay: MapOverlay;
}

export function createHatch(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const c = document.createElement('canvas');
  c.width = c.height = 6;
  const p = c.getContext('2d');
  if (!p) return null;
  p.fillStyle = '#ececef';
  p.fillRect(0, 0, 6, 6);
  p.strokeStyle = '#c4c4cc';
  p.lineWidth = 1;
  p.beginPath();
  p.moveTo(0, 6);
  p.lineTo(6, 0);
  p.stroke();
  return ctx.createPattern(c, 'repeat');
}

/** Adds the outline of a cell set (edges between member and non-member cells) to the path. */
function traceBoundary(ctx: CanvasRenderingContext2D, g: MapGeom, mask: Uint8Array) {
  ctx.beginPath();
  for (let id = 0; id < N_CELLS; id++) {
    if (!mask[id]) continue;
    const r = cellRow(id);
    const c = cellCol(id);
    const { x, y, size } = cellScreenRect(g, r, c);
    if (r === N_LAT - 1 || !mask[id + N_LON]) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + size, y);
    }
    if (r === 0 || !mask[id - N_LON]) {
      ctx.moveTo(x, y + size);
      ctx.lineTo(x + size, y + size);
    }
    if (c === 0 || !mask[id - 1]) {
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + size);
    }
    if (c === N_LON - 1 || !mask[id + 1]) {
      ctx.moveTo(x + size, y);
      ctx.lineTo(x + size, y + size);
    }
  }
}

function strokeBoundary(ctx: CanvasRenderingContext2D, g: MapGeom, mask: Uint8Array, color: string, width: number, dash: number[] = []) {
  traceBoundary(ctx, g, mask);
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = width + 2.5;
  ctx.stroke();
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.setLineDash([]);
}

function maskOf(cells: readonly number[]): Uint8Array {
  const m = new Uint8Array(N_CELLS);
  for (const c of cells) m[c] = 1;
  return m;
}

function visibleRange(g: MapGeom) {
  const size = cellPixels(g);
  const c0 = Math.max(0, Math.floor(-g.ox / size));
  const c1 = Math.min(N_LON - 1, Math.floor((g.w - g.ox) / size));
  const rTop = Math.max(0, Math.floor(-g.oy / size));
  const rBottom = Math.min(N_LAT - 1, Math.floor((g.h - g.oy) / size));
  return { c0, c1, r0: N_LAT - 1 - rBottom, r1: N_LAT - 1 - rTop };
}

export function renderMap(ctx: CanvasRenderingContext2D, input: MapRenderInput) {
  const { grid, yearIdx, geom: g, selectionMask, selectionCount, overlay } = input;
  const ny = grid.nYears;
  const size = cellPixels(g);
  const level = zoomLevel(g);
  const worldX = g.ox;
  const worldY = g.oy;
  const worldW = 360 * g.s;
  const worldH = 180 * g.s;

  ctx.fillStyle = '#f4f4f5';
  ctx.fillRect(0, 0, g.w, g.h);

  // Which mask drives the "dimmed / highlighted" rendering: the live preview if a selection
  // gesture is in progress, else the committed selection.
  const activeMask = overlay.preview ?? overlay.moved ?? (selectionCount > 0 ? selectionMask : null);
  let activeCount = 0;
  if (activeMask) for (let i = 0; i < N_CELLS; i++) activeCount += activeMask[i];
  const dim = activeMask !== null && activeCount > 0;

  // 1. Cells coloured by anomaly.
  const { c0, c1, r0, r1 } = visibleRange(g);
  const pad = size > 6 ? 0.5 : 0; // tiny overlap avoids hairline seams
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const id = r * N_LON + c;
      const { x, y } = cellScreenRect(g, r, c);
      const v = grid.values[id * ny + yearIdx];
      const color = anomalyColor(v);
      ctx.globalAlpha = dim && !activeMask![id] ? 0.33 : 1;
      if (color) ctx.fillStyle = color;
      else if (input.hatch) ctx.fillStyle = input.hatch;
      else ctx.fillStyle = '#e4e4e7';
      ctx.fillRect(x, y, size + pad, size + pad);
    }
  }
  ctx.globalAlpha = 1;

  // 2. Land overlay (shade + coastlines).
  if (input.land) {
    const top = latToY(g, IMAGE_TOP_LAT);
    const bottom = latToY(g, IMAGE_BOTTOM_LAT);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(input.land, worldX, top, worldW, bottom - top);
  }

  // 3. Semantic zoom: graticule, labels, then values.
  if (level !== 'overview') {
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (let c = c0; c <= c1 + 1; c++) {
      const x = worldX + c * size;
      ctx.moveTo(x, Math.max(0, worldY));
      ctx.lineTo(x, Math.min(g.h, worldY + worldH));
    }
    for (let r = 0; r <= N_LAT; r++) {
      const y = worldY + r * size;
      ctx.moveTo(Math.max(0, worldX), y);
      ctx.lineTo(Math.min(g.w, worldX + worldW), y);
    }
    ctx.stroke();
  }
  if (level === 'values') {
    const fontSize = Math.min(14, Math.max(9, size * 0.26));
    ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const id = r * N_LON + c;
        const v = grid.values[id * ny + yearIdx];
        const { x, y } = cellScreenRect(g, r, c);
        ctx.globalAlpha = dim && !activeMask![id] ? 0.4 : 1;
        ctx.fillStyle = Number.isFinite(v) ? textColorFor(v) : '#71717a';
        const text = Number.isFinite(v) ? `${v > 0 ? '+' : ''}${v.toFixed(1)}` : 'NA';
        ctx.fillText(text, x + size / 2, y + size / 2 + (size > 60 ? -6 : 0));
        if (size > 60) {
          ctx.font = `400 ${fontSize * 0.72}px system-ui, sans-serif`;
          ctx.fillText(`${formatLat(rowLat(r))} ${formatLon(-178 + 4 * c)}`, x + size / 2, y + size / 2 + 10);
          ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // 4. Named groups: outline in their colour (tinted when hovered in another view).
  const hl = input.highlight;
  for (const group of input.groups) {
    if (!group.visible && hl?.groupId !== group.id) continue;
    const m = maskOf(group.cells);
    if (hl?.groupId === group.id) {
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = group.color;
      for (const id of group.cells) {
        const { x, y } = cellScreenRect(g, cellRow(id), cellCol(id));
        ctx.fillRect(x, y, size, size);
      }
      ctx.globalAlpha = 1;
    }
    strokeBoundary(ctx, g, m, group.color, hl?.groupId === group.id ? 3 : 2, [6, 3]);
  }

  // 5. Selection (or its live preview / moved copy).
  if (overlay.preview) {
    strokeBoundary(ctx, g, overlay.preview, MODE_COLOR[overlay.mode], 2, [5, 3]);
  } else if (overlay.moved) {
    strokeBoundary(ctx, g, selectionMask, 'rgba(17,24,39,0.35)', 1.5, [3, 3]);
    strokeBoundary(ctx, g, overlay.moved, '#111827', 2.5);
  } else if (selectionCount > 0) {
    strokeBoundary(ctx, g, selectionMask, '#111827', 2.2);
  }

  // 6. Highlights echoed from the other views (linking).
  if (hl) {
    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#111827';
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    if (hl.lonCol !== undefined && hl.source !== 'map') {
      const x = worldX + hl.lonCol * size;
      ctx.fillRect(x, worldY, size, worldH);
      ctx.strokeRect(x, worldY, size, worldH);
    }
    if (hl.latRow !== undefined && hl.source !== 'map') {
      const y = worldY + (N_LAT - 1 - hl.latRow) * size;
      ctx.fillRect(worldX, y, worldW, size);
      ctx.strokeRect(worldX, y, worldW, size);
    }
    if (hl.cell !== undefined && hl.cell >= 0) {
      const { x, y } = cellScreenRect(g, cellRow(hl.cell), cellCol(hl.cell));
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, size, size);
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, size, size);
    }
    ctx.restore();
  }

  // 7. Latitude lines.
  const x0 = Math.max(0, worldX);
  const x1 = Math.min(g.w, worldX + worldW);
  const drawLine = (lat: number, color: string, opts: { active?: boolean; removing?: boolean; ghost?: boolean }) => {
    const y = latToY(g, lat);
    ctx.save();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    ctx.lineWidth = opts.active ? 3 : 2;
    ctx.strokeStyle = opts.removing ? '#dc2626' : color;
    ctx.setLineDash(opts.removing || opts.ghost ? [8, 5] : []);
    ctx.stroke();
    ctx.setLineDash([]);
    const label = opts.removing ? `${formatLat(lat)} · release to remove` : formatLat(lat);
    ctx.font = '600 11px system-ui, sans-serif';
    const tw = ctx.measureText(label).width + 12;
    ctx.fillStyle = opts.removing ? '#dc2626' : color;
    ctx.beginPath();
    ctx.roundRect(x0 + 6, y - 9, tw, 18, 9);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x0 + 12, y + 0.5);
    // grab handle on the right
    ctx.beginPath();
    ctx.arc(x1 - 12, y, opts.active ? 7 : 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = opts.removing ? '#dc2626' : color;
    ctx.stroke();
    ctx.restore();
  };
  for (const line of input.latLines) {
    const active = overlay.activeLine?.id === line.id ? overlay.activeLine : null;
    if (active) drawLine(active.lat, line.color, { active: true, removing: active.removing });
    else drawLine(line.lat, line.color, {});
  }
  if (overlay.dropLineLat !== null) drawLine(overlay.dropLineLat, '#2563eb', { ghost: true });

  // 8. Gesture overlays.
  const modeColor = MODE_COLOR[overlay.mode];
  if (overlay.rubber) {
    const { x0: ax, y0: ay, x1: bx, y1: by } = overlay.rubber;
    ctx.fillStyle = `${modeColor}22`;
    ctx.strokeStyle = modeColor;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.fillRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
    ctx.strokeRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
    ctx.setLineDash([]);
  }
  if (overlay.lasso && overlay.lasso.length > 1) {
    ctx.beginPath();
    overlay.lasso.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = `${modeColor}22`;
    ctx.fill();
    ctx.strokeStyle = modeColor;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 9. Graticule labels on the canvas border (semantic zoom).
  if (level !== 'overview') {
    ctx.font = '500 10px system-ui, sans-serif';
    ctx.fillStyle = '#3f3f46';
    const step = size >= 40 ? 10 : 20;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    for (let lon = -180; lon <= 180; lon += step) {
      const x = lonToX(g, lon);
      if (x < 16 || x > g.w - 16) continue;
      label(ctx, formatLon(lon), x, g.h - 3);
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let lat = -80; lat <= 80; lat += step) {
      const y = latToY(g, lat);
      if (y < 10 || y > g.h - 18) continue;
      label(ctx, formatLat(lat), g.w - 4, y);
    }
  }
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 3;
  ctx.strokeText(text, x, y);
  ctx.restore();
  ctx.fillText(text, x, y);
}
