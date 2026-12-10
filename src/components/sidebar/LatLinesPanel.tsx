import { rowSeries } from '../../data/aggregate';
import { formatAnomaly, formatLat, latToRow } from '../../data/grid';
import { armDrag, startDrag } from '../../lib/dnd';
import { useAppStore } from '../../store/appStore';
import { useGrid, useYearIndex } from '../../store/selectors';
import { useUiStore } from '../../store/uiStore';

/**
 * Palette of latitude lines: drag the chip onto the map to drop a new line where you
 * release it (or click it to add one at the equator). Lines are then moved on the map.
 */
export function LatLinesPanel() {
  const grid = useGrid();
  const yearIdx = useYearIndex();
  const latLines = useAppStore((s) => s.doc.latLines);
  const removeLatLine = useAppStore((s) => s.removeLatLine);
  const moveLatLine = useAppStore((s) => s.moveLatLine);

  const onChipDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    armDrag(
      e,
      (ev) => startDrag({ kind: 'latline' }, 'Latitude line', ev, '#2563eb'),
      () => {
        const used = new Set(useAppStore.getState().doc.latLines.map((l) => l.lat));
        const lat = [2, 42, -42, 62, -62, 22, -22].find((l) => !used.has(l));
        if (lat !== undefined) useAppStore.getState().addLatLine(lat);
      },
    );
  };

  return (
    <section className="panel">
      <h2>Latitude lines</h2>
      <div className="palette-chip" onPointerDown={onChipDown} title="Drag onto the map (Esc cancels) · or click to add one">
        <span aria-hidden>⇅</span> Drag me onto the map
      </div>
      <ul className="list">
        {latLines.map((l) => {
          const row = latToRow(l.lat);
          return (
            <li
              key={l.id}
              className="list-row"
              onPointerEnter={() => useUiStore.getState().setHighlight({ source: 'latlines', latRow: row })}
              onPointerLeave={() => useUiStore.getState().clearHighlight('latlines')}
            >
              <i className="line-swatch" style={{ background: l.color }} />
              <span className="grow">
                {formatLat(l.lat)} <small>{formatAnomaly(rowSeries(grid, row)[yearIdx])}</small>
              </span>
              <button className="icon-btn" onClick={() => moveLatLine(l.id, l.lat + 4)} title="Move 4° north" aria-label="Move north">▲</button>
              <button className="icon-btn" onClick={() => moveLatLine(l.id, l.lat - 4)} title="Move 4° south" aria-label="Move south">▼</button>
              <button className="icon-btn" onClick={() => removeLatLine(l.id)} title="Remove (or drag the line off the map)" aria-label="Remove">✕</button>
            </li>
          );
        })}
        {latLines.length === 0 && <li className="empty">No line yet. Lines are compared in the curve and longitude views.</li>}
      </ul>
    </section>
  );
}
