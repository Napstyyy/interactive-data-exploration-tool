import { create } from 'zustand';

/**
 * Transient UI store, deliberately separate from the main store:
 * never persisted, never recorded in the undo history, and updated at pointer rate.
 * It holds the linked-highlighting state (hover), the cross-view drag in progress,
 * the selection preview counter, the context menu, toasts and dialogs.
 *
 * The geometry of a gesture in progress (rubber-band rectangle, lasso points, brush
 * extent...) is kept even more locally, in refs of the component that owns the gesture.
 */
export type DragPayload = { kind: 'group'; groupId: string } | { kind: 'latline' } | { kind: 'selection' };
export type DropTargetId = 'map' | 'compare';

export interface DragState {
  payload: DragPayload;
  label: string;
  color?: string;
  x: number;
  y: number;
  over: DropTargetId | null;
}

export type HighlightSource = 'map' | 'longitude' | 'heatmap' | 'timeseries' | 'groups' | 'compare' | 'latlines';

/** What is hovered somewhere, so that every other view can echo it (linking). */
export interface Highlight {
  source: HighlightSource;
  cell?: number;
  lonCol?: number;
  latRow?: number;
  year?: number;
  groupId?: string;
}

export interface MenuItem {
  label?: string;
  shortcut?: string;
  onSelect?: () => void;
  disabled?: boolean;
  separator?: boolean;
  swatch?: string;
  danger?: boolean;
}

interface UiState {
  highlight: Highlight | null;
  drag: DragState | null;
  preview: { count: number; mode: string } | null;
  menu: { x: number; y: number; title?: string; items: MenuItem[] } | null;
  toast: { id: number; text: string } | null;
  shortcutsOpen: boolean;

  setHighlight: (h: Highlight | null) => void;
  clearHighlight: (source: HighlightSource) => void;
  setDrag: (d: DragState | null) => void;
  setPreview: (p: UiState['preview']) => void;
  openMenu: (x: number, y: number, items: MenuItem[], title?: string) => void;
  closeMenu: () => void;
  showToast: (text: string) => void;
  setShortcutsOpen: (open: boolean) => void;
}

let toastSeq = 0;

const sameHighlight = (a: Highlight | null, b: Highlight | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.source === b.source &&
    a.cell === b.cell &&
    a.lonCol === b.lonCol &&
    a.latRow === b.latRow &&
    a.year === b.year &&
    a.groupId === b.groupId);

export const useUiStore = create<UiState>()((set, get) => ({
  highlight: null,
  drag: null,
  preview: null,
  menu: null,
  toast: null,
  shortcutsOpen: false,

  setHighlight: (h) => {
    if (!sameHighlight(get().highlight, h)) set({ highlight: h });
  },
  clearHighlight: (source) => {
    if (get().highlight?.source === source) set({ highlight: null });
  },
  setDrag: (drag) => set({ drag }),
  setPreview: (preview) => {
    const p = get().preview;
    if (p?.count !== preview?.count || p?.mode !== preview?.mode) set({ preview });
  },
  openMenu: (x, y, items, title) => set({ menu: { x, y, items, title } }),
  closeMenu: () => set({ menu: null }),
  showToast: (text) => set({ toast: { id: ++toastSeq, text } }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
}));
