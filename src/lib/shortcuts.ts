import { useEffect } from 'react';
import { snapLat, rowLat, cellRow } from '../data/grid';
import { useAppStore } from '../store/appStore';
import type { TileId } from '../store/types';
import { useUiStore } from '../store/uiStore';
import { cancelActiveGesture, isGestureActive } from './gestureRegistry';
import { exportWorkspace, importWorkspace } from './workspaceIO';

/** Single source of truth for the shortcuts dialog (discoverability). */
export const SHORTCUTS: { section: string; items: [string, string][] }[] = [
  {
    section: 'Selection on the map',
    items: [
      ['Click', 'Select a cell'],
      ['Drag on the map', 'Rubber-band (or lasso) selection'],
      ['Shift + gesture', 'Add to the selection'],
      ['Alt + gesture', 'Subtract from the selection'],
      ['Ctrl/⌘ + gesture', 'Invert (toggle) cells'],
      ['Drag a selected cell', 'Move the selection · drop on "Group comparison" to compare it'],
      ['Ctrl + A / Ctrl + I', 'Select all / invert selection'],
      ['Esc / Delete', 'Cancel the gesture · otherwise clear the selection'],
    ],
  },
  {
    section: 'Tools & navigation',
    items: [
      ['V / L / H', 'Rectangle / lasso / pan tool'],
      ['Space + drag, middle drag', 'Pan the map'],
      ['Wheel, + / −', 'Zoom in / out'],
      ['0', 'Reset the view'],
      ['Left / Right arrow', 'Previous / next year (Shift: ±10)'],
      ['Home / End', 'First / last year'],
      ['P', 'Play / pause the animation'],
    ],
  },
  {
    section: 'Groups, lines & views',
    items: [
      ['G', 'New group from the selection'],
      ['C', 'Compare the selection'],
      ['N', 'New latitude line (at the hovered latitude)'],
      ['1 - 4', 'Show / hide a view'],
      ['Right-click', 'Context menu (map, groups)'],
    ],
  },
  {
    section: 'History & workspace',
    items: [
      ['Ctrl/⌘ + Z', 'Undo'],
      ['Ctrl/⌘ + Shift + Z, Ctrl + Y', 'Redo'],
      ['Ctrl/⌘ + S', 'Export the workspace (JSON)'],
      ['Ctrl/⌘ + O', 'Import a workspace'],
      ['?', 'Show this list'],
    ],
  },
];

const TILE_KEYS: Record<string, TileId> = { '1': 'timeseries', '2': 'longitude', '3': 'heatmap', '4': 'compare' };

export function useKeyboardShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      const s = useAppStore.getState();
      const ui = useUiStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;

      if (key === 'Escape') {
        if (cancelActiveGesture()) return e.preventDefault();
        if (ui.menu) return ui.closeMenu();
        if (ui.shortcutsOpen) return ui.setShortcutsOpen(false);
        if (!typing) s.clearSelection();
        return;
      }
      if (typing || isGestureActive()) return;

      if (mod) {
        const handled = () => e.preventDefault();
        if (key === 'z') return handled(), e.shiftKey ? s.redo() : s.undo();
        if (key === 'y') return handled(), s.redo();
        if (key === 'a') return handled(), s.selectAll();
        if (key === 'i') return handled(), s.invertSelection();
        if (key === 's') return handled(), exportWorkspace();
        if (key === 'o') return handled(), importWorkspace();
        return;
      }
      if (e.altKey) return;

      switch (key) {
        case 'v': return s.setTool('select');
        case 'l': return s.setTool('lasso');
        case 'h': return s.setTool('pan');
        case 'p': return s.togglePlaying();
        case 'ArrowLeft': e.preventDefault(); return s.stepYear(e.shiftKey ? -10 : -1);
        case 'ArrowRight': e.preventDefault(); return s.stepYear(e.shiftKey ? 10 : 1);
        case 'Home': return s.setYear(s.grid?.firstYear ?? 1880);
        case 'End': return s.setYear(s.grid?.lastYear ?? 2025);
        case '0': return s.resetViewport();
        case '+': case '=': return s.zoomBy(1.5);
        case '-': case '_': return s.zoomBy(1 / 1.5);
        case 'g': {
          if (s.createGroupFromSelection()) ui.showToast('Group created · double-click its name to rename it');
          return;
        }
        case 'c': {
          if (s.compareSelection()) ui.showToast('Selection added to the comparison');
          return;
        }
        case 'n': {
          const h = ui.highlight;
          const lat = h?.cell !== undefined && h.cell >= 0 ? rowLat(cellRow(h.cell)) : h?.latRow !== undefined ? rowLat(h.latRow) : 2;
          return s.addLatLine(snapLat(lat));
        }
        case 'Delete': case 'Backspace': return s.clearSelection();
        case '?': return ui.setShortcutsOpen(!ui.shortcutsOpen);
      }
      if (TILE_KEYS[key]) s.toggleTile(TILE_KEYS[key]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** Advances the year while "playing". */
export function usePlayback() {
  const playing = useAppStore((s) => s.playing);
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      const s = useAppStore.getState();
      const last = s.grid?.lastYear ?? 2025;
      if (s.year >= last) s.setPlaying(false);
      else s.setYear(s.year + 1);
    }, 140);
    return () => window.clearInterval(id);
  }, [playing]);
}
