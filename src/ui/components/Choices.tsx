/**
 * 나의 선택 → 결과 — 하루 결산·결말에서 「내가 고른 것이 무엇을 가져왔나」를 한눈에.
 * 기록(state.journal)은 store가 결정마다 채운다. 법안에 대한 선택은 그 법안이 지금(또는 끝내) 어떻게 됐는지 잇는다.
 */
import type { ChoiceNote, GameState, Scenario } from '../../engine';
import { CHOICE_KIND } from '../feedback';
import { EffectChips } from './Guide';
import { STATUS_LABEL } from './common';

const GOOD = '#4fbf8f';
const BAD = '#e0576b';

/**
 * 법안의 지금 상태 — 끝났으면 「처리 못 함」처럼 결말 말투로.
 * 색은 나에게 좋은 결과인가로 — 여당은 가결이 좋고, 야당은 가결이 나쁘다(성과 계산과 같은 기준).
 */
export function billFate(sc: Scenario, s: GameState, billId: string, final: boolean): { text: string; color: string } | undefined {
  const st = s.bills[billId];
  if (!st || !sc.bills.some((b) => b.id === billId)) return undefined;
  const passGood = s.playerSide === 'ruling';
  if (st.status === 'passed' && st.struck) return { text: '가결 → 헌재 무효', color: passGood ? BAD : GOOD };
  if (st.status === 'passed') return { text: STATUS_LABEL.passed.text, color: passGood ? GOOD : BAD };
  if (final) return { text: st.status === 'withheld' ? STATUS_LABEL.withheld.text : '처리 못 함', color: passGood ? BAD : GOOD };
  return STATUS_LABEL[st.status];
}

function ChoiceRow({ sc, s, n, final, showDay, compact }: { sc: Scenario; s: GameState; n: ChoiceNote; final: boolean; showDay?: boolean; compact?: boolean }) {
  const fate = n.billId ? billFate(sc, s, n.billId, final) : undefined;
  const color = s.parties[s.playerSide].color;
  const fateTag = fate && (
    <span className="ml-auto shrink-0 text-xs font-black" style={{ color: fate.color }}>
      ⟶ {final ? '결국' : '지금'} {fate.text}
    </span>
  );
  return (
    <li className={`rounded-xl border border-white/10 bg-black/25 px-3 ${compact ? 'py-1.5' : 'py-2'}`}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="shrink-0 rounded px-1.5 text-[12px] font-black text-white" style={{ background: color }}>
          {showDay ? `D${n.day} · ` : ''}{CHOICE_KIND[n.kind]}
        </span>
        {n.about && <span className="text-xs text-ink-400">{n.about} —</span>}
        <b className="text-sm text-paper">{n.title}</b>
        {/* 법안 목록은 한 줄로 — 판단과 그 끝만 */}
        {compact && fateTag}
      </div>
      {!compact && (n.chips.length > 0 || fate) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {n.chips.length > 0 ? <EffectChips chips={n.chips} always /> : <span className="text-[12px] text-ink-400">당장 바뀐 수치 없음</span>}
          {fateTag}
        </div>
      )}
    </li>
  );
}

/** 오늘 나의 선택 — 하루 결산 맨 위 */
export function TodayChoices({ sc, s }: { sc: Scenario; s: GameState }) {
  const today = (s.journal ?? []).filter((n) => n.day === s.day);
  if (today.length === 0) return null;
  return (
    <section className="mt-4" data-testid="today-choices">
      <h3 className="mb-2 text-[12px] font-black tracking-[0.14em] text-lamp-dim">🧭 오늘 나의 선택과 그 결과</h3>
      <ul className="space-y-1.5">
        {today.map((n, i) => <ChoiceRow key={i} sc={sc} s={s} n={n} final={false} />)}
      </ul>
    </section>
  );
}

/**
 * 결말 — 크게 움직인 선택(좋은 쪽·나쁜 쪽)과 법안마다 내 판단이 어떻게 끝났는지.
 * 기록이 없으면(예전 저장) 아무것도 그리지 않는다.
 */
/** 같은 결정(같은 이름)은 한 번만 — 되풀이한 행동이 목록을 채우지 않게 */
const noteKey = (n: ChoiceNote) => `${n.kind}:${n.about ?? ''}:${n.title}`;
function pickDistinct(list: ChoiceNote[], n: number, skip = new Set<string>()) {
  const out: ChoiceNote[] = [];
  for (const x of list) {
    if (out.length >= n) break;
    if (skip.has(noteKey(x))) continue;
    skip.add(noteKey(x));
    out.push(x);
  }
  return out;
}

export function JourneyChoices({ sc, s }: { sc: Scenario; s: GameState }) {
  const all = s.journal ?? [];
  if (all.length === 0) return null;
  // 법안마다 마지막으로 내린 판단 하나
  const byBill = new Map<string, ChoiceNote>();
  for (const n of all) if (n.billId && (n.kind === 'brief' || n.kind === 'act')) byBill.set(n.billId, n);
  // 법안 목록에 이미 나온 판단은 「도움/대가」에서 되풀이하지 않는다
  const rest = all.filter((n) => !(n.billId && byBill.get(n.billId) === n));
  const seen = new Set<string>();
  const best = pickDistinct(rest.filter((n) => n.score > 0).sort((a, b) => b.score - a.score), 3, seen);
  const worst = pickDistinct(rest.filter((n) => n.score < 0).sort((a, b) => a.score - b.score), 2, seen);
  return (
    <div className="mt-3 space-y-5" data-testid="journey-choices">
      {byBill.size > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-black text-ink-300">📜 법안마다 — 내 판단과 그 끝</h3>
          <ul className="space-y-1.5">
            {[...byBill.values()].map((n) => <ChoiceRow key={n.billId} sc={sc} s={s} n={n} final showDay compact />)}
          </ul>
        </div>
      )}
      {best.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-black text-good">👍 나에게 가장 도움이 된 선택</h3>
          <ul className="space-y-1.5">{best.map((n, i) => <ChoiceRow key={i} sc={sc} s={s} n={n} final showDay />)}</ul>
        </div>
      )}
      {worst.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-black text-bad">👎 대가가 컸던 선택</h3>
          <ul className="space-y-1.5">{worst.map((n, i) => <ChoiceRow key={i} sc={sc} s={s} n={n} final showDay />)}</ul>
        </div>
      )}
    </div>
  );
}

/** 장 결산 — 이 장에서 나에게 가장 크게 움직인 선택 셋(좋든 나쁘든) */
export function ChapterChoices({ sc, s, fromDay }: { sc: Scenario; s: GameState; fromDay: number }) {
  const top = pickDistinct(
    (s.journal ?? []).filter((n) => n.day >= fromDay && n.score !== 0).sort((a, b) => Math.abs(b.score) - Math.abs(a.score)),
    3,
  );
  if (top.length === 0) return null;
  return (
    <section className="mt-5" data-testid="chapter-choices">
      <h3 className="mb-2 text-[12px] font-black tracking-[0.14em] text-lamp-dim">🧭 이 장에서 크게 움직인 나의 선택</h3>
      <ul className="space-y-1.5">{top.map((n, i) => <ChoiceRow key={i} sc={sc} s={s} n={n} final={false} showDay />)}</ul>
    </section>
  );
}
