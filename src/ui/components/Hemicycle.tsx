import { useMemo } from 'react';

export interface SeatGroup {
  key: string;
  color: string;
  seats: number;
  label?: string;
}

interface Props {
  groups: SeatGroup[];
  /** 기준선: 왼쪽부터 센 의석 수 위치에 표시 */
  thresholds?: { at: number; label: string }[];
  /** 찬성 하이라이트: 왼쪽부터 n석을 진하게, 나머지는 흐리게 */
  highlightYes?: number;
  /** 가운데 숫자·설명을 바꿔 쓸 때 */
  center?: { value: number; caption: string; color?: string };
  className?: string;
}

const ROWS = 9;
const R_INNER = 0.42;
const R_OUTER = 1;

/** 반원형 의석 좌표 — 왼쪽(180°)에서 오른쪽(0°)으로 정렬 */
function layout(total: number) {
  const radii = Array.from({ length: ROWS }, (_, i) => R_INNER + ((R_OUTER - R_INNER) * i) / (ROWS - 1));
  const sumR = radii.reduce((a, b) => a + b, 0);
  const counts = radii.map((r) => Math.round((total * r) / sumR));
  let diff = total - counts.reduce((a, b) => a + b, 0);
  for (let i = ROWS - 1; diff !== 0; i = (i - 1 + ROWS) % ROWS) {
    counts[i] += Math.sign(diff);
    diff -= Math.sign(diff);
  }
  const seats: { x: number; y: number; angle: number }[] = [];
  radii.forEach((r, row) => {
    const n = counts[row];
    for (let k = 0; k < n; k++) {
      const angle = Math.PI - (Math.PI * (k + 0.5)) / n;
      seats.push({ x: r * Math.cos(angle), y: r * Math.sin(angle), angle });
    }
  });
  // 각도 순(왼→오) 정렬, 같은 각도대면 안쪽 줄 먼저
  return seats.sort((a, b) => b.angle - a.angle);
}

export function Hemicycle({ groups, thresholds = [], highlightYes, center, className }: Props) {
  const total = groups.reduce((s, g) => s + g.seats, 0);
  const seats = useMemo(() => layout(total), [total]);
  const colors = useMemo(() => groups.flatMap((g) => Array(g.seats).fill(g.color) as string[]), [groups]);
  const seatR = 0.026;

  return (
    <svg viewBox="-1.1 -1.2 2.2 1.28" className={className} role="img" aria-label={`의석 ${total}석`}>
      <defs>
        <radialGradient id="hemi-glow" cx="0.5" cy="1" r="0.75">
          <stop offset="0%" stopColor="#f2dfa7" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#f2dfa7" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx={0} cy={0} rx={1.08} ry={1.08} fill="url(#hemi-glow)" />
      {seats.map((s, i) => (
        <circle
          key={i}
          cx={s.x}
          cy={-s.y}
          r={seatR}
          fill={colors[i]}
          opacity={highlightYes === undefined ? 1 : i < highlightYes ? 1 : 0.16}
          stroke="rgb(0 0 0 / 0.35)"
          strokeWidth={0.004}
          style={{ transition: `opacity 300ms ${Math.min(i, 220) * 3}ms` }}
        />
      ))}
      {thresholds.map((t) => {
        const angle = Math.PI - (Math.PI * t.at) / total;
        const x1 = (R_INNER - 0.06) * Math.cos(angle);
        const y1 = -(R_INNER - 0.06) * Math.sin(angle);
        const x2 = (R_OUTER + 0.05) * Math.cos(angle);
        const y2 = -(R_OUTER + 0.05) * Math.sin(angle);
        const lx = (R_OUTER + 0.1) * Math.cos(angle);
        const ly = -(R_OUTER + 0.1) * Math.sin(angle);
        return (
          <g key={t.label}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#f2dfa7" strokeOpacity={0.8} strokeWidth={0.008} strokeDasharray="0.02 0.015" />
            <text x={lx} y={ly} fontSize={0.055} textAnchor="middle" fill="#f2dfa7" fontWeight={800}>
              {t.label}
            </text>
          </g>
        );
      })}
      <text x={0} y={-0.08} fontSize={0.16} textAnchor="middle" fill={center?.color ?? '#ece6d8'} fontWeight={900}>
        {center ? center.value : highlightYes ?? total}
      </text>
      <text x={0} y={-0.0} fontSize={0.055} textAnchor="middle" fill="#a3aab7">
        {center ? center.caption : highlightYes === undefined ? `재적 의원` : `찬성 / 재적 ${total}`}
      </text>
    </svg>
  );
}
