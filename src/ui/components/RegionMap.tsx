/**
 * 권역 지도 — 순수 SVG 한반도 지도(src/data/regions.json).
 * 윤곽: Natural Earth 1:10m 시·도 경계(퍼블릭 도메인)를 권역별로 합쳐 단순화. 북한은 회색 실루엣.
 * 울릉도·독도(동쪽)와 백령도(서쪽)는 지도 가장자리의 작은 상자 안에 그린다.
 * 권역마다 가장 많은 당의 색으로 칠하고, 이름·의석·정당 막대를 얹는다.
 */
import regionData from '../../data/regions.json';
import type { PartyConfig, PartyRole } from '../../engine';

export type RegionSeats = Partial<Record<PartyRole, number>>;
export const REGIONS = regionData.regions;

/** 아주 작은 섬 — 반지름 r 둘레에 고르지 않은 점 6개를 이어 둥글게 */
function islet(cx: number, cy: number, r: number, k: number[]) {
  const pts = k.map((f, i) => {
    const a = (i / k.length) * Math.PI * 2;
    return [cx + Math.cos(a) * r * f, cy + Math.sin(a) * r * f * 0.85];
  });
  const mid = (i: number) => {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    return [(x0 + x1) / 2, (y0 + y1) / 2];
  };
  const start = mid(pts.length - 1);
  return `M${start[0].toFixed(2)},${start[1].toFixed(2)} ` + pts.map((p, i) => `Q${p[0].toFixed(2)},${p[1].toFixed(2)} ${mid(i)[0].toFixed(2)},${mid(i)[1].toFixed(2)}`).join(' ') + 'Z';
}

export function RegionMap({
  parties, results, selected, onSelect, view = 'full', className = '', label = '권역 지도', notes,
}: {
  parties: PartyConfig[];
  /** 권역 id → 정당별 의석. 없으면 지역구 의석 수만 보인다 */
  results?: Record<string, RegionSeats>;
  selected?: string;
  onSelect?: (id: string) => void;
  /** full: 한반도 전체 / south: 남쪽만 크게 */
  view?: 'full' | 'south';
  className?: string;
  label?: string;
  /** 권역 이름 밑 글을 바꾼다 (예: 재보궐 판세) — 없는 권역은 기본(의석) */
  notes?: Record<string, string>;
}) {
  const vb = view === 'south' ? regionData.viewBoxSouth : regionData.viewBox;
  const color = (role: PartyRole) => parties.find((p) => p.role === role)?.color ?? '#8A8A8A';
  const name = (role: PartyRole) => parties.find((p) => p.role === role)?.name ?? '';
  const order = parties.map((p) => p.role);
  const leadOf = (res?: RegionSeats) => {
    if (!res) return undefined;
    const sorted = order.filter((k) => (res[k] ?? 0) > 0).sort((a, b) => (res[b] ?? 0) - (res[a] ?? 0));
    return sorted[0];
  };
  const summary = REGIONS.map((r) => {
    const lead = leadOf(results?.[r.id]);
    return `${r.name} ${r.districtSeats}석${lead ? ` — ${name(lead)} 우세` : ''}`;
  }).join(', ');

  return (
    <svg viewBox={vb.join(' ')} className={`w-full ${className}`} role="img" aria-label={`${label}: ${summary}`} data-testid="region-map">
      <defs>
        <pattern id="rm-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="5" stroke="rgb(255 255 255 / 0.06)" strokeWidth="1.2" />
        </pattern>
        <filter id="rm-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.5" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>

      {/* 북한 — 플레이 대상이 아닌 회색 실루엣 */}
      {view === 'full' && (
        <g aria-hidden="true">
          <path d={regionData.north.path} fill="rgb(255 255 255 / 0.045)" stroke="rgb(255 255 255 / 0.16)" strokeWidth={0.6} strokeLinejoin="round" />
          <path d={regionData.north.path} fill="url(#rm-hatch)" />
        </g>
      )}

      {/* 권역 면 */}
      {REGIONS.map((r) => {
        const lead = leadOf(results?.[r.id]);
        const on = selected === r.id;
        return (
          <path
            key={r.id}
            d={r.path}
            data-region={r.id}
            fill={lead ? color(lead) : '#232a35'}
            fillOpacity={lead ? (on ? 0.62 : 0.42) : on ? 1 : 0.9}
            stroke={on ? '#f2dfa7' : '#0b0d11'}
            strokeWidth={on ? 1.8 : 0.9}
            strokeLinejoin="round"
            filter={on ? 'url(#rm-glow)' : undefined}
            onClick={onSelect ? () => onSelect(r.id) : undefined}
            className={onSelect ? 'cursor-pointer transition-[fill-opacity] hover:fill-opacity-60' : undefined}
          />
        );
      })}
      {/* 고른 권역 테두리는 맨 위에 다시 */}
      {selected && REGIONS.filter((r) => r.id === selected).map((r) => (
        <path key="sel" d={r.path} fill="none" stroke="#f2dfa7" strokeWidth={1.8} strokeLinejoin="round" pointerEvents="none" />
      ))}

      {/* 먼 섬은 작은 상자 안에 (섬 사이 거리는 실제 비율이 아님) */}
      {regionData.insets.map((ins) => {
        const [bx, by, bw, bh] = ins.box;
        return (
          <g key={ins.id} data-inset={ins.id}>
            <rect x={bx} y={by} width={bw} height={bh} rx={2.5} fill="rgb(11 13 17 / 0.55)" stroke="rgb(255 255 255 / 0.22)" strokeWidth={0.6} />
            {ins.islands.map((isl) => {
              const lead = leadOf(results?.[isl.region]);
              const on = selected === isl.region;
              return (
                <g key={isl.name} onClick={onSelect ? () => onSelect(isl.region) : undefined} className={onSelect ? 'cursor-pointer' : undefined}>
                  <path
                    d={isl.path}
                    fill={lead ? color(lead) : '#3a4352'}
                    fillOpacity={lead ? (on ? 0.8 : 0.6) : 1}
                    stroke={on ? '#f2dfa7' : 'rgb(255 255 255 / 0.25)'}
                    strokeWidth={on ? 1 : 0.4}
                    strokeLinejoin="round"
                  />
                  <text x={isl.label[0]} y={isl.label[1]} textAnchor="middle" fontSize={6} fontWeight={800} fill="rgb(243 239 230 / 0.8)" pointerEvents="none">{isl.name}</text>
                </g>
              );
            })}
            {ins.dots.map((dot) => {
              const lead = leadOf(results?.[dot.region]);
              const fill = lead ? color(lead) : '#c9d1dc';
              return (
                <g key={dot.name} onClick={onSelect ? () => onSelect(dot.region) : undefined} className={onSelect ? 'cursor-pointer' : undefined}>
                  {/* 독도 — 서도(왼쪽, 조금 더 큼)와 동도(오른쪽) */}
                  <path d={islet(dot.at[0] - 1.5, dot.at[1] - 0.2, 1.5, [1, 0.8, 1.05, 0.9, 1, 0.85])} fill={fill} stroke="rgb(255 255 255 / 0.3)" strokeWidth={0.25} />
                  <path d={islet(dot.at[0] + 1.6, dot.at[1] + 0.5, 1.15, [0.9, 1, 0.8, 1, 0.95, 0.85])} fill={fill} stroke="rgb(255 255 255 / 0.3)" strokeWidth={0.25} />
                  {onSelect && <circle cx={dot.at[0]} cy={dot.at[1]} r={6} fill="transparent" />}
                  <text x={dot.label[0]} y={dot.label[1]} textAnchor="middle" fontSize={6} fontWeight={800} fill="rgb(243 239 230 / 0.8)" pointerEvents="none">{dot.name}</text>
                </g>
              );
            })}
          </g>
        );
      })}

      {/* 이름·의석·막대 — 누르기 쉽게 이름 자리에 넉넉한 투명 원 */}
      {REGIONS.map((r) => {
        const res = results?.[r.id];
        const total = res ? order.reduce((n, k) => n + (res[k] ?? 0), 0) : 0;
        const lead = leadOf(res);
        const [lx, ly] = r.label;
        const small = r.districtSeats < 10;
        const fs = small ? 8 : 9.5;
        const bw = small ? 24 : 36;
        let bx = lx - bw / 2;
        return (
          <g
            key={r.id}
            onClick={onSelect ? () => onSelect(r.id) : undefined}
            onKeyDown={onSelect ? (e) => (e.key === 'Enter' || e.key === ' ') && onSelect(r.id) : undefined}
            role={onSelect ? 'button' : undefined}
            tabIndex={onSelect ? 0 : undefined}
            aria-label={onSelect ? `${r.name} (${r.detail}) 지역구 ${r.districtSeats}석${lead ? `, ${name(lead)} ${res?.[lead]}석` : ''}` : undefined}
            className={onSelect ? 'cursor-pointer outline-none' : undefined}
            data-region-label={r.id}
          >
            {onSelect && <circle cx={lx} cy={ly} r={20} fill="transparent" />}
            <text
              x={lx} y={ly} textAnchor="middle" fontSize={fs} fontWeight={900} fill="#f3efe6"
              stroke="#0b0d11" strokeWidth={2.6} paintOrder="stroke" strokeLinejoin="round" pointerEvents="none"
            >
              {r.name}
            </text>
            <text
              x={lx} y={ly + fs + 1} textAnchor="middle" fontSize={fs - 2} fontWeight={700} fill="rgb(243 239 230 / 0.75)"
              stroke="#0b0d11" strokeWidth={2.2} paintOrder="stroke" strokeLinejoin="round" pointerEvents="none"
            >
              {notes?.[r.id] ?? (lead ? `${name(lead)} ${res?.[lead]}/${r.districtSeats}` : `${r.districtSeats}석`)}
            </text>
            {res && total > 0 && (
              <g pointerEvents="none">
                <rect x={lx - bw / 2 - 1} y={ly + fs + 4} width={bw + 2} height={5} rx={2} fill="#0b0d11" />
                {order.filter((k) => res[k]).map((k) => {
                  const w = (bw * (res[k] ?? 0)) / total;
                  const el = <rect key={k} x={bx} y={ly + fs + 5} width={Math.max(w - 0.6, 0.4)} height={3} rx={1} fill={color(k)} />;
                  bx += w;
                  return el;
                })}
              </g>
            )}
          </g>
        );
      })}

      {view === 'full' && (
        <text x={regionData.north.label?.[0] ?? 100} y={regionData.north.label?.[1] ?? 135} textAnchor="middle" fontSize={9} fontWeight={800} fill="rgb(243 239 230 / 0.28)" aria-hidden="true">
          북한
        </text>
      )}
    </svg>
  );
}
