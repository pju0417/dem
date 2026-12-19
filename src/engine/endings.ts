import type { Ending, EndingResult, EpilogueOutcome, EpilogueWhen, GameState, PartyRole, Quadrant, Scenario, SeatTier, SeatTrend, Side } from './types';
import { Rng } from './rng';
import { checkAll } from './paths';
import { log } from './actions';
import { rollExposure } from './media';
import { strikeChance } from './rules';
import { finalPriorities, priorityWeight } from './prologue';
import { resolveImpeachCourt } from './hearing';
import { casePerformance, finalCase } from './impeachCase';
import { seatTotal } from './rules';

/** 회기 종료 후 헌법재판소 판단 */
export function resolveChallenges(sc: Scenario, s: GameState, rng: Rng) {
  for (const bill of sc.bills) {
    const st = s.bills[bill.id];
    // 절차 하자로 가결 선포된 법안은 청구 여부와 무관하게 권한쟁의 대상
    if (!(st.challenged || st.forced) || st.status !== 'passed') continue;
    const p = st.forced ? 1 : strikeChance(bill, st.amended);
    if (rng.chance(p)) {
      st.struck = true;
      log(s, `헌법재판소, 「${bill.title}」 ${st.forced ? '권한침해 인정 — 가결 무효' : '일부 위헌 결정'}`, 'opposition', 'good');
    } else {
      log(s, `헌법재판소, 「${bill.title}」 청구 기각`, 'ruling', 'good');
    }
  }
}

export function performanceOf(sc: Scenario, s: GameState, side: Side, party: PartyRole = side): number {
  if (sc.impeachCase && s.impeachCase) return casePerformance(sc, s, side, party);
  let got = 0;
  let total = 0;
  for (const bill of sc.bills) {
    const st = s.bills[bill.id];
    const w = bill.weight[side] * priorityWeight(sc, s, side, bill.id);
    total += w;
    const passed = st.status === 'passed' && !st.struck;
    if (side === 'ruling') {
      if (passed) got += st.amended ? w * 0.6 : w;
    } else {
      if (st.struck && !st.coPassed) got += w * (sc.struckCredit ?? 1); // 헌재에서 뒤집힌 법안
      else if (!passed || st.coPassed) got += w; // 함께 처리한 민생 법안은 야당 성과로도 친다
      else if (st.amended) got += w * 0.6;
    }
  }
  // 야당은 의석 열세를 감안해 만점 기준을 낮춰 둔다(기본 60%, 시나리오가 정함)
  const denom = side === 'ruling' ? total * (sc.rulingPar ?? 1) : total * (sc.oppositionPar ?? 0.6);
  return Math.round(Math.min(100, (got / Math.max(1, denom)) * 100));
}

/** 정당성 축 — 진영의 정당성 점수와 그 정당의 중도 신뢰 평균. party는 협력정당을 이끄는 역할일 때 */
export function legitimacyOf(s: GameState, side: Side, party: PartyRole = side): number {
  return Math.round((s.world.legitimacy[side] + s.parties[party].gauges.centrist) / 2);
}

/** 플레이어(또는 지정 진영)의 두 축 — 협력정당을 이끄는 역할이면 그 정당 기준 */
function axes(sc: Scenario, s: GameState, side: Side) {
  const party: PartyRole = side === s.playerSide ? sc.roles?.find((r) => r.id === s.playerRole)?.party ?? side : side;
  return { performance: performanceOf(sc, s, side, party), legitimacy: legitimacyOf(s, side, party) };
}

export function quadrantOf(perf: number, legit: number): Quadrant {
  return `${perf >= 50 ? 'H' : 'L'}${legit >= 50 ? 'H' : 'L'}` as Quadrant;
}

/** 지금 의석 (시나리오 시작 의석) */
export function startSeats(sc: Scenario): Record<Side, number> {
  const seat = (role: string) => sc.parties.find((p) => p.role === role)?.seats ?? 0;
  return { ruling: seat('ruling'), opposition: seat('opposition') };
}

/** 지금 의석 — 재보궐 등으로 바뀐 뒤의 의석 */
export const currentSeats = (s: GameState): Record<Side, number> => ({ ruling: s.parties.ruling.seats, opposition: s.parties.opposition.seats });

/**
 * 다음 총선 의석 예측 — 당마다 따로 계산한다(제로섬 아님, 남는 의석은 군소정당·무소속 몫).
 * 방향은 그 당의 정당성 축(엔딩의 정당성 = 정당성 점수·중도 신뢰 평균)이 50을 넘었는지로 정하고,
 * 지지율이 회기 동안 오르내린 만큼 폭을 더한다. 지지율 때문에 방향이 뒤집히면 현상 유지 —
 * 「중도층이 돌아섰다」는 엔딩과 「의석이 늘었다」는 에필로그가 함께 나오지 않게.
 */
export function projectSeats(sc: Scenario, s: GameState): Record<Side | 'others', number> {
  const start = currentSeats(s);
  const K = 1.5;
  const change = (side: Side) => {
    const startApproval = sc.parties.find((p) => p.role === side)?.gauges?.approval ?? s.parties[side].gauges.approval;
    const dir = legitimacyOf(s, side) - 50;
    const d = K * dir + K * 0.3 * (s.parties[side].gauges.approval - startApproval);
    if (dir >= 0 ? d < 0 : d > 0) return 0;
    return d;
  };
  let r = Math.max(20, start.ruling + change('ruling'));
  let o = Math.max(20, start.opposition + change('opposition'));
  // 군소정당·무소속 몫은 최소 5석 — 두 당이 함께 늘면 늘어난 만큼 비율로 줄인다
  const total = seatTotal(sc, s);
  const cap = total - 5;
  if (r + o > cap) {
    const over = r + o - cap;
    const gr = Math.max(0, r - start.ruling);
    const go = Math.max(0, o - start.opposition);
    r -= (over * gr) / (gr + go || 1);
    o -= (over * go) / (gr + go || 1);
  }
  const ruling = Math.round(r);
  const opposition = Math.round(o);
  return { ruling, opposition, others: total - ruling - opposition };
}

/**
 * 다음 총선 권역별 판세 — 전국 의석 예측을 지역구 몫(지역구/재적)만큼 권역에 나눈다.
 * 권역마다 여당 몫 = 전국 여야 비율을 권역 판세(regionLean: 예산·쪽지·재보궐)로 기울인 것. 무소속·기타는 권역마다 같은 비율(지역구에선 전국 몫보다 약하게).
 * 권역 성향은 시나리오가 정하고(기본 0) 판이 진행되며 움직인다 — 실제 정당 지형을 옮기지 않는다.
 */
export function projectRegions(
  s: GameState,
  seats: Record<Side | 'others', number>,
  regions: { id: string; districtSeats: number }[],
  totalSeats = 300,
): Record<string, Record<Side | 'independent', number>> {
  const district = regions.reduce((n, r) => n + r.districtSeats, 0);
  const scale = district / totalSeats;
  // 군소정당·무소속은 지역구에서 약하다 — 전국 몫의 40%만 지역구로, 나머지는 비례에서 얻는다고 본다
  const others = Math.round(seats.others * scale * 0.4);
  const fx = others / district;
  const base = seats.ruling / Math.max(1, seats.ruling + seats.opposition);
  const D = { ruling: Math.round((district - others) * base) };
  const logit = (p: number) => Math.log(Math.max(1e-3, p) / Math.max(1e-3, 1 - p));
  const out: Record<string, Record<Side | 'independent', number>> = {};
  const rem: { id: string; r: number }[] = [];
  for (const r of regions) {
    const lean = s.regionLean?.[r.id] ?? 0;
    const fr = 1 / (1 + Math.exp(-(logit(base) + 0.15 * lean)));
    const two = r.districtSeats * (1 - fx);
    const exact = two * fr;
    const ru = Math.floor(exact);
    rem.push({ id: r.id, r: exact - ru });
    const ind = Math.round(r.districtSeats * fx);
    out[r.id] = { ruling: ru, opposition: 0, independent: ind };
  }
  // 전국 지역구 여당 몫에 맞춰 나머지 큰 권역부터 한 석씩
  let need = D.ruling - Object.values(out).reduce((n, x) => n + x.ruling, 0);
  for (const x of rem.sort((a, b) => b.r - a.r)) {
    if (need <= 0) break;
    out[x.id].ruling += 1;
    need -= 1;
  }
  for (const r of regions) {
    const o = out[r.id];
    o.ruling = Math.min(o.ruling, r.districtSeats - o.independent);
    o.opposition = r.districtSeats - o.ruling - o.independent;
  }
  return out;
}

export function selectEnding(sc: Scenario, s: GameState, side: Side, quadrant: Quadrant): Ending {
  const mine = sc.endings.filter((e) => e.side === side || e.side === 'both').sort((a, b) => b.priority - a.priority);
  // 조건 엔딩: 사분면을 적었으면 그 사분면에서만 (예: 역할별 4분면 엔딩)
  const special = mine.find((e) => e.when && (!e.quadrant || e.quadrant === quadrant) && checkAll(s, e.when, side));
  if (special) return special;
  const q = mine.find((e) => !e.when && e.quadrant === quadrant);
  if (!q) throw new Error(`no ending for ${side} ${quadrant}`);
  return q;
}

export function finalize(sc: Scenario, s: GameState, rng: Rng): EndingResult {
  if (!s.flags.courtDone) resolveChallenges(sc, s, rng);
  resolveImpeachCourt(sc, s, rng);
  finalCase(sc, s, rng);
  rollExposure(sc, s, rng, true);
  finalPriorities(sc, s);
  const side = s.playerSide;
  const { performance, legitimacy } = axes(sc, s, side);
  const quadrant = quadrantOf(performance, legitimacy);
  const ending = selectEnding(sc, s, side, quadrant);
  return { endingId: ending.id, performance, legitimacy, quadrant, projectedSeats: projectSeats(sc, s) };
}

/** UI용: 지금 회기가 끝난다면 — 헌재 판정·회기 후 수사는 반영하지 않은 현재 추정치 */
export function previewEnding(sc: Scenario, s: GameState, side: Side = s.playerSide) {
  const { performance, legitimacy } = axes(sc, s, side);
  const quadrant = quadrantOf(performance, legitimacy);
  const ending = selectEnding(sc, s, side, quadrant);
  return { performance, legitimacy, quadrant, ending };
}

/** 다음 총선 결과 해석 — 1당, 등급(과반·3/5·2/3), 접전 여부 */
export function epilogueOutcome(seats: Record<Side | 'others', number>, total = 300): EpilogueOutcome {
  const winner: Side = seats.ruling >= seats.opposition ? 'ruling' : 'opposition';
  const loser: Side = winner === 'ruling' ? 'opposition' : 'ruling';
  const w = seats[winner];
  const tier: SeatTier =
    w >= Math.ceil((total * 2) / 3) ? 'twoThirds'
    : w >= Math.ceil((total * 3) / 5) ? 'threeFifths'
    : w > total / 2 ? 'majority'
    : 'plurality';
  const margin = w - seats[loser];
  return { winner, loser, tier, close: margin < 20, margin };
}

/** 의석 변화의 방향 — 2석 이하는 그대로로 본다 */
export const seatTrend = (delta: number): SeatTrend => (delta > 2 ? 'up' : delta < -2 ? 'down' : 'same');

/** 받침에 따라 조사 고르기 — `은`→은/는, `이`→이/가, `을`→을/를, `과`→과/와, `으로`→으로/로 */
const JOSA: Record<string, [string, string]> = { 은: ['은', '는'], 이: ['이', '가'], 을: ['을', '를'], 과: ['과', '와'], 으로: ['으로', '로'], 이다: ['이다', '다'] };
function withJosa(word: string, j?: string) {
  if (!j) return word;
  const pair = JOSA[j];
  if (!pair) return word + j;
  const c = word.charCodeAt(word.length - 1);
  const has = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0;
  const rieul = has && (c - 0xac00) % 28 === 8;
  if (j === '으로' && rieul) return word + '로';
  return word + (has ? pair[0] : pair[1]);
}

function epilogueMatch(w: EpilogueWhen | undefined, ctx: { me: Side; out: EpilogueOutcome; quadrant: Quadrant; nonpartisan: boolean; trend: SeatTrend }) {
  if (!w) return true;
  if (w.trend && !w.trend.includes(ctx.trend)) return false;
  if (w.winner && (w.winner === 'me') !== (ctx.out.winner === ctx.me)) return false;
  if (w.close !== undefined && w.close !== ctx.out.close) return false;
  if (w.tier && !w.tier.includes(ctx.out.tier)) return false;
  if (w.quadrant && !w.quadrant.includes(ctx.quadrant)) return false;
  if (w.nonpartisan !== undefined && w.nonpartisan !== ctx.nonpartisan) return false;
  return true;
}

export interface EpilogueCut {
  id: string;
  art: string;
  reveal: boolean;
  lines: string[];
}

/** 엔딩 에필로그 컷 목록 — 조건에 맞는 컷과 자막만 골라 이름을 채운다 */
export function buildEpilogue(sc: Scenario, s: GameState): EpilogueCut[] {
  if (!s.ending || !sc.epilogue) return [];
  const seats = s.ending.projectedSeats;
  const me = s.playerSide;
  const out = epilogueOutcome(seats, seatTotal(sc, s));
  const role = sc.roles?.find((r) => r.id === s.playerRole);
  const now = currentSeats(s)[me];
  const delta = seats[me] - now;
  const ctx = { me, out, quadrant: s.ending.quadrant, nonpartisan: !!role?.nonpartisan, trend: seatTrend(delta) };
  const vars: Record<string, string> = {
    me: s.parties[me].name,
    them: s.parties[me === 'ruling' ? 'opposition' : 'ruling'].name,
    winner: s.parties[out.winner].name,
    loser: s.parties[out.loser].name,
    winnerSeats: `${seats[out.winner]}석`,
    loserSeats: `${seats[out.loser]}석`,
    others: `${seats.others}석`,
    margin: `${out.margin}석`,
    mySeats: `${seats[me]}석`,
    myDelta: `${Math.abs(delta)}석`,
    nowSeats: `${now}석`,
    title: role?.title ?? '지도부',
  };
  const fill = (t: string) => t.replace(/\{(\w+)(?:\|([^}]+))?\}/g, (m, k: string, j?: string) => (k in vars ? withJosa(vars[k], j) : m));
  return sc.epilogue
    .filter((shot) => epilogueMatch(shot.when, ctx))
    .map((shot) => ({
      id: shot.id,
      art: `${sc.id}/epilogue-${(shot.art ?? shot.id).replace('{side}', me)}`,
      reveal: !!shot.reveal,
      lines: shot.lines.filter((l) => epilogueMatch(l.when, ctx)).map((l) => fill(l.text)),
    }))
    .filter((c) => c.lines.length > 0);
}
