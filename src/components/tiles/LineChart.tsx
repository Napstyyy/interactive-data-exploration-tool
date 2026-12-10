import { useState } from 'react';
import { formatAnomaly } from '../../data/grid';
import { clearActiveGesture, setActiveGesture } from '../../lib/gestureRegistry';
import { linearScale, niceTicks, type LinearScale } from '../../lib/scale';
import { useElementSize } from '../../lib/useElementSize';
import { useAppStore } from '../../store/appStore';
import { useUiStore, type HighlightSource } from '../../store/uiStore';

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  values: ArrayLike<number>;
  dashed?: boolean;
  width?: number;
  opacity?: number;
}

interface Props {
  series: ChartSeries[];
  years: number[];
  source: HighlightSource;
  emptyText?: string;
}

const M = { l: 40, r: 10, t: 10, b: 22 };

function pathFor(values: ArrayLike<number>, years: number[], x: LinearScale, y: LinearScale) {
  let d = '';
  let pen = false;
  for (let i = 0; i < years.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v)) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${x(years[i]).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  }
  return d;
}

/**
 * Multi-series line chart (SVG). Press or drag on the plot to set the year of the whole
 * application (scrubbing, Escape restores); hovering publishes the year to the other views.
 */
export function LineChart({ series, years, source, emptyText }: Props) {
  const [ref, { width, height }] = useElementSize<HTMLDivElement>();
  const year = useAppStore((s) => s.year);
  const echoedYear = useUiStore((s) => (s.highlight && s.highlight.source !== source ? s.highlight.year : undefined));
  const [hoverYear, setHoverYear] = useState<number | null>(null);

  const first = years[0];
  const last = years[years.length - 1];
  let lo = 0, hi = 0;
  for (const s of series) {
    for (let i = 0; i < s.values.length; i++) {
      const v = s.values[i];
      if (Number.isFinite(v)) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
  }
  const pad = Math.max(0.2, (hi - lo) * 0.08);
  lo -= pad;
  hi += pad;

  const x = linearScale(first, last, M.l, Math.max(M.l + 1, width - M.r));
  const y = linearScale(lo, hi, Math.max(M.t + 1, height - M.b), M.t);
  const yearAt = (px: number) => Math.round(Math.max(first, Math.min(last, x.invert(px))));

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const s = useAppStore.getState();
    const startYear = s.year;
    s.setPlaying(false);
    s.setYear(yearAt(e.clientX - rect.left));
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => useAppStore.getState().setYear(yearAt(ev.clientX - rect.left));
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

  const onHover = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const yr = yearAt(e.clientX - rect.left);
    setHoverYear(yr);
    useUiStore.getState().setHighlight({ source, year: yr });
  };
  const onLeave = () => {
    setHoverYear(null);
    useUiStore.getState().clearHighlight(source);
  };

  const yTicks = niceTicks(lo, hi, Math.max(2, Math.floor(height / 45)));
  const xTicks = years.filter((yr) => yr % (width < 380 ? 40 : 20) === 0);
  const tipYear = hoverYear ?? null;
  const tipLeft = tipYear !== null ? x(tipYear) : 0;

  return (
    <div ref={ref} className="chart">
      {width > 0 && height > 0 && (
        <svg
          width={width}
          height={height}
          onPointerDown={onPointerDown}
          onPointerMove={onHover}
          onPointerLeave={onLeave}
          className="chart-svg chart-svg--scrub"
        >
          {yTicks.map((t) => (
            <g key={t}>
              <line x1={M.l} x2={width - M.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'axis-zero' : 'grid-line'} />
              <text x={M.l - 6} y={y(t)} className="axis-label" textAnchor="end" dominantBaseline="middle">
                {t > 0 ? '+' : ''}
                {t}
              </text>
            </g>
          ))}
          {xTicks.map((t) => (
            <text key={t} x={x(t)} y={height - 6} className="axis-label" textAnchor="middle">
              {t}
            </text>
          ))}
          {series.map((s) => (
            <path
              key={s.id}
              d={pathFor(s.values, years, x, y)}
              fill="none"
              stroke={s.color}
              strokeWidth={s.width ?? 1.6}
              strokeDasharray={s.dashed ? '5 3' : undefined}
              opacity={s.opacity ?? 1}
              strokeLinejoin="round"
            />
          ))}
          {echoedYear !== undefined && (
            <line x1={x(echoedYear)} x2={x(echoedYear)} y1={M.t} y2={height - M.b} className="echo-line" />
          )}
          <line x1={x(year)} x2={x(year)} y1={M.t} y2={height - M.b} className="year-line" />
          <text x={x(year)} y={M.t + 2} className="year-flag" textAnchor={x(year) > width - 50 ? 'end' : 'start'} dx={x(year) > width - 50 ? -4 : 4} dominantBaseline="hanging">
            {year}
          </text>
          {tipYear !== null && <line x1={tipLeft} x2={tipLeft} y1={M.t} y2={height - M.b} className="hover-line" />}
        </svg>
      )}
      {series.length === 0 && emptyText && <div className="chart-empty">{emptyText}</div>}
      {tipYear !== null && series.length > 0 && (
        <div className="chart-tip" style={tipLeft > width / 2 ? { right: width - tipLeft + 10 } : { left: tipLeft + 10 }}>
          <b>{tipYear}</b>
          {series.map((s) => (
            <div key={s.id}>
              <i style={{ background: s.color }} /> {s.label}: {formatAnomaly(s.values[tipYear - first])}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
