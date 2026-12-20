/**
 * 밸런스 시뮬레이터 — npm run simulate [판수]
 * 진영 × 정책(random / greedy)별 엔딩 분포를 출력한다.
 */
import { committeeScore, selfCost } from '../src/engine/ai';
import { legitimacyOf, performanceOf, quadrantOf } from '../src/engine/endings';
import { caseMemberSwing, reactionEffects, verdictOf, actorParty, whereKnown, memberPlace, actionOptions, hasOptions, actionOptionUses, buried, canDraft, canCaseProbe, canArgue, canFile, canCall, canDelay, caseTruth, caseForecast, playerParty, askTargets, canAskOn, CASE, draftedGrounds, lastVoteNight, hearingStep, canProbe, canFocus, canReport, canDecide, canImpeach, canRally, impeachForecast, probeNext, focusOrder, budgetChoice, canMoveBudget, canCampaign, rulingWinChance, sceneById, sceneChoiceOpen, delegateCount, floorReady, aiPriorities, priorityCandidates, priorityMissed, activeScandals, canScandal, optionsFor, roleIn, CHECK, forecastBill, canVisit, canKeep, canAsk, visitChance, visitCost, keepCost, liveBill, membersOn, promiseKindsFor, promiseKindsOn, openPromises, deadlineOf, hhmm, actionCost, canAttend, issueCost, talkCost, upcomingSlots, wouldMiss, availableTalks, beatChoices, choiceOpen, clockLabel, createGame, nightActions, playerCanRespond, playerCanTalk, playerCanUse, reduce as reduce0, type Command, type TimeCost, type Effect, type GameMode, type GameState, type Scenario, type Side, type TalkChoice, optionScale, openOptions } from '../src/engine';
import { Rng } from '../src/engine/rng';
import { getScenario, scenarioModes, scenarios } from '../src/data/scenarios';

type Policy = 'random' | 'greedy';
const N = Number(process.argv[2] ?? 1000);

type Move = { actionId: string; billId?: string; option?: string } | { issueId: string; index: number } | { talkId: string; path: number[]; leaf: TalkChoice[] }
  | { memberId: string; approach: string; billId?: string; promiseKind?: string } | { promiseId: string };

/** 면담의 끝까지 가는 모든 길 */
function talkPaths(s: GameState, choices: TalkChoice[], prefix: number[] = [], trail: TalkChoice[] = []): { path: number[]; leaf: TalkChoice[] }[] {
  return choices.flatMap((c, i) => {
    if (!choiceOpen(s, c)) return [];
    const path = [...prefix, i];
    return c.next ? talkPaths(s, c.next.choices, path, [...trail, c]) : [{ path, leaf: [...trail, c] }];
  });
}

/** 면담 효과의 대략적 가치 (플레이어 기준) */
/** 지금 시뮬 중인 역할의 당 — 협력정당 대표면 그 당 게이지가 「내 것」 */
let PARTY: string | undefined;
function effectValue(effects: Effect[] | undefined, side: Side): number {
  let v = 0;
  for (const e of effects ?? []) {
    const d = e.delta ?? 0;
    if (PARTY === 'ally' && /^ally\.gauges\./.test(e.path)) v += d;
    else if (/^self\.|\.self$/.test(e.path)) v += PARTY === 'ally' && e.path.startsWith('self.') ? d * 0.3 : d;
    else if (e.path === 'world.allyRelation') v += d * (side === 'ruling' ? 0.8 : -0.8);
    else if (e.path === 'world.filibusterTokens') v += d * (side === 'opposition' ? 4 : -4);
    else if (/^bills\.\w+\.support$/.test(e.path)) v += d * 1.5 * (side === 'ruling' ? 1 : -1);
    else if (/^bills\.\w+\.status$/.test(e.path) && e.set === 'withheld') v += side === 'ruling' ? -3 : 3;
  }
  return v;
}

function legalMoves(sc: Scenario, s: GameState, policy: Policy): Move[] {
  const moves: Move[] = [];
  for (const live of s.issues) {
    const card = sc.issues!.find((i) => i.id === live.id)!;
    card.responses[s.playerSide].forEach((_, index) => {
      if (playerCanRespond(sc, s, live.id, index)) moves.push({ issueId: live.id, index });
    });
  }
  for (const t of availableTalks(sc, s)) {
    if (!playerCanTalk(sc, s, t.id)) continue;
    for (const p of talkPaths(s, t.choices)) moves.push({ talkId: t.id, ...p });
  }
  if (membersOn(sc) && (s.clock || !sc.clock)) {
    for (const p of openPromises(s, s.playerSide)) if (canKeep(sc, s, p.id)) moves.push({ promiseId: p.id });
    for (const m of sc.members!) {
      if (s.members![m.id].metToday.includes(s.playerSide)) continue;
      if (canVisit(sc, s, m.id, 'chat', undefined, undefined, true) && policy === 'random') moves.push({ memberId: m.id, approach: 'chat' });
      if (canVisit(sc, s, m.id, 'call') && policy === 'random') moves.push({ memberId: m.id, approach: 'call' });
      for (const b of askTargets(sc, s)) {
        if (!canAskOn(sc, s, s.playerSide, m.id, b.id)) continue;
        if (canVisit(sc, s, m.id, 'persuade', b.id, undefined, true)) moves.push({ memberId: m.id, approach: 'persuade', billId: b.id });
        if (canVisit(sc, s, m.id, 'call_persuade', b.id)) moves.push({ memberId: m.id, approach: 'call_persuade', billId: b.id });
        const k = promiseKindsOn(sc, s, s.playerSide, m).find((x) => x.want === m.wants);
        if (k && canVisit(sc, s, m.id, 'promise', b.id, k.id, true)) moves.push({ memberId: m.id, approach: 'promise', billId: b.id, promiseKind: k.id });
      }
    }
  }
  for (const a of sc.actions) {
    if (a.side !== s.playerSide || a.outOfProcedure) continue;
    if (policy === 'greedy' && a.covert) continue; // greedy = 깨끗한 정공법
    if (a.target) {
      for (const b of sc.bills) if (playerCanUse(sc, s, a.id, b.id)) moves.push({ actionId: a.id, billId: b.id });
    } else if (hasOptions(a) && a.recap) {
      // 「내 선택 알리기」 카드(S04 SNS) — 고를 거리마다 따로 한 수
      if (playerCanUse(sc, s, a.id)) for (const o of actionOptions(sc, s, a, s.playerSide)) moves.push({ actionId: a.id, option: o.id });
    } else if (playerCanUse(sc, s, a.id)) {
      // 그 밖의 고를 거리(S01 브리핑 주제·SNS 글) — 카드마다 한 수, greedy는 반응이 클 내용 하나(피로 반영), random은 기본값(덜 쓴 내용)
      if (hasOptions(a)) {
        const val = (o: ReturnType<typeof actionOptions>[number]) => (effectValue(o.effects, s.playerSide) + effectValue(reactionEffects(sc, s, s.playerSide, o.tone ?? a.tone, actorParty(sc, s.playerSide, a.roles, s)), s.playerSide)) / (1 + 0.5 * actionOptionUses(s, a, o));
        const best = actionOptions(sc, s, a, s.playerSide).reduce((x, o) => (val(o) > val(x) ? o : x));
        moves.push(policy === 'greedy' ? { actionId: a.id, option: best.id } : { actionId: a.id });
      } else moves.push({ actionId: a.id });
    }
  }
  return moves;
}

function greedyPick(sc: Scenario, s: GameState, moves: Move[], rng: Rng) {
  const side = s.playerSide;
  const live = (id: string) => s.issues.find((i) => i.id === id)?.heat ?? 0;
  const score = (m: Move) => {
    if ('promiseId' in m) {
      const p = s.promises!.find((x) => x.id === m.promiseId)!;
      return rng.next() + (p.dueDay <= s.day ? 9 : 2);
    }
    if ('memberId' in m) {
      if (!m.billId) return rng.next() * 0.5;
      const member = sc.members!.find((x) => x.id === m.memberId)!;
      const a = sc.memberRules!.approaches.find((x) => x.id === m.approach)!;
      // 엇갈린 방문이면 넘어와도 고민 중에 그친다
      const torn = sc.memberRules!.contested && s.members![member.id].metToday.some((x) => x !== side);
      // 전화: 받을지 모른다 — 관계가 멀면 안 받고, 어디 있는지 알면 회의 중인지도 안다
      const ph = sc.memberRules!.phone;
      const known = whereKnown(sc, s, member);
      const answer = !a.remote || !ph ? 1 : s.members![member.id].rel[side] < ph.minRel ? 0 : known && ph.busyPlaces.includes(memberPlace(sc, s, member, s.clock?.now ?? 0)) ? 0 : known ? 1 : 0.7;
      const p = visitChance(sc, s, side, member, a, m.billId, m.promiseKind) * (torn ? 0.25 : 1) * answer;
      // 어디 있는지 모르면 보좌진에게 먼저 묻는다(그 시간까지)
      const travel = visitCost(sc, s, member, a, true).travel + (known || a.remote ? 0 : sc.memberRules!.annex!.askMinutes);
      if (m.billId === CASE) {
        const gap = Math.abs(caseForecast(sc, s).yes - sc.impeachCase!.passSeats);
        return rng.next() + p * 4 * (gap <= 6 ? 1 : gap <= 15 ? 0.4 : 0.05) - (a.kind === 'promise' ? 1 : 0);
      }
      const bill = sc.bills.find((b) => b.id === m.billId)!;
      // 표가 아슬할 때만 사람을 찾아간다 — 넉넉하거나 가망 없으면 다른 일이 낫다
      const f = forecastBill(s, bill, sc.totalSeats);
      const margin = Math.min(Math.abs(f.vote.yes - f.vote.needed), Math.abs(f.cloture.yes - f.cloture.needed));
      const close = margin <= 4 ? 1 : margin <= 10 ? 0.45 : 0.1;
      return rng.next() + p * (1 + bill.weight[side]) * 1.6 * close - travel / 60 - (a.kind === 'promise' ? 1 : 0);
    }
    if ('talkId' in m) {
      const chosen = m.leaf;
      const last = chosen[chosen.length - 1];
      const pre = chosen.slice(0, -1).reduce((a, c) => a + effectValue(c.effects, side), 0);
      const p = last.odds ?? 1;
      return rng.next() + 2 + (pre + p * effectValue(last.effects, side) + (1 - p) * effectValue(last.failEffects, side)) / 2;
    }
    if ('issueId' in m) {
      const card = sc.issues!.find((i) => i.id === m.issueId)!;
      const r = card.responses[side][m.index];
      // 나를 겨냥한 이슈는 진화, 상대 이슈는 열기가 높을 때만 키움
      return rng.next() + (card.against === side ? (r.resolve ? 3 + live(m.issueId) * 1.5 : 1) : (r.heat ?? 0) > 0 ? 1 : 0);
    }
    const a = sc.actions.find((x) => x.id === m.actionId)!;
    const bill = m.billId ? sc.bills.find((b) => b.id === m.billId) : undefined;
    let v = rng.next();
    // 여론의 결 — 지금 반기는 말이면 더, 꺼리는 말이면 덜
    const opt = m.option ? actionOptions(sc, s, a, side).find((o) => o.id === m.option) : undefined;
    if (buried(s, a)) v -= 5;
    const blind = !!process.env.MOODBLIND; // 여론을 안 보는 greedy — 여론 읽기가 얼마나 득인지 재기
    if (opt && a.recap) v += effectValue(opt.effects, side) / 2 + (blind ? 0 : effectValue(reactionEffects(sc, s, side, opt.tone, actorParty(sc, side, a.roles, s), !!opt.recap), side) / 2);
    else if (!blind) v += effectValue(reactionEffects(sc, s, side, opt?.tone ?? a.tone, actorParty(sc, side, a.roles, s)), side) / 2;
    // 역풍 위험은 되풀이할수록 커진다 — 사람처럼 그만큼 망설인다
    if (a.backfire) {
      const used = s.usedCount?.[a.id] ?? 0;
      v -= Math.min(0.9, a.backfire.chance + 0.1 * used) * a.backfire.effects.reduce((sum, e) => sum + Math.abs(e.delta ?? 0), 0) * 0.4;
    }
    // 양 진영 공통: 언론 주도권에서 밀리면 방송 토론, 중도 신뢰가 낮으면 현장 방문
    const media = s.world.media;
    if (media && a.id.endsWith('_tv') && media[side] < media[side === 'ruling' ? 'opposition' : 'ruling']) v += 4;
    if (a.id.endsWith('_field') && s.parties[side].gauges.centrist < 45) v += 3;
    // 역할 전용 카드 (양 진영 대칭)
    const g = s.parties[side].gauges;
    if (a.id.endsWith('_address') && g.centrist < 55) v += 5;
    if (/_(govparty|faction|council)$/.test(a.id) && g.unity < 65) v += 4;
    if (/_(reshuffle|recruit)$/.test(a.id) && g.centrist < 50) v += 4;
    if (a.id === 'o_coalition' && s.world.allyRelation >= 45) v += 7;
    if (a.id === 'r_cabinetseat' && s.world.allyRelation < 55) v += 7;
    // 상임위: 무거운 법안부터. 정당성이 아슬하면 대가가 있는 수(직권·우회 등)는 아낀다
    if ((a.kind === 'advance' || a.kind === 'hold') && bill) v += 3 + committeeScore(sc, s, a, side, bill.id) / 1.5 - (selfCost(a) > 0 && legitimacyOf(s, side) < 56 ? 10 : 0);
    if (side === 'ruling') {
      if (a.kind === 'schedule') v += 5 + (bill?.weight.ruling ?? 0) + (bill?.centristStance ?? 0) - (bill?.id === 'B3' ? 6 : 0);
      if (a.id === 'r_ally' && s.world.allyRelation < 60) v += 7;
      if (a.id === 'r_briefing' && s.parties.ruling.gauges.centrist < 50) v += 4;
      if (a.kind === 'amend' && bill && bill.centristStance < 0) v += 5 + bill.weight.ruling;
    } else {
      if (a.kind === 'filibuster') v += 5 + (bill?.weight.opposition ?? 0) + (bill?.id === 'B3' ? 4 : 0) - (bill && bill.centristStance > 0 ? 6 : 0);
      if (a.kind === 'persuadeAlly' && s.world.allyRelation >= 45) v += 7;
      if (a.kind === 'amend' && bill && s.bills[bill.id].status !== 'pending') v += 4 + bill.weight.opposition;
      if (a.id === 'o_briefing' && s.parties.opposition.gauges.centrist < 50) v += 4;
      if (a.kind === 'challenge') v += 3;
    }
    // 탄핵 정국: 표가 아슬할 때 표를 움직이는 카드, 정당성이 아슬할 때 정당성·중도 카드
    if (sc.impeachCase && s.impeachCase) {
      const pros = side === sc.impeachCase.prosecutor;
      const live = s.impeachCase.stage === 'draft' || s.impeachCase.stage === 'filed';
      const gap = Math.abs(caseForecast(sc, s).yes - sc.impeachCase.passSeats);
      const partyOf = playerParty(sc, s);
      const legit = legitimacyOf(s, side, partyOf);
      for (const e of a.effects) {
        const d = e.delta ?? 0;
        if (e.path === 'impeachCase.push.yes' || e.path === 'impeachCase.push.no') {
          const mine = (e.path === 'impeachCase.push.yes') === pros;
          if (live) v += d * (mine ? 1 : -1) * (gap <= 15 ? 0.6 : gap <= 30 ? 0.4 : 0.2);
        } else if (e.path === 'self.gauges.centrist' || e.path === 'world.legitimacy.self') v += d * (legit < 55 ? 0.45 : 0.15);
        else if (e.path === 'self.gauges.approval') v += d * 0.2;
        // 바른길당 대표: 당 게이지, 당론은 아직 없을 때 한 번 정한다
        else if (partyOf === 'ally' && e.path.startsWith('ally.gauges.')) v += d * (e.path.endsWith('centrist') ? (legit < 55 ? 0.6 : 0.3) : 0.15);
        else if (e.path === 'impeachCase.allyLine' && live) {
          // 확인한 사유 중 사실이고 심판 대상인 것이 둘 이상이거나 가결이 보이면 찬성, 아니면 불참 — 3일째부터
          const sure = draftedGrounds(sc, s).filter((g) => g.judiciable && caseTruth(s, g.id, side)).length;
          // 사유를 직접 확인할 수 없는 협력정당은 판세(예상 찬성표)를 읽는다
          const want = sure >= 2 || caseForecast(sc, s).yes >= sc.impeachCase!.passSeats - 10 ? 'yes' : 'no';
          // 3일째 전에는 정하지 않는다(다른 카드가 쉬는 날에도 서둘러 정하지 않게)
          v += s.impeachCase.allyLine === want ? -6 : s.day >= 3 ? (e.set === want ? 7 : -2) : -20;
        }
      }
    }
    return v;
  };
  return moves.sort((x, y) => score(y) - score(x))[0];
}

/**
 * 인사청문회 한 수: greedy는 무거운 의혹부터 사실 확인(하루 두 건), 청문회 날 아는 사실부터 질의·해명,
 * 견제 쪽은 흠 2점 이상이면 보고서 거부, 정부 쪽은 흠이 철회 기준 이상이면 철회. 탄핵은 흠이 명분 기준 이상일 때.
 * random은 가끔 아무 칸이나.
 */
function hearingMove(sc: Scenario, s: GameState, policy: Policy, rng: Rng): Command | undefined {
  const h = sc.hearing!;
  if (!s.hearing) return undefined;
  const me = s.playerSide;
  const step = hearingStep(sc, s);
  const cands: Command[] = [];
  for (const n of h.nominees) {
    const st = s.hearing.nominees[n.id];
    for (const d of n.doubts) {
      if (step === 'probe' && canProbe(sc, s, n.id, d.id)) cands.push({ type: 'hearingProbe', nomineeId: n.id, doubtId: d.id });
      if (step === 'focus' && canFocus(sc, s, n.id, d.id)) cands.push({ type: 'hearingFocus', nomineeId: n.id, doubtId: d.id });
    }
    for (const adopt of [true, false]) if (canReport(sc, s, n.id)) cands.push({ type: 'hearingReport', nomineeId: n.id, adopt });
    for (const appoint of [true, false]) if (canDecide(sc, s, n.id, appoint) && (appoint || st.stage !== 'appointed' || policy === 'greedy')) cands.push({ type: 'hearingDecide', nomineeId: n.id, appoint });
    if (canImpeach(sc, s, n.id)) cands.push({ type: 'impeach', nomineeId: n.id });
  }
  if (canRally(sc, s)) cands.push({ type: 'impeachRally' });
  if (!cands.length) return undefined;
  if (policy === 'random') return rng.chance(0.2) ? cands[Math.floor(rng.next() * cands.length)] : undefined;
  const probes = s.log.filter((l) => l.day === s.day && l.side === me && /검증팀|사전 검증/.test(l.text) && l.text.startsWith('(비공개)')).length;
  for (const n of h.nominees) {
    const st = s.hearing.nominees[n.id];
    const v = st.verdict ?? 0;
    if (step === 'probe' && probes < 2) {
      const d = probeNext(sc, s, me, n.id);
      if (d && canProbe(sc, s, n.id, d)) return { type: 'hearingProbe', nomineeId: n.id, doubtId: d };
    }
    if (step === 'focus') for (const d of focusOrder(sc, s, me, n.id)) if (canFocus(sc, s, n.id, d)) return { type: 'hearingFocus', nomineeId: n.id, doubtId: d };
    if (canReport(sc, s, n.id)) return { type: 'hearingReport', nomineeId: n.id, adopt: v < 2 };
    if (step === 'decide' && st.stage === 'heard' && canDecide(sc, s, n.id, true)) return { type: 'hearingDecide', nomineeId: n.id, appoint: v < h.withdrawAt };
    if (canImpeach(sc, s, n.id) && v >= h.impeachment!.causeAt) return { type: 'impeach', nomineeId: n.id };
    if (st.stage === 'appointed' && s.hearing.impeach?.nomineeId === n.id && !s.hearing.impeach.result && canDecide(sc, s, n.id, false)) {
      const f = impeachForecast(sc, s);
      if (f.yes >= f.needed - 3) return { type: 'hearingDecide', nomineeId: n.id, appoint: false };
    }
  }
  return canRally(sc, s) ? { type: 'impeachRally' } : undefined;
}

/**
 * 탄핵 정국: greedy 소추 측은 판단 대상 사유 중 그럴듯한 것(G1~G3)을 넣고 나머지는 사실 확인 뒤에만, 2일째 발의,
 * 예상 찬성이 넉넉하거나 마지막 밤이면 표결. 변론은 사실로 확인된 사유에. greedy 방어 측은 표결 밤마다 지연, 변론은 사실인 사유부터.
 * random은 가끔 아무 칸이나.
 */
function caseMove(sc: Scenario, s: GameState, policy: Policy, rng: Rng): Command | undefined {
  const cfg = sc.impeachCase!;
  if (!s.impeachCase) return undefined;
  const me = s.playerSide;
  const st = s.impeachCase;
  const cands: Command[] = [];
  for (const g of cfg.grounds) {
    for (const on of [true, false]) if (canDraft(sc, s, g.id, on)) cands.push({ type: 'caseDraft', groundId: g.id, on });
    if (canCaseProbe(sc, s, g.id)) cands.push({ type: 'caseProbe', groundId: g.id });
    if (canArgue(sc, s, g.id)) cands.push({ type: 'caseArgue', groundId: g.id });
  }
  if (canFile(sc, s)) cands.push({ type: 'caseFile' });
  if (canCall(sc, s)) cands.push({ type: 'caseCall' });
  if (canDelay(sc, s)) cands.push({ type: 'caseDelay' });
  if (!cands.length) return undefined;
  if (policy === 'random') return rng.chance(0.25) ? cands[Math.floor(rng.next() * cands.length)] : undefined;
  if (me === cfg.prosecutor) {
    if (st.stage === 'draft') {
      const unknown = cfg.grounds.find((g) => g.judiciable && g.truthChance < 0.5 && canCaseProbe(sc, s, g.id));
      if (unknown) return { type: 'caseProbe', groundId: unknown.id };
      const want = cfg.grounds.find((g) => g.judiciable && !st.grounds[g.id].drafted && (g.truthChance >= 0.5 || caseTruth(s, g.id, me)) && canDraft(sc, s, g.id, true));
      if (want) return { type: 'caseDraft', groundId: want.id, on: true };
      if (canFile(sc, s)) return { type: 'caseFile' };
      return undefined;
    }
    if (canCall(sc, s) && (caseForecast(sc, s).yes >= cfg.passSeats + 4 || s.day >= lastVoteNight(sc, s)!)) return { type: 'caseCall' };
    if (st.stage === 'passed') {
      const g = draftedGrounds(sc, s).find((x) => x.judiciable && caseTruth(s, x.id, me) === undefined && canCaseProbe(sc, s, x.id));
      if (g) return { type: 'caseProbe', groundId: g.id };
      const a = draftedGrounds(sc, s).filter((x) => caseTruth(s, x.id, me) && canArgue(sc, s, x.id)).sort((x, y) => y.severity - x.severity)[0];
      if (a) return { type: 'caseArgue', groundId: a.id };
    }
    return undefined;
  }
  if (canDelay(sc, s)) return { type: 'caseDelay' };
  if (st.stage === 'passed') {
    const a = draftedGrounds(sc, s).filter((x) => canArgue(sc, s, x.id)).sort((x, y) => (st.grounds[y.id].truth ? y.severity : 0.5) - (st.grounds[x.id].truth ? x.severity : 0.5))[0];
    if (a && (st.grounds[a.id].truth || st.grounds[a.id].defense === 0)) return { type: 'caseArgue', groundId: a.id };
  }
  return undefined;
}

const DAYS: Record<number, string[]> = {};
/** FEEL=1: 한 판에 플레이어가 내린 명령(종류·카드별)과 새로 뜬 기록 글자 수 — 플레이 시간·되풀이 점검 */
const FEEL: { cmds: Record<string, number>; perGame: Record<string, number>[]; chars: number; logs: number; events: number; eventChars: number; apLeft: number } = { cmds: {}, perGame: [], chars: 0, logs: 0, events: 0, eventChars: 0, apLeft: 0 };
let feelGame: Record<string, number> = {};
/** FEEL: 판마다 화면에 뜬 사건·회의 장면 — 같은 글을 몇 번 보나 */
let feelSeen: Record<string, number> = {};
const FEEL_SEEN: Record<string, number>[] = [];
function reduce(sc: Scenario, s: GameState, c: Command): GameState {
  if (process.env.FEEL && c.type === 'endStrategy' && s.phase === 'strategy') FEEL.apLeft += s.ap;
  const n = reduce0(sc, s, c);
  if (!process.env.FEEL || n === s) return n;
  const c2 = c as Command & { actionId?: string; talkId?: string; memberId?: string; approach?: string };
  const key = c.type === 'act' ? `act:${c2.actionId}` : c.type === 'talk' ? `talk:${c2.talkId}` : c.type === 'visit' ? `visit:${c2.approach}` : c.type;
  feelGame[key] = (feelGame[key] ?? 0) + 1;
  for (const l of n.log.slice(s.log.length)) { FEEL.chars += l.text.length; FEEL.logs++; }
  if (n.currentEventId && n.currentEventId !== s.currentEventId) {
    const ev = sc.events.find((e) => e.id === n.currentEventId);
    FEEL.events++;
    feelSeen[`사건 ${n.currentEventId}`] = (feelSeen[`사건 ${n.currentEventId}`] ?? 0) + 1;
    FEEL.eventChars += (ev?.body[n.playerSide] ?? '').length + (ev?.choices[n.playerSide] ?? []).reduce((a, x) => a + x.label.length, 0);
  }
  if (n.meeting && n.meeting.sceneId !== s.meeting?.sceneId) feelSeen[`장면 ${n.meeting.sceneId}`] = (feelSeen[`장면 ${n.meeting.sceneId}`] ?? 0) + 1;
  return n;
}
/** 장별 측정: 결정 수(저녁 넘기기 제외), 장이 끝난 때의 4분면 */
const CH: { dec: number[]; q: Record<string, number>[]; goals: Record<string, number>[] } = { dec: [], q: [], goals: [] };
function playOnce(sc: Scenario, side: Side, policy: Policy, seed: number, role?: string) {
  const rng = new Rng(seed * 7919);
  let s = createGame(sc, side, seed, { role });
  let lastCh = -1;
  feelGame = {};
  feelSeen = {};
  for (let guard = 0; guard < 600 && s.phase !== 'ended'; guard++) {
    const ci = s.chapter?.index ?? 0;
    if (s.phase !== 'evening') CH.dec[ci] = (CH.dec[ci] ?? 0) + 1;
    if (s.phase === 'interlude' && lastCh !== ci) {
      lastCh = ci;
      const q = quadrantOf(performanceOf(sc, s, side), legitimacyOf(s, side));
      (CH.q[ci] ??= {})[q] = (CH.q[ci][q] ?? 0) + 1;
      for (const g of s.chapter?.report?.goals[side] ?? []) (CH.goals[ci] ??= {})[g.text] = (CH.goals[ci][g.text] ?? 0) + (g.met ? 1 : 0);
    }
    if (s.phase === 'prologue') {
      // 서장: greedy는 무거운 법안을, random은 아무거나 셋. 원 구성 태도는 둘 다 무작위(모든 결과를 재 보려고)
      const cands = priorityCandidates(sc, side).map((b) => b.id);
      const pick = policy === 'greedy' ? aiPriorities(sc, side) : [...cands].sort(() => rng.next() - 0.5).slice(0, sc.prologue!.priorities.count);
      const n = sc.prologue!.chairs.choices[side].length;
      s = reduce(sc, s, { type: 'prologue', priorities: pick, chair: Math.floor(rng.next() * n) });
    } else if (s.phase === 'morning' && !s.currentEventId && s.briefs?.length) {
      // 법안 보고: greedy는 무게가 큰 법안일수록 강하게(0 밀자·저지 / 1 수정 / 2 지켜보기)
      const billId = s.briefs[0];
      const bill = sc.bills.find((b) => b.id === billId)!;
      const w = bill.weight[side];
      const n = sc.briefing![side].choices.length;
      // greedy: 논쟁 법안은 수정으로, 무게 있는 법안은 정면으로, 가벼운 건 지켜본다
      const smart = bill.amendment && bill.centristStance < 0 ? 1 : side === 'ruling' && bill.centristStance <= -2 ? 2 : w >= 2 ? 0 : w === 1 ? (side === 'ruling' ? 0 : 1) : 2;
      const index = policy === 'greedy' ? Math.min(n - 1, smart) : Math.floor(rng.next() * n);
      s = reduce(sc, s, { type: 'brief', billId, index });
    } else if (s.phase === 'morning') {
      const ev = sc.events.find((e) => e.id === s.currentEventId)!;
      const opts = ev.choices[side]!;
      // 아침 사건은 예전처럼 아무거나 — 다만 greedy는 「🧭 오늘 여론」이 꺼리는 말은 피한다
      const ok = opts.map((o, i) => i).filter((i) => policy !== 'greedy' || !!process.env.MOODBLIND || !['miss', 'stale'].includes(verdictOf(sc, s, side, opts[i].tone, playerParty(sc, s))));
      const pool = ok.length ? ok : opts.map((_, i) => i);
      const index = pool[Math.floor(rng.next() * pool.length)];
      s = reduce(sc, s, { type: 'chooseEvent', index });
    } else if (s.phase === 'strategy' && s.meeting) {
      // 회의 장면: greedy는 효과 + 맡길 뉴스 이슈 건당 값, random은 아무거나
      const x = sceneById(sc, s.meeting.sceneId)!;
      const open = x.choices.map((c, i) => ({ c, i })).filter(({ c }) => sceneChoiceOpen(sc, s, c));
      const val = ({ c }: { c: (typeof x.choices)[number] }) =>
        effectValue(c.effects, side) + (c.delegate ?? []).reduce((n, k) => n + delegateCount(sc, s, k) * 2.5, 0);
      const pick = policy === 'random' ? open[Math.floor(rng.next() * open.length)] : open.reduce((a, b) => (val(b) > val(a) ? b : a));
      s = reduce(sc, s, { type: 'meeting', index: pick.i });
    } else if (s.phase === 'strategy' && s.director?.live && !(policy === 'random' && rng.chance(0.3))) {
      // 돌발: greedy는 이로운 쪽(시간 값 포함), random은 아무거나(가끔 답하지 않고 넘김)
      const c = sc.surprises!.find((x) => x.id === s.director!.live!.id)!;
      const opts = c.choices[side];
      const val = (i: number) => effectValue(opts[i].effects, side) + (process.env.MOODBLIND ? 0 : effectValue(reactionEffects(sc, s, side, opts[i].tone, playerParty(sc, s)), side)) - (opts[i].minutes ?? 0) / 90 + rng.next() * 0.1;
      let index = policy === 'random' ? Math.floor(rng.next() * opts.length) : 0;
      if (policy === 'greedy') opts.forEach((_, i) => { if (val(i) > val(index)) index = i; });
      const t = reduce(sc, s, { type: 'answerSurprise', index });
      if (t === s) s = reduce(sc, s, { type: 'endStrategy' });
      else s = t;
    } else if (s.phase === 'strategy' && (() => {
      // 스캔들: greedy는 먼저 사실 확인, 그다음 진실에 맞는 대응(사실이면 사과·공세, 아니면 해명·신중). random은 가끔 아무 대응(⚠ 은폐 제외)
      for (const x of activeScandals(s)) {
        const opts = optionsFor(sc, x, side).filter((o) => !o.outOfProcedure);
        let pick: string | undefined;
        if (policy === 'greedy') {
          if (canScandal(sc, s, side, x.id, CHECK)) pick = CHECK;
          else if (x.checked.includes(side)) pick = roleIn(x, side) === 'defend' ? (x.truth ? 'apologize' : 'rebut') : x.truth ? 'press' : 'restrain';
        } else if (rng.chance(0.3)) pick = rng.chance(0.3) ? CHECK : opts[Math.floor(rng.next() * opts.length)].id;
        if (pick && canScandal(sc, s, side, x.id, pick)) {
          s = reduce(sc, s, { type: 'scandal', arcId: x.id, option: pick });
          return true;
        }
      }
      return false;
    })()) {
      continue;
    } else if (s.phase === 'strategy' && sc.byElection && (() => {
      // 재보궐 유세: greedy는 판세가 가장 팽팽한 권역부터 하루 두 번, random은 가끔 아무 데나
      const today = s.byElection?.today[side].length ?? 0;
      const open = sc.byElection!.seats.filter((x) => canCampaign(sc, s, x.region));
      if (!open.length) return false;
      const x = policy === 'greedy'
        ? today < 2 ? open.sort((a, b) => Math.abs(rulingWinChance(sc, s, a) - 0.5) - Math.abs(rulingWinChance(sc, s, b) - 0.5))[0] : undefined
        : rng.chance(0.2) ? open[Math.floor(rng.next() * open.length)] : undefined;
      if (!x) return false;
      s = reduce(sc, s, { type: 'campaign', region: x.region });
      return true;
    })()) {
      continue;
    } else if (s.phase === 'strategy' && sc.budget && (() => {
      // 예산 협상: greedy는 하루 두 수까지 합의를 향해(budgetChoice), random은 가끔 아무 항목이나
      const n = s.log.filter((l) => l.day === s.day && l.side === side && l.text.includes('협상단')).length;
      let c: { askId: string; put: boolean } | undefined;
      if (policy === 'greedy') c = n < 2 ? budgetChoice(sc, s, side) : undefined;
      else if (rng.chance(0.15)) {
        const all = sc.budget!.asks.flatMap((a) => [{ askId: a.id, put: true }, { askId: a.id, put: false }]).filter((x) => canMoveBudget(sc, s, x.askId, x.put));
        c = all.length ? all[Math.floor(rng.next() * all.length)] : undefined;
      }
      if (!c || !canMoveBudget(sc, s, c.askId, c.put)) return false;
      s = reduce(sc, s, { type: 'budget', ...c });
      return true;
    })()) {
      continue;
    } else if (s.phase === 'strategy' && sc.hearing && (() => {
      const c = hearingMove(sc, s, policy, rng);
      if (!c) return false;
      const next = reduce(sc, s, c);
      if (next === s) return false;
      s = next;
      return true;
    })()) {
      continue;
    } else if (s.phase === 'strategy' && sc.impeachCase && (() => {
      const c = caseMove(sc, s, policy, rng);
      if (!c) return false;
      const next = reduce(sc, s, c);
      if (next === s) return false;
      s = next;
      return true;
    })()) {
      continue;
    } else if (s.phase === 'strategy') {
      const moves = legalMoves(sc, s, policy);
      if (moves.length === 0 || (policy === 'random' && rng.chance(0.15))) {
        s = reduce(sc, s, { type: 'endStrategy' });
        continue;
      }
      // random: 의원 방문 선택지가 수백 개라 고르게 뽑으면 방문만 하게 된다 — 방문은 4번에 1번꼴로
      const visits = moves.filter((x) => 'memberId' in x || 'promiseId' in x);
      const others = moves.filter((x) => !('memberId' in x || 'promiseId' in x));
      const pool = !visits.length ? others : !others.length || rng.chance(0.25) ? visits : others;
      const m = policy === 'random' ? pool[Math.floor(rng.next() * pool.length)] : greedyPick(sc, s, moves, rng);
      if (sc.clock) {
        // 시간 모드: 마감이 있는 일(상정·필버)을 이 일 뒤로 미루면 못 하게 될 때, greedy는 마감 일부터
        const costOf = (x: Move): TimeCost => 'talkId' in x ? talkCost(sc, s, sc.talks!.find((t) => t.id === x.talkId)!)
          : 'issueId' in x ? issueCost(sc, s, sc.issues!.find((i) => i.id === x.issueId)!.responses[side][x.index])
          : 'memberId' in x ? (() => { const mm = sc.members!.find((y) => y.id === x.memberId)!; const c = visitCost(sc, s, mm, sc.memberRules!.approaches.find((a) => a.id === x.approach)!, true); const ask = whereKnown(sc, s, mm) || sc.memberRules!.approaches.find((a) => a.id === x.approach)!.remote ? 0 : sc.memberRules!.annex!.askMinutes; return { ...c, total: c.total + ask }; })()
          : 'promiseId' in x ? (() => { const p = s.promises!.find((y) => y.id === x.promiseId)!; return keepCost(sc, s, promiseKindsFor(sc, side).find((k) => k.id === p.kind)!); })()
          : actionCost(sc, s, sc.actions.find((a) => a.id === x.actionId)!);
        const dl = (x: Move) => ('actionId' in x ? deadlineOf(sc, sc.actions.find((a) => a.id === x.actionId)!.kind) : undefined);
        if (policy === 'greedy' && dl(m) === undefined) {
          const urgent = moves.find((x) => { const d = dl(x); return d !== undefined && s.clock!.now + costOf(m).total + costOf(x).total > d; });
          if (urgent) {
            s = reduce(sc, s, { type: 'act', ...(urgent as { actionId: string; billId?: string }) });
            continue;
          }
        }
        // 이 일 때문에 빠지게 될 일정이 있으면 greedy는 먼저 일정에 간다, random은 반반
        const cost = costOf(m);
        const next = upcomingSlots(sc, s).find((f) => canAttend(sc, s, f));
        if (next && wouldMiss(sc, s, cost).some((f) => f.id === next.id) && (policy === 'greedy' || rng.chance(0.5))) {
          s = reduce(sc, s, { type: 'attend', slotId: next.id });
          continue;
        }
      }
      const cmd: Command = 'talkId' in m ? { type: 'talk', talkId: m.talkId, path: m.path } : 'issueId' in m ? { type: 'respondIssue', ...m }
        : 'memberId' in m ? { type: 'visit', ...m } : 'promiseId' in m ? { type: 'keepPromise', promiseId: m.promiseId } : { type: 'act', ...m };
      // 어디 있는지 모르는 의원: 보좌진에게 먼저 묻고 찾아간다. 둘 다 안 되면 오늘은 접는다
      if ('memberId' in m && !sc.memberRules!.approaches.find((x) => x.id === m.approach)!.remote && !whereKnown(sc, s, sc.members!.find((x) => x.id === m.memberId)!)) {
        const asked = reduce(sc, s, { type: 'askAide', memberId: m.memberId });
        if (asked === s) {
          s = reduce(sc, s, { type: 'endStrategy' });
          continue;
        }
        s = asked;
      }
      s = reduce(sc, s, cmd);
    } else if (s.phase === 'evening') {
      if (process.env.DAYS) (DAYS[s.day] ??= []).push(`${s.parties[side].gauges.centrist}|${s.world.legitimacy[side]}|${Object.values(s.bills).filter((b) => b.status === 'passed').length}`);
      s = reduce(sc, s, { type: 'nextDay' });
    } else if (s.phase === 'interlude') {
      if (s.chapter!.index === 0 && sc.committee) s.flags.ch1Ready = sc.bills.filter((b) => s.bills[b.id].known !== false && floorReady(sc, s.bills[b.id])).length;
      const n = sc.chapters![s.chapter!.index].transition![side].choices.length;
      s = reduce(sc, s, { type: 'chooseTransition', index: Math.floor(rng.next() * n) });
    }
  }
  if (process.env.FEEL) { FEEL.perGame.push(feelGame); FEEL_SEEN.push(feelSeen); }
  const last = (sc.chapters?.length ?? 0) - 1;
  if (s.chapter?.report && s.chapter.index === last && lastCh !== last) {
    for (const g of s.chapter.report.goals[side]) (CH.goals[last] ??= {})[g.text] = (CH.goals[last][g.text] ?? 0) + (g.met ? 1 : 0);
  }
  return s;
}

/** 시계 모드 greedy: 들어가기 → 개의 준비 → 의원 모으기 → 문 지키기 순. 선 넘는 카드는 쓰지 않는다 */
const NIGHT_PRIORITY = ['to_chamber_o', 'to_chamber_r', 'enter_gate', 'climb_fence', 'go_assembly', 'safe_leave', 'hq_leave', 'resolution', 'speaker', 'whip_o', 'guide_o', 'cross_r', 'whip_r', 'guide_r', 'barricade', 'staff_door', 'cross_o', 'calm_crowd', 'sns_alert', 'call_staff', 'live_chamber',
  'c_go', 'c_enter', 'c_chain', 'c_stand', 'c_talk', 'c_lane', 'c_lift', 'c_live', 'c_sns', 'c_call', 'c_chant', 'c_supply',
  'm_push', 'm_convene', 'm_statement', 'm_object', 'm_record', 'm_calls_min', 'm_defense', 'm_calls_mp', 'm_to_office',
  'k_ammo', 'k_ask', 'k_brief', 'k_stall', 'k_go', 'k_radio', 'k_hold', 'k_talk'];

function playNight(sc: Scenario, side: Side, policy: Policy, seed: number, role?: string) {
  const rng = new Rng(seed * 31);
  let s = createGame(sc, side, seed, { role });
  const rank = (id: string) => (NIGHT_PRIORITY.includes(id) ? NIGHT_PRIORITY.indexOf(id) : 99);
  for (let guard = 0; guard < 300 && s.phase !== 'ended'; guard++) {
    const pending = s.night!.pending[0];
    if (pending) {
      const n = beatChoices(sc.night!.beats.find((b) => b.id === pending)!, s).length;
      s = reduce(sc, s, { type: 'nightChoose', index: policy === 'greedy' ? 0 : Math.floor(rng.next() * n) });
      continue;
    }
    const acts = nightActions(sc, s).filter((a) => !a.outOfProcedure);
    if (policy === 'random') {
      const a = acts[Math.floor(rng.next() * acts.length)];
      const open = a?.options ? openOptions(a, s) : [];
      s = !acts.length || rng.chance(0.15) ? reduce(sc, s, { type: 'nightWait' }) : reduce(sc, s, { type: 'nightAct', actionId: a.id, option: a.options ? open[Math.floor(rng.next() * open.length)] : undefined });
    } else {
      // 고를 거리가 있는 카드는 아직 덜 쓴 글(반응 배율이 가장 큰 것)로, 다 시들었으면(배율 < 0.5) 건너뛴다
      const best = (x: (typeof acts)[number]) => (x.options ? Math.max(...openOptions(x, s).map((i) => optionScale(x, i, s.night!))) : 1);
      const a = acts.filter((x) => best(x) >= 0.5).sort((x, y) => rank(x.id) - rank(y.id))[0];
      const opt: number | undefined = a?.options ? openOptions(a, s).filter((i) => (a.options![i].effects.find((e) => e.path === 'night.tracks.conduct')?.delta ?? 0) >= 0).sort((i, j) => optionScale(a, j, s.night!) - optionScale(a, i, s.night!))[0] : undefined;
      s = a ? reduce(sc, s, { type: 'nightAct', actionId: a.id, option: opt }) : reduce(sc, s, { type: 'nightWait' });
    }
  }
  return s;
}

function simulateNight(sc: Scenario) {
  for (const r of sc.roles ?? []) {
    for (const policy of ['random', 'greedy'] as Policy[]) {
      const result: Record<string, number> = {};
      const dist: Record<string, number> = {};
      let at = 0;
      let passed = 0;
      let liftAt = 0;
      let lifted = 0;
      for (let i = 1; i <= N; i++) {
        const s = playNight(sc, r.side, policy, i, r.id);
        result[s.night!.result!] = (result[s.night!.result!] ?? 0) + 1;
        const title = sc.endings.find((e) => e.id === s.ending!.endingId)!.title;
        dist[title] = (dist[title] ?? 0) + 1;
        if (s.night!.votedAt !== undefined) { at += s.night!.votedAt!; passed++; }
        if (s.night!.result === 'lifted') { liftAt += s.night!.clock; lifted++; }
      }
      const pct = (v: number) => `${((v / N) * 100).toFixed(1)}%`;
      console.log(`\n[${r.side} · ${r.title} / ${policy}] 가결 ${pct(passed)}${lifted ? ` · 해제 ${pct(lifted)} (평균 ${clockLabel(sc.night!, liftAt / lifted)})` : ''} · 봉쇄 ${pct(result.sealed ?? 0)} · 무산 ${pct(result.timeout ?? 0)} · 평균 가결 ${passed ? clockLabel(sc.night!, at / passed) : '-'}`);
      for (const [k, v] of Object.entries(dist).sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(20)} ${pct(v)}`);
    }
  }
}

// 두 번째 인자로 모드를 고를 수 있다: npm run simulate -- 1000 student
const MODE = process.argv[3] as GameMode | undefined;
// NO_SURPRISES=1 이면 돌발을 끄고 돌린다 — 돌발이 승률에 주는 영향 비교용
const variants0 = scenarios.filter((s) => !process.env.SCEN || s.id.startsWith(process.env.SCEN)).flatMap((s) => scenarioModes(s.id).filter((m) => !MODE || m === MODE).map((m) => getScenario(s.id, m)))
  .map((sc) => (process.env.NO_SURPRISES ? { ...sc, director: undefined } : sc))
  // SOFTCAP=40: 높을수록 오르기 어렵다 기준을 바꿔 비교
  .map((sc) => (process.env.SOFTCAP ? { ...sc, softCap: { from: Number(process.env.SOFTCAP), power: Number(process.env.SOFTPOW ?? 1) } } : sc))
  // SOFTFLOOR=30 SOFTFLOORPOW=2: 낮을수록 덜 떨어진다 바닥을 바꿔 비교
  .map((sc) => (process.env.SOFTFLOOR ? { ...sc, softFloor: { from: Number(process.env.SOFTFLOOR), power: Number(process.env.SOFTFLOORPOW ?? 1) } } : sc))
  .map((sc) => (process.env.OPAR ? { ...sc, oppositionPar: Number(process.env.OPAR) } : sc))
  .map((sc) => (process.env.RPAR ? { ...sc, rulingPar: Number(process.env.RPAR) } : sc))
  .map((sc) => (process.env.STRUCK ? { ...sc, struckCredit: Number(process.env.STRUCK) } : sc))
  // LEGITR=50 LEGITO=60: 시작 정당성을 바꿔 비교
  .map((sc) => (process.env.LEGITR || process.env.LEGITO ? { ...sc, world: { ...sc.world, legitimacy: { ruling: Number(process.env.LEGITR ?? sc.world.legitimacy.ruling), opposition: Number(process.env.LEGITO ?? sc.world.legitimacy.opposition) } } } : sc))
  .map((sc) => (process.env.NOCONTEST && sc.memberRules ? { ...sc, memberRules: { ...sc.memberRules, contested: false } } : sc));
// NOCM=1: 상임위·서장을 끈 판과 비교
const variants = process.env.NOCM ? variants0.map((v) => ({ ...v, committee: undefined, prologue: undefined })) : process.env.NOPRO ? variants0.map((v) => ({ ...v, prologue: undefined })) : process.env.NOCOMM ? variants0.map((v) => ({ ...v, committee: undefined })) : variants0;

// TRACE=역할id 이면 그 역할 greedy 한 판의 기록을 시각과 함께 찍고 끝낸다: TRACE=r_floor npm run simulate -- 1 adult
if (process.env.TRACE) {
  const sc = variants[0];
  const role = sc.roles?.find((r) => r.id === process.env.TRACE);
  const s = playOnce(sc, role?.side ?? 'ruling', (process.env.POLICY as Policy) ?? 'greedy', Number(process.env.SEED ?? 1), role?.id);
  for (const l of s.log) console.log(`D${l.day} ${l.at !== undefined ? hhmm(l.at) : '     '} ${l.side === s.playerSide ? '★' : ' '} ${l.text}`);
  console.log(s.ending);
  process.exit(0);
}

for (const sc of variants) {
  console.log(`\n=== ${sc.title}${sc.mode && sc.mode !== 'standard' ? ` [${sc.mode}]` : ''} (${N}판씩) ===`);
  if (sc.night) {
    simulateNight(sc);
    continue;
  }
  const hh: Record<string, number> = {};
  const runs: { side: Side; role?: string; label: string }[] = sc.roles
    ? sc.roles.filter((r) => !process.env.ROLES || process.env.ROLES.split(',').includes(r.id)).map((r) => ({ side: r.side, role: r.id, label: `${r.side} · ${r.title}` }))
    : sc.playableSides.map((side) => ({ side, label: side }));
  for (const { side, role, label } of runs) {
    PARTY = sc.roles?.find((r) => r.id === role)?.party;
    for (const policy of ['random', 'greedy'] as Policy[]) {
      const dist: Record<string, number> = {};
      let perf = 0;
      let legit = 0;
      let passed = 0;
      let surprises = 0;
      let requests = 0;
      let scand = 0;
      let covered = 0;
      let missed = 0;
      const diag: Record<string, number> = {};
      let ready1 = 0;
      const chairs: Record<string, number> = {};
      const byHit = { with: [0, 0], without: [0, 0] }; // [HH, 판]
      let byWins = 0;
      const budget: Record<string, number> = {};
      let byMajor = 0;
      const hear: Record<string, number> = {};
      const cs: Record<string, number> = {};
      for (let i = 1; i <= N; i++) {
        const s = playOnce(sc, side, policy, i, role);
        const e = s.ending!;
        scand += s.scandals?.length ?? 0;
        covered += s.scandals?.filter((x) => x.exposed).length ?? 0;
        if (process.env.DIAG) {
          diag['정당성점수'] = (diag['정당성점수'] ?? 0) + s.world.legitimacy[side];
          diag['중도'] = (diag['중도'] ?? 0) + s.parties[side].gauges.centrist;
          for (const a of sc.actions) if (a.kind === 'advance' || a.kind === 'hold' || a.id.endsWith('_solo') || a.kind === 'schedule') {
            const k = `${a.id}`;
            diag[k] = (diag[k] ?? 0) + s.log.filter((l) => l.text.includes(a.label)).length;
          }
          diag['usedCount'] = 0;
          for (const [k, v] of Object.entries(s.usedCount ?? {})) if (sc.actions.find((x) => x.id === k)?.side === side) diag[`g:${k}`] = (diag[`g:${k}`] ?? 0) + v;
        }
        missed += (s.priorities?.[side] ?? []).filter((id) => priorityMissed(s, side, id)).length;
        byWins += Number(s.flags[`byWins_${side}`] ?? 0);
        if (s.budget?.result) budget[`${s.budget.result}${s.flags.budgetOnTime ? '(기한 내)' : ''}`] = (budget[`${s.budget.result}${s.flags.budgetOnTime ? '(기한 내)' : ''}`] ?? 0) + 1;
        if (Number(s.flags[`byWins_${side}`] ?? 0) >= 3) byMajor++;
        if (s.hearing) {
          const add = (k: string) => (hear[k] = (hear[k] ?? 0) + 1);
          for (const st of Object.values(s.hearing.nominees)) {
            add(st.stage === 'withdrawn' ? '철회·경질' : st.forced ? '보고서 없이 임명' : '임명');
            hear['흠'] = (hear['흠'] ?? 0) + (st.verdict ?? 0);
          }
          if (s.hearing.inquiry) add('국정조사 요구');
          if (s.hearing.impeach) add(`탄핵 ${s.hearing.impeach.result}${s.hearing.impeach.court ? `·${s.hearing.impeach.court}` : ''}`);
        }
        if (s.impeachCase) {
          const add = (k: string) => (cs[k] = (cs[k] ?? 0) + 1);
          add(`${s.impeachCase.stage}${s.impeachCase.court ? `·${s.impeachCase.court}` : ''}`);
          if (s.impeachCase.yes !== undefined) cs['찬성표'] = (cs['찬성표'] ?? 0) + s.impeachCase.yes;
          cs['여당 의석'] = (cs['여당 의석'] ?? 0) + s.parties.ruling.seats;
          cs['야당 의석'] = (cs['야당 의석'] ?? 0) + s.parties.opposition.seats;
          cs['바른길당 의석'] = (cs['바른길당 의석'] ?? 0) + s.parties.ally.seats;
          if (s.impeachCase.allyLine) cs[`당론 ${s.impeachCase.allyLine}`] = (cs[`당론 ${s.impeachCase.allyLine}`] ?? 0) + 1;
          if (s.impeachCase.crossed?.[side]) add('⚠');
        }
        ready1 += Number(s.flags.ch1Ready ?? 0);
        if (s.committee) {
          const k = Object.entries(s.committee.chairs).map(([c, v]) => `${c}:${v === 'ruling' ? 'R' : 'O'}`).join(' ');
          chairs[k] = (chairs[k] ?? 0) + 1;
        }
        const n = s.director?.seen.length ?? 0;
        surprises += n;
        requests += Object.keys(s.director?.requestSeen ?? {}).length;
        const bucket = n ? byHit.with : byHit.without;
        bucket[1]++;
        if (e.quadrant === 'HH') bucket[0]++;
        const title = sc.endings.find((x) => x.id === e.endingId)!.title;
        dist[`${e.quadrant} ${title}`] = (dist[`${e.quadrant} ${title}`] ?? 0) + 1;
        perf += e.performance;
        if (process.env.HHDIAG && s.impeachCase) { const k = `${e.quadrant} ${s.impeachCase.allyLine ?? '-'}/${s.impeachCase.court ?? s.impeachCase.stage}/${s.parties.ally.seats}석 p${e.performance} l${e.legitimacy}`; diag[k] = (diag[k] ?? 0) + 1; }
        if (process.env.ELECDIAG && s.impeachCase) { const st = s.impeachCase.stage; const k = st === "passed" ? `passed·${s.impeachCase.court ?? "-"}` : st; const e2 = (s as any).election; (globalThis as any).ED ??= {}; const d = ((globalThis as any).ED[`${label}/${policy}/${k}`] ??= { n: 0, r: 0, o: 0, a: 0, ra: 0, oa: 0, rl: 0, ol: 0 }); d.n++; d.r += s.parties.ruling.seats; d.o += s.parties.opposition.seats; d.a += s.parties.ally.seats; d.ra += s.parties.ruling.gauges.approval; d.oa += s.parties.opposition.gauges.approval; d.rl += s.world.legitimacy.ruling; d.ol += s.world.legitimacy.opposition; d.py = (d.py ?? 0) + s.impeachCase.push.yes; d.pn = (d.pn ?? 0) + s.impeachCase.push.no; d.mem = (d.mem ?? 0) + caseMemberSwing(sc, s); d.yes = (d.yes ?? 0) + (s.impeachCase.yes ?? 0); }
        legit += e.legitimacy;
        passed += Object.values(s.bills).filter((b) => b.status === 'passed' && !b.struck).length;
      }
      if (policy === 'greedy') hh[label] = Object.entries(dist).filter(([k]) => k.startsWith('HH')).reduce((a, [, v]) => a + v, 0) / N;
      console.log(`\n[${label} / ${policy}] 평균 성과 ${(perf / N).toFixed(1)} · 정당성 ${(legit / N).toFixed(1)} · 통과 법안 ${(passed / N).toFixed(2)}개`);
      if (process.env.DAYS) {
        console.log('  날짜별 중도|정당성|통과: ' + Object.entries(DAYS).map(([d, v]) => `D${d} ` + [0, 1, 2].map((k) => (v.reduce((a, x) => a + Number(x.split('|')[k]), 0) / v.length).toFixed(1)).join('/')).join('  '));
        for (const k of Object.keys(DAYS)) delete DAYS[Number(k)];
      }
      if (sc.chapters) {
        const last = sc.chapters.length - 1;
        const qs = (i: number) => ['HH', 'HL', 'LH', 'LL'].map((k) => `${k} ${Math.round(((CH.q[i]?.[k] ?? 0) / N) * 100)}%`).join(' ');
        console.log('  장별 결정 수·예상 시간(결정당 20초)·장 끝 4분면: ' + sc.chapters.map((c, i) => {
          const d = (CH.dec[i] ?? 0) / N;
          return `${i + 1}장 ${d.toFixed(0)}개 ≈${Math.round((d * 20) / 60)}분${i < last ? ` [${qs(i)}]` : ''}`;
        }).join(' · '));
        if (process.env.GOALS) console.log('  장 목표 달성률: ' + CH.goals.map((g, i) => `${i + 1}장 ` + Object.entries(g ?? {}).map(([k, v]) => `「${k}」 ${Math.round((v / N) * 100)}%`).join(' ')).join(' · '));
        CH.dec = [];
        CH.q = [];
        CH.goals = [];
      }
      if (process.env.FEEL) {
        const G = FEEL.perGame;
        const total: Record<string, number> = {};
        let maxRep: Record<string, number> = {};
        for (const g of G) for (const [k, v] of Object.entries(g)) { total[k] = (total[k] ?? 0) + v; maxRep[k] = Math.max(maxRep[k] ?? 0, v); }
        const decisions = Object.entries(total).filter(([k]) => k !== 'nextDay').reduce((a, [, v]) => a + v, 0) / G.length;
        const kinds = G.reduce((a, g) => a + Object.keys(g).length, 0) / G.length;
        console.log(`  [감도] 한 판 결정 ${decisions.toFixed(0)}개 · 서로 다른 명령 ${kinds.toFixed(0)}종 · 새 기록 ${(FEEL.logs / G.length).toFixed(0)}줄 ${(FEEL.chars / G.length).toFixed(0)}자 · 아침 사건 ${(FEEL.events / G.length).toFixed(1)}장 ${(FEEL.eventChars / G.length).toFixed(0)}자 · 남긴 행동력 ${(FEEL.apLeft / G.length).toFixed(1)}`);
        console.log('  [감도] 판당 평균 횟수 상위: ' + Object.entries(total).sort((a, b) => b[1] - a[1]).slice(0, Number(process.env.FEELN ?? 14)).map(([k, v]) => `${k} ${(v / G.length).toFixed(1)}`).join(' · '));
        // 한 판에 2번 넘게 보는 사건·장면, 3번 넘게 쓰는 카드(행동)
        const seenTot: Record<string, number> = {};
        for (const g of FEEL_SEEN) for (const [k, v] of Object.entries(g)) seenTot[k] = (seenTot[k] ?? 0) + v;
        const rep = Object.entries(seenTot).map(([k, v]) => [k, v / G.length] as const).filter(([, v]) => v >= 2).sort((a, b) => b[1] - a[1]);
        console.log('  [감도] 판당 2번 넘게 본 글: ' + (rep.map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' · ') || '없음'));
        const cards = Object.entries(total).filter(([k]) => k.startsWith('act:') || k.startsWith('talk:')).map(([k, v]) => [k, v / G.length] as const).filter(([, v]) => v >= 3).sort((a, b) => b[1] - a[1]);
        console.log('  [감도] 판당 3번 넘게 쓴 카드: ' + (cards.map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' · ') || '없음'));
        FEEL_SEEN.length = 0;
        FEEL.perGame = []; FEEL.apLeft = 0; FEEL.chars = 0; FEEL.logs = 0; FEEL.events = 0; FEEL.eventChars = 0; maxRep = {};
      }
      if (process.env.DIAG) console.log('  ' + Object.entries(diag).filter(([, v]) => v).map(([k, v]) => `${k} ${(v / N).toFixed(1)}`).join(' · '));
      if (sc.budget) console.log(`  예산 ${Object.entries(budget).map(([k, v]) => `${k} ${Math.round((v / N) * 100)}%`).join(' / ')}`);
      if (sc.hearing) {
        const per = sc.hearing.nominees.length * N;
        console.log(`  청문 후보자당 평균 흠 ${((hear['흠'] ?? 0) / per).toFixed(2)}점 · ` + Object.entries(hear).filter(([k]) => k !== '흠').map(([k, v]) => `${k} ${Math.round((v / (k.startsWith('탄핵') ? N : per)) * 100)}%`).join(' / '));
      }
      if (sc.impeachCase) {
        const votes = Object.entries(cs).filter(([k]) => !['찬성표', '여당 의석', '야당 의석', '바른길당 의석'].includes(k) && !k.startsWith('당론')).map(([k, v]) => `${k} ${Math.round((v / N) * 100)}%`).join(' / ');
        const voted = Object.entries(cs).filter(([k]) => k.startsWith('passed') || k.startsWith('failed')).reduce((a, [, v]) => a + v, 0);
        console.log(`  소추 ${votes} · 평균 찬성 ${voted ? ((cs['찬성표'] ?? 0) / voted).toFixed(1) : '-'} · 총선 여당 ${((cs['여당 의석'] ?? 0) / N).toFixed(0)} 야당 ${((cs['야당 의석'] ?? 0) / N).toFixed(0)} 바른길당 ${((cs['바른길당 의석'] ?? 0) / N).toFixed(0)} · 당론 yes ${cs['당론 yes'] ?? 0} free ${cs['당론 free'] ?? 0} no ${cs['당론 no'] ?? 0}`);
      }
      if (sc.byElection) console.log(`  재보궐 평균 ${(byWins / N).toFixed(2)}석 · 과반(3석+) ${Math.round((byMajor / N) * 100)}%`);
      if (sc.prologue) console.log(`  우선 과제 놓침 평균 ${(missed / N).toFixed(2)}개 · 원 구성 ${Object.entries(chairs).map(([k, v]) => `${k} ${Math.round((v / N) * 100)}%`).join(' / ')}`);
      if (sc.committee) console.log(`  1장 끝 본회의 부의·처리된 법안 평균 ${(ready1 / N).toFixed(2)}개`);
      if (sc.scandalRules) console.log(`  의혹 평균 ${(scand / N).toFixed(2)}건${covered ? ` · 은폐 발각 ${covered}건` : ''}`);
      if (sc.director) {
        const r = ([h, n]: number[]) => (n ? `${((h / n) * 100).toFixed(1)}%(${n}판)` : '-');
        console.log(`  돌발 평균 ${(surprises / N).toFixed(2)}번 · 요청(종류) ${(requests / N).toFixed(2)} · HH 돌발 있음 ${r(byHit.with)} / 없음 ${r(byHit.without)}`);
      }
      for (const [k, v] of Object.entries(dist).sort((a, b) => b[1] - a[1])) {
        console.log(`  ${k.padEnd(20)} ${((v / N) * 100).toFixed(1)}%`);
      }
    }
  }
  // 짝이 되는 역할끼리(같은 순서) HH 도달률을 비교
  const pairs: [string, string][] = sc.roles
    ? sc.roles.filter((r) => r.side === 'ruling').map((r, i) => [`ruling · ${r.title}`, `opposition · ${sc.roles!.filter((o) => o.side === 'opposition')[i].title}`])
    : [['ruling', 'opposition']];
  console.log('');
  for (const [ka, kb] of pairs) {
    const [a, b] = [hh[ka] ?? 0, hh[kb] ?? 0];
    const ratio = Math.max(a, b) / Math.max(0.001, Math.min(a, b));
    console.log(`HH 도달률(greedy) ${ka} ${(a * 100).toFixed(1)}% / ${kb} ${(b * 100).toFixed(1)}% → ${ratio > 2 ? '⚠ 불균형 (2배 초과)' : '✓ 균형 범위'}`);
  }
}
if (process.env.ELECDIAG) for (const [k, d] of Object.entries((globalThis as any).ED ?? {}) as [string, any][]) console.log('ED', k, d.n, `여 ${(d.r / d.n).toFixed(0)} 야 ${(d.o / d.n).toFixed(0)} 바 ${(d.a / d.n).toFixed(0)} | 지지율 여 ${(d.ra / d.n).toFixed(0)} 야 ${(d.oa / d.n).toFixed(0)} | 정당성 여 ${(d.rl / d.n).toFixed(0)} 야 ${(d.ol / d.n).toFixed(0)} | 찬성 ${(d.yes / d.n).toFixed(0)} 설득 +${(d.py / d.n).toFixed(0)} −${(d.pn / d.n).toFixed(0)} 의원 ${(d.mem / d.n).toFixed(0)}`);
