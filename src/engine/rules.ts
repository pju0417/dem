import type { Bill, GameState, Scenario } from './types';
import { Rng } from './rng';

/** 재적 의원 기준 정족수 */
export const quorum = {
  majority: (total: number) => Math.floor(total / 2) + 1, // 재적 과반 (300 → 151)
  threeFifths: (total: number) => Math.ceil((total * 3) / 5), // 재적 3/5 (300 → 180)
  twoThirds: (total: number) => Math.ceil((total * 2) / 3), // 재적 2/3 (300 → 200)
  constitutionalCourt: 6, // 재판관 9인 중 6인
};

/** 지금 재적 — 총선으로 바뀌었으면 그 값 */
export const seatTotal = (sc: { totalSeats: number }, s?: { totalSeats?: number }) => s?.totalSeats ?? sc.totalSeats;

export const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

/** 쟁점 법안 여부: 사법·절차 법안이거나 중도 반응이 음수 */
export const isControversial = (bill: Bill) =>
  bill.category === 'judicial' || bill.category === 'procedural' || bill.centristStance < 0;

/** 헌법재판소에서 뒤집힐 확률(청구 시). 수정 합의안은 위헌 소지를 덜어낸 안이라 절반 */
export function strikeChance(bill: Bill, amended: boolean): number {
  return Math.min(0.9, bill.constitutionalRisk * 2.5) * (amended ? 0.5 : 1);
}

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
  /** 재석 (퇴장이 있으면 재적보다 적다) */
  present?: number;
  /** 퇴장한 야당 의원 수 */
  walkedOut?: number;
  breakdown: { ruling: number; ally: number; independent: number; opposition: number; defectors: number; swing: number };
}

/** 무소속 찬성표 — rng가 있으면 한 명씩 굴리고, 없으면 기댓값(예상 표 계산용) */
function countIndependents(state: GameState, p: number, rng?: Rng): number {
  const n = state.parties.independent.seats;
  if (!rng) return Math.round(n * p);
  let yes = 0;
  for (let i = 0; i < n; i++) if (rng.chance(p)) yes++;
  return yes;
}

/** 의원 명부에서 움직인 표 — 야당·무소속 의원의 찬성 +1, 여당·협력정당 의원의 반대 −1 */
export function memberSwing(state: GameState, billId: string): number {
  let n = 0;
  for (const ms of Object.values(state.members ?? {})) {
    const st = ms.stance[billId];
    const bloc = ms.party === 'ruling' || ms.party === 'ally';
    if (st === 'yes' && !bloc) n += 1;
    else if (st === 'no' && bloc) n -= 1;
  }
  return n;
}

/** 면담·의원 설득 등으로 움직인 법안별 표 (+찬성 / −이탈) */
export const swingOf = (state: GameState, billId?: string): number =>
  billId ? (state.bills[billId]?.support ?? 0) + memberSwing(state, billId) : 0;

/** 필리버스터 종결 표결 (재적 3/5). billId를 주면 그 법안에 대한 표 이동을 반영. rng가 없으면 예상치 */
export function clotureVote(state: GameState, totalSeats: number, rng?: Rng, billId?: string): VoteResult {
  const r = state.parties.ruling;
  const defectors = Math.floor(rulingDefectors(r.gauges.unity) / 2);
  const rulingYes = r.seats - defectors;
  const ally = allyYesVotes(state.world.allyRelation, state.parties.ally.seats);
  const indep = countIndependents(state, clamp(r.gauges.centrist, 10, 90) / 100, rng);
  const swing = swingOf(state, billId);
  const yes = Math.max(0, Math.min(totalSeats, rulingYes + ally + indep + swing));
  const needed = quorum.threeFifths(totalSeats);
  return {
    yes,
    no: totalSeats - yes,
    passed: yes >= needed,
    needed,
    breakdown: { ruling: rulingYes, ally, independent: indep, opposition: 0, defectors, swing },
  };
}

/** 법안 표결 (재적 과반 출석, 출석 과반 찬성 — 전원 출석 가정). rng가 없으면 예상치 */
/**
 * 야당의 이 법안 방침 — 플레이어가 야당이면 보고 때 정한 방침, 상대 AI면 무게로 정한다
 * (야당에게 중요한 법안은 저지, 아니면 지켜보기).
 */
export function oppositionLine(state: GameState, bill: Bill): 'block' | 'amend' | 'watch' | 'support' {
  const st = state.bills[bill.id];
  if (state.playerSide === 'opposition' && st?.stance && st.stance !== 'push' && st.stance !== 'hold') return st.stance as 'block' | 'amend' | 'watch' | 'support';
  if (bill.weight.opposition >= 2) return 'block';
  // 중도가 반기는 민생 법안은 상대 AI도 당론으로 함께 처리한다 — 공은 나눠 갖는다
  return bill.centristStance > 0 ? 'support' : 'watch';
}

/** 이 법안 표결에서 야당이 퇴장할 수 있나 — 「저지」 방침, 수정안이 아닌 원안 */
export function walkoutOpen(state: GameState, bill: Bill): boolean {
  return !state.bills[bill.id]?.amended && oppositionLine(state, bill) === 'block';
}

/** 야당 의석 중 찬성 비율 */
export function oppositionYesShare(state: GameState, bill: Bill, amended: boolean): number {
  const base = bill.crossVote ?? 0;
  if (amended) return Math.max(0.6, base);
  const line = oppositionLine(state, bill);
  if (line === 'block') return base * 0.25;
  if (line === 'watch') return Math.min(0.9, base + 0.15);
  if (line === 'support') return Math.max(0.85, Math.min(0.95, base + 0.4));
  return base;
}

export function billVote(
  state: GameState,
  bill: Bill,
  totalSeats: number,
  amended: boolean,
  rng?: Rng,
  /** 야당 퇴장 — 반대할 야당 의원 중 이 비율이 나간다 */
  walkLeave = 0,
): VoteResult {
  const r = state.parties.ruling;
  const defectors = isControversial(bill) && !amended ? rulingDefectors(r.gauges.unity) : 0;
  const rulingYes = r.seats - defectors;
  const ally = amended ? state.parties.ally.seats : allyYesVotes(state.world.allyRelation, state.parties.ally.seats);
  const p = clamp(0.5 + bill.centristStance * 0.15 + (amended ? 0.2 : 0), 0.05, 0.95);
  const indep = countIndependents(state, p, rng);
  // 야당도 법안마다 갈린다: 법안의 이탈 찬성률 × 야당 방침(저지면 당론 반대, 지켜보기면 자유투표)
  const oppYes = Math.floor(state.parties.opposition.seats * oppositionYesShare(state, bill, amended));
  const swing = swingOf(state, bill.id);
  const yes = Math.max(0, Math.min(totalSeats, rulingYes + ally + indep + oppYes + swing));
  // 퇴장: 반대할 야당 의원 일부가 나간다 — 재적 과반 출석이면 출석 과반으로 의결
  const walkedOut = walkLeave > 0 ? Math.round((state.parties.opposition.seats - oppYes) * walkLeave) : 0;
  const present = totalSeats - walkedOut;
  const quorum = Math.floor(totalSeats / 2) + 1;
  const needed = Math.floor(present / 2) + 1;
  return {
    yes,
    no: Math.max(0, present - yes),
    passed: present >= quorum && yes >= needed,
    needed,
    ...(walkedOut ? { present, walkedOut } : {}),
    breakdown: { ruling: rulingYes, ally, independent: indep, opposition: oppYes, defectors, swing },
  };
}

/** UI용 예상 표 계산 — 지금 표결하면 (무소속은 기댓값) */
/** walkLeave: 야당 플레이어가 퇴장을 정했을 때 나가는 비율(시나리오 walkout.leave) */
export function forecastBill(state: GameState, bill: Bill, totalSeats: number, walkLeave = 0) {
  const st = state.bills[bill.id];
  return {
    vote: billVote(state, bill, totalSeats, st.amended, undefined, st.walkout && walkoutOpen(state, bill) ? walkLeave : 0),
    cloture: clotureVote(state, totalSeats, undefined, bill.id),
  };
}

/** 그날의 실제 시기 표시 (시나리오 dayLabels, 없으면 undefined) */
export const dayLabel = (sc: Scenario, day: number): string | undefined => sc.dayLabels?.[day - 1];
