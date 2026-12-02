import { Arrow as KonvaArrow, Circle, Group, Line, Text } from 'react-konva';
import type Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { Ref } from 'react';
import type { CourtPoint } from '@/core/court/geometry';
import {
  arrowGeometry,
  isOffense,
  tokenLabel,
  type Arrow,
  type ArrowKind,
  type PlayPoint,
  type PlayerToken,
  type TokenId,
} from '@/core/playbook';
import { Court, type CourtView } from '@/ui/court/Court';
import type { CourtColors } from '@/ui/court/courtTheme';

const TOKEN_RADIUS = 0.42;
const BALL_RADIUS = 0.2;
const BALL_COLOR = '#f59e0b';

export interface DrawingArrow {
  kind: ArrowKind;
  from: PlayPoint;
  to: PlayPoint;
}

export interface PlayCourtProps {
  width: number;
  view: CourtView;
  ariaLabel: string;
  themeKey?: string;
  players: PlayerToken[];
  ball: PlayPoint | null;
  arrows: Arrow[];
  /** 0..1 while animating: arrows fade as they are played. */
  arrowFade?: number;
  stageRef?: Ref<Konva.Stage>;
  // ----- editing (all optional: without them the court is read-only)
  draggable?: boolean;
  onTokenMoved?: (id: TokenId, point: PlayPoint) => void;
  onBallMoved?: (point: PlayPoint) => void;
  onTokenPointerDown?: (id: TokenId) => void;
  onArrowTap?: (id: string) => void;
  onPointerMove?: (point: CourtPoint) => void;
  onPointerUp?: (point: CourtPoint) => void;
  drawing?: DrawingArrow | null;
  cursor?: string;
}

function ArrowShape({
  kind,
  from,
  to,
  color,
  opacity = 1,
  onTap,
}: DrawingArrow & { color: string; opacity?: number; onTap?: () => void }) {
  const geometry = arrowGeometry(kind, from, to);
  const common = {
    stroke: color,
    strokeWidth: 0.09,
    lineCap: 'round' as const,
    lineJoin: 'round' as const,
    opacity,
    hitStrokeWidth: 1,
    listening: Boolean(onTap),
    onPointerUp: onTap
      ? (event: KonvaEventObject<PointerEvent>) => {
          event.cancelBubble = true;
          onTap();
        }
      : undefined,
  };
  if (geometry.head === 'bar') {
    return (
      <Group>
        <Line {...common} points={geometry.points} />
        <Line {...common} points={geometry.bar!} strokeWidth={0.12} />
      </Group>
    );
  }
  return (
    <KonvaArrow
      {...common}
      points={geometry.points}
      dash={geometry.dashed ? [0.3, 0.22] : undefined}
      fill={color}
      pointerLength={0.38}
      pointerWidth={0.38}
    />
  );
}

function Token({
  token,
  colors,
  draggable,
  onMoved,
  onPointerDown,
}: {
  token: PlayerToken;
  colors: CourtColors;
  draggable: boolean;
  onMoved?: (point: PlayPoint) => void;
  onPointerDown?: () => void;
}) {
  const offense = isOffense(token.id);
  const label = tokenLabel(token.id);
  return (
    <Group
      x={token.x}
      y={token.y}
      draggable={draggable}
      onDragEnd={(event) => onMoved?.({ x: event.target.x(), y: event.target.y() })}
      onPointerDown={(event) => {
        if (!onPointerDown) return;
        event.cancelBubble = true;
        onPointerDown();
      }}
    >
      <Circle
        radius={TOKEN_RADIUS}
        fill={offense ? colors.ink : colors.line}
        stroke={offense ? colors.line : colors.missed}
        strokeWidth={offense ? 0.05 : 0.09}
        shadowColor="black"
        shadowOpacity={0.25}
        shadowBlur={0.15}
        shadowOffsetY={0.05}
      />
      <Text
        text={label}
        width={TOKEN_RADIUS * 2}
        height={TOKEN_RADIUS * 2}
        offsetX={TOKEN_RADIUS}
        offsetY={TOKEN_RADIUS - 0.02}
        align="center"
        verticalAlign="middle"
        fontSize={label.length > 1 ? 0.38 : 0.5}
        fontStyle="bold"
        fontFamily="Inter Variable, Inter, system-ui, sans-serif"
        fill={offense ? colors.line : colors.missed}
        listening={false}
      />
    </Group>
  );
}

/** A play on the court: players, defenders, ball and arrows. Read-only unless editing props are given. */
export function PlayCourt({
  width,
  view,
  ariaLabel,
  themeKey,
  players,
  ball,
  arrows,
  arrowFade = 0,
  stageRef,
  draggable = false,
  onTokenMoved,
  onBallMoved,
  onTokenPointerDown,
  onArrowTap,
  onPointerMove,
  onPointerUp,
  drawing,
  cursor,
}: PlayCourtProps) {
  const editing = Boolean(onTokenMoved || onTokenPointerDown || onArrowTap);
  return (
    <Court
      width={width}
      view={view}
      ariaLabel={ariaLabel}
      themeKey={themeKey}
      stageRef={stageRef}
      cursor={cursor}
      touchAction={editing ? 'none' : 'manipulation'}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {(colors) => (
        <>
          {arrows.map((arrow) => {
            const from = players.find((p) => p.id === arrow.from);
            if (!from) return null;
            return (
              <ArrowShape
                key={arrow.id}
                kind={arrow.kind}
                from={from}
                to={arrow.to}
                color={colors.ink}
                opacity={1 - arrowFade * 0.75}
                onTap={onArrowTap ? () => onArrowTap(arrow.id) : undefined}
              />
            );
          })}
          {drawing ? <ArrowShape {...drawing} color={colors.accent} /> : null}
          {players.map((token) => (
            <Token
              key={token.id}
              token={token}
              colors={colors}
              draggable={draggable}
              onMoved={onTokenMoved ? (point) => onTokenMoved(token.id, point) : undefined}
              onPointerDown={onTokenPointerDown ? () => onTokenPointerDown(token.id) : undefined}
            />
          ))}
          {ball ? (
            <Circle
              x={ball.x}
              y={ball.y}
              radius={BALL_RADIUS}
              fill={BALL_COLOR}
              stroke={colors.ink}
              strokeWidth={0.05}
              draggable={draggable && Boolean(onBallMoved)}
              listening={draggable && Boolean(onBallMoved)}
              hitStrokeWidth={0.4}
              onDragEnd={(event) => onBallMoved?.({ x: event.target.x(), y: event.target.y() })}
            />
          ) : null}
        </>
      )}
    </Court>
  );
}
