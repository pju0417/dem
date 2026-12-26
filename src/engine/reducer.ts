import { chooseScene, sceneMenu as sceneMenuWith, sceneNow as sceneNowWith } from './scenes';
import { aiBudgetDay, budgetDeadline, budgetVote, initBudget, moveBudget, note } from './budget';
import { aiCampaigns, campaign, countByElection, initByElection, newCampaignDay } from './byelection';
import { aiHearingDay, decide, focus, hearingMorning, hearingNight, impeach, inquire, probe, rally, report } from './hearing';
import { initCommittee, morningCommittee } from './committee';
import { aiCaseDay, argue, call, caseNight, delay, draft, file, initCase, probe as caseProbe } from './impeachCase';
import { electionNight } from './election';
import { choosePrologue } from './prologue';
import type { Action, IssueResponse, TalkCard, Bill, BriefChoice, Command, Effect, EventCard, EventRecord, GameState, Gauges, PartyRole, PartyState, Scenario, Side } from './types';
import { Rng } from './rng';
import { applyEffects, checkAll, nudge, otherSide } from './paths';
import { billVote, clamp, clotureVote, isControversial, walkoutOpen } from './rules';
import { billById, canUse, log, performAction, validTarget } from './actions';
import { aiPickChoice, committeeMoves, oppositionAiTurn, rulingAiTurn, teammateTurn as runTeammate } from './ai';
import { finalize, resolveChallenges } from './endings';
import { canRespond, drawIssues, eveningMedia, respondIssue } from './media';
import { playerHandlesMedia, playerParty, playerRole, roleAllows, roleById, teammateAllows } from './roles';
import { availableTalks, followPath, runTalk } from './talks';
import { chooseMeeting, openMeeting } from './meetings';
import { apPerDay, atChapterBreak, chapterAllows, chooseTransition, closeChapter, currentChapter, floorSlots, initChapters, inWindow, scoreChapter, eventChoices } from './chapters';
import { actionCost, attend, canAttend, canBook, canSpend, closeClock, issueCost, slotsFor, spend, startClock, talkCost, talkSlot, hhmm, walk } from './clock';
import { advanceScandals, aiScandals, eveningScandals, finalScandals, initScandals, playerScandal } from './scandals';
import { applyReaction, planReaction, reactionScore } from './reaction';
import { hasOptions, pickOption, recordSaid } from './posts';
import { answerSurprise, closeSurprise, coolDown, initDirector, planSurprise, tickSurprise } from './surprises';
import { askAide, budgetPromises, expirePromises, initMembers, keepPromise, startMembersDay, visit } from './members';
import { nightAct, nightActionById, nightCanAct, nightChoose, nightWait, startNight } from './night';

const DEFAULT_GAUGES: Gauges = { approval: 50, centrist: 50, base: 50, unity: 50 };

export function createGame(sc: Scenario, playerSide: Side, seed: number, opts: { role?: string; name?: string } = {}): GameState {
  const role = roleById(sc, opts.role);
  if (opts.role && (!role || role.side !== playerSide)) throw new Error(`role ${opts.role} is not playable for ${playerSide}`);
  const parties = {} as Record<PartyRole, PartyState>;
  for (const p of sc.parties) parties[p.role] = { ...p, gauges: { ...(p.gauges ?? DEFAULT_GAUGES) } };
  const s: GameState = {
    scenarioId: sc.id,
    ...(sc.mode && sc.mode !== 'standard' ? { mode: sc.mode } : {}),
    playerSide,
    playerRole: role?.id,
    playerName: opts.name?.trim() || undefined,
    day: 1,
    phase: 'morning',
    ap: 0,
    parties,
    world: structuredClone(sc.world),
    bills: Object.fromEntries(sc.bills.map((b) => [b.id, { status: 'pending', amended: false, known: (b.arrives ?? 1) <= 1 && !(sc.briefing && b.arrives) }])),
    agenda: [],
    filibusterTargets: [],
    usedToday: [],
    flags: {},
    seenEvents: [],
    log: [],
    headlines: [],
    votes: [],
    issues: [],
    covertOps: [],
    talksDone: [],
    rngState: seed | 0,
    seed: seed | 0,
  };
  if (sc.media) s.world.media = { ...sc.media.start };
  if (sc.softCap) {
    s.softCap = sc.softCap.from;
    if (sc.softCap.power && sc.softCap.power !== 1) s.softCapPower = sc.softCap.power;
  }
  if (sc.softFloor) {
    s.softFloor = sc.softFloor.from;
    if (sc.softFloor.power && sc.softFloor.power !== 1) s.softFloorPower = sc.softFloor.power;
  }
  if (sc.night) {
    startNight(sc, s);
    return s;
  }
  initChapters(sc, s);
  initByElection(sc, s);
  initBudget(sc, s);
  initMembers(sc, s);
  initDirector(sc, s);
  initScandals(sc, s);
  initCommittee(sc, s);
  initCase(sc, s);
  if (sc.prologue) {
    s.phase = 'prologue';
    return s;
  }
  const rng = new Rng(s.rngState);
  startMorning(sc, s, rng);
  s.rngState = rng.state;
  return s;
}

function eligibleEvents(sc: Scenario, s: GameState): EventCard[] {
  return sc.events.filter(
    (e) =>
      !s.seenEvents.includes(e.id) &&
      inWindow(s, e.dayRange) &&
      checkAll(s, e.trigger, s.playerSide) &&
      (!e.roles || (!!s.playerRole && e.roles.includes(s.playerRole))) &&
      !(s.playerRole && e.excludeRoles?.includes(s.playerRole)) &&
      (e.choices[s.playerSide]?.length ?? 0) > 0,
  );
}

/** 오늘 아침 서류철에 들어오는 법안 — 보고(briefing)가 있으면 방침을 물을 목록에 올린다 */
function arriveBills(sc: Scenario, s: GameState) {
  for (const b of sc.bills) {
    if (b.arrives !== s.day || s.bills[b.id].known) continue;
    s.bills[b.id].known = true;
    if (sc.briefing) (s.briefs ??= []).push(b.id);
    log(s, `「${b.title}」 법안 보고 — 서류철에 들어옴`);
  }
}

function startMorning(sc: Scenario, s: GameState, rng: Rng) {
  s.phase = 'morning';
  advanceScandals(sc, s, rng);
  drawIssues(sc, s, rng);
  arriveBills(sc, s);
  const ev = rng.pickWeighted(eligibleEvents(sc, s), (e) => e.weight ?? 1);
  if (ev) {
    s.currentEventId = ev.id;
    s.seenEvents.push(ev.id);
  } else {
    s.currentEventId = undefined;
    maybeBeginStrategy(sc, s, rng);
  }
}

/** 아침 사건과 법안 보고가 모두 끝나면 전략 회의 */
function maybeBeginStrategy(sc: Scenario, s: GameState, rng: Rng) {
  if (s.currentEventId || s.briefs?.length) return;
  beginStrategy(sc, s, rng);
}

/** 법안 보고 선택지의 효과 — 경로의 $bill을 그 법안 id로 */
export function briefEffects(c: BriefChoice, bill: Bill): Effect[] {
  const out = c.effects.map((e) => ({ ...e, path: e.path.replace('$bill', bill.id) }));
  const follow = (c.centristFollow ?? 0) * bill.centristStance;
  if (follow) out.push({ path: 'self.gauges.centrist', delta: follow });
  return out;
}

/** 오늘 저녁 지지율 변동: 아침 대비 중도 신뢰·지지층 결집 변화로 결정 */
export function approvalShift(s: GameState, side: Side): number {
  const start = s.dayStart?.[side];
  if (!start) return 0;
  const g = s.parties[side].gauges;
  return 0.5 * (g.centrist - start.centrist) + 0.3 * (g.base - start.base);
}

/** UI용: 오늘 밤 예상 지지율 (본회의 전 기준 — 저녁 여론전 변동은 제외) */
export function approvalPreview(s: GameState, side: Side): number {
  return clamp(Math.round(s.parties[side].gauges.approval + approvalShift(s, side)));
}

function snapshot(s: GameState): Record<Side, Gauges> {
  return { ruling: { ...s.parties.ruling.gauges }, opposition: { ...s.parties.opposition.gauges } };
}

function beginStrategy(sc: Scenario, s: GameState, rng: Rng) {
  s.phase = 'strategy';
  s.lastTalk = undefined;
  s.ap = sc.clock ? 0 : apPerDay(sc, s);
  if (sc.clock) startClock(sc, s);
  startMembersDay(sc, s, rng);
  planSurprise(sc, s, rng);
  if (sc.clock) tickSurprise(sc, s, rng);
  if (s.scandals) aiScandals(sc, s, otherSide(s.playerSide), rng);
  s.usedToday = [];
  s.agenda = [];
  s.filibusterTargets = [];
  s.dayStart = s.dayStart ?? snapshot(s);
  if (s.playerSide === 'opposition') rulingAiTurn(sc, s, rng);
  teammateTurn(sc, s, rng);
  autoAgenda(sc, s);
}

/** 당이 알아서 하는 몫 — 올릴 수 있는 채로 오래 묵은 우리 법안을 원내 실무가 하루 한 건 상정 (효과 없이) */
function autoAgenda(sc: Scenario, s: GameState) {
  const rule = sc.autoAgenda;
  const side = s.playerSide;
  const sched = sc.actions.find((a) => a.side === side && a.kind === 'schedule' && !a.roles);
  if (!rule || !sched) return;
  let pick: Bill | undefined;
  for (const b of sc.bills) {
    const st = s.bills[b.id];
    if (!st) continue;
    const ready = st.status === 'pending' && st.known !== false && st.stance !== 'hold' && chapterAllows(s, sched) && validTarget(sc, s, sched, b.id);
    st.readyDays = ready ? (st.readyDays ?? 0) + 1 : 0;
    if (ready && st.readyDays > rule.idleDays && (!pick || b.weight[side] > pick.weight[side])) pick = b;
  }
  if (!pick || s.agenda.length >= floorSlots(sc, s)) return;
  s.bills[pick.id].status = 'scheduled';
  s.bills[pick.id].readyDays = 0;
  s.agenda.push(pick.id);
  log(s, `${rule.who}, 「${pick.title}」 본회의 상정 — 지도부 지시 없이 ${rule.idleDays}일 넘게 묵어 일정대로 올림`, side);
  s.log[s.log.length - 1].byTeammate = true;
}

/** 플레이어가 맡지 않은 무대는 같은 편 동료(AI)가 아침에 먼저 움직인다 — 플레이어는 그 결과를 보고 판단 */
function teammateTurn(sc: Scenario, s: GameState, rng: Rng) {
  if (!s.playerRole) return;
  const from = s.log.length;
  const role = roleById(sc, s.playerRole)!;
  runTeammate(sc, s, rng, {
    allow: (a) => teammateAllows(sc, s, a),
    ap: role.teammateAp ?? 2,
    respond: !playerHandlesMedia(sc, s),
    // 방침(당론)으로 정한 법안은 하루 두 건까지 올린다 — 방침이 없으면 한 건, 나머지는 지휘하는 플레이어 몫
    maxSchedule: sc.briefing ? 2 : 1,
    // 동료는 상대 진영 AI와 같은 손으로 움직인다: 여당 AI는 하루 두 건 상정, 야당 AI는 하루 한 건 필리버스터
    maxFilibuster: 1,
    who: role.teammate,
  });
  // 상임위는 원내 무대 — 플레이어가 맡지 않았으면 동료가 상대 AI와 같은 손(하루 두 수)으로 움직인다
  if (sc.committee) committeeMoves(sc, s, s.playerSide, (a) => teammateAllows(sc, s, a), rng, 2);
  for (const l of s.log.slice(from)) l.byTeammate = true;
}

function passBill(sc: Scenario, s: GameState, id: string) {
  const bill = billById(sc, id);
  const st = s.bills[id];
  st.status = 'passed';
  st.passedDay = s.day;
  const r = s.parties.ruling.gauges;
  const o = s.parties.opposition.gauges;
  r.base = clamp(r.base + (bill.weight.ruling >= 2 ? 3 : 1));
  nudge(s, 'ruling.gauges.centrist', st.amended ? 2 : bill.centristStance * 2);
  if (!st.amended && isControversial(bill)) {
    nudge(s, 'world.legitimacy.ruling', -3);
    s.world.legitimacy.opposition = clamp(s.world.legitimacy.opposition + 1);
    o.base = clamp(o.base - 2);
  }
  applyEffects(s, bill.onPass, 'ruling');
}

function voteOn(sc: Scenario, s: GameState, id: string, rng: Rng) {
  const bill = billById(sc, id);
  const st = s.bills[id];
  // 퇴장 — 「저지」 법안 원안 표결에서 야당이 반대표 대신 본회의장을 떠난다 (플레이어는 법안 창에서 정하고, AI는 확률)
  const wr = sc.walkout;
  const walk = !!wr && walkoutOpen(s, bill) && (s.playerSide === 'opposition' ? !!st.walkout : rng.chance(wr.aiChance));
  const v = billVote(s, bill, sc.totalSeats, st.amended, rng, walk ? wr!.leave : 0);
  if (walk && v.walkedOut) {
    applyEffects(s, wr!.effects, 'opposition');
    log(s, `${s.parties.opposition.name} 의원 ${v.walkedOut}명, 「${bill.title}」 표결 직전 본회의장 퇴장 — "날치기 표결에 들러리 서지 않겠다"`, 'opposition');
  }
  s.votes.push({ day: s.day, billId: id, kind: 'bill', yes: v.yes, no: v.no, present: v.present, needed: v.needed, passed: v.passed, breakdown: v.breakdown });
  if (v.passed) {
    passBill(sc, s, id);
    log(s, `「${bill.title}」${st.amended ? '(수정안)' : ''} 가결 — ${v.present ? `재석 ${v.present}, ` : ''}찬성 ${v.yes} / 반대 ${v.no}`, 'ruling', 'good');
    crossPartyReaction(sc, s, bill, v.breakdown.opposition);
  } else {
    st.status = 'pending';
    s.parties.ruling.gauges.unity = clamp(s.parties.ruling.gauges.unity - 5);
    log(s, `「${bill.title}」 부결 — 찬성 ${v.yes}, 과반 ${v.needed}에 못 미쳐`, 'opposition', 'good');
  }
}

/**
 * 가결 뒤 여론의 평가 — 야당 표가 어디로 갔나.
 * 야당 4분의 1 이상이 찬성하면 「여야 함께 가결」로 양쪽 정당성이 오르고,
 * 중도가 반기는 법안에 야당이 거의 다 반대했으면 「반대를 위한 반대」로 야당 중도 신뢰가 깎인다.
 */
function crossPartyReaction(sc: Scenario, s: GameState, bill: Bill, oppYes: number) {
  const oppName = s.parties.opposition.name;
  const share = oppYes / Math.max(1, s.parties.opposition.seats);
  if (share >= 0.5 && bill.centristStance > 0) {
    // 야당 다수가 찬성한 민생 법안 — 공을 함께 나눈다: 여당과 같은 만큼 중도 신뢰가 오르고, 성과로도 친다
    s.bills[bill.id].coPassed = true;
    s.world.legitimacy.ruling = clamp(s.world.legitimacy.ruling + 2);
    s.world.legitimacy.opposition = clamp(s.world.legitimacy.opposition + 2);
    s.parties.opposition.gauges.centrist = clamp(s.parties.opposition.gauges.centrist + bill.centristStance * 2);
    s.parties.ruling.gauges.centrist = clamp(s.parties.ruling.gauges.centrist + 2); // 발의·처리를 이끈 쪽의 협치 평가
    log(s, `「${bill.title}」 여야 함께 처리 — ${oppName} ${oppYes}명 찬성, 두 당 모두 "민생 협치" 평가`, 'opposition', 'good');
  } else if (share >= 0.25) {
    s.world.legitimacy.ruling = clamp(s.world.legitimacy.ruling + 2);
    s.world.legitimacy.opposition = clamp(s.world.legitimacy.opposition + 2);
    s.parties.opposition.gauges.centrist = clamp(s.parties.opposition.gauges.centrist + 1);
    log(s, `「${bill.title}」 여야 함께 가결 — ${oppName} ${oppYes}명 찬성, "협치" 평가`, 'opposition', 'good');
  } else if (bill.centristStance > 0) {
    nudge(s, 'opposition.gauges.centrist', -2 * bill.centristStance);
    log(s, `「${bill.title}」 표결에서 ${oppName} 대부분 반대 — "반대를 위한 반대" 지적`, 'opposition', 'bad');
  }
}

/** 필버 종결 표결 후 통과 시 법안 표결까지 */
function clotureAndVote(sc: Scenario, s: GameState, id: string, rng: Rng): boolean {
  const bill = billById(sc, id);
  const c = clotureVote(s, sc.totalSeats, rng, id);
  s.votes.push({ day: s.day, billId: id, kind: 'cloture', yes: c.yes, no: c.no, present: c.present, needed: c.needed, passed: c.passed, breakdown: c.breakdown });
  if (c.passed) {
    log(s, `「${bill.title}」 필리버스터 종결 — 찬성 ${c.yes} (기준 ${c.needed})`, 'ruling', 'good');
    nudge(s, 'world.legitimacy.ruling', -2);
    voteOn(sc, s, id, rng);
    return true;
  }
  s.parties.opposition.gauges.centrist = clamp(s.parties.opposition.gauges.centrist + 2);
  log(s, `「${bill.title}」 필리버스터 종결 실패 — 찬성 ${c.yes}, 기준 ${c.needed}에 ${c.needed - c.yes}표 부족`, 'opposition', 'good');
  return false;
}

function startFilibuster(sc: Scenario, s: GameState, id: string) {
  const bill = billById(sc, id);
  const o = s.parties.opposition.gauges;
  s.bills[id].status = 'filibuster';
  o.base = clamp(o.base + 3);
  if (bill.centristStance < 0) o.centrist = clamp(o.centrist + 3);
  if (bill.centristStance > 0) {
    nudge(s, 'opposition.gauges.centrist', -4);
    nudge(s, 'world.legitimacy.opposition', -3);
  }
  if (s.flags.filibusterWeakened) log(s, `「${bill.title}」 무제한 토론 돌입 — 개정 국회법에 따라 오늘 바로 종결 표결`, 'opposition');
  else log(s, `「${bill.title}」 무제한 토론 돌입 — 본회의 하루 멈춰`, 'opposition', 'good');
  if (bill.centristStance > 0) log(s, `「${bill.title}」 필리버스터에 "민생 발목잡기" 비판`, 'opposition', 'bad');
}

export function resolveFloor(sc: Scenario, s: GameState, rng: Rng) {
  if (s.director?.floorSuspended) {
    for (const id of s.agenda) if (s.bills[id].status === 'scheduled') s.bills[id].status = 'pending';
    log(s, '돌발 사태로 오늘 본회의 표결 중단 — 상정 법안은 다시 대기');
    return;
  }
  if (s.flags.occupyToday) {
    s.flags.occupyToday = false;
    for (const id of s.agenda) if (s.bills[id].status === 'scheduled') s.bills[id].status = 'pending';
    log(s, '의장석 점거로 오늘 본회의 표결 무산', 'opposition', 'bad');
    return;
  }
  let slots = floorSlots(sc, s);
  const carried = sc.bills.map((b) => b.id).filter((id) => s.bills[id].status === 'filibuster');
  const queue = [...carried, ...s.agenda];
  for (const id of queue) {
    const st = s.bills[id];
    if (slots <= 0) {
      if (st.status === 'scheduled') {
        st.status = 'pending';
        log(s, `「${billById(sc, id).title}」 상정 다음으로 연기`);
      }
      continue;
    }
    if (st.status === 'filibuster') {
      slots--;
      if (!clotureAndVote(sc, s, id, rng)) slots = 0;
      continue;
    }
    if (st.status !== 'scheduled') continue;
    slots--;
    if (s.filibusterTargets.includes(id) && !st.amended) {
      startFilibuster(sc, s, id);
      if (s.flags.filibusterWeakened) clotureAndVote(sc, s, id, rng);
      slots = 0;
    } else {
      voteOn(sc, s, id, rng);
    }
  }
}

function evening(sc: Scenario, s: GameState, rng: Rng, floor: GameState['log'] = []) {
  eveningMedia(sc, s, rng);
  for (const side of ['ruling', 'opposition'] as Side[]) {
    const g = s.parties[side].gauges;
    g.approval = clamp(Math.round(g.approval + approvalShift(s, side)));
  }
  s.dayStart = undefined;
  const today = s.log.filter((l) => l.day === s.day && !l.offRecord);
  // 우선순위: 본회의 결과 → 그 밖의 결과(발각 등) → 그 밖의 기록 → 아침에 터진 속보
  const rank = (l: (typeof today)[number]) =>
    l.text.startsWith('[속보]') ? 3 : floor.includes(l) ? 0 : l.tone && l.tone !== 'neutral' ? 1 : 2;
  s.headlines = [...today].sort((a, b) => rank(a) - rank(b)).slice(0, 3).map((l) => l.text);
  s.agenda = [];
  s.filibusterTargets = [];
  s.phase = 'evening';
}

export function reduce(sc: Scenario, prev: GameState, cmd: Command): GameState {
  const s = structuredClone(prev);
  const rng = new Rng(s.rngState);
  const player = s.playerSide;

  // 회의 장면이 열려 있으면 거기서 먼저 고른다 (하루 마치기는 기본 선택으로 처리)
  if (s.meeting && cmd.type !== 'meeting' && cmd.type !== 'endStrategy') return prev;
  if (sc.night) {
    if (s.phase === 'ended' || !s.night) return prev;
    switch (cmd.type) {
      case 'nightAct': {
        const a = nightActionById(sc, cmd.actionId);
        if (!a || !nightCanAct(sc, s, a)) return prev;
        if (!nightAct(sc, s, a, rng, cmd.option)) return prev;
        break;
      }
      case 'nightWait':
        if (s.night.pending.length || s.night.result) return prev;
        nightWait(sc, s);
        break;
      case 'nightChoose':
        if (!s.night.pending.length || !nightChoose(sc, s, cmd.index)) return prev;
        break;
      default:
        return prev;
    }
    s.rngState = rng.state;
    return s;
  }

  switch (cmd.type) {
    case 'chooseEvent': {
      if (s.phase !== 'morning' || !s.currentEventId) return prev;
      const ev = sc.events.find((e) => e.id === s.currentEventId)!;
      const mine = eventChoices(ev, player, s.playerRole);
      const choice = mine[cmd.index];
      if (!choice) return prev;
      s.dayStart = snapshot(s);
      const mineR = planReaction(sc, s, player, choice.tone, playerParty(sc, s));
      applyEffects(s, choice.effects, player);
      log(s, `[${ev.title}] ${choice.label}`, player);
      applyReaction(s, player, mineR);
      recordSaid(s, ev.title, choice.label, choice.tone);
      const ai = otherSide(player);
      const theirs = ev.choices[ai];
      const rec: EventRecord = { id: ev.id, title: ev.title, day: s.day, picks: { [player]: { label: choice.label, effects: choice.effects, tone: choice.tone } } };
      if (theirs?.length) {
        const pick = theirs[aiPickChoice(theirs, (i) => reactionScore(sc, s, ai, theirs[i].tone))];
        const r = planReaction(sc, s, ai, pick.tone);
        applyEffects(s, pick.effects, ai);
        log(s, `[${ev.title}] ${s.parties[ai].name}: ${pick.label}`, ai);
        rec.picks[ai] = { label: pick.label, effects: pick.effects, tone: pick.tone };
        applyReaction(s, ai, r);
      }
      // SNS 글감 — 최근 것부터 6개만
      s.eventsMade = [rec, ...(s.eventsMade ?? [])].slice(0, 6);
      s.currentEventId = undefined;
      maybeBeginStrategy(sc, s, rng);
      break;
    }
    case 'brief': {
      if (s.phase !== 'morning' || s.currentEventId || !s.briefs?.includes(cmd.billId) || !sc.briefing) return prev;
      const c = sc.briefing[player].choices[cmd.index];
      if (!c || (c.minStance !== undefined && billById(sc, cmd.billId).centristStance < c.minStance)) return prev;
      s.dayStart = s.dayStart ?? snapshot(s);
      const st = s.bills[cmd.billId];
      st.stance = c.stance;
      applyEffects(s, briefEffects(c, billById(sc, cmd.billId)), player);
      const who = playerRole(sc, s)?.nonpartisan ? playerRole(sc, s)!.aide ?? sc.briefing[player].who.title : sc.briefing[player].who.title;
      log(s, `[법안 보고 · ${who}] 「${billById(sc, cmd.billId).title}」 — ${c.label}`, player);
      s.briefs = s.briefs.filter((id) => id !== cmd.billId);
      maybeBeginStrategy(sc, s, rng);
      break;
    }
    case 'act': {
      if (s.phase !== 'strategy') return prev;
      const action = sc.actions.find((a) => a.id === cmd.actionId);
      if (!action || !affordAction(sc, s, action) || !roleAllows(sc, s, action) || !canUse(sc, s, action, player, cmd.billId)) return prev;
      if (hasOptions(action) && !pickOption(sc, s, action, player, cmd.option)) return prev;
      const from = s.log.length;
      if (sc.clock) {
        const cost = actionCost(sc, s, action);
        performAction(sc, s, action, player, cmd.billId, rng, cmd.option);
        spend(sc, s, cost, from);
      } else {
        s.ap -= action.apCost;
        performAction(sc, s, action, player, cmd.billId, rng, cmd.option);
      }
      break;
    }
    case 'respondIssue': {
      if (s.phase !== 'strategy' || !playerHandlesMedia(sc, s) || !canRespond(sc, s, cmd.issueId, cmd.index, player)) return prev;
      const r = sc.issues!.find((i) => i.id === cmd.issueId)!.responses[player][cmd.index];
      if (!affordResponse(sc, s, r)) return prev;
      const from = s.log.length;
      if (!sc.clock) s.ap -= r.apCost;
      respondIssue(sc, s, cmd.issueId, cmd.index, player);
      if (sc.clock) spend(sc, s, issueCost(sc, s, r), from);
      break;
    }
    case 'talk': {
      if (s.phase !== 'strategy') return prev;
      const t = availableTalks(sc, s).find((x) => x.id === cmd.talkId);
      if (!t || !affordTalk(sc, s, t)) return prev;
      const chosen = followPath(s, t, cmd.path);
      if (!chosen) return prev;
      const cost = sc.clock ? talkCost(sc, s, t) : undefined;
      const from = s.log.length;
      if (!cost) s.ap -= t.apCost;
      runTalk(s, t, chosen, cmd.path, rng, sc.clock && t.at !== undefined ? talkSlot(sc, t) : undefined);
      if (cost) spend(sc, s, cost, from);
      break;
    }
    case 'attend': {
      if (s.phase !== 'strategy' || !sc.clock || !s.clock) return prev;
      const f = slotsFor(sc, s).find((x) => x.id === cmd.slotId);
      if (!f || !canAttend(sc, s, f)) return prev;
      attend(sc, s, f);
      openMeeting(sc, s, f, rng);
      break;
    }
    case 'meeting': {
      if (s.phase !== 'strategy' || !chooseMeeting(sc, s, cmd.index, rng)) return prev;
      break;
    }
    case 'visit': {
      if (!visit(sc, s, cmd.memberId, cmd.approach, rng, cmd.billId, cmd.promiseKind)) return prev;
      break;
    }
    case 'campaign': {
      if (!campaign(sc, s, cmd.region)) return prev;
      break;
    }
    case 'budget': {
      if (!moveBudget(sc, s, cmd.askId, cmd.put)) return prev;
      break;
    }
    case 'budgetNote': {
      if (!note(sc, s, cmd.region)) return prev;
      break;
    }
    case 'hearingProbe': {
      if (!probe(sc, s, cmd.nomineeId, cmd.doubtId)) return prev;
      break;
    }
    case 'hearingFocus': {
      if (!focus(sc, s, cmd.nomineeId, cmd.doubtId)) return prev;
      break;
    }
    case 'hearingReport': {
      if (!report(sc, s, cmd.nomineeId, cmd.adopt)) return prev;
      break;
    }
    case 'hearingDecide': {
      if (!decide(sc, s, cmd.nomineeId, cmd.appoint)) return prev;
      break;
    }
    case 'impeach': {
      if (!impeach(sc, s, cmd.nomineeId)) return prev;
      break;
    }
    case 'walkout': {
      const b = sc.bills.find((x) => x.id === cmd.billId);
      if (!sc.walkout || s.playerSide !== 'opposition' || !b || !s.bills[b.id] || !walkoutOpen(s, b)) return prev;
      s.bills[b.id].walkout = cmd.on;
      break;
    }
    case 'inquiry': {
      if (!inquire(sc, s, cmd.nomineeId)) return prev;
      break;
    }
    case 'impeachRally': {
      if (!rally(sc, s)) return prev;
      break;
    }
    case 'caseDraft': {
      if (!draft(sc, s, cmd.groundId, cmd.on)) return prev;
      break;
    }
    case 'caseProbe': {
      if (!caseProbe(sc, s, cmd.groundId)) return prev;
      break;
    }
    case 'scene': {
      // 장면의 선택지 — 묶인 명령을 차례로 실행한다 (각 명령이 난수 상태를 이어 쓴다)
      const next = chooseScene(sc, prev, cmd.sceneId, cmd.index, (st, c) => reduce(sc, st, c));
      return next ?? prev;
    }
    case 'caseFile': {
      if (!file(sc, s)) return prev;
      break;
    }
    case 'caseCall': {
      if (!call(sc, s)) return prev;
      break;
    }
    case 'caseDelay': {
      if (!delay(sc, s)) return prev;
      break;
    }
    case 'caseArgue': {
      if (!argue(sc, s, cmd.groundId)) return prev;
      break;
    }
    case 'askAide': {
      if (!askAide(sc, s, cmd.memberId)) return prev;
      break;
    }
    case 'walk': {
      if (!walk(sc, s, cmd.place)) return prev;
      break;
    }
    case 'keepPromise': {
      if (!keepPromise(sc, s, cmd.promiseId)) return prev;
      break;
    }
    case 'scandal': {
      if (!playerScandal(sc, s, cmd.arcId, cmd.option)) return prev;
      break;
    }
    case 'prologue': {
      if (!choosePrologue(sc, s, cmd.priorities, cmd.chair, rng)) return prev;
      startMorning(sc, s, rng);
      break;
    }
    case 'answerSurprise': {
      if (!answerSurprise(sc, s, cmd.index, rng)) return prev;
      break;
    }
    case 'endStrategy': {
      if (s.phase !== 'strategy') return prev;
      // 열린 회의 장면은 기본 선택으로, 남은 일정은 자동 참석하며 장면도 기본 선택으로
      if (s.meeting) chooseMeeting(sc, s, undefined, rng);
      if (sc.clock && s.clock) closeClock(sc, s, (f) => {
        openMeeting(sc, s, f, rng);
        if (s.meeting) chooseMeeting(sc, s, undefined, rng);
      });
      closeSurprise(sc, s, rng);
      if (player === 'ruling') oppositionAiTurn(sc, s, rng);
      aiCampaigns(sc, s);
      aiBudgetDay(sc, s);
      aiHearingDay(sc, s, rng);
      aiCaseDay(sc, s, rng);
      eveningScandals(sc, s, rng);
      const floorFrom = s.log.length;
      // 시간 모드: 표결은 낮 일정(본회의 개의·의원총회·약속)을 다 마친 뒤 밤 본회의에서 — 그 시각을 찍는다
      const voteAt = sc.clock && s.clock ? s.clock.now : undefined;
      if (voteAt !== undefined && (s.agenda.length > 0 || Object.values(s.bills).some((b) => b.status === 'filibuster'))) {
        log(s, `🔔 ${hhmm(voteAt)} 밤 본회의 — 상정 안건 표결`);
      }
      resolveFloor(sc, s, rng);
      if (voteAt !== undefined) for (const l of s.log.slice(floorFrom)) l.at ??= voteAt;
      evening(sc, s, rng, s.log.slice(floorFrom));
      break;
    }
    case 'nextDay': {
      if (s.phase !== 'evening') return prev;
      countByElection(sc, s, rng);
      budgetDeadline(sc, s);
      budgetVote(sc, s, rng);
      budgetPromises(sc, s);
      hearingNight(sc, s, rng);
      caseNight(sc, s, rng);
      electionNight(sc, s);
      if (s.day >= sc.days) {
        for (const id of Object.keys(s.bills)) {
          if (s.bills[id].status === 'filibuster' || s.bills[id].status === 'scheduled') {
            s.bills[id].status = 'pending';
            log(s, `회기 종료로 「${billById(sc, id).title}」 처리 무산`, 'opposition', 'good');
          }
        }
        expirePromises(sc, s, s.day);
        finalScandals(sc, s, rng);
        scoreChapter(sc, s);
        s.ending = finalize(sc, s, rng);
        s.phase = 'ended';
      } else if (atChapterBreak(sc, s)) {
        closeChapter(sc, s);
      } else {
        advanceDay(sc, s, rng);
      }
      break;
    }
    case 'chooseTransition': {
      if (s.phase !== 'interlude' || !chooseTransition(sc, s, cmd.index, rng)) return prev;
      advanceDay(sc, s, rng);
      break;
    }
  }
  // 시간이 흐른 명령 뒤에는 돌발 시각·마감을 확인한다
  if (s.phase === 'strategy' && sc.clock && cmd.type !== 'answerSurprise') tickSurprise(sc, s, rng);
  s.rngState = rng.state;
  return s;
}

/** 밤이 지나고 다음 날 아침으로 */
function advanceDay(sc: Scenario, s: GameState, rng: Rng) {
  const decay = sc.difficulty?.allyDecay ?? 0;
  if (decay && s.world.allyRelation > 40) {
    s.world.allyRelation = clamp(s.world.allyRelation - decay);
    log(s, `${s.parties.ally.name}, "법안마다 따로 판단" — 협력 관계 ${decay} 식음`, 'opposition');
  }
  expirePromises(sc, s, s.day);
  coolDown(sc, s);
  s.day += 1;
  newCampaignDay(s);
  // 이 장 첫날: 헌법재판소 결정 (회기 끝이 아니라 장 첫머리에)
  if (currentChapter(sc, s)?.court && s.chapter!.startDay === s.day && !s.flags.courtDone) {
    resolveChallenges(sc, s, rng);
    s.flags.courtDone = true;
  }
  morningCommittee(sc, s);
  hearingMorning(sc, s, rng);
  startMorning(sc, s, rng);
}

/** UI용: 플레이어가 지금 이 이슈 대응을 쓸 수 있는지 */
export function playerCanRespond(sc: Scenario, s: GameState, issueId: string, index: number): boolean {
  if (s.phase !== 'strategy' || !playerHandlesMedia(sc, s) || !canRespond(sc, s, issueId, index, s.playerSide)) return false;
  return affordResponse(sc, s, sc.issues!.find((i) => i.id === issueId)!.responses[s.playerSide][index]);
}

/** UI용: 지금 이 면담을 시작할 수 있는지 (AP 포함) */
export function playerCanTalk(sc: Scenario, s: GameState, talkId: string): boolean {
  if (s.phase !== 'strategy') return false;
  const t = availableTalks(sc, s).find((x) => x.id === talkId);
  return !!t && affordTalk(sc, s, t);
}

/** UI용: 플레이어가 지금 쓸 수 있는지 */
export function playerCanUse(sc: Scenario, s: GameState, actionId: string, billId?: string): boolean {
  const a = sc.actions.find((x) => x.id === actionId);
  if (!a || s.phase !== 'strategy' || !affordAction(sc, s, a) || !roleAllows(sc, s, a)) return false;
  return canUse(sc, s, a, s.playerSide, billId);
}

/** 이 행동을 할 여유가 있나 — 시간 모드면 남은 시간·마감, 아니면 AP */
export function affordAction(sc: Scenario, s: GameState, a: Action): boolean {
  return sc.clock ? !!s.clock && canSpend(sc, s, actionCost(sc, s, a), a.kind) : a.apCost <= s.ap;
}

export function affordTalk(sc: Scenario, s: GameState, t: TalkCard): boolean {
  if (sc.clock && t.at !== undefined) return canBook(sc, s, t);
  return sc.clock ? !!s.clock && canSpend(sc, s, talkCost(sc, s, t)) : t.apCost <= s.ap;
}

export function affordResponse(sc: Scenario, s: GameState, r: IssueResponse): boolean {
  return sc.clock ? !!s.clock && canSpend(sc, s, issueCost(sc, s, r)) : r.apCost <= s.ap;
}

/** 지금 보여 줄 장면 (장면 진행이 꺼져 있거나 오늘 장면을 다 골랐으면 undefined) */
export const sceneNow = (sc: Scenario, s: GameState) => sceneNowWith(sc, s, (st, c) => reduce(sc, st, c));
/** 오늘 고를 수 있는 장면들 (「고르는 장면」의 날) */
export const sceneMenu = (sc: Scenario, s: GameState) => sceneMenuWith(sc, s, (st, c) => reduce(sc, st, c));
