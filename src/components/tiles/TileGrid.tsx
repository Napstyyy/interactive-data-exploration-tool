import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { clearActiveGesture, setActiveGesture } from '../../lib/gestureRegistry';
import { useAppStore } from '../../store/appStore';
import type { TileId } from '../../store/types';
import { TILE_MAX_HEIGHT, TILE_MIN_HEIGHT, TILE_MIN_SPAN, TILE_TITLES } from '../../store/viewSlice';
import { CompareTile } from './CompareTile';
import { HeatmapTile } from './HeatmapTile';
import { LongitudeTile } from './LongitudeTile';
import { TimeSeriesTile } from './TimeSeriesTile';

const GAP = 12;
const ROW_SNAP = 20;

interface MoveState {
  id: TileId;
  dx: number;
  dy: number;
  overId: TileId | null;
  before: boolean;
}

const TileMoveContext = createContext<{
  move: MoveState | null;
  startMove: (id: TileId, e: React.PointerEvent<HTMLElement>) => void;
  gridRef: React.RefObject<HTMLDivElement | null>;
} | null>(null);

const CONTENT: Record<TileId, () => ReactNode> = {
  timeseries: () => <TimeSeriesTile />,
  longitude: () => <LongitudeTile />,
  heatmap: () => <HeatmapTile />,
  compare: () => <CompareTile />,
};

/**
 * Secondary views as tiles under the map. Tiles can be shown/hidden, reordered by dragging
 * their header (insertion marker on the target tile) and resized with a corner handle
 * (snapped to the 12-column grid horizontally and to 20 px vertically).
 */
export function TileGrid() {
  const tiles = useAppStore((s) => s.tiles);
  const visible = tiles.filter((t) => t.visible);
  const gridRef = useRef<HTMLDivElement>(null);
  const [move, setMove] = useState<MoveState | null>(null);

  const startMove = (id: TileId, e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, input, label, select')) return;
    e.preventDefault();
    const sx = e.clientX;
    const sy = e.clientY;
    let current: MoveState | null = null;
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (!current && Math.hypot(dx, dy) < 5) return;
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-tile-id]');
      const overId = (el?.dataset.tileId as TileId | undefined) ?? null;
      let before = false;
      if (el && overId && overId !== id) {
        const r = el.getBoundingClientRect();
        before = ev.clientX < r.left + r.width / 2;
      }
      current = { id, dx, dy, overId: overId === id ? null : overId, before };
      setMove(current);
    };
    const onUp = () => {
      const done = current;
      finish();
      if (done?.overId) useAppStore.getState().moveTile(id, done.overId, done.before);
    };
    const cancel = () => finish();
    function finish() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      clearActiveGesture(cancel);
      setMove(null);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    setActiveGesture(cancel);
  };

  return (
    <TileMoveContext.Provider value={{ move, startMove, gridRef }}>
      <div ref={gridRef} className="tile-grid" style={{ gap: GAP }}>
        {visible.map((t) => (
          <TileFrame key={t.id} id={t.id}>
            {CONTENT[t.id]()}
          </TileFrame>
        ))}
        {visible.length === 0 && (
          <div className="tile-empty">All views are hidden. Show them from the "Views" panel or with keys 1-4.</div>
        )}
      </div>
    </TileMoveContext.Provider>
  );
}

function TileFrame({ id, children }: { id: TileId; children: ReactNode }) {
  const ctx = useContext(TileMoveContext)!;
  const layout = useAppStore((s) => s.tiles.find((t) => t.id === id)!);
  const toggleTile = useAppStore((s) => s.toggleTile);
  const [resize, setResize] = useState<{ span: number; height: number } | null>(null);
  const span = resize?.span ?? layout.span;
  const height = resize?.height ?? layout.height;
  const moving = ctx.move?.id === id ? ctx.move : null;
  const target = ctx.move?.overId === id ? ctx.move : null;

  const onResizeDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget;
    const grid = ctx.gridRef.current!;
    const colW = (grid.clientWidth - GAP * 11) / 12;
    const tile = handle.closest<HTMLElement>('[data-tile-id]')!;
    const startW = tile.getBoundingClientRect().width;
    const sx = e.clientX;
    const sy = e.clientY;
    let current = { span: layout.span, height: layout.height };
    handle.setPointerCapture(e.pointerId);
    const onMove = (ev: PointerEvent) => {
      const w = startW + ev.clientX - sx;
      const s = Math.round((w + GAP) / (colW + GAP));
      const h = Math.round((layout.height + ev.clientY - sy) / ROW_SNAP) * ROW_SNAP;
      current = {
        span: Math.max(TILE_MIN_SPAN, Math.min(12, s)),
        height: Math.max(TILE_MIN_HEIGHT, Math.min(TILE_MAX_HEIGHT, h)),
      };
      setResize(current);
    };
    const onUp = () => {
      finish();
      useAppStore.getState().resizeTile(id, current.span, current.height);
    };
    const cancel = () => finish();
    function finish() {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      clearActiveGesture(cancel);
      setResize(null);
    }
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    setActiveGesture(cancel);
  };

  const classes = ['card', 'tile'];
  if (moving) classes.push('tile--moving');
  if (target) classes.push(target.before ? 'tile--insert-before' : 'tile--insert-after');
  if (resize) classes.push('tile--resizing');

  return (
    <div
      className={classes.join(' ')}
      data-tile-id={id}
      style={{
        gridColumn: `span ${span}`,
        height,
        transform: moving ? `translate(${moving.dx}px, ${moving.dy}px)` : undefined,
      }}
    >
      <header className="tile-header" onPointerDown={(e) => ctx.startMove(id, e)} title="Drag to move this view">
        <span className="tile-grip" aria-hidden>⋮⋮</span>
        <h3>{TILE_TITLES[id]}</h3>
        <button className="icon-btn" onClick={() => toggleTile(id)} title="Hide this view" aria-label="Hide view">
          ✕
        </button>
      </header>
      <div className="tile-body">{children}</div>
      <div className="tile-resize" onPointerDown={onResizeDown} title="Drag to resize (snaps to the grid)" />
      {resize && (
        <div className="tile-size-badge">
          {resize.span}/12 × {resize.height}px
        </div>
      )}
    </div>
  );
}
