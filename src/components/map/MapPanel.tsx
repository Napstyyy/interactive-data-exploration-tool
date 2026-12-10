import { COLOR_DOMAIN, LEGEND_GRADIENT } from '../../data/colorScale';
import { useAppStore } from '../../store/appStore';
import type { Tool } from '../../store/types';
import { Timeline } from './Timeline';
import { StatusBar } from './StatusBar';
import { WorldMap } from './WorldMap';
import { ZOOM_LEVEL_LABEL, geomFor, zoomLevel } from './viewport';

const TOOLS: { id: Tool; label: string; key: string; icon: string; hint: string }[] = [
  { id: 'select', label: 'Rectangle', key: 'V', icon: '⬚', hint: 'Rubber-band selection' },
  { id: 'lasso', label: 'Lasso', key: 'L', icon: '➰', hint: 'Freehand (lasso) selection' },
  { id: 'pan', label: 'Pan', key: 'H', icon: '✋', hint: 'Pan the map (or hold Space / middle button)' },
];

export function MapPanel() {
  const tool = useAppStore((s) => s.tool);
  const setTool = useAppStore((s) => s.setTool);
  const zoom = useAppStore((s) => s.viewport.zoom);
  const level = useAppStore((s) => zoomLevel(geomFor(s.mapSize.w, s.mapSize.h, s.viewport)));
  const zoomBy = useAppStore((s) => s.zoomBy);
  const resetViewport = useAppStore((s) => s.resetViewport);

  return (
    <section className="card map-card" aria-label="Primary view">
      <div className="map-toolbar">
        <div className="segmented" role="toolbar" aria-label="Map tools">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              className={tool === t.id ? 'active' : ''}
              onClick={() => setTool(t.id)}
              title={`${t.hint} (${t.key})`}
              aria-pressed={tool === t.id}
            >
              <span aria-hidden>{t.icon}</span> {t.label} <kbd>{t.key}</kbd>
            </button>
          ))}
        </div>
        <div className="segmented" aria-label="Zoom">
          <button onClick={() => zoomBy(1 / 1.5)} title="Zoom out (−)">−</button>
          <span className="zoom-readout" title={`Semantic zoom level: ${ZOOM_LEVEL_LABEL[level]}`}>
            ×{zoom.toFixed(1)} · {ZOOM_LEVEL_LABEL[level]}
          </span>
          <button onClick={() => zoomBy(1.5)} title="Zoom in (+)">+</button>
          <button onClick={resetViewport} title="Reset view (0)">Reset</button>
        </div>
        <div className="legend" aria-label="Colour legend">
          <span className="legend-title">Anomaly vs 1951–1980</span>
          <div className="legend-bar" style={{ background: LEGEND_GRADIENT }} />
          <div className="legend-ticks">
            <span>−{COLOR_DOMAIN}</span>
            <span>0</span>
            <span>+{COLOR_DOMAIN} °C</span>
          </div>
          <span className="legend-na" title="No data">
            <i /> no data
          </span>
        </div>
      </div>
      <WorldMap />
      <Timeline />
      <StatusBar />
    </section>
  );
}
