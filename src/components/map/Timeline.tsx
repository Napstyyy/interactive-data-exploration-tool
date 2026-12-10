import { useEffect, useRef } from 'react';
import { cachedMeanSeries } from '../../data/aggregate';
import { anomalyColor } from '../../data/colorScale';
import { formatAnomaly } from '../../data/grid';
import { clearActiveGesture, setActiveGesture } from '../../lib/gestureRegistry';
import { prepareCanvas } from '../../lib/scale';
import { useElementSize } from '../../lib/useElementSize';
import { useAppStore } from '../../store/appStore';
import { useFocusCells, useGrid } from '../../store/selectors';
import { useUiStore } from '../../store/uiStore';

/**
 * Year slider drawn as "warming stripes" of the focus (selection or globe).
 * Custom pointer logic: press anywhere to jump, drag to scrub, Escape restores the year.
 */
export function Timeline() {
  const grid = useGrid();
  const year = useAppStore((s) => s.year);
  const playing = useAppStore((s) => s.playing);
  const togglePlaying = useAppStore((s) => s.togglePlaying);
  const hoverYear = useUiStore((s) => (s.highlight?.source !== 'timeseries' ? s.highlight?.year : undefined));
  const focus = useFocusCells();
  const series = cachedMeanSeries(grid, focus);
  const [trackRef, { width }] = useElementSize<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const H = 26;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width === 0) return;
    const ctx = prepareCanvas(canvas, width, H);
    if (!ctx) return;
    const bw = width / grid.nYears;
    for (let i = 0; i < grid.nYears; i++) {
      ctx.fillStyle = anomalyColor(series[i]) ?? '#e4e4e7';
      ctx.fillRect(i * bw, 0, bw + 0.6, H);
    }
  }, [grid, series, width]);

  const yearAt = (clientX: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const t = (clientX - rect.left) / rect.width;
    return grid.firstYear + Math.floor(Math.max(0, Math.min(0.9999, t)) * grid.nYears);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const s = useAppStore.getState();
    const startYear = s.year;
    s.setPlaying(false);
    s.setYear(yearAt(e.clientX, el));
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => useAppStore.getState().setYear(yearAt(ev.clientX, el));
    const cancel = () => {
      finish();
      useAppStore.getState().setYear(startYear);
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

  const pos = (y: number) => ((y - grid.firstYear + 0.5) / grid.nYears) * 100;
  const ticks = grid.years.filter((y) => y % 20 === 0);
  const value = series[year - grid.firstYear];

  return (
    <div className="timeline">
      <button className="play-btn" onClick={togglePlaying} title="Play / pause the animation (P)" aria-label={playing ? 'Pause' : 'Play'}>
        {playing ? '❚❚' : '▶'}
      </button>
      <div className="timeline-main">
        <div
          ref={trackRef}
          className="timeline-track"
          onPointerDown={onPointerDown}
          role="slider"
          aria-label="Year"
          aria-valuemin={grid.firstYear}
          aria-valuemax={grid.lastYear}
          aria-valuenow={year}
          tabIndex={0}
        >
          <canvas ref={canvasRef} />
          {hoverYear !== undefined && <div className="timeline-hover" style={{ left: `${pos(hoverYear)}%` }} />}
          <div className="timeline-thumb" style={{ left: `${pos(year)}%` }}>
            <span>{year}</span>
          </div>
        </div>
        <div className="timeline-ticks">
          {ticks.map((t) => (
            <span key={t} style={{ left: `${pos(t)}%` }}>
              {t}
            </span>
          ))}
        </div>
      </div>
      <div className="timeline-year" title="Mean anomaly of the focus for the current year">
        <strong>{year}</strong>
        <small>{formatAnomaly(value)}</small>
      </div>
    </div>
  );
}
