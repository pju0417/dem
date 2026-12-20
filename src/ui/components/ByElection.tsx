/** 재보궐선거 — 권역 지도 위의 빈자리 다섯, 판세, 유세 */
import { useState } from 'react';
import { byElectionOn, campaignCost, campaignOpen, canCampaign, roleCanCampaign, seatOutlook, type GameState, type Scenario } from '../../engine';
import { useGame } from '../../store/gameStore';
import { RegionMap, REGIONS, type RegionSeats } from './RegionMap';
import { CostTag, TimeWarnings } from './Clock';

export function ByElectionPanel({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const [pick, setPick] = useState<string>();
  const [open, setOpen] = useState<boolean>();
  if (!byElectionOn(sc, s)) return null;
  const cfg = sc.byElection!;
  const b = s.byElection!;
  const results = b.results;
  if (!results && !campaignOpen(sc, s)) return null;
  const me = s.playerSide;
  const name = (id: string) => REGIONS.find((r) => r.id === id)?.name ?? id;
  const party = (role: keyof GameState['parties']) => s.parties[role];
  // 지도: 개표 뒤엔 당선 진영, 그전엔 앞선 진영(초접전은 회색)
  const map: Record<string, RegionSeats> = {};
  const notes: Record<string, string> = {};
  for (const seat of cfg.seats) {
    const won = results?.find((r) => r.seat === seat.id)?.winner;
    const lead = won ?? seatOutlook(sc, s, seat).lead;
    const n = cfg.seats.filter((x) => x.region === seat.region).length;
    notes[seat.region] = `보궐 ${n}석`;
    if (!lead) continue;
    const m = (map[seat.region] ??= {});
    m[lead] = (m[lead] ?? 0) + 1;
  }
  const left = cfg.day - s.day;
  // 유세할 수 없는 역할(선거 중립)이거나 개표가 끝났으면 한 줄로 접어 둔다
  const hands = !results && roleCanCampaign(sc, s);
  const unfolded = hands || (open ?? false);
  const tally = (Object.keys(s.parties) as (keyof GameState['parties'])[])
    .map((r) => ({ p: party(r), n: cfg.seats.filter((seat) => (results?.find((x) => x.seat === seat.id)?.winner ?? seatOutlook(sc, s, seat).lead) === r).length }))
    .filter((x) => x.n > 0);
  const tight = results ? 0 : cfg.seats.length - tally.reduce((a, x) => a + x.n, 0);
  if (!unfolded) {
    return (
      <section className="panel p-3" data-testid="byelection" aria-label="재보궐선거">
        <button onClick={() => setOpen(true)} aria-expanded={false} data-testid="byelection-fold" className="flex min-h-11 w-full items-center justify-between gap-2 text-left">
          <span>
            <span className="block text-[12px] font-black tracking-[0.14em] text-lamp-dim">🗳 재보궐선거 {cfg.seats.length}석 — {results ? '개표 결과' : left === 0 ? '오늘 밤 개표' : `개표까지 ${left}일`}</span>
            <span className="block text-xs text-ink-300">
              {tally.map((x, i) => <span key={i}>{i > 0 && ' · '}<b style={{ color: x.p.color }}>{x.p.name}</b> {results ? '당선' : '우세'} {x.n}</span>)}
              {tight > 0 && `${tally.length ? ' · ' : ''}초접전 ${tight}`}
              {!results && ' — 유세는 당 지도부가 합니다'} · 펼쳐 보기
            </span>
          </span>
          <span className="text-ink-300">▾</span>
        </button>
      </section>
    );
  }
  const shown = pick ? cfg.seats.filter((x) => x.region === pick) : cfg.seats;
  return (
    <section className="panel p-3" data-testid="byelection" aria-label="재보궐선거">
      <h3 className="mb-1 flex items-center justify-between gap-2 text-[12px] font-black tracking-[0.14em] text-lamp-dim">
        <span>🗳 재보궐선거 {cfg.seats.length}석 — {results ? '개표 결과' : left === 0 ? '오늘 밤 개표' : `개표까지 ${left}일`}</span>
        {!hands && <button onClick={() => setOpen(false)} className="flex min-h-11 min-w-11 items-center justify-center text-ink-300" aria-label="접기">▴</button>}
      </h3>
      {!results && (
        <p className="mb-2 text-xs leading-relaxed text-ink-300">
          판세는 중도 신뢰·지지층 차이와 의혹 열기, 그리고 유세로 움직입니다. 권역 사무실까지 가야 해서 이동 시간이 큽니다. 당 조직은 양쪽 다 하루 {cfg.machinePerDay}번씩 저절로 뜁니다.
          {!roleCanCampaign(sc, s) && <span className="font-bold text-lamp"> 대통령은 선거 중립 의무가 있어 직접 유세할 수 없습니다 — 당 지도부가 대신 뜁니다.</span>}
        </p>
      )}
      <div className="mx-auto max-w-[220px]">
        <RegionMap parties={Object.values(s.parties)} results={map} selected={pick} onSelect={(id) => setPick(pick === id ? undefined : id)} view="south" label="재보궐 판세" notes={notes} />
      </div>
      <ul className="mt-2 space-y-2">
        {shown.map((seat) => {
          const out = seatOutlook(sc, s, seat);
          const res = results?.find((r) => r.seat === seat.id);
          const holder = party(seat.holder);
          const cost = campaignCost(sc, s, seat.region);
          const ok = canCampaign(sc, s, seat.region);
          const went = b.today[me].includes(seat.region);
          const lead = res ? party(res.winner) : out.lead ? party(out.lead) : undefined;
          return (
            <li key={seat.id} className="rounded-xl border border-white/10 bg-black/40 p-2.5" data-seat={seat.id}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-black text-paper">{name(seat.region)}</div>
                  <div className="text-[12px] text-ink-400">
                    직전 <span style={{ color: holder.color }}>{holder.name}</span> · {seat.why}
                  </div>
                </div>
                <span className="shrink-0 rounded px-2 py-1 text-xs font-black text-white" style={{ background: lead?.color ?? '#555' }}>
                  {res ? `${lead!.name} 당선` : lead ? `${lead.name} ${out.label}` : out.label}
                </span>
              </div>
              {!results && roleCanCampaign(sc, s) && (
                <button
                  disabled={!ok}
                  onClick={() => dispatch({ type: 'campaign', region: seat.region })}
                  data-testid={`campaign-${seat.id}`}
                  className="btn-game mt-2 flex min-h-11 w-full flex-col items-start gap-0.5 px-3 py-2 text-left disabled:opacity-40"
                >
                  <span className="flex w-full items-center justify-between gap-2 text-sm font-black">
                    {went ? '오늘 이 권역은 다녀왔습니다' : `${name(seat.region)} 보궐 유세`}
                    <CostTag sc={sc} s={s} apCost={1} cost={cost} color={party(me).color} />
                  </span>
                  {ok && <TimeWarnings sc={sc} s={s} cost={cost} />}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
