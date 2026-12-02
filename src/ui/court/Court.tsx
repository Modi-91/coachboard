import { Arc, Circle, Group, Layer, Line, Rect, Stage } from 'react-konva';
import type Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { useMemo, type ReactNode, type Ref } from 'react';
import { COURT, CORNER_THREE_MAX_Y, type CourtPoint } from '@/core/court/geometry';
import { COURT_PADDING } from './courtLayout';
import { readCourtColors, type CourtColors } from './courtTheme';

export type CourtView = 'half' | 'full';

type PointerEvent = KonvaEventObject<MouseEvent | TouchEvent | PointerEvent>;

export interface CourtProps {
  /** Rendered width in CSS pixels; the height follows the FIBA ratio. */
  width: number;
  view?: CourtView;
  ariaLabel: string;
  /** Theme key, so colors are re-read when the theme changes. */
  themeKey?: string;
  onTap?: (point: CourtPoint) => void;
  onPointerDown?: (point: CourtPoint, event: PointerEvent) => void;
  onPointerMove?: (point: CourtPoint, event: PointerEvent) => void;
  onPointerUp?: (point: CourtPoint, event: PointerEvent) => void;
  cursor?: string;
  /** "none" while editing (drags must not scroll the page). */
  touchAction?: 'manipulation' | 'none';
  stageRef?: Ref<Konva.Stage>;
  /** Konva nodes drawn in court metres (x: -7.5..7.5, y: 0..14 or 0..28). */
  children?: ReactNode | ((colors: CourtColors) => ReactNode);
}

/** Lines of one end of the court, in court metres, basket at y = 1.575. */
function EndLines({ colors }: { colors: CourtColors }) {
  const stroke = { stroke: colors.line, strokeWidth: 0.05, listening: false };
  const r3 = COURT.threePointRadius;
  const arcStart = (Math.asin((CORNER_THREE_MAX_Y - COURT.basketY) / r3) * 180) / Math.PI;
  return (
    <>
      <Rect
        {...stroke}
        x={-COURT.laneWidth / 2}
        y={0}
        width={COURT.laneWidth}
        height={COURT.freeThrowLineY}
        fill={colors.paint}
        opacity={0.9}
      />
      <Arc
        {...stroke}
        y={COURT.freeThrowLineY}
        innerRadius={COURT.freeThrowCircleRadius}
        outerRadius={COURT.freeThrowCircleRadius}
        angle={180}
      />
      <Arc
        {...stroke}
        y={COURT.freeThrowLineY}
        innerRadius={COURT.freeThrowCircleRadius}
        outerRadius={COURT.freeThrowCircleRadius}
        angle={180}
        rotation={180}
        dash={[0.3, 0.25]}
      />
      <Arc
        {...stroke}
        y={COURT.basketY}
        innerRadius={COURT.restrictedAreaRadius}
        outerRadius={COURT.restrictedAreaRadius}
        angle={180}
      />
      {[-1, 1].map((side) => (
        <Line
          key={side}
          {...stroke}
          points={[
            side * COURT.threePointCornerX,
            0,
            side * COURT.threePointCornerX,
            CORNER_THREE_MAX_Y,
          ]}
        />
      ))}
      <Arc
        {...stroke}
        y={COURT.basketY}
        innerRadius={r3}
        outerRadius={r3}
        angle={180 - 2 * arcStart}
        rotation={arcStart}
      />
      <Line
        {...stroke}
        points={[
          -COURT.backboardWidth / 2,
          COURT.backboardY,
          COURT.backboardWidth / 2,
          COURT.backboardY,
        ]}
        strokeWidth={0.08}
      />
      <Circle
        y={COURT.basketY}
        radius={COURT.ringRadius}
        stroke={colors.accent}
        strokeWidth={0.06}
        listening={false}
      />
    </>
  );
}

/**
 * FIBA court drawn in metres and scaled to the available width: half court (basket at the
 * top, the natural view from the bench) or full court. Shared by live entry, the shot
 * chart and the playbook.
 */
export function Court({
  width,
  view = 'half',
  ariaLabel,
  themeKey,
  onTap,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  cursor,
  touchAction = 'manipulation',
  stageRef,
  children,
}: CourtProps) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const colors = useMemo(() => readCourtColors(), [themeKey]);
  const length = view === 'full' ? COURT.length : COURT.halfLength;
  const totalW = COURT.width + COURT_PADDING * 2;
  const totalH = length + COURT_PADDING * 2;
  const scale = width / totalW;
  const height = Math.round(totalH * scale);
  if (width <= 0) return null;
  const offsetX = COURT_PADDING + COURT.width / 2;
  const offsetY = COURT_PADDING;
  const stroke = { stroke: colors.line, strokeWidth: 0.05, listening: false };

  const toCourt = (event: PointerEvent): CourtPoint | null => {
    const pos = event.target.getStage()?.getPointerPosition();
    return pos ? { x: pos.x / scale - offsetX, y: pos.y / scale - offsetY } : null;
  };
  const wrap =
    (handler?: (point: CourtPoint, event: PointerEvent) => void) => (event: PointerEvent) => {
      const point = handler ? toCourt(event) : null;
      if (point) handler!(point, event);
    };

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className={touchAction === 'none' ? 'touch-none select-none' : 'touch-manipulation'}
    >
      <Stage
        ref={stageRef}
        width={width}
        height={height}
        onPointerDown={wrap(onPointerDown)}
        onPointerMove={wrap(onPointerMove)}
        onPointerUp={(event) => {
          wrap(onPointerUp)(event);
          wrap(onTap ? (p) => onTap(p) : undefined)(event);
        }}
        style={{ cursor: cursor ?? (onTap ? 'crosshair' : 'default') }}
      >
        <Layer scaleX={scale} scaleY={scale} listening={false}>
          <Rect x={0} y={0} width={totalW} height={totalH} fill={colors.floor} cornerRadius={0.4} />
          <Group x={offsetX} y={offsetY}>
            <Rect {...stroke} x={-COURT.width / 2} y={0} width={COURT.width} height={length} />
            <EndLines colors={colors} />
            {view === 'full' ? (
              <>
                <Group y={COURT.length} scaleY={-1}>
                  <EndLines colors={colors} />
                </Group>
                <Line
                  {...stroke}
                  points={[-COURT.width / 2, COURT.halfLength, COURT.width / 2, COURT.halfLength]}
                />
                <Circle {...stroke} y={COURT.halfLength} radius={COURT.centreCircleRadius} />
              </>
            ) : (
              <Arc
                {...stroke}
                y={COURT.halfLength}
                innerRadius={COURT.centreCircleRadius}
                outerRadius={COURT.centreCircleRadius}
                angle={180}
                rotation={180}
              />
            )}
          </Group>
        </Layer>
        <Layer scaleX={scale} scaleY={scale}>
          <Group x={offsetX} y={offsetY}>
            {typeof children === 'function' ? children(colors) : children}
          </Group>
        </Layer>
      </Stage>
    </div>
  );
}
