import { useState } from 'react';
import { cachedMeanSeries } from '../../data/aggregate';
import { formatAnomaly } from '../../data/grid';
import { startDrag } from '../../lib/dnd';
import { modeFromEvent } from '../../lib/selection';
import { useSortable } from '../../lib/useSortable';
import { useAppStore } from '../../store/appStore';
import { GROUP_COLORS } from '../../store/docSlice';
import { useGrid, useYearIndex } from '../../store/selectors';
import type { Group } from '../../store/types';
import { useUiStore, type MenuItem } from '../../store/uiStore';

/**
 * Named groups: create (G), rename (double-click), recolor (swatch), show/hide, delete,
 * reorder by drag, click to select the group's cells, and drag a group out of the panel
 * onto the map (select it) or onto the comparison tile (compare it).
 */
export function GroupsPanel() {
  const groups = useAppStore((s) => s.doc.groups);
  const reorderGroups = useAppStore((s) => s.reorderGroups);
  const hasSelection = useAppStore((s) => s.doc.selection.length > 0);
  const createGroup = useAppStore((s) => s.createGroupFromSelection);
  // Which row is being renamed: purely local, transient UI state.
  const [editing, setEditing] = useState<string | null>(null);

  const { containerRef, onPointerDown, itemStyle, draggingId } = useSortable({
    ids: groups.map((g) => g.id),
    onReorder: reorderGroups,
    onClick: (id, e) => {
      const s = useAppStore.getState();
      const g = s.doc.groups.find((x) => x.id === id);
      if (g && e.detail < 2) s.selectCells(g.cells, modeFromEvent(e), `Select "${g.name}"`);
    },
    onDragOut: (id, e) => {
      const g = useAppStore.getState().doc.groups.find((x) => x.id === id);
      if (g) startDrag({ kind: 'group', groupId: id }, `${g.name} · ${g.cells.length} cells`, e, g.color);
    },
  });

  return (
    <section className="panel">
      <h2>
        Groups
        <button className="btn small" disabled={!hasSelection} onClick={() => createGroup()} title="New group from the selection (G)">
          + From selection
        </button>
      </h2>
      <div className="list" ref={containerRef}>
        {groups.map((g) => (
          <GroupRow
            key={g.id}
            group={g}
            editing={editing === g.id}
            setEditing={setEditing}
            style={itemStyle(g.id)}
            dragging={draggingId === g.id}
            onPointerDown={onPointerDown(g.id)}
          />
        ))}
        {groups.length === 0 && (
          <div className="empty">Select cells on the map, then press <kbd>G</kbd> to create a named group (e.g. "Africa + South America").</div>
        )}
      </div>
      {groups.length > 0 && <p className="panel-help">Click: select · Double-click: rename · Drag up/down: reorder · Drag out: onto the map or the comparison tile.</p>}
    </section>
  );
}

interface RowProps {
  group: Group;
  editing: boolean;
  setEditing: (id: string | null) => void;
  style: React.CSSProperties;
  dragging: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
}

function GroupRow({ group: g, editing, setEditing, style, dragging, onPointerDown }: RowProps) {
  const grid = useGrid();
  const yearIdx = useYearIndex();
  const s = useAppStore.getState;
  const mean = cachedMeanSeries(grid, g.cells)[yearIdx];

  const colorMenu = (x: number, y: number) =>
    useUiStore.getState().openMenu(
      x,
      y,
      GROUP_COLORS.map((c) => ({ label: c === g.color ? 'Current colour' : 'Use this colour', swatch: c, onSelect: () => s().recolorGroup(g.id, c) })),
      `Colour of "${g.name}"`,
    );

  const openMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const hasSel = s().doc.selection.length > 0;
    const items: MenuItem[] = [
      { label: 'Select cells', onSelect: () => s().selectCells(g.cells, 'replace', `Select "${g.name}"`) },
      { label: 'Add to selection', shortcut: 'Shift+click', onSelect: () => s().selectCells(g.cells, 'add', `Select "${g.name}"`) },
      { separator: true },
      { label: 'Rename...', shortcut: 'Double-click', onSelect: () => setEditing(g.id) },
      { label: 'Change colour...', onSelect: () => colorMenu(e.clientX, e.clientY) },
      { label: g.visible ? 'Hide outline on map' : 'Show outline on map', onSelect: () => s().toggleGroupVisibility(g.id) },
      { label: 'Add selection to group', disabled: !hasSel, onSelect: () => s().addSelectionToGroup(g.id) },
      { label: 'Remove selection from group', disabled: !hasSel, onSelect: () => s().removeSelectionFromGroup(g.id) },
      { label: 'Compare', onSelect: () => s().addToComparison(g.id) },
      { separator: true },
      { label: 'Delete group', danger: true, shortcut: 'Del', onSelect: () => s().deleteGroup(g.id) },
    ];
    useUiStore.getState().openMenu(e.clientX, e.clientY, items, g.name);
  };

  return (
    <div
      data-sort-id={g.id}
      className={`list-row group-row ${dragging ? 'is-dragging' : ''} ${g.visible ? '' : 'is-hidden'}`}
      style={style}
      onPointerDown={editing ? undefined : onPointerDown}
      onDoubleClick={() => setEditing(g.id)}
      onContextMenu={openMenu}
      onPointerEnter={() => useUiStore.getState().setHighlight({ source: 'groups', groupId: g.id })}
      onPointerLeave={() => useUiStore.getState().clearHighlight('groups')}
      onKeyDown={(e) => {
        if (e.key === 'Delete' && !editing) {
          e.stopPropagation();
          s().deleteGroup(g.id);
        }
      }}
      tabIndex={0}
    >
      <span className="grip" aria-hidden>⋮⋮</span>
      <button
        className="swatch-btn"
        style={{ background: g.color }}
        onClick={(e) => colorMenu(e.clientX, e.clientY)}
        title="Change colour"
        aria-label={`Change colour of ${g.name}`}
      />
      {editing ? (
        <input
          className="rename-input"
          autoFocus
          defaultValue={g.name}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => {
            s().renameGroup(g.id, e.currentTarget.value);
            setEditing(null);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              e.currentTarget.value = g.name;
              setEditing(null);
            }
          }}
        />
      ) : (
        <span className="grow group-name" title="Double-click to rename">
          {g.name}
          <small>
            {g.cells.length} cells · {formatAnomaly(mean)}
          </small>
        </span>
      )}
      <button className="icon-btn" onClick={() => s().toggleGroupVisibility(g.id)} title={g.visible ? 'Hide outline' : 'Show outline'} aria-label="Toggle visibility">
        {g.visible ? '◉' : '○'}
      </button>
      <button className="icon-btn" onClick={(e) => openMenu(e)} title="More actions (or right-click)" aria-label="More actions">
        ⋯
      </button>
    </div>
  );
}
