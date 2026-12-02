import { arrowGeometry, ballPosition, isOffense, tokenLabel, type Play } from '@/core/playbook';
import { COURT, CORNER_THREE_MAX_Y } from '@/core/court/geometry';

/**
 * Light SVG preview of a play's first step, for lists (dozens of canvases would be heavy).
 * Same metre coordinates as the court; colors from the design tokens.
 */
export function PlayThumbnail({ play, className }: { play: Play; className?: string }) {
  const step = play.steps[0]!;
  const length = play.court === 'full' ? 28 : 14;
  const r3 = COURT.threePointRadius;
  const arcX = COURT.threePointCornerX;
  const end = (flip: boolean) => {
    const y = (v: number) => (flip ? 28 - v : v);
    const sweep = flip ? 1 : 0;
    return (
      <g>
        <rect
          x={-2.45}
          y={flip ? 28 - 5.8 : 0}
          width={4.9}
          height={5.8}
          fill="var(--cb-accent)"
          opacity={0.85}
        />
        <path
          d={`M ${-arcX} ${y(0)} L ${-arcX} ${y(CORNER_THREE_MAX_Y)} A ${r3} ${r3} 0 0 ${sweep} ${arcX} ${y(CORNER_THREE_MAX_Y)} L ${arcX} ${y(0)}`}
          fill="none"
        />
        <circle cx={0} cy={y(COURT.basketY)} r={0.25} />
      </g>
    );
  };
  const ball = step.ball ? ballPosition(step.ball, step.players) : null;
  return (
    <svg
      viewBox={`-7.9 -0.4 15.8 ${length + 0.8}`}
      className={className}
      role="img"
      aria-label={play.name}
    >
      <rect x={-7.9} y={-0.4} width={15.8} height={length + 0.8} rx={0.4} fill="var(--cb-court)" />
      <g stroke="var(--cb-court-line)" strokeWidth={0.08} fill="none">
        <rect x={-7.5} y={0} width={15} height={length} />
        {end(false)}
        {play.court === 'full' ? end(true) : null}
      </g>
      <g stroke="var(--cb-bg)" strokeWidth={0.12} fill="none" strokeLinecap="round">
        {step.arrows.map((arrow) => {
          const from = step.players.find((p) => p.id === arrow.from);
          if (!from) return null;
          const g = arrowGeometry(arrow.kind, from, arrow.to);
          const points = [];
          for (let i = 0; i < g.points.length; i += 2)
            points.push(`${g.points[i]},${g.points[i + 1]}`);
          return (
            <polyline
              key={arrow.id}
              points={points.join(' ')}
              strokeDasharray={g.dashed ? '0.35 0.25' : undefined}
            />
          );
        })}
      </g>
      {step.players.map((p) => (
        <g key={p.id}>
          <circle
            cx={p.x}
            cy={p.y}
            r={0.5}
            fill={isOffense(p.id) ? 'var(--cb-bg)' : 'var(--cb-court-line)'}
            stroke={isOffense(p.id) ? 'var(--cb-court-line)' : 'var(--cb-missed)'}
            strokeWidth={0.08}
          />
          <text
            x={p.x}
            y={p.y + 0.2}
            fontSize={isOffense(p.id) ? 0.6 : 0.45}
            fontWeight={700}
            textAnchor="middle"
            fill={isOffense(p.id) ? 'var(--cb-court-line)' : 'var(--cb-missed)'}
          >
            {tokenLabel(p.id)}
          </text>
        </g>
      ))}
      {ball ? (
        <circle
          cx={ball.x}
          cy={ball.y}
          r={0.24}
          fill="#f59e0b"
          stroke="var(--cb-bg)"
          strokeWidth={0.06}
        />
      ) : null}
    </svg>
  );
}
