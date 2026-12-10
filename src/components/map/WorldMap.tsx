import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { N_CELLS, cellCol, cellRow, describeCell, formatLat, latToRow, snapLat } from '../../data/grid';
import { acceptsPayload, dropTargetAt, performDrop, registerDropTarget } from '../../lib/dnd';
import { clearActiveGesture, setActiveGesture } from '../../lib/gestureRegistry';
import { pointInPolygon, prepareCanvas } from '../../lib/scale';
import {
  MODE_LABEL,
  combine,
  modeFromEvent,
  rowShiftBounds,
  shiftCells,
  toMask,
  type SelectMode,
} from '../../lib/selection';
import { useAppStore } from '../../store/appStore';
import { useGrid, useYearIndex } from '../../store/selectors';
import type { Viewport } from '../../store/types';
import { useUiStore, type MenuItem } from '../../store/uiStore';
import { createHatch, loadLandOverlay, renderMap, type MapOverlay } from './mapRender';
import { Minimap } from './Minimap';
import {
  cellAtPoint,
  cellPixels,
  cellScreenRect,
  geomFor,
  latToY,
  screenToLat,
  type MapGeom,
} from './viewport';

/**
 * Gesture in progress on the map. It lives in a ref (not in a store): it changes at
 * pointer rate and only this component needs it. Only the RESULT of a gesture is
 * committed to the store, on pointerup, as a single undoable action.
 */
type Gesture =
  | { kind: 'pan'; sx: number; sy: number; start: Viewport }
  | { kind: 'rubber'; x0: number; y0: number; x1: number; y1: number; mode: SelectMode; moved: boolean; cell: number }
  | { kind: 'lasso'; pts: [number, number][]; mode: SelectMode; moved: boolean; cell: number }
  | { kind: 'move'; sx: number; sy: number; dRow: number; dCol: number; moved: boolean; outside: boolean; cell: number }
  | { kind: 'latline'; id: string; sy: number; origLat: number; lat: number; removing: boolean; moved: boolean };

const EMPTY_OVERLAY: MapOverlay = {
  rubber: null,
  lasso: null,
  mode: 'replace',
  preview: null,
  moved: null,
  activeLine: null,
  dropLineLat: null,
};

export function WorldMap() {
  const grid = useGrid();
  const yearIdx = useYearIndex();
  const doc = useAppStore((s) => s.doc);
  const viewport = useAppStore((s) => s.viewport);
  const tool = useAppStore((s) => s.tool);
  const highlight = useUiStore((s) => s.highlight);
  const drag = useUiStore((s) => s.drag);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [land, setLand] = useState<HTMLCanvasElement | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const overlayRef = useRef<MapOverlay>(EMPTY_OVERLAY);
  const hatchRef = useRef<CanvasPattern | null>(null);
  const spaceRef = useRef(false);
  const frameRef = useRef(0);

  const geom = useMemo(() => geomFor(size.w, size.h, viewport), [size, viewport]);
  const selectionMask = toMask(doc.selection);

  // Latest render inputs, read by the rAF callback and the native event handlers.
  const latest = useRef({ grid, yearIdx, doc, geom, highlight, drag, land, tool, selectionMask });

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const L = latest.current;
    if (!canvas || L.geom.w === 0) return;
    const ctx = prepareCanvas(canvas, L.geom.w, L.geom.h);
    if (!ctx) return;
    if (!hatchRef.current) hatchRef.current = createHatch(ctx);
    let overlay = overlayRef.current;
    // Preview of a latitude line being dragged from the sidebar palette.
    if (L.drag?.payload.kind === 'latline' && L.drag.over === 'map' && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      overlay = { ...overlay, dropLineLat: snapLat(Math.max(-90, Math.min(90, screenToLat(L.geom, L.drag.y - rect.top)))) };
    }
    renderMap(ctx, {
      grid: L.grid,
      yearIdx: L.yearIdx,
      geom: L.geom,
      selectionMask: L.selectionMask,
      selectionCount: L.doc.selection.length,
      groups: L.doc.groups,
      latLines: L.doc.latLines,
      highlight: L.highlight,
      land: L.land,
      hatch: hatchRef.current,
      overlay,
    });
  }, []);

  const requestDraw = useCallback(() => {
    if (frameRef.current) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      draw();
    });
  }, [draw]);

  useLayoutEffect(() => {
    latest.current = { grid, yearIdx, doc, geom, highlight, drag, land, tool, selectionMask };
    requestDraw();
  });

  useEffect(
    () => () => {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = 0; // allow a new frame to be scheduled (StrictMode remounts)
    },
    [],
  );

  useEffect(() => {
    let alive = true;
    loadLandOverlay()
      .then((c) => alive && setLand(c))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  // Canvas size follows the container.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      const w = Math.floor(width);
      const h = Math.floor(height);
      setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
      useAppStore.getState().setMapSize(w, h);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---------------------------------------------------------------- helpers
  const localPoint = (e: { clientX: number; clientY: number }) => {
    const rect = containerRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const lineAt = (g: MapGeom, y: number) => {
    const lines = latest.current.doc.latLines;
    let best: { id: string; lat: number } | null = null;
    let bestD = 7;
    for (const l of lines) {
      const d = Math.abs(latToY(g, l.lat) - y);
      if (d < bestD) {
        best = l;
        bestD = d;
      }
    }
    return best;
  };

  const setCursor = (c: string) => {
    if (containerRef.current && containerRef.current.style.cursor !== c) containerRef.current.style.cursor = c;
  };

  const hoverCursor = (x: number, y: number) => {
    const L = latest.current;
    if (spaceRef.current || L.tool === 'pan') return 'grab';
    if (lineAt(L.geom, y)) return 'ns-resize';
    const cell = cellAtPoint(L.geom, x, y);
    if (cell >= 0 && L.selectionMask[cell]) return 'move';
    return 'crosshair';
  };

  /** Cells picked by a rubber band: every cell whose square intersects the rectangle. */
  const cellsInRect = (g: MapGeom, ax: number, ay: number, bx: number, by: number) => {
    const out: number[] = [];
    const xMin = Math.min(ax, bx), xMax = Math.max(ax, bx), yMin = Math.min(ay, by), yMax = Math.max(ay, by);
    for (let id = 0; id < N_CELLS; id++) {
      const { x, y, size } = cellScreenRect(g, cellRow(id), cellCol(id));
      if (x + size > xMin && x < xMax && y + size > yMin && y < yMax) out.push(id);
    }
    return out;
  };

  /** Cells picked by a lasso: every cell whose centre is inside the polygon. */
  const cellsInLasso = (g: MapGeom, pts: [number, number][]) => {
    const out: number[] = [];
    if (pts.length < 3) return out;
    for (let id = 0; id < N_CELLS; id++) {
      const { x, y, size } = cellScreenRect(g, cellRow(id), cellCol(id));
      if (pointInPolygon(x + size / 2, y + size / 2, pts)) out.push(id);
    }
    return out;
  };

  const endGesture = (cancel: () => void) => {
    gestureRef.current = null;
    overlayRef.current = EMPTY_OVERLAY;
    clearActiveGesture(cancel);
    useUiStore.getState().setPreview(null);
    useUiStore.getState().setDrag(null);
    requestDraw();
  };

  // ---------------------------------------------------------------- pointer handlers
  const cancelRef = useRef<() => void>(() => undefined);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (gestureRef.current) return;
    const L = latest.current;
    const { x, y } = localPoint(e);
    const isPan = e.button === 1 || (e.button === 0 && (spaceRef.current || L.tool === 'pan'));
    if (e.button !== 0 && !isPan) return;
    e.preventDefault();
    useUiStore.getState().closeMenu();
    containerRef.current!.setPointerCapture(e.pointerId);

    const store = useAppStore.getState();
    const cancel = () => {
      const g = gestureRef.current;
      if (g?.kind === 'pan') useAppStore.getState().setViewport(g.start);
      endGesture(cancel);
      setCursor(hoverCursor(x, y));
    };
    cancelRef.current = cancel;
    setActiveGesture(cancel);

    if (isPan) {
      gestureRef.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, start: store.viewport };
      setCursor('grabbing');
      return;
    }
    const line = lineAt(L.geom, y);
    if (line) {
      gestureRef.current = { kind: 'latline', id: line.id, sy: y, origLat: line.lat, lat: line.lat, removing: false, moved: false };
      overlayRef.current = { ...EMPTY_OVERLAY, activeLine: { id: line.id, lat: line.lat, removing: false } };
      requestDraw();
      return;
    }
    const cell = cellAtPoint(L.geom, x, y);
    const mode = modeFromEvent(e);
    if (mode === 'replace' && cell >= 0 && L.selectionMask[cell]) {
      gestureRef.current = { kind: 'move', sx: x, sy: y, dRow: 0, dCol: 0, moved: false, outside: false, cell };
      return;
    }
    if (L.tool === 'lasso') {
      gestureRef.current = { kind: 'lasso', pts: [[x, y]], mode, moved: false, cell };
    } else {
      gestureRef.current = { kind: 'rubber', x0: x, y0: y, x1: x, y1: y, mode, moved: false, cell };
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const L = latest.current;
    const { x, y } = localPoint(e);
    const g = gestureRef.current;
    const ui = useUiStore.getState();

    if (!g) {
      const cell = cellAtPoint(L.geom, x, y);
      if (cell >= 0) ui.setHighlight({ source: 'map', cell });
      else ui.clearHighlight('map');
      setCursor(hoverCursor(x, y));
      return;
    }

    switch (g.kind) {
      case 'pan': {
        const s = L.geom.s;
        useAppStore.getState().setViewport({
          zoom: g.start.zoom,
          cLon: g.start.cLon - (e.clientX - g.sx) / s,
          cLat: g.start.cLat + (e.clientY - g.sy) / s,
        });
        return;
      }
      case 'latline': {
        g.moved = g.moved || Math.abs(y - g.sy) > 2;
        g.removing = y < -30 || y > L.geom.h + 30;
        g.lat = snapLat(Math.max(-90, Math.min(90, screenToLat(L.geom, y))));
        overlayRef.current = { ...EMPTY_OVERLAY, activeLine: { id: g.id, lat: g.lat, removing: g.removing } };
        setCursor(g.removing ? 'no-drop' : 'ns-resize');
        requestDraw();
        return;
      }
      case 'rubber':
      case 'lasso': {
        const mode = modeFromEvent(e); // modifiers can change during the gesture: live preview follows
        g.mode = mode;
        let picked: number[];
        if (g.kind === 'rubber') {
          g.x1 = x;
          g.y1 = y;
          g.moved = g.moved || Math.hypot(x - g.x0, y - g.y0) > 3;
          picked = cellsInRect(L.geom, g.x0, g.y0, x, y);
        } else {
          const last = g.pts[g.pts.length - 1];
          if (Math.hypot(x - last[0], y - last[1]) > 2) g.pts.push([x, y]);
          g.moved = g.moved || g.pts.length > 3;
          picked = cellsInLasso(L.geom, g.pts);
        }
        if (!g.moved) return;
        const next = combine(L.doc.selection, picked, mode);
        overlayRef.current = {
          ...EMPTY_OVERLAY,
          mode,
          rubber: g.kind === 'rubber' ? { x0: g.x0, y0: g.y0, x1: x, y1: y } : null,
          lasso: g.kind === 'lasso' ? g.pts : null,
          preview: toMask(next),
        };
        ui.setPreview({ count: next.length, mode: MODE_LABEL[mode] });
        requestDraw();
        return;
      }
      case 'move': {
        g.moved = g.moved || Math.hypot(x - g.sx, y - g.sy) > 4;
        if (!g.moved) return;
        const outside = x < 0 || y < 0 || x > L.geom.w || y > L.geom.h;
        if (outside) {
          // Leaving the map turns the move into a cross-view drag (e.g. into the compare tile).
          g.outside = true;
          overlayRef.current = EMPTY_OVERLAY;
          ui.setDrag({
            payload: { kind: 'selection' },
            label: `Selection · ${L.doc.selection.length} cells`,
            x: e.clientX,
            y: e.clientY,
            over: dropTargetAt(e.clientX, e.clientY, { kind: 'selection' }),
          });
          setCursor('grabbing');
          requestDraw();
          return;
        }
        if (g.outside) {
          g.outside = false;
          ui.setDrag(null);
        }
        const size = cellPixels(L.geom);
        const [lo, hi] = rowShiftBounds(L.doc.selection);
        g.dRow = Math.max(lo, Math.min(hi, -Math.round((y - g.sy) / size)));
        g.dCol = Math.round((x - g.sx) / size);
        overlayRef.current = {
          ...EMPTY_OVERLAY,
          moved: toMask(shiftCells(L.doc.selection, g.dRow, g.dCol)),
        };
        setCursor('grabbing');
        requestDraw();
        return;
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g) return;
    const L = latest.current;
    const store = useAppStore.getState();
    const { x, y } = localPoint(e);
    const cancel = cancelRef.current;
    if (containerRef.current?.hasPointerCapture(e.pointerId)) containerRef.current.releasePointerCapture(e.pointerId);

    switch (g.kind) {
      case 'pan':
        break;
      case 'latline':
        if (g.removing) store.removeLatLine(g.id);
        else if (g.moved && g.lat !== g.origLat) store.moveLatLine(g.id, g.lat);
        break;
      case 'rubber':
      case 'lasso':
        if (!g.moved) {
          // Simple click: (multi-)select the cell, or clear when clicking outside the world.
          if (g.cell >= 0) store.selectCells([g.cell], g.mode, `Click ${describeCell(g.cell)}`);
          else if (g.mode === 'replace') store.clearSelection();
        } else if (g.kind === 'rubber') {
          store.selectCells(cellsInRect(L.geom, g.x0, g.y0, g.x1, g.y1), g.mode, 'Rubber-band select');
        } else {
          store.selectCells(cellsInLasso(L.geom, g.pts), g.mode, 'Lasso select');
        }
        break;
      case 'move':
        if (!g.moved) store.selectCells([g.cell], 'replace', `Click ${describeCell(g.cell)}`);
        else if (g.outside) {
          const target = dropTargetAt(e.clientX, e.clientY, { kind: 'selection' });
          if (target) performDrop(target, { kind: 'selection' }, e.clientX, e.clientY, e.nativeEvent);
        } else store.moveSelection(g.dRow, g.dCol);
        break;
    }
    endGesture(cancel);
    setCursor(hoverCursor(x, y));
  };

  const onPointerLeave = () => {
    if (!gestureRef.current) useUiStore.getState().clearHighlight('map');
  };

  // Wheel zoom around the pointer (native listener: React's wheel listener is passive).
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      useAppStore.getState().zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Hold Space to pan temporarily with the left button.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.code !== 'Space' || t.closest('input, textarea, button')) return;
      e.preventDefault();
      if (!spaceRef.current) {
        spaceRef.current = true;
        if (!gestureRef.current) setCursor('grab');
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      spaceRef.current = false;
      if (!gestureRef.current) setCursor('crosshair');
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // The map is a drop zone for groups (select their cells) and for new latitude lines.
  useEffect(
    () =>
      registerDropTarget('map', {
        accepts: (p) => p.kind === 'group' || p.kind === 'latline',
        drop: (p, _cx, cy, e) => {
          const s = useAppStore.getState();
          const rect = containerRef.current!.getBoundingClientRect();
          if (p.kind === 'latline') {
            const lat = screenToLat(latest.current.geom, cy - rect.top);
            if (lat >= -90 && lat <= 90) s.addLatLine(lat);
          } else if (p.kind === 'group') {
            const group = s.doc.groups.find((g) => g.id === p.groupId);
            if (group) s.selectCells(group.cells, modeFromEvent(e), `Select "${group.name}"`);
          }
        },
      }),
    [],
  );

  // ---------------------------------------------------------------- context menu
  const onContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (gestureRef.current) return;
    const L = latest.current;
    const s = useAppStore.getState();
    const { x, y } = localPoint(e);
    const cell = cellAtPoint(L.geom, x, y);
    const line = lineAt(L.geom, y);
    const lat = snapLat(Math.max(-90, Math.min(90, screenToLat(L.geom, y))));
    const hasSel = s.doc.selection.length > 0;
    const items: MenuItem[] = [];
    if (cell >= 0) {
      items.push({ label: `Select cell ${describeCell(cell)}`, onSelect: () => s.selectCells([cell], 'replace', `Click ${describeCell(cell)}`) });
      items.push({
        label: `Select latitude band ${formatLat(lat)}`,
        onSelect: () => {
          const row = latToRow(lat);
          s.selectCells(Array.from({ length: 90 }, (_, c) => row * 90 + c), 'replace', `Select band ${formatLat(lat)}`);
        },
      });
    }
    if (line) items.push({ label: `Remove latitude line ${formatLat(line.lat)}`, danger: true, onSelect: () => s.removeLatLine(line.id) });
    else if (cell >= 0) items.push({ label: `Add latitude line at ${formatLat(lat)}`, shortcut: 'N', onSelect: () => s.addLatLine(lat) });
    items.push({ separator: true });
    items.push({ label: 'Create group from selection', shortcut: 'G', disabled: !hasSel, onSelect: () => s.createGroupFromSelection() });
    items.push({ label: 'Compare selection', shortcut: 'C', disabled: !hasSel, onSelect: () => s.compareSelection() });
    for (const group of s.doc.groups) {
      items.push({ label: `Add selection to "${group.name}"`, swatch: group.color, disabled: !hasSel, onSelect: () => s.addSelectionToGroup(group.id) });
    }
    items.push({ separator: true });
    items.push({ label: 'Select all', shortcut: 'Ctrl+A', onSelect: () => s.selectAll() });
    items.push({ label: 'Invert selection', shortcut: 'Ctrl+I', onSelect: () => s.invertSelection() });
    items.push({ label: 'Clear selection', shortcut: 'Esc', disabled: !hasSel, onSelect: () => s.clearSelection() });
    items.push({ separator: true });
    items.push({ label: 'Reset view', shortcut: '0', onSelect: () => s.resetViewport() });
    useUiStore.getState().openMenu(e.clientX, e.clientY, items, cell >= 0 ? describeCell(cell) : 'Map');
  };

  const dropAccepted = drag ? acceptsPayload('map', drag.payload) : false;
  const className = ['map-canvas', dropAccepted ? 'drop-zone-ready' : '', drag?.over === 'map' ? 'drop-zone-over' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={containerRef}
      className={className}
      data-drop-target="map"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => cancelRef.current()}
      onPointerLeave={onPointerLeave}
      onContextMenu={onContextMenu}
      role="application"
      aria-label="World map of temperature anomalies"
    >
      <canvas ref={canvasRef} />
      <Minimap geom={geom} />
      {drag?.over === 'map' && (
        <div className="map-drop-hint">
          {drag.payload.kind === 'latline' ? 'Release to add a latitude line' : 'Release to select this group (Shift: add)'}
        </div>
      )}
    </div>
  );
}
