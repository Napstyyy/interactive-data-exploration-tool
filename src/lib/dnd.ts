import { useUiStore, type DragPayload, type DropTargetId } from '../store/uiStore';
import { clearActiveGesture, setActiveGesture } from './gestureRegistry';

/**
 * Minimal cross-view drag-and-drop manager written with raw pointer events
 * (no DnD library). Drop zones are DOM elements tagged with `data-drop-target="<id>"`;
 * the component owning the zone registers a handler that says which payloads it accepts
 * and what a drop does (always a single store action, hence a single undo step).
 */
export interface DropHandler {
  accepts: (payload: DragPayload) => boolean;
  drop: (payload: DragPayload, clientX: number, clientY: number, e: PointerEvent) => void;
}

const handlers = new Map<DropTargetId, DropHandler>();

export function registerDropTarget(id: DropTargetId, handler: DropHandler) {
  handlers.set(id, handler);
  return () => {
    if (handlers.get(id) === handler) handlers.delete(id);
  };
}

export function acceptsPayload(id: DropTargetId, payload: DragPayload) {
  return handlers.get(id)?.accepts(payload) ?? false;
}

/** Drop zone under a screen point that accepts the payload, if any. */
export function dropTargetAt(x: number, y: number, payload: DragPayload): DropTargetId | null {
  const el = document.elementFromPoint(x, y);
  const zone = el?.closest<HTMLElement>('[data-drop-target]');
  const id = zone?.dataset.dropTarget as DropTargetId | undefined;
  return id && acceptsPayload(id, payload) ? id : null;
}

export function performDrop(id: DropTargetId, payload: DragPayload, x: number, y: number, e: PointerEvent) {
  handlers.get(id)?.drop(payload, x, y, e);
}

/**
 * Starts an external drag: a ghost follows the pointer (DragLayer), drop zones light up,
 * Escape cancels, releasing outside any zone cancels too.
 */
export function startDrag(payload: DragPayload, label: string, origin: { clientX: number; clientY: number }, color?: string) {
  const ui = useUiStore.getState();
  ui.closeMenu();
  ui.setDrag({ payload, label, color, x: origin.clientX, y: origin.clientY, over: dropTargetAt(origin.clientX, origin.clientY, payload) });

  const onMove = (ev: PointerEvent) => {
    const d = useUiStore.getState().drag;
    if (!d) return;
    useUiStore.getState().setDrag({ ...d, x: ev.clientX, y: ev.clientY, over: dropTargetAt(ev.clientX, ev.clientY, payload) });
  };
  const onUp = (ev: PointerEvent) => {
    const over = dropTargetAt(ev.clientX, ev.clientY, payload);
    finish();
    if (over) performDrop(over, payload, ev.clientX, ev.clientY, ev);
  };
  const cancel = () => finish();
  function finish() {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', cancel);
    clearActiveGesture(cancel);
    useUiStore.getState().setDrag(null);
  }
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', cancel);
  setActiveGesture(cancel);
}

/**
 * Arms a drag on pointerdown: the drag only starts once the pointer has moved more than
 * a few pixels, otherwise the interaction is treated as a click.
 */
export function armDrag(
  e: { clientX: number; clientY: number; button: number },
  onStart: (ev: PointerEvent) => void,
  onClick?: (ev: PointerEvent) => void,
) {
  if (e.button !== 0) return;
  const sx = e.clientX;
  const sy = e.clientY;
  const move = (ev: PointerEvent) => {
    if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 4) {
      cleanup();
      onStart(ev);
    }
  };
  const up = (ev: PointerEvent) => {
    cleanup();
    onClick?.(ev);
  };
  function cleanup() {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
  }
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}
