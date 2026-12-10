import { cellValue } from '../../data/aggregate';
import { describeCell, formatAnomaly } from '../../data/grid';
import { useAppStore } from '../../store/appStore';
import { useGrid, useYearIndex } from '../../store/selectors';
import { useUiStore } from '../../store/uiStore';

const HINTS: Record<string, string> = {
  select: 'Drag: rubber-band · Click: select cell · Drag a selected cell: move selection (drop it on "Group comparison" to compare)',
  lasso: 'Drag: lasso · Click: select cell · Drag a selected cell: move selection',
  pan: 'Drag: pan · Wheel: zoom',
};

/** Feedback line under the map: hovered cell, selection, live preview and hints. */
export function StatusBar() {
  const grid = useGrid();
  const yearIdx = useYearIndex();
  const year = useAppStore((s) => s.year);
  const tool = useAppStore((s) => s.tool);
  const selectionCount = useAppStore((s) => s.doc.selection.length);
  const hoverCell = useUiStore((s) => (s.highlight?.source === 'map' ? (s.highlight.cell ?? -1) : -1));
  const preview = useUiStore((s) => s.preview);

  return (
    <div className="status-bar" aria-live="polite">
      <span className="status-cell">
        {hoverCell >= 0 ? (
          <>
            <b>{describeCell(hoverCell)}</b> · {year}: {formatAnomaly(cellValue(grid, hoverCell, yearIdx))}
          </>
        ) : (
          'Hover a cell to read its value'
        )}
      </span>
      <span className="status-sel">
        {preview ? (
          <b className="status-preview">
            Preview: {preview.count} cells · {preview.mode}
          </b>
        ) : (
          <>{selectionCount} cells selected</>
        )}
      </span>
      <span className="status-hint">
        {HINTS[tool]} · <kbd>Shift</kbd> add · <kbd>Alt</kbd> subtract · <kbd>Ctrl</kbd> invert · <kbd>?</kbd> shortcuts
      </span>
    </div>
  );
}
