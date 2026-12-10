import type { Bill, GameState } from './types';
import { Rng } from './rng';

/** 재적 의원 기준 정족수 */
export const quorum = {
  majority: (total: number) => Math.floor(total / 2) + 1, // 재적 과반 (300 → 151)
  threeFifths: (total: number) => Math.ceil((total * 3) / 5), // 재적 3/5 (300 → 180)
  twoThirds: (total: number) => Math.ceil((total * 2) / 3), // 재적 2/3 (300 → 200)
  constitutionalCourt: 6, // 재판관 9인 중 6인
};

export const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

/** 쟁점 법안 여부: 사법·절차 법안이거나 중도 반응이 음수 */
export const isControversial = (bill: Bill) =>
  bill.category === 'judicial' || bill.category === 'procedural' || bill.centristStance < 0;

/** 여당 이탈표: 결속 60 미만이면 5포인트당 1명 (쟁점 법안만) */
export function rulingDefectors(unity: number): number {
  return Math.max(0, Math.floor((60 - unity) / 5));
}

/** 협력정당 찬성표: 관계 50 이상 전원, 30–49 절반, 30 미만 0 */
export function allyYesVotes(allyRelation: number, allySeats: number): number {
  if (allyRelation >= 50) return allySeats;
  if (allyRelation >= 30) return Math.floor(allySeats / 2);
  return 0;
}

export interface VoteResult {
  yes: number;
  no: number;
  passed: boolean;
  needed: number;
  breakdown: { ruling: number; ally: number; independent: number; opposition: number; defectors: number };
}

function countIndependents(state: GameState, p: number, rng: Rng): number {
  let yes = 0;
  for (let i = 0; i < state.parties.independent.seats; i++) if (rng.chance(p)) yes++;
  return yes;
}

/** 필리버스터 종결 표결 (재적 3/5) */
export function clotureVote(state: GameState, totalSeats: number, rng: Rng): VoteResult {
  const r = state.parties.ruling;
  const defectors = Math.floor(rulingDefectors(r.gauges.unity) / 2);
  const rulingYes = r.seats - defectors;
  const ally = allyYesVotes(state.world.allyRelation, state.parties.ally.seats);
  const indep = countIndependents(state, clamp(r.gauges.centrist, 10, 90) / 100, rng);
  const yes = rulingYes + ally + indep;
  const needed = quorum.threeFifths(totalSeats);
  return {
    yes,
    no: totalSeats - yes,
    passed: yes >= needed,
    needed,
    breakdown: { ruling: rulingYes, ally, independent: indep, opposition: 0, defectors },
  };
}

/** 법안 표결 (재적 과반 출석, 출석 과반 찬성 — 전원 출석 가정) */
export function billVote(
  state: GameState,
  bill: Bill,
  totalSeats: number,
  amended: boolean,
  rng: Rng,
): VoteResult {
  const r = state.parties.ruling;
  const defectors = isControversial(bill) && !amended ? rulingDefectors(r.gauges.unity) : 0;
  const rulingYes = r.seats - defectors;
  const ally = amended ? state.parties.ally.seats : allyYesVotes(state.world.allyRelation, state.parties.ally.seats);
  const p = clamp(0.5 + bill.centristStance * 0.15 + (amended ? 0.2 : 0), 0.05, 0.95);
  const indep = countIndependents(state, p, rng);
  // 수정안이거나 중도 반응이 좋은 법안은 야당 일부도 찬성
  const oppYes = amended ? Math.floor(state.parties.opposition.seats * 0.6) : bill.centristStance >= 2 ? Math.floor(state.parties.opposition.seats * 0.3) : 0;
  const yes = rulingYes + ally + indep + oppYes;
  const needed = Math.floor(totalSeats / 2) + 1;
  return {
    yes,
    no: totalSeats - yes,
    passed: yes >= needed,
    needed,
    breakdown: { ruling: rulingYes, ally, independent: indep, opposition: oppYes, defectors },
  };
}
