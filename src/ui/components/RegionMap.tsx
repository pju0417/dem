/**
 * 권역 지도 — 순수 SVG 한반도 지도(src/data/regions.json).
 * 윤곽: Natural Earth 1:10m 시·도 경계(퍼블릭 도메인)를 권역별로 합쳐 단순화. 북한은 회색 실루엣, 독도는 점.
 * 권역마다 가장 많은 당의 색으로 칠하고, 이름·의석·정당 막대를 얹는다.
 */
import regionData from '../../data/regions.json';
import type { PartyConfig, PartyRole } from '../../engine';

export type RegionSeats = Partial<Record<PartyRole, number>>;
export const REGIONS = regionData.regions;

export function RegionMap({
  parties, results, selected, onSelect, view = 'full', className = '', label = '권역 지도',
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
  const [nx, ny] = [regionData.dokdo[0], regionData.dokdo[1]];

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

      {/* 독도 */}
      <g aria-hidden="true">
        <circle cx={nx} cy={ny} r={1.6} fill="#c9d1dc" />
        <circle cx={nx + 2.4} cy={ny + 0.6} r={1.1} fill="#c9d1dc" />
        <text x={nx} y={ny - 4} textAnchor="middle" fontSize={6.5} fontWeight={800} fill="rgb(243 239 230 / 0.7)">독도</text>
      </g>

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
              {lead ? `${name(lead)} ${res?.[lead]}/${r.districtSeats}` : `${r.districtSeats}석`}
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
