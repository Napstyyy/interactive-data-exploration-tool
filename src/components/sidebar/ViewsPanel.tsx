import { useAppStore } from '../../store/appStore';
import { TILE_TITLES } from '../../store/viewSlice';

/** Show / hide the secondary views (tiles). */
export function ViewsPanel() {
  const tiles = useAppStore((s) => s.tiles);
  const toggleTile = useAppStore((s) => s.toggleTile);
  const resetLayout = useAppStore((s) => s.resetLayout);
  const order: (keyof typeof TILE_TITLES)[] = ['timeseries', 'longitude', 'heatmap', 'compare'];

  return (
    <section className="panel">
      <h2>
        Views
        <button className="btn small" onClick={resetLayout} title="Restore the default tile layout">Reset layout</button>
      </h2>
      <ul className="list">
        {order.map((id, i) => {
          const t = tiles.find((x) => x.id === id)!;
          return (
            <li key={id} className="list-row">
              <label className="check grow">
                <input type="checkbox" checked={t.visible} onChange={() => toggleTile(id)} /> {TILE_TITLES[id]}
              </label>
              <kbd>{i + 1}</kbd>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
