import { useEffect, useRef } from 'react';
import { anomalyColor } from '../../data/colorScale';
import { N_LAT, N_LON } from '../../data/grid';
import { clearActiveGesture, setActiveGesture } from '../../lib/gestureRegistry';
import { prepareCanvas } from '../../lib/scale';
import { useAppStore } from '../../store/appStore';
import { useGrid, useYearIndex } from '../../store/selectors';
import { screenToLat, screenToLon, type MapGeom } from './viewport';

const W = 180;
const H = 90;

/**
 * Overview + detail: the whole globe at the current year with the visible region of the
 * main map as a rectangle. Pressing / dragging in the minimap recentres the main map.
 */
export function Minimap({ geom }: { geom: MapGeom }) {
  const grid = useGrid();
  const yearIdx = useYearIndex();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Visible region of the main map, in degrees.
  const west = Math.max(-180, screenToLon(geom, 0));
  const east = Math.min(180, screenToLon(geom, geom.w));
  const north = Math.min(90, screenToLat(geom, 0));
  const south = Math.max(-90, screenToLat(geom, geom.h));
  const zoomed = east - west < 359 || north - south < 179;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = prepareCanvas(canvas, W, H);
    if (!ctx) return;
    const cw = W / N_LON;
    const ch = H / N_LAT;
    for (let r = 0; r < N_LAT; r++) {
      for (let c = 0; c < N_LON; c++) {
        const v = grid.values[(r * N_LON + c) * grid.nYears + yearIdx];
        ctx.fillStyle = anomalyColor(v) ?? '#e4e4e7';
        ctx.fillRect(c * cw, (N_LAT - 1 - r) * ch, cw + 0.5, ch + 0.5);
      }
    }
  }, [grid, yearIdx]);

  const recentre = (e: { clientX: number; clientY: number }, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const lon = ((e.clientX - rect.left) / rect.width) * 360 - 180;
    const lat = 90 - ((e.clientY - rect.top) / rect.height) * 180;
    const s = useAppStore.getState();
    s.setViewport({ zoom: s.viewport.zoom, cLon: lon, cLat: lat });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const start = useAppStore.getState().viewport;
    el.setPointerCapture(e.pointerId);
    recentre(e, el);
    const move = (ev: PointerEvent) => recentre(ev, el);
    const cancel = () => {
      finish();
      useAppStore.getState().setViewport(start);
    };
    const finish = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', finish);
      clearActiveGesture(cancel);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', finish);
    setActiveGesture(cancel);
  };

  return (
    <div
      className="minimap"
      onPointerDown={onPointerDown}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      title="Overview: drag to navigate"
    >
      <canvas ref={canvasRef} />
      <div
        className={`minimap-view ${zoomed ? '' : 'minimap-view--full'}`}
        style={{
          left: ((west + 180) / 360) * W,
          top: ((90 - north) / 180) * H,
          width: ((east - west) / 360) * W,
          height: ((north - south) / 180) * H,
        }}
      />
    </div>
  );
}
