import type { StateCreator } from 'zustand';
import { ALL_CELLS, formatLat, snapLat } from '../data/grid';
import { moveItem } from '../lib/scale';
import { combine, rowShiftBounds, sameCells, shiftCells, type SelectMode } from '../lib/selection';
import type { AppState } from './appStore';
import type { Doc, Group, HistoryEntry } from './types';

export const GROUP_COLORS = ['#1b9e77', '#7570b3', '#e7298a', '#66a61e', '#e6ab02', '#a6761d', '#17becf', '#3f3f46'];
export const LINE_COLORS = ['#111827', '#7c3aed', '#059669', '#c2410c', '#be185d', '#0e7490'];
export const MAX_HISTORY = 150;

export const EMPTY_DOC: Doc = { selection: [], groups: [], latLines: [], comparison: [] };

let idSeq = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(idSeq++).toString(36)}`;
let entrySeq = 1;

export function initialHistory(doc: Doc, label = 'Initial state') {
  return { entries: [{ id: entrySeq++, label, doc, time: Date.now() }], index: 0 };
}

function nextGroupName(groups: Group[]): string {
  let max = 0;
  for (const g of groups) {
    const m = /^Group (\d+)$/.exec(g.name);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `Group ${max + 1}`;
}

function nextColor(used: string[], palette: string[]): string {
  return palette.find((c) => !used.includes(c)) ?? palette[used.length % palette.length];
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Document slice: selection, groups, latitude lines and comparison, plus a custom command
 * stack (snapshots of the immutable document). Undo/redo/jump only swap the `doc` reference.
 */
export interface DocSlice {
  doc: Doc;
  history: { entries: HistoryEntry[]; index: number };

  commit: (label: string, next: Doc) => void;
  undo: () => void;
  redo: () => void;
  jumpTo: (index: number) => void;
  loadDoc: (doc: Doc, label: string) => void;

  selectCells: (picked: readonly number[], mode: SelectMode, label: string) => void;
  clearSelection: () => void;
  selectAll: () => void;
  invertSelection: () => void;
  moveSelection: (dRow: number, dCol: number) => void;

  createGroupFromSelection: () => string | null;
  compareSelection: () => string | null;
  renameGroup: (id: string, name: string) => void;
  recolorGroup: (id: string, color: string) => void;
  deleteGroup: (id: string) => void;
  toggleGroupVisibility: (id: string) => void;
  reorderGroups: (from: number, to: number) => void;
  addSelectionToGroup: (id: string) => void;
  removeSelectionFromGroup: (id: string) => void;

  addLatLine: (lat: number) => void;
  moveLatLine: (id: string, lat: number) => void;
  removeLatLine: (id: string) => void;

  addToComparison: (groupId: string) => boolean;
  removeFromComparison: (groupId: string) => void;
  reorderComparison: (from: number, to: number) => void;
}

export const createDocSlice: StateCreator<AppState, [['zustand/persist', unknown]], [], DocSlice> = (
  set,
  get,
) => {
  const group = (id: string) => get().doc.groups.find((g) => g.id === id);
  const updateGroup = (id: string, label: string, patch: (g: Group) => Group) => {
    const { doc, commit } = get();
    commit(label, { ...doc, groups: doc.groups.map((g) => (g.id === id ? patch(g) : g)) });
  };

  return {
    doc: EMPTY_DOC,
    history: initialHistory(EMPTY_DOC),

    commit: (label, next) =>
      set((s) => {
        if (next === s.doc) return s;
        // Drop the "future" (redo branch) and push the new snapshot.
        const entries = s.history.entries.slice(0, s.history.index + 1);
        entries.push({ id: entrySeq++, label, doc: next, time: Date.now() });
        while (entries.length > MAX_HISTORY) entries.shift();
        return { doc: next, history: { entries, index: entries.length - 1 } };
      }),

    undo: () => get().jumpTo(get().history.index - 1),
    redo: () => get().jumpTo(get().history.index + 1),
    jumpTo: (index) =>
      set((s) => {
        if (index < 0 || index >= s.history.entries.length || index === s.history.index) return s;
        return { doc: s.history.entries[index].doc, history: { ...s.history, index } };
      }),

    loadDoc: (doc, label) => get().commit(label, doc),

    // ---- Selection -------------------------------------------------------------------
    selectCells: (picked, mode, label) => {
      const { doc, commit } = get();
      const next = combine(doc.selection, picked, mode);
      if (sameCells(next, doc.selection)) return;
      commit(`${label} · ${plural(next.length, 'cell')}`, { ...doc, selection: next });
    },
    clearSelection: () => {
      const { doc, commit } = get();
      if (doc.selection.length === 0) return;
      commit('Clear selection', { ...doc, selection: [] });
    },
    selectAll: () => get().selectCells(ALL_CELLS, 'replace', 'Select all'),
    invertSelection: () => get().selectCells(ALL_CELLS, 'xor', 'Invert selection'),
    moveSelection: (dRow, dCol) => {
      const { doc, commit } = get();
      const [lo, hi] = rowShiftBounds(doc.selection);
      const r = Math.max(lo, Math.min(hi, dRow));
      if (r === 0 && dCol === 0) return;
      commit(`Move selection (${r * 4 >= 0 ? '+' : ''}${r * 4}° lat, ${dCol * 4 >= 0 ? '+' : ''}${dCol * 4}° lon)`, {
        ...doc,
        selection: shiftCells(doc.selection, r, dCol),
      });
    },

    // ---- Groups ----------------------------------------------------------------------
    createGroupFromSelection: () => {
      const { doc, commit } = get();
      if (doc.selection.length === 0) return null;
      const g: Group = {
        id: newId('g'),
        name: nextGroupName(doc.groups),
        color: nextColor(doc.groups.map((x) => x.color), GROUP_COLORS),
        cells: doc.selection,
        visible: true,
      };
      commit(`Create "${g.name}" (${plural(g.cells.length, 'cell')})`, { ...doc, groups: [...doc.groups, g] });
      return g.id;
    },
    compareSelection: () => {
      const { doc, commit } = get();
      if (doc.selection.length === 0) return null;
      const g: Group = {
        id: newId('g'),
        name: nextGroupName(doc.groups),
        color: nextColor(doc.groups.map((x) => x.color), GROUP_COLORS),
        cells: doc.selection,
        visible: true,
      };
      commit(`Compare selection as "${g.name}"`, {
        ...doc,
        groups: [...doc.groups, g],
        comparison: [...doc.comparison, g.id],
      });
      return g.id;
    },
    renameGroup: (id, name) => {
      const g = group(id);
      const clean = name.trim();
      if (!g || !clean || clean === g.name) return;
      updateGroup(id, `Rename "${g.name}" to "${clean}"`, (x) => ({ ...x, name: clean }));
    },
    recolorGroup: (id, color) => {
      const g = group(id);
      if (!g || g.color === color) return;
      updateGroup(id, `Recolor "${g.name}"`, (x) => ({ ...x, color }));
    },
    deleteGroup: (id) => {
      const { doc, commit } = get();
      const g = group(id);
      if (!g) return;
      commit(`Delete "${g.name}"`, {
        ...doc,
        groups: doc.groups.filter((x) => x.id !== id),
        comparison: doc.comparison.filter((x) => x !== id),
      });
    },
    toggleGroupVisibility: (id) => {
      const g = group(id);
      if (!g) return;
      updateGroup(id, `${g.visible ? 'Hide' : 'Show'} "${g.name}"`, (x) => ({ ...x, visible: !x.visible }));
    },
    reorderGroups: (from, to) => {
      const { doc, commit } = get();
      if (from === to) return;
      commit(`Reorder groups`, { ...doc, groups: moveItem(doc.groups, from, to) });
    },
    addSelectionToGroup: (id) => {
      const { doc } = get();
      const g = group(id);
      if (!g || doc.selection.length === 0) return;
      const cells = combine(g.cells, doc.selection, 'add');
      if (sameCells(cells, g.cells)) return;
      updateGroup(id, `Add selection to "${g.name}"`, (x) => ({ ...x, cells }));
    },
    removeSelectionFromGroup: (id) => {
      const { doc } = get();
      const g = group(id);
      if (!g || doc.selection.length === 0) return;
      const cells = combine(g.cells, doc.selection, 'subtract');
      if (sameCells(cells, g.cells)) return;
      updateGroup(id, `Remove selection from "${g.name}"`, (x) => ({ ...x, cells }));
    },

    // ---- Latitude lines --------------------------------------------------------------
    addLatLine: (lat) => {
      const { doc, commit } = get();
      const snapped = snapLat(lat);
      if (doc.latLines.some((l) => l.lat === snapped)) return;
      const line = { id: newId('l'), lat: snapped, color: nextColor(doc.latLines.map((l) => l.color), LINE_COLORS) };
      commit(`Add latitude line ${formatLat(snapped)}`, { ...doc, latLines: [...doc.latLines, line] });
    },
    moveLatLine: (id, lat) => {
      const { doc, commit } = get();
      const line = doc.latLines.find((l) => l.id === id);
      const snapped = snapLat(lat);
      if (!line || line.lat === snapped) return;
      commit(`Move latitude line ${formatLat(line.lat)} to ${formatLat(snapped)}`, {
        ...doc,
        latLines: doc.latLines.map((l) => (l.id === id ? { ...l, lat: snapped } : l)),
      });
    },
    removeLatLine: (id) => {
      const { doc, commit } = get();
      const line = doc.latLines.find((l) => l.id === id);
      if (!line) return;
      commit(`Remove latitude line ${formatLat(line.lat)}`, {
        ...doc,
        latLines: doc.latLines.filter((l) => l.id !== id),
      });
    },

    // ---- Comparison tile -------------------------------------------------------------
    addToComparison: (groupId) => {
      const { doc, commit } = get();
      const g = group(groupId);
      if (!g || doc.comparison.includes(groupId)) return false;
      commit(`Compare "${g.name}"`, { ...doc, comparison: [...doc.comparison, groupId] });
      return true;
    },
    removeFromComparison: (groupId) => {
      const { doc, commit } = get();
      const g = group(groupId);
      if (!doc.comparison.includes(groupId)) return;
      commit(`Remove "${g?.name ?? 'group'}" from comparison`, {
        ...doc,
        comparison: doc.comparison.filter((x) => x !== groupId),
      });
    },
    reorderComparison: (from, to) => {
      const { doc, commit } = get();
      if (from === to) return;
      commit('Reorder comparison', { ...doc, comparison: moveItem(doc.comparison, from, to) });
    },
  };
};
