/**
 * 권역 지도 — 순수 SVG. 실제 경계가 아니라 권역을 칸으로 단순화한 지도(src/data/regions.json).
 * 권역마다 의석을 정당 색 막대로 보여 주고, 가장 많은 당의 색으로 칸 테두리를 칠한다.
 */
import regionData from '../../data/regions.json';
import type { PartyConfig, PartyRole } from '../../engine';

export type RegionSeats = Partial<Record<PartyRole, number>>;
export const REGIONS = regionData.regions;

/** 모서리를 깎은 칸 */
function tile(x: number, y: number, w: number, h: number, c = 10) {
  return `M${x + c},${y} H${x + w - c} L${x + w},${y + c} V${y + h - c} L${x + w - c},${y + h} H${x + c} L${x},${y + h - c} V${y + c} Z`;
}

export function RegionMap({
  parties, results, selected, onSelect, className = '', label = '권역 지도',
}: {
  parties: PartyConfig[];
  /** 권역 id → 정당별 의석. 없으면 지역구 의석 수만 보인다 */
  results?: Record<string, RegionSeats>;
  selected?: string;
  onSelect?: (id: string) => void;
  className?: string;
  label?: string;
}) {
  const [, , vw, vh] = regionData.viewBox;
  const color = (role: PartyRole) => parties.find((p) => p.role === role)?.color ?? '#8A8A8A';
  const order = parties.map((p) => p.role);
  const summary = REGIONS.map((r) => {
    const res = results?.[r.id];
    const lead = res && order.slice().sort((a, b) => (res[b] ?? 0) - (res[a] ?? 0))[0];
    return `${r.name} ${r.districtSeats}석${lead ? ` — ${parties.find((p) => p.role === lead)?.name} 우세` : ''}`;
  }).join(', ');

  return (
    <svg viewBox={`0 0 ${vw} ${vh}`} className={`w-full ${className}`} role="img" aria-label={`${label}: ${summary}`} data-testid="region-map">
      <defs>
        <pattern id="rm-grid" width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M8 0H0V8" fill="none" stroke="rgb(255 255 255 / 0.035)" strokeWidth="1" />
        </pattern>
      </defs>
      {REGIONS.map((r) => {
        const res = results?.[r.id];
        const total = res ? order.reduce((n, k) => n + (res[k] ?? 0), 0) : 0;
        const lead = res && total ? order.slice().sort((a, b) => (res[b] ?? 0) - (res[a] ?? 0))[0] : undefined;
        const edge = lead ? color(lead) : 'rgb(255 255 255 / 0.18)';
        const on = selected === r.id;
        const small = r.h < 60;
        // 정당 막대
        let bx = r.x + 10;
        const bw = r.w - 20;
        const by = r.y + r.h - (small ? 9 : 14);
        const bars = res && total
          ? order.filter((k) => res[k]).map((k) => {
              const w = (bw * (res[k] ?? 0)) / total;
              const el = <rect key={k} x={bx} y={by} width={Math.max(w - 1, 0.5)} height={small ? 4 : 6} rx={1.5} fill={color(k)} />;
              bx += w;
              return el;
            })
          : null;
        return (
          <g
            key={r.id}
            data-region={r.id}
            onClick={onSelect ? () => onSelect(r.id) : undefined}
            onKeyDown={onSelect ? (e) => (e.key === 'Enter' || e.key === ' ') && onSelect(r.id) : undefined}
            role={onSelect ? 'button' : undefined}
            tabIndex={onSelect ? 0 : undefined}
            aria-label={onSelect ? `${r.name} (${r.detail}) 지역구 ${r.districtSeats}석` : undefined}
            className={onSelect ? 'cursor-pointer outline-none' : undefined}
          >
            <path d={tile(r.x, r.y, r.w, r.h)} fill={lead ? `${color(lead)}26` : 'rgb(20 24 31 / 0.9)'} />
            <path d={tile(r.x, r.y, r.w, r.h)} fill="url(#rm-grid)" />
            <path
              d={tile(r.x, r.y, r.w, r.h)}
              fill="none"
              stroke={on ? '#f2dfa7' : edge}
              strokeWidth={on ? 2.5 : lead ? 1.6 : 1}
              style={on ? { filter: 'drop-shadow(0 0 6px rgb(242 223 167 / 0.6))' } : undefined}
            />
            <text x={r.x + 10} y={r.y + (small ? 18 : 20)} fill="#f3efe6" fontSize={small ? 10 : 12} fontWeight={900}>{r.name}</text>
            <text x={r.x + 10} y={r.y + (small ? 30 : 36)} fill="rgb(243 239 230 / 0.6)" fontSize={small ? 8 : 9.5} fontWeight={700}>
              {r.districtSeats}석{res && total ? ` · ${lead ? parties.find((p) => p.role === lead)?.name : ''} ${lead ? res[lead] : ''}` : ''}
            </text>
            {bars}
          </g>
        );
      })}
    </svg>
  );
}
