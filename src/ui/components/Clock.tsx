/** 시간 모드 화면 조각 — 머리줄 시계, 오늘 일정표, 행동마다 걸리는 시간 */
import { motion } from 'framer-motion';
import {
  canAttend, dayEnd, deadlineOf, duration, hardEnd, hhmm, homePlace, placeOf, slotsFor, travelTime, wouldMiss,
  type ActionKind, type GameState, type Scenario, type TimeCost,
} from '../../engine';
import { useGame } from '../../store/gameStore';
import { ApGem } from './common';

/** 남은 시간 (밤샘 제외) */
export const timeLeft = (sc: Scenario, s: GameState) => (s.clock ? Math.max(0, dayEnd(sc, s) - s.clock.now) : 0);

/** 머리줄: 지금 시각·장소 */
export function ClockChip({ sc, s, color }: { sc: Scenario; s: GameState; color: string }) {
  if (!s.clock) return null;
  // 아침 브리핑 동안은 아직 어젯밤 시계 — 오늘 시작 시각(밤샘만큼 늦게)·집무 장소로 보여 준다
  const morning = s.phase === 'morning' && !!sc.clock;
  const now = morning ? sc.clock!.start + Math.max(0, s.clock.now - dayEnd(sc, s)) : s.clock.now;
  const here = placeOf(sc, s, morning ? homePlace(sc, s) : s.clock.place);
  const late = now > dayEnd(sc, s);
  return (
    <span
      className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-black/40 px-2.5 py-1.5 text-sm font-black sm:px-3"
      aria-label={`지금 ${hhmm(now)}, ${here.name}`}
      data-testid="clock-chip"
    >
      <span className="tabular-nums" style={{ color: late ? '#e0576b' : color }}><span className="hidden min-[400px]:inline">⏱ </span>{hhmm(now)}</span>
      <span className="hidden text-xs text-ink-300 md:inline">{here.glyph} {here.name}</span>
    </span>
  );
}

/** 행동·면담·대응 카드의 비용 — AP 판이면 보석, 시간 판이면 분 */
export function CostTag({ sc, s, apCost, cost, color, size = 10 }: { sc: Scenario; s: GameState; apCost: number; cost?: TimeCost; color: string; size?: number }) {
  if (!sc.clock || !cost) return <span className="flex gap-1">{Array.from({ length: apCost }).map((_, i) => <ApGem key={i} filled color={color} size={size} />)}</span>;
  return (
    <span className="whitespace-nowrap text-[12px] font-black leading-none text-paper" title={cost.travel ? `일 ${duration(cost.work)} + 이동 ${duration(cost.travel)}` : undefined}>
      ⏱ {duration(cost.work)}
      {cost.travel > 0 && <span className="font-bold text-ink-300"> +🚗{cost.travel}분</span>}
    </span>
  );
}

/** 이 일을 하면 생기는 일 — 빠지는 일정, 마감 */
export function TimeWarnings({ sc, s, cost, kind }: { sc: Scenario; s: GameState; cost?: TimeCost; kind?: ActionKind }) {
  if (!sc.clock || !s.clock || !cost || s.phase !== 'strategy') return null;
  const miss = wouldMiss(sc, s, cost);
  const dl = kind ? deadlineOf(sc, kind) : undefined;
  const endAt = s.clock.now + cost.total;
  const over = endAt > dayEnd(sc, s);
  if (!miss.length && dl === undefined && !over) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1 text-[12px] font-bold leading-tight">
      {miss.map((f) => <span key={f.id} className="rounded bg-bad/20 px-1.5 py-0.5 text-bad">⚠ {hhmm(f.at)} {f.label} 불참</span>)}
      {dl !== undefined && <span className={`rounded px-1.5 py-0.5 ${endAt > dl ? 'bg-bad/20 text-bad' : 'bg-white/5 text-ink-300'}`}>마감 {hhmm(dl)}</span>}
      {over && endAt <= hardEnd(sc, s) && <span className="rounded bg-bad/15 px-1.5 py-0.5 text-[#f2a7b2]">🌙 밤샘 — 내일 늦게 시작</span>}
    </span>
  );
}

/** 오늘 하루 — 시간 막대와 고정 일정(참석 버튼) */
export function DayPlan({ sc, s, color }: { sc: Scenario; s: GameState; color: string }) {
  const dispatch = useGame((x) => x.dispatch);
  if (!sc.clock || !s.clock || s.phase !== 'strategy') return null;
  const c = sc.clock;
  const from = c.start;
  const to = hardEnd(sc, s);
  const pct = (m: number) => `${((Math.min(Math.max(m, from), to) - from) / (to - from)) * 100}%`;
  const slots = slotsFor(sc, s).sort((a, b) => a.at - b.at);
  const ticks = [];
  for (let h = Math.ceil(from / 180) * 180; h <= to; h += 180) ticks.push(h);
  const left = timeLeft(sc, s);
  return (
    <section className="panel p-3" data-testid="day-plan" aria-label="오늘 일정">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="text-[12px] font-black tracking-[0.14em] text-lamp-dim">⏱ 오늘 하루</h3>
        <span className="text-xs font-bold text-ink-300">
          {left > 0 ? <>남은 시간 <b className="text-paper">{duration(left)}</b></> : <span className="text-bad">밤샘 중 — {hhmm(to)}까지</span>}
          {s.clock.late > 0 && <span className="ml-1 text-ink-400">(어젯밤 밤샘으로 {duration(s.clock.late)} 늦게 시작)</span>}
        </span>
      </div>
      {/* 시간 막대 */}
      <div className="relative h-7 overflow-hidden rounded-md bg-black/40" role="img" aria-label={`${hhmm(from)}부터 ${hhmm(to)}까지, 지금 ${hhmm(s.clock.now)}`}>
        <div className="absolute inset-y-0 left-0" style={{ width: pct(s.clock.now), background: `color-mix(in srgb, ${color} 22%, transparent)` }} />
        <div className="absolute inset-y-0 right-0 bg-[repeating-linear-gradient(135deg,rgba(224,87,107,0.18)_0_4px,transparent_4px_8px)]" style={{ left: pct(dayEnd(sc, s)) }} />
        {slots.map((f) => {
          const st = s.clock!.attended.includes(f.id) ? 'done' : s.clock!.missed.includes(f.id) ? 'miss' : 'open';
          return (
            <div
              key={f.id}
              className="absolute inset-y-1 rounded-sm border text-[10px] font-black leading-5 text-center overflow-hidden"
              style={{
                left: pct(f.at),
                width: `calc(${pct(f.at + f.minutes)} - ${pct(f.at)})`,
                borderColor: st === 'miss' ? '#e0576b' : '#f2dfa7',
                background: st === 'done' ? 'rgba(79,191,143,0.35)' : st === 'miss' ? 'rgba(224,87,107,0.25)' : 'rgba(242,223,167,0.18)',
                color: '#f2dfa7',
              }}
              title={`${hhmm(f.at)} ${f.label}`}
            >
              {f.label.slice(0, 2)}
            </div>
          );
        })}
        <motion.div className="absolute inset-y-0 w-0.5 bg-lamp" animate={{ left: pct(s.clock.now) }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} />
      </div>
      <div className="relative mt-0.5 h-4 text-[12px] text-ink-400">
        {ticks.map((h) => <span key={h} className="absolute -translate-x-1/2 tabular-nums" style={{ left: pct(h) }}>{hhmm(h).slice(0, 2)}시</span>)}
      </div>
      {/* 고정 일정 */}
      <ul className="mt-2 space-y-1.5">
        {slots.map((f) => {
          // 「가기」는 바로 다음 일정에만 — 먼 일정에 미리 가서 몇 시간 기다리는 실수를 막는다
          const next = slots.find((x) => canAttend(sc, s, x))?.id === f.id;
          const done = s.clock!.attended.includes(f.id);
          const miss = s.clock!.missed.includes(f.id);
          const can = canAttend(sc, s, f);
          const place = placeOf(sc, s, f.place);
          const go = travelTime(c, s.clock!.place, f.place);
          const wait = f.at - s.clock!.now - go;
          return (
            <li key={f.id} className="flex items-center gap-2 rounded-lg bg-black/25 px-2.5 py-1.5 text-sm" data-testid={`dayslot-${f.id}`}>
              <span className="w-11 shrink-0 font-black tabular-nums text-lamp">{hhmm(f.at)}</span>
              <span className="min-w-0 flex-1">
                <span className={`block font-bold ${miss ? 'text-ink-400 line-through' : 'text-paper'}`}>{f.label}</span>
                <span className="block text-[12px] text-ink-400">{place.glyph} {place.name} · {duration(f.minutes)}</span>
              </span>
              {done ? <span className="text-xs font-black text-good">✔ 참석</span>
                : miss ? <span className="text-xs font-black text-bad">✖ 불참</span>
                : can && !next ? <span className="text-xs text-ink-400">예정</span>
                : can ? (
                  <button
                    className="btn-ghost min-h-11 shrink-0 px-3 text-xs"
                    data-testid={`attend-${f.id}`}
                    onClick={() => dispatch({ type: 'attend', slotId: f.id })}
                    title={wait > 0 ? `도착 후 ${duration(wait)} 기다림` : undefined}
                  >
                    {go ? `🚗 ${go}분 · ` : ''}가기{wait > 0 ? <span className="ml-1 text-ink-400">(대기 {duration(wait)})</span> : null}
                  </button>
                ) : <span className="text-xs text-ink-400">못 감</span>}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[12px] leading-snug text-ink-400">
        「가기」를 누르면 그 시각까지 기다렸다 참석합니다. 제시각에 그 자리에 없으면 불참입니다. 하루를 마치면 남은 일정은 갈 수 있는 것만 자동으로 참석합니다.
      </p>
    </section>
  );
}
