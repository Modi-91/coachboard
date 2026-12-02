import { Circle, Group, Line } from 'react-konva';
import type { ReactNode } from 'react';
import type { CourtPoint } from '@/core/court/geometry';
import { Court } from './Court';

export interface CourtMarker {
  id: string;
  x: number;
  y: number;
  made: boolean;
  highlighted?: boolean;
}

export interface HalfCourtProps {
  /** Rendered width in CSS pixels; height follows the FIBA ratio (15 m × 14 m). */
  width: number;
  onTap?: (point: CourtPoint) => void;
  markers?: CourtMarker[];
  pending?: CourtPoint | null;
  /** Theme key, so colors are re-read when the theme changes. */
  themeKey?: string;
  children?: ReactNode;
  ariaLabel: string;
}

const MARKER_RADIUS = 0.32;

/** Half court with shot markers: live entry and shot charts. */
export function HalfCourt({
  width,
  onTap,
  markers = [],
  pending,
  themeKey,
  children,
  ariaLabel,
}: HalfCourtProps) {
  return (
    <Court width={width} view="half" onTap={onTap} themeKey={themeKey} ariaLabel={ariaLabel}>
      {(colors) => (
        <Group listening={false}>
          {markers.map((marker) =>
            marker.made ? (
              <Circle
                key={marker.id}
                x={marker.x}
                y={marker.y}
                radius={MARKER_RADIUS}
                fill={colors.made}
                stroke={marker.highlighted ? colors.line : colors.ink}
                strokeWidth={marker.highlighted ? 0.1 : 0.05}
              />
            ) : (
              // A cross, not only a color: information is never conveyed by color alone.
              <Group key={marker.id} x={marker.x} y={marker.y}>
                {[1, -1].map((sign) => (
                  <Line
                    key={sign}
                    stroke={colors.missed}
                    strokeWidth={0.12}
                    lineCap="round"
                    points={[
                      -MARKER_RADIUS * 0.8,
                      -sign * MARKER_RADIUS * 0.8,
                      MARKER_RADIUS * 0.8,
                      sign * MARKER_RADIUS * 0.8,
                    ]}
                  />
                ))}
              </Group>
            ),
          )}
          {pending ? (
            <Group x={pending.x} y={pending.y}>
              <Circle radius={0.55} stroke={colors.ink} strokeWidth={0.12} />
              <Circle radius={0.55} stroke={colors.line} strokeWidth={0.06} />
              <Circle radius={0.12} fill={colors.ink} />
            </Group>
          ) : null}
          {children}
        </Group>
      )}
    </Court>
  );
}
