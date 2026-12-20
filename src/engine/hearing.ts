/**
 * 인사청문회와 공직자 탄핵소추.
 * 정부(여당·target)가 후보자를 지명하면 야당(attacker)이 검증한다:
 *  지명 → 검증(의혹 사실 확인) → 청문회(야당 질의 집중 / 여당 해명 준비) → 경과보고서(채택/거부) → 임명·지명 철회.
 * 청문회 밤: 몰아붙인 의혹이 사실이면 드러나 흠 점수가 쌓이고(해명 준비가 있으면 1점 덜), 사실무근이면 몰아붙인 쪽이 역풍.
 * 보고서 없이도 임명할 수 있다(인사청문회법) — 대신 흠 점수만큼 정당성 비용.
 * 임명된 장관은 다음 장에 탄핵소추 대상이 될 수 있다: 재적 1/3 발의, 다음 날 밤 무기명 표결(과반), 헌재 심판은 회기 뒤.
 * 대칭: 검증·청문회 칸은 양 진영 같은 시간·같은 수. 견제 쪽 「탄핵소추·이탈표 호소」 ↔ 정부 쪽 「표 단속·장관 경질」.
 */
import type { Effect, GameState, HearingDoubt, Nominee, NomineeState, Scenario, Side, SidedEffects } from './types';
import type { Rng } from './rng';
import { applyEffects } from './paths';
import { log } from './actions';
import { canSpend, spend, travelTime, type TimeCost } from './clock';
import { seatTotal } from './rules';
import { ballotYes, courtResult, judgeVotes, perJudgeChance } from './impeachCore';

/** 시나리오 구도: 정부 쪽(지명하는 쪽)과 견제 쪽 */
export const TARGET: Side = 'ruling';
export const ATTACKER: Side = 'opposition';

export const hearingOn = (sc: Scenario, s: GameState) => !!sc.hearing && !!s.hearing;
export const nomineeById = (sc: Scenario, id: string): Nominee | undefined => sc.hearing?.nominees.find((n) => n.id === id);
const doubtOf = (n: Nominee, id: string): HearingDoubt | undefined => n.doubts.find((d) => d.id === id);
const scale = (effects: Effect[], k: number): Effect[] => effects.map((e) => (e.delta !== undefined ? { ...e, delta: e.delta * k } : e));

function applySided(s: GameState, e: SidedEffects, k = 1) {
  applyEffects(s, scale(e.attacker, k), ATTACKER);
  applyEffects(s, scale(e.target, k), TARGET);
}

/** 오늘 이 판에서 할 수 있는 단계 */
export type HearingStep = 'probe' | 'focus' | 'decide' | 'closed';
export function hearingStep(sc: Scenario, s: GameState): HearingStep {
  if (!hearingOn(sc, s)) return 'closed';
  const h = sc.hearing!;
  if (s.day >= h.nominateDay && s.day < h.hearingDay) return 'probe';
  if (s.day === h.hearingDay) return 'focus';
  if (s.day === h.decideDay) return 'decide';
  return 'closed';
}

/** 지명 — nominateDay 아침. 의혹의 진실은 이때 시드로 정해진다 */
export function hearingMorning(sc: Scenario, s: GameState, rng: Rng) {
  const h = sc.hearing;
  if (!h) return;
  if (s.day === h.nominateDay && !s.hearing) {
    s.hearing = { nominees: {} };
    for (const n of h.nominees) {
      s.hearing.nominees[n.id] = { stage: 'nominated', doubts: Object.fromEntries(n.doubts.map((d) => [d.id, { truth: rng.chance(d.truthChance), probed: [] }])) };
    }
    log(s, `🪑 대통령, ${h.nominees.map((n) => n.office).join('·')} 지명 — 인사청문 요청안 국회 제출`, TARGET);
    s.headlines.push(`${h.nominees.map((n) => n.office.replace(' 후보자', '')).join('·')} 후보자 지명 — ${h.hearingDay - s.day}일 뒤 청문회`);
  }
  // 결정 날 아침: 견제 쪽이 AI면 보고서부터 낸다(정부 쪽 플레이어가 보고 결정하도록)
  if (hearingOn(sc, s) && s.day === h.decideDay && s.playerSide !== ATTACKER) {
    for (const n of h.nominees) {
      const st = s.hearing!.nominees[n.id];
      if (st.stage === 'heard' && !st.report) fileReport(sc, s, n.id, aiAdopts(sc, st), '청문위원들');
    }
  }
}

// ── 비용 ──

/** 국회 본관에서 하는 일의 시간 (이동 포함) */
export function assemblyCost(sc: Scenario, s: GameState, minutes: number): TimeCost {
  const to = sc.clock?.venuePlace.assembly;
  const travel = s.clock && to ? travelTime(sc.clock!, s.clock.place, to) : 0;
  return { work: minutes, travel, total: minutes + travel, to };
}
const affordable = (sc: Scenario, s: GameState, minutes: number) => s.phase === 'strategy' && !!s.clock && canSpend(sc, s, assemblyCost(sc, s, minutes));
function pay(sc: Scenario, s: GameState, minutes: number, from: number) {
  spend(sc, s, assemblyCost(sc, s, minutes), from);
}

// ── 검증 (사실 확인) ──

function probeRule(sc: Scenario, s: GameState, side: Side, nomineeId: string, doubtId: string): boolean {
  const n = nomineeById(sc, nomineeId);
  const st = s.hearing?.nominees[nomineeId];
  if (!n || !st || hearingStep(sc, s) !== 'probe' || st.stage !== 'nominated' || !doubtOf(n, doubtId)) return false;
  return !st.doubts[doubtId].probed.includes(side);
}
export const canProbe = (sc: Scenario, s: GameState, nomineeId: string, doubtId: string) =>
  probeRule(sc, s, s.playerSide, nomineeId, doubtId) && affordable(sc, s, sc.hearing!.probeMinutes);

function doProbe(sc: Scenario, s: GameState, side: Side, nomineeId: string, doubtId: string, who: string) {
  const n = nomineeById(sc, nomineeId)!;
  const d = s.hearing!.nominees[nomineeId].doubts[doubtId];
  d.probed.push(side);
  const what = side === ATTACKER ? '자료 요구·현장 확인' : '사전 검증';
  // 결과는 확인한 진영만 안다 — 로그도 그 진영 몫으로
  log(s, `(비공개) ${s.parties[side].name} ${who} ${what}: ${n.office.replace(' 후보자', '')} 「${doubtOf(n, doubtId)!.label}」 — ${d.truth ? '사실로 보인다' : '근거가 약하다'}`, side);
}

export function probe(sc: Scenario, s: GameState, nomineeId: string, doubtId: string): boolean {
  if (!canProbe(sc, s, nomineeId, doubtId)) return false;
  const from = s.log.length;
  doProbe(sc, s, s.playerSide, nomineeId, doubtId, '검증팀');
  pay(sc, s, sc.hearing!.probeMinutes, from);
  return true;
}

/** 이 진영이 이 의혹의 진실을 아나 — 안다면 그 값 */
export function knownTruth(s: GameState, side: Side, nomineeId: string, doubtId: string): boolean | undefined {
  const d = s.hearing?.nominees[nomineeId]?.doubts[doubtId];
  if (!d) return undefined;
  // 사실 확인했거나, 청문회에서 판가름 났으면(질의가 몰렸으면) 안다
  return d.probed.includes(side) || d.exposed !== undefined ? d.truth : undefined;
}

// ── 청문회 (질의 집중 / 해명 준비) ──

const focused = (st: NomineeState, side: Side) => Object.values(st.doubts).filter((d) => (side === ATTACKER ? d.pressed : d.defended)).length;

function focusRule(sc: Scenario, s: GameState, side: Side, nomineeId: string, doubtId: string): boolean {
  const n = nomineeById(sc, nomineeId);
  const st = s.hearing?.nominees[nomineeId];
  if (!n || !st || hearingStep(sc, s) !== 'focus' || st.stage !== 'nominated' || !doubtOf(n, doubtId)) return false;
  const d = st.doubts[doubtId];
  if (side === ATTACKER ? d.pressed : d.defended) return false;
  return focused(st, side) < sc.hearing!.maxFocus;
}
export const canFocus = (sc: Scenario, s: GameState, nomineeId: string, doubtId: string) =>
  focusRule(sc, s, s.playerSide, nomineeId, doubtId) && affordable(sc, s, sc.hearing!.focusMinutes);

function doFocus(sc: Scenario, s: GameState, side: Side, nomineeId: string, doubtId: string, who: string) {
  const n = nomineeById(sc, nomineeId)!;
  const d = s.hearing!.nominees[nomineeId].doubts[doubtId];
  const label = doubtOf(n, doubtId)!.label;
  if (side === ATTACKER) {
    d.pressed = true;
    log(s, `${s.parties[side].name} ${who}, ${n.office} 청문회 「${label}」 질의 집중`, side);
  } else {
    d.defended = true;
    log(s, `(비공개) ${s.parties[side].name} ${who}, ${n.office} 「${label}」 해명 자료 준비`, side);
  }
}

export function focus(sc: Scenario, s: GameState, nomineeId: string, doubtId: string): boolean {
  if (!canFocus(sc, s, nomineeId, doubtId)) return false;
  const from = s.log.length;
  doFocus(sc, s, s.playerSide, nomineeId, doubtId, s.playerSide === ATTACKER ? '청문위원들' : '청문 준비단');
  pay(sc, s, sc.hearing!.focusMinutes, from);
  return true;
}

/** 청문회 밤 — 질의가 몰린 의혹을 판정해 흠 점수를 낸다 */
function holdHearing(sc: Scenario, s: GameState) {
  const h = sc.hearing!;
  for (const n of h.nominees) {
    const st = s.hearing!.nominees[n.id];
    if (st.stage !== 'nominated') continue;
    let verdict = 0;
    const hits: string[] = [];
    for (const doubt of n.doubts) {
      const d = st.doubts[doubt.id];
      if (!d.pressed) continue;
      if (d.truth) {
        const pts = Math.max(0, doubt.severity - (d.defended ? 1 : 0));
        d.exposed = true;
        verdict += pts;
        hits.push(`${doubt.label}${d.defended ? '(해명 일부 수용)' : ''}`);
      } else {
        d.exposed = false;
        applyEffects(s, h.falsePress, ATTACKER);
        log(s, `청문회: 「${doubt.label}」 의혹, 근거 없어 — ${s.parties[ATTACKER].name} 「무리한 신상털기」 역풍`, TARGET, 'good');
        if (d.defended) {
          applyEffects(s, h.cleared, TARGET);
          log(s, `${n.office}, 「${doubt.label}」 해명 자료로 깔끔하게 정리`, TARGET, 'good');
        }
      }
    }
    st.verdict = verdict;
    st.stage = 'heard';
    if (verdict > 0) {
      applySided(s, h.exposed, verdict);
      log(s, `청문회: ${n.office} 의혹 확인 — ${hits.join(', ')} (흠 ${verdict}점)`, ATTACKER, 'good');
    } else {
      log(s, `청문회: ${n.office}, 큰 흠 없이 마무리`, TARGET, 'good');
    }
  }
  const heads = h.nominees.map((n) => `${n.office.replace(' 후보자', '')} ${verdictWord(s.hearing!.nominees[n.id].verdict ?? 0)}`);
  s.headlines.push(`인사청문회 — ${heads.join(' · ')}`);
}

export const verdictWord = (v: number) => (v >= 5 ? '「부적격」 여론' : v >= 3 ? '흠결 논란' : v >= 1 ? '일부 의혹 확인' : '무난');

// ── 경과보고서 (견제 쪽) ──

export function canReport(sc: Scenario, s: GameState, nomineeId: string): boolean {
  const st = s.hearing?.nominees[nomineeId];
  if (s.playerSide !== ATTACKER || !st || hearingStep(sc, s) !== 'decide' || st.stage !== 'heard' || st.report) return false;
  return affordable(sc, s, sc.hearing!.decideMinutes);
}

function fileReport(sc: Scenario, s: GameState, nomineeId: string, adopt: boolean, who: string) {
  const n = nomineeById(sc, nomineeId)!;
  const st = s.hearing!.nominees[nomineeId];
  st.report = adopt ? 'adopted' : 'refused';
  log(s, `${s.parties[ATTACKER].name} ${who}, ${n.office} 인사청문 경과보고서 ${adopt ? '채택 — 「적격·부적격 의견 병기」' : '채택 거부'}`, ATTACKER);
}

export function report(sc: Scenario, s: GameState, nomineeId: string, adopt: boolean): boolean {
  if (!canReport(sc, s, nomineeId)) return false;
  const from = s.log.length;
  fileReport(sc, s, nomineeId, adopt, '청문위원들');
  pay(sc, s, sc.hearing!.decideMinutes, from);
  return true;
}

// ── 임명·지명 철회·경질 (정부 쪽) ──

export function canDecide(sc: Scenario, s: GameState, nomineeId: string, appoint: boolean): boolean {
  const st = s.hearing?.nominees[nomineeId];
  if (s.playerSide !== TARGET || !st || (st.stage === 'heard' && st.decision)) return false;
  if (!affordable(sc, s, sc.hearing!.decideMinutes)) return false;
  if (appoint) return hearingStep(sc, s) === 'decide' && st.stage === 'heard';
  // 지명 철회는 결정 날 밤 전까지 언제든, 경질은 임명 뒤 회기 안에 (탄핵 표결이 끝나기 전)
  if (st.stage === 'nominated' || st.stage === 'heard') return hearingStep(sc, s) !== 'closed';
  return st.stage === 'appointed' && !(s.hearing!.impeach?.nomineeId === nomineeId && s.hearing!.impeach.result);
}

function withdrawNow(sc: Scenario, s: GameState, nomineeId: string, who: string) {
  const n = nomineeById(sc, nomineeId)!;
  const st = s.hearing!.nominees[nomineeId];
  const dismissed = st.stage === 'appointed';
  st.stage = 'withdrawn';
  applySided(s, sc.hearing!.withdraw);
  const imp = s.hearing!.impeach;
  if (imp?.nomineeId === nomineeId && !imp.result) {
    imp.result = 'void';
    log(s, `탄핵소추 대상이 물러나 소추안 폐기`, TARGET);
  }
  log(s, `${who}, ${dismissed ? n.office.replace(' 후보자', '') + ' 경질' : n.office + ' 지명 철회'}`, TARGET);
  s.headlines.push(`${n.office.replace(' 후보자', '')} ${dismissed ? '경질' : '지명 철회'} — 「인사 검증 실패」 책임론`);
}

export function decide(sc: Scenario, s: GameState, nomineeId: string, appoint: boolean): boolean {
  if (!canDecide(sc, s, nomineeId, appoint)) return false;
  const from = s.log.length;
  const st = s.hearing!.nominees[nomineeId];
  if (appoint) {
    st.decision = 'appoint';
    log(s, `대통령실, ${nomineeById(sc, nomineeId)!.office} 임명 방침`, TARGET);
  } else withdrawNow(sc, s, nomineeId, '대통령실');
  pay(sc, s, sc.hearing!.decideMinutes, from);
  return true;
}

/** 결정 날 밤 — 보고서·임명 처리 */
function settle(sc: Scenario, s: GameState) {
  const h = sc.hearing!;
  for (const n of h.nominees) {
    const st = s.hearing!.nominees[n.id];
    if (st.stage !== 'heard') continue;
    const v = st.verdict ?? 0;
    if (!st.report) fileReport(sc, s, n.id, aiAdopts(sc, st), '청문위원들');
    if (st.report === 'adopted') applyEffects(s, h.adopt, ATTACKER);
    else applyEffects(s, v <= 1 ? h.refuseClean : h.refuse, ATTACKER);
    if (!st.decision) st.decision = v >= h.withdrawAt && s.playerSide !== TARGET ? 'withdraw' : 'appoint';
    if (st.decision === 'withdraw') {
      withdrawNow(sc, s, n.id, '대통령실');
      continue;
    }
    st.stage = 'appointed';
    if (st.report === 'adopted') {
      applyEffects(s, h.appoint, TARGET);
      log(s, `대통령, ${n.office.replace(' 후보자', '')} 임명`, TARGET);
    } else {
      st.forced = true;
      applyEffects(s, h.forceAppoint, TARGET);
      if (v > 0) applyEffects(s, scale(h.forcePerPoint, v), TARGET);
      log(s, `대통령, 경과보고서 없이 ${n.office.replace(' 후보자', '')} 임명 강행 — ${s.parties[ATTACKER].name} 「국회 무시」 반발`, ATTACKER, 'good');
      s.headlines.push(`보고서 없이 ${n.office.replace(' 후보자', '')} 임명 강행${v >= 3 ? ' — 흠결 논란 속' : ''}`);
    }
  }
}

/** 견제 쪽 AI·기본 선택: 흠이 2점 이상이면 보고서 거부 */
const aiAdopts = (_sc: Scenario, st: NomineeState) => (st.verdict ?? 0) < 2;

// ── 탄핵소추 ──

export const impeachOpen = (sc: Scenario, s: GameState) => {
  const i = sc.hearing?.impeachment;
  return !!i && hearingOn(sc, s) && s.day >= i.fromDay && s.day <= i.lastDay;
};

export function impeachTargets(sc: Scenario, s: GameState): Nominee[] {
  if (!hearingOn(sc, s)) return [];
  return sc.hearing!.nominees.filter((n) => s.hearing!.nominees[n.id].stage === 'appointed');
}

function impeachRule(sc: Scenario, s: GameState, nomineeId: string): boolean {
  if (!impeachOpen(sc, s) || s.hearing!.impeach) return false;
  if (s.parties[ATTACKER].seats < sc.hearing!.impeachment!.proposeSeats) return false;
  return impeachTargets(sc, s).some((n) => n.id === nomineeId);
}
export const canImpeach = (sc: Scenario, s: GameState, nomineeId: string) =>
  s.playerSide === ATTACKER && impeachRule(sc, s, nomineeId) && affordable(sc, s, sc.hearing!.impeachment!.minutes);

function propose(sc: Scenario, s: GameState, nomineeId: string, who: string) {
  const n = nomineeById(sc, nomineeId)!;
  s.hearing!.impeach = { nomineeId, day: s.day };
  log(s, `${s.parties[ATTACKER].name} ${who}, ${n.office.replace(' 후보자', '')} 탄핵소추안 발의 — 본회의 보고, 내일 밤 무기명 표결`, ATTACKER);
  s.headlines.push(`${s.parties[ATTACKER].name}, ${n.office.replace(' 후보자', '')} 탄핵소추안 발의`);
}

export function impeach(sc: Scenario, s: GameState, nomineeId: string): boolean {
  if (!canImpeach(sc, s, nomineeId)) return false;
  const from = s.log.length;
  propose(sc, s, nomineeId, '의원총회');
  pay(sc, s, sc.hearing!.impeachment!.minutes, from);
  return true;
}

// ── 국정조사 요구 ── 재적 1/4이면 성립, 조사계획서 승인은 다음 날 다수당 손에 (돌발 카드로)

export const inquiryOpen = (sc: Scenario, s: GameState) => {
  const q = sc.hearing?.inquiry;
  return !!q && hearingOn(sc, s) && s.day >= q.fromDay && s.day <= q.lastDay && !s.hearing!.inquiry;
};
function inquiryRule(sc: Scenario, s: GameState, nomineeId: string): boolean {
  if (!inquiryOpen(sc, s)) return false;
  if (s.parties[ATTACKER].seats < sc.hearing!.inquiry!.proposeSeats) return false;
  return impeachTargets(sc, s).some((n) => n.id === nomineeId);
}
export const canInquire = (sc: Scenario, s: GameState, nomineeId: string) =>
  s.playerSide === ATTACKER && inquiryRule(sc, s, nomineeId) && affordable(sc, s, sc.hearing!.inquiry!.minutes);

function demandInquiry(sc: Scenario, s: GameState, nomineeId: string, who: string) {
  const n = nomineeById(sc, nomineeId)!;
  const office = n.office.replace(' 후보자', '');
  s.hearing!.inquiry = { nomineeId, day: s.day };
  log(s, `${s.parties[ATTACKER].name} ${who}, 「${office} 인사·업무 의혹」 국정조사 요구서 제출 — 내일 본회의에 조사계획서`, ATTACKER);
  s.headlines.push(`${s.parties[ATTACKER].name}, ${office} 의혹 국정조사 요구`);
  if (s.director) (s.director.queued ??= []).push(sc.hearing!.inquiry!.card);
}

export function inquire(sc: Scenario, s: GameState, nomineeId: string): boolean {
  if (!canInquire(sc, s, nomineeId)) return false;
  const from = s.log.length;
  demandInquiry(sc, s, nomineeId, '지도부');
  pay(sc, s, sc.hearing!.inquiry!.minutes, from);
  return true;
}

/** 표결 전 — 견제 쪽 이탈표 호소 / 정부 쪽 표 단속 (한 번씩) */
const rallyUsed = (s: GameState, side: Side) => (side === ATTACKER ? s.hearing!.impeach!.appeal : s.hearing!.impeach!.whip);
function rallyRule(sc: Scenario, s: GameState, side: Side): boolean {
  const imp = s.hearing?.impeach;
  return !!imp && !imp.result && !rallyUsed(s, side) && !!sc.hearing?.impeachment;
}
export const canRally = (sc: Scenario, s: GameState) => rallyRule(sc, s, s.playerSide) && affordable(sc, s, sc.hearing!.impeachment!.rallyMinutes);

function doRally(sc: Scenario, s: GameState, side: Side, who: string) {
  const imp = s.hearing!.impeach!;
  if (side === ATTACKER) {
    imp.appeal = true;
    log(s, `${s.parties[side].name} ${who}, ${s.parties[TARGET].name} 의원들에게 「양심에 따른 표결」 호소`, side);
  } else {
    imp.whip = true;
    log(s, `${s.parties[side].name} ${who}, 탄핵소추 「반대 당론」 — 표결 불참 대신 반대표 단속`, side);
  }
}

export function rally(sc: Scenario, s: GameState): boolean {
  if (!canRally(sc, s)) return false;
  const from = s.log.length;
  doRally(sc, s, s.playerSide, '지도부');
  pay(sc, s, sc.hearing!.impeachment!.rallyMinutes, from);
  return true;
}

/** 탄핵소추 찬성표 예상 (화면용 — 무작위 흔들림 빼고) */
export function impeachForecast(sc: Scenario, s: GameState): { yes: number; needed: number; defect: number } {
  const imp = s.hearing!.impeach!;
  return forecastFor(sc, s, imp.nomineeId, !!imp.appeal, !!imp.whip);
}

/** 발의 전에도 쓰는 예상 — 견제 쪽 AI가 「낼 만한가」를 본다 */
function forecastFor(sc: Scenario, s: GameState, nomineeId: string, appeal: boolean, whip: boolean): { yes: number; needed: number; defect: number } {
  const i = sc.hearing!.impeachment!;
  const v = s.hearing!.nominees[nomineeId].verdict ?? 0;
  const d = i.defect;
  const defect = Math.max(0, Math.round(d.base + d.perPoint * v + (d.unityPivot - s.parties[TARGET].gauges.unity) / 4 + (appeal ? d.appeal : 0) - (whip ? d.whip : 0)));
  const ally = v >= i.allyAt ? s.parties.ally.seats : 0;
  const ind = Math.round(s.parties.independent.seats * i.independentShare);
  const yes = ballotYes({ own: s.parties[ATTACKER].seats, cross: Math.min(defect, s.parties[TARGET].seats), ally, independent: ind, max: seatTotal(sc, s) });
  return { yes, needed: i.passSeats, defect };
}

function impeachVote(sc: Scenario, s: GameState, rng: Rng) {
  const imp = s.hearing?.impeach;
  if (!imp || imp.result || s.day !== imp.day + 1) return;
  const i = sc.hearing!.impeachment!;
  const n = nomineeById(sc, imp.nomineeId)!;
  const v = s.hearing!.nominees[imp.nomineeId].verdict ?? 0;
  const f = impeachForecast(sc, s);
  // 흔들림 ±3 — 건너올 수 있는 표는 상대 의석까지만
  const noise = Math.min(Math.floor(rng.next() * 7) - 3, s.parties[TARGET].seats - Math.min(f.defect, s.parties[TARGET].seats));
  imp.yes = ballotYes({ own: f.yes, noise, max: seatTotal(sc, s) });
  const office = n.office.replace(' 후보자', '');
  if (imp.yes >= i.passSeats) {
    imp.result = 'passed';
    applySided(s, i.passed);
    log(s, `🔨 ${office} 탄핵소추안 가결 (찬성 ${imp.yes}, 의결 ${i.passSeats}) — 직무 정지, 헌법재판소 심판으로`, ATTACKER, 'good');
    s.headlines.push(`${office} 탄핵소추안 가결 — 찬성 ${imp.yes}표, 직무 정지`);
  } else {
    imp.result = 'failed';
    applySided(s, v >= i.causeAt ? i.failedCause : i.failed);
    log(s, `${office} 탄핵소추안 부결 (찬성 ${imp.yes}, 의결 ${i.passSeats})${v >= i.causeAt ? ' — 그래도 흠결 논란은 남았다' : ' — 「탄핵 남용」 역풍'}`, TARGET, 'good');
    s.headlines.push(`${office} 탄핵소추안 부결 — 찬성 ${imp.yes}표`);
  }
}

/** 회기 뒤 — 가결된 탄핵의 헌재 심판 (finalize에서) */
export function resolveImpeachCourt(sc: Scenario, s: GameState, rng: Rng) {
  const imp = s.hearing?.impeach;
  if (!imp || imp.result !== 'passed' || imp.court) return;
  const i = sc.hearing!.impeachment!;
  const v = s.hearing!.nominees[imp.nomineeId].verdict ?? 0;
  const office = nomineeById(sc, imp.nomineeId)!.office.replace(' 후보자', '');
  // 인용 확률은 그대로, 재판관 한 명씩의 판단으로 나눠 굴린다(탄핵 정국과 같은 9명·6명)
  const { judges, needed } = i.court ?? { judges: 9, needed: 6 };
  imp.courtVotes = judgeVotes(rng, judges, perJudgeChance(Math.min(0.95, i.courtBase + i.courtPerPoint * v), judges, needed));
  if (courtResult(imp.courtVotes, needed) === 'upheld') {
    imp.court = 'upheld';
    applySided(s, i.upheld);
    log(s, `헌법재판소, ${office} 탄핵 인용 — 파면 (재판관 ${imp.courtVotes}명 인용)`, ATTACKER, 'good');
  } else {
    imp.court = 'dismissed';
    applySided(s, i.dismissed);
    log(s, `헌법재판소, ${office} 탄핵 기각 — 직무 복귀 (인용 의견 ${imp.courtVotes}명, ${needed}명에 못 미침)`, TARGET, 'good');
  }
}

/** 밤 처리: 청문회 / 보고서·임명 / 탄핵 표결 */
export function hearingNight(sc: Scenario, s: GameState, rng: Rng) {
  if (!hearingOn(sc, s)) return;
  const h = sc.hearing!;
  if (s.day === h.hearingDay) holdHearing(sc, s);
  if (s.day === h.decideDay) settle(sc, s);
  impeachVote(sc, s, rng);
}

// ── AI (플레이어가 아닌 진영) ──

/** 청문회에서 고를 의혹 순서 — 사실로 아는 것 → 모르는 것(무게×확률) 순, 아는 거짓은 빼고 */
export function focusOrder(sc: Scenario, s: GameState, side: Side, nomineeId: string): string[] {
  const n = nomineeById(sc, nomineeId)!;
  const st = s.hearing!.nominees[nomineeId];
  const val = (d: HearingDoubt) => {
    const k = st.doubts[d.id].probed.includes(side) ? (st.doubts[d.id].truth ? 1 : -1) : d.truthChance;
    return k < 0 ? -1 : d.severity * k;
  };
  return n.doubts.filter((d) => val(d) >= 0).sort((a, b) => val(b) - val(a)).map((d) => d.id);
}

/** 다음에 사실 확인할 의혹 — 무거운 것부터 */
export function probeNext(sc: Scenario, s: GameState, side: Side, nomineeId: string): string | undefined {
  const n = nomineeById(sc, nomineeId)!;
  return n.doubts.filter((d) => probeRule(sc, s, side, nomineeId, d.id)).sort((a, b) => b.severity - a.severity)[0]?.id;
}

export function aiHearingDay(sc: Scenario, s: GameState, rng: Rng) {
  if (!hearingOn(sc, s)) return;
  const h = sc.hearing!;
  const side: Side = s.playerSide === ATTACKER ? TARGET : ATTACKER;
  const step = hearingStep(sc, s);
  for (const n of h.nominees) {
    const st = s.hearing!.nominees[n.id];
    if (step === 'probe') {
      const d = probeNext(sc, s, side, n.id);
      if (d) doProbe(sc, s, side, n.id, d, side === ATTACKER ? '검증팀' : '대통령실');
    } else if (step === 'focus' && st.stage === 'nominated') {
      for (const d of focusOrder(sc, s, side, n.id)) if (focusRule(sc, s, side, n.id, d)) doFocus(sc, s, side, n.id, d, side === ATTACKER ? '청문위원들' : '청문 준비단');
    }
  }
  // 정부 쪽 AI는 결정 날 밤 settle에서 철회/임명을 정한다(흠 withdrawAt 이상이면 철회)
  const i = h.impeachment;
  if (!i) return;
  if (side === ATTACKER && impeachOpen(sc, s) && !s.hearing!.impeach) {
    const t = impeachTargets(sc, s).filter((n) => (s.hearing!.nominees[n.id].verdict ?? 0) >= i.causeAt).sort((a, b) => (s.hearing!.nominees[b.id].verdict ?? 0) - (s.hearing!.nominees[a.id].verdict ?? 0))[0];
    if (t && rng.chance(0.6)) {
      // 질 게 뻔한 탄핵소추는 내지 않는다 — 과반에 모자라면 국정조사 요구로
      const close = i.aiMargin === undefined || forecastFor(sc, s, t.id, true, false).yes >= i.passSeats - i.aiMargin;
      if (close && impeachRule(sc, s, t.id)) propose(sc, s, t.id, '의원총회');
      else if (inquiryRule(sc, s, t.id)) demandInquiry(sc, s, t.id, '의원총회');
    }
  }
  if (rallyRule(sc, s, side)) doRally(sc, s, side, '지도부');
}
