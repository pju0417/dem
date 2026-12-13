/** 상임위 단계·원 구성·서장 화면 */
import { useState } from 'react';
import {
  aiPriorities, chairName, committeeOn, floorReady, otherSide, priorityCandidates, priorityMissed, prologueOn,
  type BillState, type GameState, type Scenario, type Side,
} from '../../engine';
import { useGame } from '../../store/gameStore';
import { Button, Modal } from './common';
import { CATEGORY } from './BillList';

/** 법안 카드 한 줄 — 상임위 어디쯤인지 */
export function stageLine(sc: Scenario, s: GameState, st: BillState): string | undefined {
  if (!committeeOn(sc) || st.status !== 'pending' || floorReady(sc, st)) return undefined;
  const stage = sc.committee!.stages[st.stage ?? 0];
  const extra = st.fastTrackDay !== undefined
    ? ` · 신속처리 — ${st.fastTrackDay}일째 아침 자동 부의`
    : st.hold ? ` · 묶임 ${st.hold}일` : '';
  return `${stage.label}${extra}`;
}

/** 소위 → 전체회의 → 법사위 → 본회의 막대 */
export function StageTrack({ sc, s, st }: { sc: Scenario; s: GameState; st: BillState }) {
  if (!committeeOn(sc)) return null;
  const stages = sc.committee!.stages;
  const at = st.stage ?? stages.length;
  const cells = [...stages.map((x) => ({ label: x.label.split(' ')[0], chair: s.committee?.chairs[x.chair] })), { label: '본회의', chair: undefined as Side | undefined }];
  return (
    <div data-testid="stage-track">
      <ol className="grid grid-cols-4 gap-1 text-center text-[11px] font-black">
        {cells.map((c, i) => (
          <li
            key={c.label}
            className={`rounded py-1 ${i === at ? 'text-white' : i < at ? 'text-ink-300' : 'text-ink-400'}`}
            style={i === at ? { background: c.chair ? s.parties[c.chair].color : '#4fbf8f' } : { background: 'rgb(255 255 255 / 0.05)' }}
            title={c.chair ? `위원장: ${s.parties[c.chair].name}` : undefined}
          >
            {i < at ? '✓ ' : ''}{c.label}
          </li>
        ))}
      </ol>
      {at < stages.length && (
        <p className="mt-1 text-[11px] text-ink-400">
          지금 단계 위원장: <b style={{ color: s.parties[cells[at].chair!].color }}>{s.parties[cells[at].chair!].name}</b>
          {cells[at].chair === sc.committee!.autoFor || (sc.committee!.slowNights ?? 1) <= 1 ? ' — 묶이지 않으면 밤사이 한 단계 나아간다' : ` — 묶이지 않아도 밤 ${sc.committee!.slowNights}번이 지나야 나아간다`}
          {st.hold ? <b className="ml-1 text-bad">· 묶임 {st.hold}일</b> : null}
          {st.fastTrackDay !== undefined && <b className="ml-1 text-lamp">· 신속처리 {st.fastTrackDay}일째 자동 부의</b>}
        </p>
      )}
    </div>
  );
}

/** 상황 칸: 위원장 배분과 우선 과제 */
export function CommitteePanel({ sc, s }: { sc: Scenario; s: GameState }) {
  if (!committeeOn(sc) && !s.priorities) return null;
  const me = s.playerSide;
  const mine = s.priorities?.[me] ?? [];
  return (
    <section className="panel p-3" data-testid="committee-panel">
      <h3 className="mb-2 text-[12px] font-black tracking-[0.14em] text-lamp-dim">🏛 원 구성 · 우선 과제</h3>
      {s.committee && (
        <ul className="flex flex-wrap gap-1.5 text-[11px] font-bold">
          {Object.entries(s.committee.chairs).map(([k, side]) => (
            <li key={k} className="rounded-full px-2 py-1 text-white" style={{ background: s.parties[side].color }}>
              {chairName(sc, k)} · {s.parties[side].name}
            </li>
          ))}
        </ul>
      )}
      {mine.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs">
          {mine.map((id) => {
            const b = sc.bills.find((x) => x.id === id)!;
            const st = s.bills[id];
            const lost = st.status === 'passed' && priorityMissed(s, me, id);
            const where = st.known === false ? `${b.arrives}일째 보고 예정` : st.status === 'passed' ? '가결' : stageLine(sc, s, st) ?? (st.status === 'pending' ? '본회의 대기' : '본회의');
            return (
              <li key={id} className="flex items-baseline gap-2">
                <span className="text-lamp">★</span>
                <span className="min-w-0 flex-1 font-bold text-paper">{b.title}</span>
                <span className={`shrink-0 text-[11px] ${lost ? 'text-bad' : st.status === 'passed' ? 'text-good' : 'text-ink-400'}`}>{where}</span>
              </li>
            );
          })}
        </ul>
      )}
      {mine.length > 0 && <p className="mt-1.5 text-[11px] text-ink-400">★ 우선 과제는 성과에 두 배. {me === 'ruling' ? '회기 끝까지 통과 못 하면' : '원안대로 통과되면'} 하나마다 지지층 −{-(sc.prologue?.priorities.miss[0]?.delta ?? 0)}.</p>}
    </section>
  );
}

/** 서장 — 첫날 아침 전 */
export function PrologueModal({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const me = s.playerSide;
  const p = sc.prologue;
  const [picks, setPicks] = useState<string[]>(() => (p ? aiPriorities(sc, me) : []));
  const [chair, setChair] = useState<number>();
  if (!prologueOn(sc) || !p) return null;
  const open = s.phase === 'prologue';
  const color = s.parties[me].color;
  const n = p.priorities.count;
  const toggle = (id: string) =>
    setPicks((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length >= n ? x : [...x, id]));
  const ready = picks.length === n && chair !== undefined;
  return (
    <Modal open={open} wide>
      {open && (
        <div className="p-5 sm:p-7" data-testid="prologue">
          <span className="text-xs font-black tracking-[0.2em] text-lamp-dim">🌙 {p.title}</span>
          <h2 className="mt-1 text-2xl font-black text-paper">회기 전날 밤</h2>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-200">{p.intro[me]}</p>

          <section className="mt-5">
            <h3 className="text-[12px] font-black tracking-[0.14em] text-lamp-dim">★ 우선 과제 {picks.length}/{n}</h3>
            <p className="mt-1 text-sm text-ink-300">{p.priorities.text[me]}</p>
            <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {priorityCandidates(sc, me).map((b) => {
                const on = picks.includes(b.id);
                const cat = CATEGORY[b.category] ?? CATEGORY.procedural;
                const stage = sc.committee?.start?.[b.id] ?? 0;
                const stages = sc.committee?.stages.length ?? 0;
                return (
                  <li key={b.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      data-testid={`priority-${b.id}`}
                      onClick={() => toggle(b.id)}
                      disabled={!on && picks.length >= n}
                      className="flex min-h-11 w-full items-center gap-2 rounded-xl border p-2.5 text-left transition disabled:opacity-40"
                      style={on ? { borderColor: color, background: `color-mix(in srgb, ${color} 18%, transparent)` } : { borderColor: 'rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.25)' }}
                    >
                      <span className="w-5 text-center" aria-hidden>{on ? '★' : cat.glyph}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-black text-paper">{b.title}</span>
                        <span className="block text-[11px] text-ink-400">
                          {'★'.repeat(b.weight[me])} · {(b.arrives ?? 1) > 1 ? `${b.arrives}일째 보고` : '첫날부터'}
                          {sc.committee && ` · ${stage >= stages ? '상임위 통과' : sc.committee.stages[stage].label}에서 시작`}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="mt-6">
            <h3 className="text-[12px] font-black tracking-[0.14em] text-lamp-dim">🏛 원 구성 — 상임위원장 배분</h3>
            <p className="mt-1 text-sm text-ink-300">{p.chairs.text[me]}</p>
            {sc.committee && (
              <p className="mt-1 text-[11px] text-ink-400">
                {Object.values(sc.committee.chairs).join('·')} — 우리 쪽이 맡은 단계에서는 {sc.committee.autoFor === me ? '법안이 밤사이 저절로 나아가고 위원장 직권 상정을 쓸 수 있다' : '위원장 권한으로 안건을 묶을 수 있다'}.
              </p>
            )}
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {p.chairs.choices[me].map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={chair === i}
                  data-testid={`chair-${i}`}
                  onClick={() => setChair(i)}
                  className="min-h-[44px] rounded-xl border p-3 text-left transition-colors"
                  style={chair === i ? { borderColor: color, background: `color-mix(in srgb, ${color} 18%, transparent)` } : { borderColor: 'rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.25)' }}
                >
                  <div className="font-black text-paper">{c.label}</div>
                  <div className="mt-1 text-xs leading-relaxed text-ink-300">{c.desc}</div>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-ink-400">{s.parties[otherSide(me)].name}도 태도를 정합니다 — 둘이 맞물린 결과로 위원장 자리가 정해집니다.</p>
          </section>

          <Button
            className="mt-6 w-full text-base"
            shine
            color={color}
            disabled={!ready}
            data-testid="prologue-go"
            onClick={() => { if (ready) dispatch({ type: 'prologue', priorities: picks, chair: chair! }); }}
          >
            {picks.length < n ? `우선 과제를 ${n - picks.length}개 더 고르세요` : chair === undefined ? '원 구성 태도를 고르세요' : '임시회 첫날 아침으로 ▶'}
          </Button>
        </div>
      )}
    </Modal>
  );
}

