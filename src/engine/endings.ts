import type { Ending, EndingResult, EpilogueOutcome, EpilogueWhen, GameState, Quadrant, Scenario, SeatTier, Side } from './types';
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

function epilogueMatch(w: EpilogueWhen | undefined, ctx: { me: Side; out: EpilogueOutcome; quadrant: Quadrant; nonpartisan: boolean }) {
  if (!w) return true;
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
  const out = epilogueOutcome(seats, sc.totalSeats);
  const role = sc.roles?.find((r) => r.id === s.playerRole);
  const ctx = { me, out, quadrant: s.ending.quadrant, nonpartisan: !!role?.nonpartisan };
  const vars: Record<string, string> = {
    me: s.parties[me].name,
    them: s.parties[me === 'ruling' ? 'opposition' : 'ruling'].name,
    winner: s.parties[out.winner].name,
    loser: s.parties[out.loser].name,
    winnerSeats: `${seats[out.winner]}석`,
    loserSeats: `${seats[out.loser]}석`,
    others: `${seats.others}석`,
    margin: `${out.margin}석`,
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
