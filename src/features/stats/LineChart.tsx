import { useState, type PointerEvent } from 'react';
import { useElementWidth } from '@/ui/court/useElementWidth';

export interface LinePoint {
  /** Value, or null for a gap (e.g. no attempt in that game). */
  y: number | null;
  /** Tooltip text for this point. */
  label: string;
}

export interface LineChartProps {
  points: LinePoint[];
  yMin: number;
  yMax: number;
  /** Values written on the left axis. */
  yTicks: number[];
  formatTick: (value: number) => string;
  /** Vertical separators, e.g. the start of each period. */
  markers?: { index: number; label: string }[];
  /** Emphasised horizontal line (e.g. a margin of 0). */
  baseline?: number;
  ariaLabel: string;
  height?: number;
  /** Draw a dot on each point (for short series such as a season). */
  dots?: boolean;
}

const PAD = { top: 18, right: 10, bottom: 8, left: 34 };

/**
 * One-series line chart in plain SVG: thin 2px line, recessive grid, and a crosshair
 * with a tooltip on hover or touch. The values are also given as text elsewhere.
 */
export function LineChart({
  points,
  yMin,
  yMax,
  yTicks,
  formatTick,
  markers = [],
  baseline,
  ariaLabel,
  height = 170,
  dots = false,
}: LineChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const n = points.length;
  const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin || 1)) * plotH;

  // Path with gaps for null values.
  let d = '';
  let pen = false;
  points.forEach((point, i) => {
    if (point.y === null) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(point.y).toFixed(1)}`;
    pen = true;
  });

  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - box.left;
    const i = n <= 1 ? 0 : Math.round(((px - PAD.left) / (plotW || 1)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const active = hover !== null ? points[hover] : undefined;

  return (
    <div ref={ref} className="relative w-full">
      {width > 0 ? (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          className="touch-pan-y overflow-visible"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {yTicks.map((tick) => (
            <g key={tick}>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(tick)}
                y2={y(tick)}
                stroke="var(--cb-border)"
                strokeWidth={tick === baseline ? 1.5 : 1}
                strokeDasharray={tick === baseline ? undefined : '2 4'}
              />
              <text
                x={PAD.left - 6}
                y={y(tick)}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-muted tabular text-[11px]"
              >
                {formatTick(tick)}
              </text>
            </g>
          ))}
          {markers.map((marker) => (
            <g key={marker.index}>
              <line
                x1={x(marker.index)}
                x2={x(marker.index)}
                y1={PAD.top - 4}
                y2={height - PAD.bottom}
                stroke="var(--cb-border)"
                strokeWidth={1}
              />
              <text
                x={x(marker.index) + 4}
                y={PAD.top - 8}
                className="fill-muted text-[11px] font-semibold"
              >
                {marker.label}
              </text>
            </g>
          ))}
          <path
            d={d}
            fill="none"
            stroke="var(--cb-accent)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {dots
            ? points.map((point, i) =>
                point.y === null ? null : (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(point.y)}
                    r={4}
                    fill="var(--cb-accent)"
                    stroke="var(--cb-surface)"
                    strokeWidth={2}
                  />
                ),
              )
            : null}
          {hover !== null && active ? (
            <g pointerEvents="none">
              <line
                x1={x(hover)}
                x2={x(hover)}
                y1={PAD.top}
                y2={height - PAD.bottom}
                stroke="var(--cb-text-muted)"
                strokeWidth={1}
              />
              {active.y !== null ? (
                <circle
                  cx={x(hover)}
                  cy={y(active.y)}
                  r={5}
                  fill="var(--cb-accent)"
                  stroke="var(--cb-surface)"
                  strokeWidth={2}
                />
              ) : null}
            </g>
          ) : null}
        </svg>
      ) : (
        <div style={{ height }} />
      )}
      {hover !== null && active ? (
        <div
          role="status"
          className="bg-surface-2 border-border text-text pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border px-2 py-1 text-xs font-semibold whitespace-nowrap shadow"
          style={{ left: Math.min(Math.max(x(hover), 70), width - 70) }}
        >
          {active.label}
        </div>
      ) : null}
    </div>
  );
}
