/**
 * 서장 — 첫날 아침 전에 「이번 회기에 꼭 할 것」을 고르고, 상임위원장 배분(원 구성)을 정한다.
 * 시나리오 `prologue`로 켠다. 상대 진영은 우선순위를 가중치 순으로, 원 구성 태도는 시드로 고른다.
 */
import type { GameState, PrologueOutcome, Scenario, Side } from './types';
import type { Rng } from './rng';
import { log } from './actions';
import { applyEffects, otherSide } from './paths';

const SIDES: Side[] = ['ruling', 'opposition'];

export const prologueOn = (sc: Scenario) => !!sc.prologue;

/** 우선순위 후보 — 이 진영에 의미가 있는 법안 */
export const priorityCandidates = (sc: Scenario, side: Side) => sc.bills.filter((b) => b.weight[side] > 0);

/** AI 우선순위: 가중치 큰 순, 같으면 먼저 나온 법안 */
export function aiPriorities(sc: Scenario, side: Side): string[] {
  const n = sc.prologue?.priorities.count ?? 0;
  return [...priorityCandidates(sc, side)]
    .map((b, i) => ({ b, i }))
    .sort((x, y) => y.b.weight[side] - x.b.weight[side] || x.i - y.i)
    .slice(0, n)
    .map((x) => x.b.id);
}

export function validPriorities(sc: Scenario, side: Side, ids: string[]): boolean {
  const p = sc.prologue;
  if (!p) return false;
  const ok = new Set(priorityCandidates(sc, side).map((b) => b.id));
  return ids.length === p.priorities.count && new Set(ids).size === ids.length && ids.every((id) => ok.has(id));
}

export function prologueOutcome(sc: Scenario, picks: Record<Side, string>): PrologueOutcome | undefined {
  return sc.prologue?.chairs.outcomes.find((o) => o.ruling === picks.ruling && o.opposition === picks.opposition);
}

/** 서장을 마친다. 잘못된 입력이면 false (상태 그대로) */
export function choosePrologue(sc: Scenario, s: GameState, priorities: string[], chair: number, rng: Rng): boolean {
  const p = sc.prologue;
  const me = s.playerSide;
  if (!p || s.phase !== 'prologue' || !validPriorities(sc, me, priorities)) return false;
  const mine = p.chairs.choices[me][chair];
  if (!mine) return false;
  const ai = otherSide(me);
  s.priorities = { [me]: [...priorities], [ai]: aiPriorities(sc, ai) };
  const list = p.chairs.choices[ai];
  const theirs = list[Math.floor(rng.next() * list.length)];
  const picks = { [me]: mine.id, [ai]: theirs.id } as Record<Side, string>;
  for (const side of SIDES) {
    const c = side === me ? mine : theirs;
    applyEffects(s, c.effects, side);
    log(s, `[원 구성] ${s.parties[side].name}: ${c.label}`, side);
  }
  const out = prologueOutcome(sc, picks);
  if (out) {
    s.committee = { chairs: { ...(s.committee?.chairs ?? {}), ...out.chairs } };
    for (const side of SIDES) applyEffects(s, out.effects?.[side], side);
    log(s, `[원 구성] ${out.text}`, undefined, 'neutral');
  }
  for (const side of SIDES) {
    const titles = s.priorities[side]!.map((id) => sc.bills.find((b) => b.id === id)!.title).join(' · ');
    log(s, `${s.parties[side].name} 회기 우선 과제 — ${titles}`, side);
  }
  return true;
}

/** 성과 계산에서 이 법안의 배율 */
export function priorityWeight(sc: Scenario, s: GameState, side: Side, billId: string): number {
  return s.priorities?.[side]?.includes(billId) ? sc.prologue?.priorities.weight ?? 1 : 1;
}

/** 우선 과제를 놓쳤는가 — 여당은 통과(헌재에서 살아남음), 야당은 원안 그대로 통과를 막는 것 */
export function priorityMissed(s: GameState, side: Side, billId: string): boolean {
  const st = s.bills[billId];
  const passed = st.status === 'passed' && !st.struck;
  return side === 'ruling' ? !passed : passed && !st.amended && !st.coPassed;
}

/** 회기 끝: 놓친 우선 과제마다 벌점 */
export function finalPriorities(sc: Scenario, s: GameState) {
  const p = sc.prologue;
  if (!p || !s.priorities) return;
  for (const side of SIDES) {
    for (const id of s.priorities[side] ?? []) {
      if (!priorityMissed(s, side, id)) continue;
      applyEffects(s, p.priorities.miss, side);
      log(s, `${s.parties[side].name}, 우선 과제 「${sc.bills.find((b) => b.id === id)!.title}」 놓쳐 — 지지층 실망`, side, 'bad');
    }
  }
}
