import type { Ending, EndingResult, GameState, Quadrant, Scenario, Side } from './types';
import { Rng } from './rng';
import { checkAll } from './paths';
import { log } from './actions';
import { rollExposure } from './media';

/** 회기 종료 후 헌법재판소 판단 */
export function resolveChallenges(sc: Scenario, s: GameState, rng: Rng) {
  for (const bill of sc.bills) {
    const st = s.bills[bill.id];
    // 절차 하자로 가결 선포된 법안은 청구 여부와 무관하게 권한쟁의 대상
    if (!(st.challenged || st.forced) || st.status !== 'passed') continue;
    const p = st.forced ? 1 : Math.min(0.9, bill.constitutionalRisk * 2.5);
    if (rng.chance(p)) {
      st.struck = true;
      log(s, `헌법재판소, 「${bill.title}」 ${st.forced ? '권한침해 인정 — 가결 무효' : '일부 위헌 결정'}`, 'opposition', 'good');
    } else {
      log(s, `헌법재판소, 「${bill.title}」 청구 기각`, 'ruling', 'good');
    }
  }
}

export function performanceOf(sc: Scenario, s: GameState, side: Side): number {
  let got = 0;
  let total = 0;
  for (const bill of sc.bills) {
    const st = s.bills[bill.id];
    const w = bill.weight[side];
    total += w;
    const passed = st.status === 'passed' && !st.struck;
    if (side === 'ruling') {
      if (passed) got += st.amended ? w * 0.6 : w;
    } else {
      if (!passed) got += w;
      else if (st.amended) got += w * 0.6;
    }
  }
  // 야당은 의석 열세를 감안해 만점 기준을 60%로 둔다
  const denom = side === 'ruling' ? total : total * 0.6;
  return Math.round(Math.min(100, (got / Math.max(1, denom)) * 100));
}

export function legitimacyOf(s: GameState, side: Side): number {
  return Math.round((s.world.legitimacy[side] + s.parties[side].gauges.centrist) / 2);
}

export function quadrantOf(perf: number, legit: number): Quadrant {
  return `${perf >= 50 ? 'H' : 'L'}${legit >= 50 ? 'H' : 'L'}` as Quadrant;
}

export function projectSeats(s: GameState): Record<Side | 'others', number> {
  const r = s.parties.ruling.gauges.approval;
  const o = s.parties.opposition.gauges.approval;
  const others = 30;
  const ruling = Math.round(((300 - others) * r) / Math.max(1, r + o));
  return { ruling, opposition: 300 - others - ruling, others };
}

export function selectEnding(sc: Scenario, s: GameState, side: Side, quadrant: Quadrant): Ending {
  const mine = sc.endings.filter((e) => e.side === side || e.side === 'both').sort((a, b) => b.priority - a.priority);
  const special = mine.find((e) => e.when && checkAll(s, e.when, side));
  if (special) return special;
  const q = mine.find((e) => !e.when && e.quadrant === quadrant);
  if (!q) throw new Error(`no ending for ${side} ${quadrant}`);
  return q;
}

export function finalize(sc: Scenario, s: GameState, rng: Rng): EndingResult {
  resolveChallenges(sc, s, rng);
  rollExposure(sc, s, rng, true);
  const side = s.playerSide;
  const performance = performanceOf(sc, s, side);
  const legitimacy = legitimacyOf(s, side);
  const quadrant = quadrantOf(performance, legitimacy);
  const ending = selectEnding(sc, s, side, quadrant);
  return { endingId: ending.id, performance, legitimacy, quadrant, projectedSeats: projectSeats(s) };
}

/** UI용: 지금 회기가 끝난다면 — 헌재 판정·회기 후 수사는 반영하지 않은 현재 추정치 */
export function previewEnding(sc: Scenario, s: GameState, side: Side = s.playerSide) {
  const performance = performanceOf(sc, s, side);
  const legitimacy = legitimacyOf(s, side);
  const quadrant = quadrantOf(performance, legitimacy);
  const ending = selectEnding(sc, s, side, quadrant);
  return { performance, legitimacy, quadrant, ending };
}
