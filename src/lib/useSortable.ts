import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { clearActiveGesture, setActiveGesture } from './gestureRegistry';

interface SortState {
  id: string;
  from: number;
  to: number;
  dy: number;
  size: number;
}

interface Options {
  ids: string[];
  onReorder: (from: number, to: number) => void;
  /** Called on a press without movement. */
  onClick?: (id: string, e: PointerEvent) => void;
  /** Called when the pointer leaves the list horizontally: hands over to cross-view DnD. */
  onDragOut?: (id: string, e: PointerEvent) => void;
}

/**
 * Vertical drag-to-reorder with an animated insertion preview, written with pointer events
 * and pointer capture. While dragging, the item follows the pointer and the siblings slide
 * (CSS transform transition) to open a gap where the item will be inserted.
 * The reorder is committed to the store only on release (one undo step); Escape cancels.
 */
export function useSortable({ ids, onReorder, onClick, onDragOut }: Options) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<SortState | null>(null);

  const onPointerDown = (id: string) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('input, button, select, textarea, [data-no-drag]')) return;
    const container = containerRef.current;
    if (!container) return;
    const items = Array.from(container.querySelectorAll<HTMLElement>('[data-sort-id]'));
    const rects = items.map((el) => el.getBoundingClientRect());
    const from = ids.indexOf(id);
    if (from < 0 || rects.length !== ids.length) return;
    const gap = rects.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0;
    const size = rects[from].height + gap;
    const startX = e.clientX;
    const startY = e.clientY;
    const handle = e.currentTarget;
    const pointerId = e.pointerId;
    handle.setPointerCapture(pointerId);
    let current: SortState | null = null;

    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!current && Math.hypot(dx, dy) < 4) return;
      if (onDragOut) {
        const cr = container.getBoundingClientRect();
        if (ev.clientX < cr.left - 16 || ev.clientX > cr.right + 16) {
          finish();
          setState(null);
          onDragOut(id, ev);
          return;
        }
      }
      const center = rects[from].top + rects[from].height / 2 + dy;
      let to = 0;
      rects.forEach((r, i) => {
        if (i !== from && r.top + r.height / 2 < center) to++;
      });
      current = { id, from, to, dy, size };
      setState(current);
    };
    const up = (ev: PointerEvent) => {
      const done = current;
      finish();
      setState(null);
      if (!done) onClick?.(id, ev);
      else if (done.to !== done.from) onReorder(done.from, done.to);
    };
    const cancel = () => {
      finish();
      setState(null);
    };
    function finish() {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', cancel);
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      clearActiveGesture(cancel);
    }
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', cancel);
    setActiveGesture(cancel);
  };

  const itemStyle = (id: string): CSSProperties => {
    if (!state) return {};
    const i = ids.indexOf(id);
    if (id === state.id) {
      return { transform: `translateY(${state.dy}px)`, zIndex: 20, position: 'relative', transition: 'none' };
    }
    let shift = 0;
    if (state.from < state.to && i > state.from && i <= state.to) shift = -state.size;
    if (state.from > state.to && i >= state.to && i < state.from) shift = state.size;
    return { transform: `translateY(${shift}px)`, transition: 'transform 160ms ease' };
  };

  return { containerRef, onPointerDown, itemStyle, draggingId: state?.id ?? null };
}
