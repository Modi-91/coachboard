import { Arc, Circle, Group, Layer, Line, Rect, Stage } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { useMemo, type ReactNode } from 'react';
import { COURT, CORNER_THREE_MAX_Y, type CourtPoint } from '@/core/court/geometry';
import { COURT_PADDING } from './courtLayout';
import { readCourtColors } from './courtTheme';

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
  /** Extra layers (used later by the playbook editor). */
  children?: ReactNode;
  ariaLabel: string;
}

const PADDING = COURT_PADDING;

/**
 * FIBA half court drawn in metres and scaled to the available width.
 * Basket at the top: the natural view from the bench in portrait.
 * Shared by live entry, the shot chart and (later) the playbook.
 */
export function HalfCourt({
  width,
  onTap,
  markers = [],
  pending,
  themeKey,
  children,
  ariaLabel,
}: HalfCourtProps) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const colors = useMemo(() => readCourtColors(), [themeKey]);
  const totalW = COURT.width + PADDING * 2;
  const totalH = COURT.halfLength + PADDING * 2;
  const scale = width / totalW;
  const height = Math.round(totalH * scale);
  if (width <= 0) return null;

  // Court coordinates (x: -7.5..7.5, y: 0..14) to canvas metres.
  const cx = (x: number) => x + COURT.width / 2 + PADDING;
  const cy = (y: number) => y + PADDING;
  const lw = 0.05;
  // Konva groups do not pass stroke styles to their children: spread them on each shape.
  const stroke = { stroke: colors.line, strokeWidth: lw, listening: false };
  const r3 = COURT.threePointRadius;
  const arcStart = (Math.asin((CORNER_THREE_MAX_Y - COURT.basketY) / r3) * 180) / Math.PI;

  const handle = (event: KonvaEventObject<MouseEvent | TouchEvent | PointerEvent>) => {
    if (!onTap) return;
    const pos = event.target.getStage()?.getPointerPosition();
    if (!pos) return;
    onTap({ x: pos.x / scale - PADDING - COURT.width / 2, y: pos.y / scale - PADDING });
  };

  const markerRadius = 0.32;

  return (
    <div role="img" aria-label={ariaLabel} className="touch-manipulation">
      <Stage
        width={width}
        height={height}
        onPointerUp={handle}
        style={{ cursor: onTap ? 'crosshair' : 'default' }}
      >
        <Layer scaleX={scale} scaleY={scale} listening={false}>
          <Rect x={0} y={0} width={totalW} height={totalH} fill={colors.floor} cornerRadius={0.4} />
          <Group>
            {/* Outer lines */}
            <Rect
              {...stroke}
              x={cx(-7.5)}
              y={cy(0)}
              width={COURT.width}
              height={COURT.halfLength}
            />
            {/* Key (painted) */}
            <Rect
              {...stroke}
              x={cx(-COURT.laneWidth / 2)}
              y={cy(0)}
              width={COURT.laneWidth}
              height={COURT.freeThrowLineY}
              fill={colors.paint}
              opacity={0.9}
            />
            {/* Free-throw circle */}
            <Arc
              {...stroke}
              x={cx(0)}
              y={cy(COURT.freeThrowLineY)}
              innerRadius={COURT.freeThrowCircleRadius}
              outerRadius={COURT.freeThrowCircleRadius}
              angle={180}
              rotation={0}
            />
            <Arc
              {...stroke}
              x={cx(0)}
              y={cy(COURT.freeThrowLineY)}
              innerRadius={COURT.freeThrowCircleRadius}
              outerRadius={COURT.freeThrowCircleRadius}
              angle={180}
              rotation={180}
              dash={[0.3, 0.25]}
            />
            {/* Restricted area */}
            <Arc
              {...stroke}
              x={cx(0)}
              y={cy(COURT.basketY)}
              innerRadius={COURT.restrictedAreaRadius}
              outerRadius={COURT.restrictedAreaRadius}
              angle={180}
              rotation={0}
            />
            {/* Three-point line: straight corners + arc */}
            <Line
              {...stroke}
              points={[
                cx(-COURT.threePointCornerX),
                cy(0),
                cx(-COURT.threePointCornerX),
                cy(CORNER_THREE_MAX_Y),
              ]}
            />
            <Line
              {...stroke}
              points={[
                cx(COURT.threePointCornerX),
                cy(0),
                cx(COURT.threePointCornerX),
                cy(CORNER_THREE_MAX_Y),
              ]}
            />
            <Arc
              {...stroke}
              x={cx(0)}
              y={cy(COURT.basketY)}
              innerRadius={r3}
              outerRadius={r3}
              angle={180 - 2 * arcStart}
              rotation={arcStart}
            />
            {/* Centre circle (half) */}
            <Arc
              {...stroke}
              x={cx(0)}
              y={cy(COURT.halfLength)}
              innerRadius={COURT.centreCircleRadius}
              outerRadius={COURT.centreCircleRadius}
              angle={180}
              rotation={180}
            />
            {/* Backboard and ring */}
            <Line
              {...stroke}
              points={[
                cx(-COURT.backboardWidth / 2),
                cy(COURT.backboardY),
                cx(COURT.backboardWidth / 2),
                cy(COURT.backboardY),
              ]}
              strokeWidth={0.08}
            />
            <Circle
              x={cx(0)}
              y={cy(COURT.basketY)}
              radius={COURT.ringRadius}
              stroke={colors.accent}
              strokeWidth={0.06}
            />
          </Group>
        </Layer>
        <Layer scaleX={scale} scaleY={scale} listening={false}>
          {markers.map((marker) =>
            marker.made ? (
              <Circle
                key={marker.id}
                x={cx(marker.x)}
                y={cy(marker.y)}
                radius={markerRadius}
                fill={colors.made}
                stroke={marker.highlighted ? colors.line : colors.ink}
                strokeWidth={marker.highlighted ? 0.1 : 0.05}
              />
            ) : (
              // A cross, not only a color: information is never conveyed by color alone.
              <Group key={marker.id} x={cx(marker.x)} y={cy(marker.y)}>
                <Line
                  stroke={colors.missed}
                  strokeWidth={0.12}
                  lineCap="round"
                  points={[
                    -markerRadius * 0.8,
                    -markerRadius * 0.8,
                    markerRadius * 0.8,
                    markerRadius * 0.8,
                  ]}
                />
                <Line
                  stroke={colors.missed}
                  strokeWidth={0.12}
                  lineCap="round"
                  points={[
                    -markerRadius * 0.8,
                    markerRadius * 0.8,
                    markerRadius * 0.8,
                    -markerRadius * 0.8,
                  ]}
                />
              </Group>
            ),
          )}
          {pending ? (
            <Group x={cx(pending.x)} y={cy(pending.y)}>
              <Circle radius={0.55} stroke={colors.ink} strokeWidth={0.12} />
              <Circle radius={0.55} stroke={colors.line} strokeWidth={0.06} />
              <Circle radius={0.12} fill={colors.ink} />
            </Group>
          ) : null}
        </Layer>
        {children}
      </Stage>
    </div>
  );
}
