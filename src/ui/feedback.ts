/**
 * 플레이어에게 '내 선택이 무엇을 바꾸는지' 보여주기 위한 표시용 계산.
 * 엔진 효과 경로를 사람이 읽는 이름으로 바꾸고, 상태 전후 차이를 칩으로 만든다.
 * (게임 규칙은 엔진에 있다 — 여기는 해석·표시만)
 */
import { bracket, josa } from '../engine/josa';
import { arcById, optionsFor, optionText, CHECK, nomineeById, askById, chapterTransition, currentChapter, promiseKindsFor, sceneById, sceneNow, sceneMenu, menuDay, fillScene } from '../engine';
import { actionLock, actorParty, buried, moodOf, baseMoodOf, baseMiss, toneLabel, verdictOf, type PartyRole, hearingStep, impeachForecast, HEARING_ATTACKER, caseOn, caseForecast, casePlayerDoes, prosecutorOf, voteWindow, lastVoteNight, draftedGrounds } from '../engine';
import { affordTalk, budgetAgreeShare, budgetAgreed, budgetOpen, budgetSatisfied, campaignOpen, roleCanCampaign, seatOutlook, sessionClosed, canAttend, upcomingSlots, dayEnd, deadlineOf, duration, hhmm, approvalPreview, availableTalks, issueById, otherSide, playerHandlesMedia, playerParty, playerRole, previewEnding, roleAllows, venueOf, briefEffects, eventChoices, liveSurprise, memberById, approachById, memberLabel, regionName, type ChoiceNote, type Command, type Action, type Effect, type GameState, type Role, type Scenario, type Side } from '../engine';

export interface Chip {
  label: string;
  /** 숫자 변화 (없으면 text만 표시) */
  delta?: number;
  /** 플레이어에게 좋은 변화인지 */
  good: boolean;
  text?: string;
}

const GAUGE: Record<string, string> = { approval: '지지율', centrist: '중도 신뢰', base: '지지층 결집', unity: '당내 결속' };

/** 효과 경로 → (이름, 플레이어 기준 +가 좋은가) */
export function describePath(path: string, actor: Side, player: Side, sc?: Scenario): { label: string; sign: 1 | -1 } | null {
  const abs = path.split('.').map((p) => (p === 'self' ? actor : p === 'other' ? otherSide(actor) : p));
  const whose = (side: string) => (side === player ? '' : '상대 ');
  const mine = (side: string): 1 | -1 => (side === player ? 1 : -1);
  if ((abs[0] === 'ruling' || abs[0] === 'opposition') && abs[1] === 'gauges') return { label: `${whose(abs[0])}${GAUGE[abs[2]] ?? abs[2]}`, sign: mine(abs[0]) };
  if (abs[0] === 'ally' && abs[1] === 'gauges') return { label: `${sc?.parties.find((p) => p.role === 'ally')?.name ?? '협력정당'} ${GAUGE[abs[2]] ?? abs[2]}`, sign: 1 };
  if (abs[0] === 'parties' && abs[2] === 'gauges') return { label: `${whose(abs[1])}${GAUGE[abs[3]] ?? abs[3]}`, sign: mine(abs[1]) };
  if (abs[0] === 'world') {
    if (abs[1] === 'allyRelation') return { label: '협력정당 관계', sign: player === 'ruling' ? 1 : -1 };
    if (abs[1] === 'legitimacy') return { label: `${whose(abs[2])}정당성`, sign: mine(abs[2]) };
    if (abs[1] === 'media') return { label: `${whose(abs[2])}언론 주도권`, sign: mine(abs[2]) };
    if (abs[1] === 'filibusterTokens') return { label: '필버 토큰', sign: player === 'opposition' ? 1 : -1 };
  }
  if (abs[0] === 'ap') return { label: '행동력', sign: 1 };
  // 법안별 표 이동 — 여당엔 +가 찬성표, 야당엔 −가 이탈표
  if (abs[0] === 'bills' && abs[2] === 'support') return { label: `「${billTitle(sc, abs[1])}」 표`, sign: player === 'ruling' ? 1 : -1 };
  return null;
}

/** 협력정당 당론 이름 */
export const ALLY_LINE: Record<string, string> = { yes: '소추 찬성', free: '자유 투표', no: '표결 불참' };

const billTitle = (sc: Scenario | undefined, id: string) => sc?.bills.find((b) => b.id === id)?.title ?? id;

export function effectChips(effects: Effect[] | undefined, actor: Side, player: Side, sc?: Scenario): Chip[] {
  const out: Chip[] = [];
  for (const e of effects ?? []) {
    const bill = e.path.match(/^bills\.(\w+)\.status$/);
    if (bill && e.set === 'withheld') {
      out.push({ label: `「${billTitle(sc, bill[1])}」 이번 회기 보류`, good: player === 'opposition' });
      continue;
    }
    if (e.path === 'impeachCase.allyLine' && typeof e.set === 'string') {
      out.push({ label: `당론 → ${ALLY_LINE[e.set] ?? e.set}`, good: true });
      continue;
    }
    if (e.delta === undefined || e.delta === 0) continue;
    const d = describePath(e.path, actor, player, sc);
    if (!d) continue;
    out.push({ label: d.label, delta: e.delta, good: e.delta * d.sign > 0 });
  }
  return out;
}

/** 엔진이 따로 처리하는 행동 종류의 결과 설명 */
export function actionChips(sc: Scenario, a: Action, player: Side, s?: GameState): Chip[] {
  const special: Record<string, Chip[]> = {
    schedule: [{ label: '오늘 저녁 본회의 표결에 올림', good: true }],
    filibuster: [{ label: '오늘 표결 저지 · 내일 종결 180표 넘으면 처리됨', good: true }],
    amend: [{ label: '상대 수용 시 양측 정당성 +8', good: true }, { label: '거부돼도 내 정당성 +3', good: true }],
    persuadeAlly: [{ label: '65%: 협력정당 관계 −15', good: true }, { label: '실패 시 정당성 −3', good: false }],
    challenge: [{ label: '회기 끝에 헌재 판단 → 무효 가능', good: true }],
    forcePass: [{ label: '즉시 가결 선포', good: true }, { label: '절차 하자 — 정당성 큰 타격', good: false }],
    occupy: [{ label: '오늘 표결 물리적 저지', good: true }, { label: '절차 위반 — 정당성 큰 타격', good: false }],
  };
  if (s?.flags.filibusterWeakened) special.filibuster = [{ label: '개정 국회법: 오늘 바로 종결 표결 — 180표 못 넘으면 하루 저지', good: true }];
  const chips = [...(special[a.kind] ?? []), ...effectChips(a.effects, a.side, player)];
  if (a.tokenCost) chips.push({ label: '필버 토큰', delta: -a.tokenCost, good: false });
  if (a.smokescreen) chips.push({ label: `우리 겨냥 이슈 열기 −${a.smokescreen}`, good: true });
  if (a.spawnIssue) chips.push({ label: `상대에게 이슈: ${issueById(sc, a.spawnIssue)?.title ?? ''}`, good: true });
  if (a.covert) chips.push({ label: `발각 위험 ${Math.round(a.covert.risk * 100)}%/일`, good: false });
  if (a.backfire) chips.push({ label: '역풍 가능', good: false });
  if (a.buzz && s && buried(s, a)) chips.push({ label: '오늘은 더 올려도 묻힌다', good: false });
  const tc = toneChip(sc, s, a.side, a.tone, actorParty(sc, a.side, a.roles, s));
  if (tc) chips.unshift(tc);
  const used = s?.usedCount?.[a.id] ?? 0;
  if (used > 0) chips.push({ label: `되풀이 ${used + 1}번째 — 효과 줄어듦`, good: false });
  // 되풀이 제한 — 걸리지 않았을 때만 미리 알려 준다(걸렸으면 카드 머리에 「n일째부터 다시」)
  if (!s || !actionLock(s, a)) {
    if (a.maxUses === 1) chips.push({ label: '한 판에 한 번', good: false });
    else if (a.maxUses) chips.push({ label: `한 판에 ${a.maxUses}번까지`, good: false });
    if (a.cooldown) chips.push({ label: a.cooldown === 1 ? '하루 걸러 한 번' : `${a.cooldown + 1}일에 한 번`, good: false });
  }
  return chips;
}

/** 말의 결 칩 — 지금 여론이 이 말을 반기는지 (시나리오 publicMood가 있을 때만) */
export function toneChip(sc: Scenario, s: GameState | undefined, side: Side, tone: string | undefined, party?: PartyRole, amplify = false): Chip | undefined {
  if (!sc.publicMood || !tone) return undefined;
  const name = `「${toneLabel(sc, tone)}」의 말`;
  if (!s) return { label: name, good: true };
  const v = verdictOf(sc, s, side, tone, party ?? side, amplify);
  const b = baseMiss(sc, s, side, tone, party ?? side);
  const tail = b ? ' · 지지층은 실망' : '';
  if (v === 'fit') return { label: `${name} — 지금 여론이 반긴다${tail}`, good: !b };
  if (v === 'miss') return { label: `${name} — 지금 여론이 꺼린다${tail}`, good: false };
  if (v === 'stale') return { label: `${name} — 방금 한 말과 같아 식상${tail}`, good: false };
  if (v === 'spent') return { label: `${name} — 여론이 반기지만 오늘 반응은 이미 받았다${tail}`, good: !b };
  return b ? { label: `${name} — 지지층이 실망한다`, good: false } : { label: `${name} — 무난`, good: true };
}

/** 지금 여론의 분위기 한 줄 */
export function moodLine(sc: Scenario, s: GameState, side: Side, party?: PartyRole): string | undefined {
  const m = sc.publicMood ? moodOf(sc, s, side, party ?? side) : undefined;
  if (!m) return undefined;
  const t = (xs: string[]) => xs.map((x) => `「${toneLabel(sc, x)}」`).join('·');
  const b = baseMoodOf(sc, s, side, party ?? side);
  const base = b && b.dislikes.length ? ` / 지지층은 ${b.label} — ${t(b.dislikes)}에 실망` : '';
  return `${m.label} — ${t(m.wants)}의 말이 통하고${m.dislikes.length ? `, ${josa(t(m.dislikes), '은')} 반감을 산다` : ''}${base}`;
}

/** 플레이어 관점의 핵심 수치 스냅샷 (중요한 순서대로) */
export type Metrics = Record<string, { label: string; value: number; sign: 1 | -1; max: number; big?: boolean }>;

export function metrics(sc: Scenario, s: GameState): Metrics {
  const me = s.playerSide;
  const op = otherSide(me);
  const m: Metrics = {};
  const pv = previewEnding(sc, s);
  // 지지율은 저녁에 반영되지만, 결정마다 '오늘 밤 예상치'로 바로 보여 준다
  m.approval = { label: '지지율', value: approvalPreview(s, me), sign: 1, max: 100, big: true };
  m.opApproval = { label: '상대 지지율', value: approvalPreview(s, op), sign: -1, max: 100, big: true };
  m.perf = { label: '예상 성과', value: pv.performance, sign: 1, max: 100 };
  m.legit = { label: '예상 정당성', value: pv.legitimacy, sign: 1, max: 100 };
  for (const k of ['centrist', 'base', 'unity']) {
    m[`me.${k}`] = { label: GAUGE[k], value: s.parties[me].gauges[k as 'base'], sign: 1, max: 100 };
  }
  // 협력정당 대표: 내 당 게이지
  if (playerParty(sc, s) === 'ally') {
    for (const k of ['approval', 'centrist', 'base', 'unity']) {
      m[`party.${k}`] = { label: `${s.parties.ally.name} ${GAUGE[k] ?? '지지율'}`, value: s.parties.ally.gauges[k as 'base'], sign: 1, max: 100 };
    }
  }
  for (const k of ['centrist', 'base', 'unity']) {
    m[`op.${k}`] = { label: `상대 ${GAUGE[k]}`, value: s.parties[op].gauges[k as 'base'], sign: -1, max: 100 };
  }
  m.ally = { label: '협력정당 관계', value: s.world.allyRelation, sign: me === 'ruling' ? 1 : -1, max: 100 };
  m.tokens = { label: '필버 토큰', value: s.world.filibusterTokens, sign: me === 'opposition' ? 1 : -1, max: Math.max(5, s.world.filibusterTokens) };
  // 면담 등으로 움직인 법안별 표 — 내 편으로 온 표가 +
  for (const b of sc.bills) {
    m[`swing.${b.id}`] = { label: `${b.title} 표`, value: (s.bills[b.id].support ?? 0) * (me === 'ruling' ? 1 : -1), sign: 1, max: 8 };
  }
  if (s.world.media) {
    m.media = { label: '언론 주도권', value: s.world.media[me], sign: 1, max: 100 };
    m.opMedia = { label: '상대 언론 주도권', value: s.world.media[op], sign: -1, max: 100 };
  }
  return m;
}

export interface Change {
  key: string;
  label: string;
  from: number;
  to: number;
  max: number;
  good: boolean;
  big?: boolean;
}

/** 두 스냅샷 사이에서 바뀐 수치 (metrics 순서 유지) */
export function diffRows(a: Metrics, b: Metrics): Change[] {
  const out: Change[] = [];
  for (const k of Object.keys(b)) {
    const from = a[k]?.value ?? b[k].value;
    const d = b[k].value - from;
    if (d !== 0) out.push({ key: k, label: b[k].label, from, to: b[k].value, max: b[k].max, good: d * b[k].sign > 0, big: b[k].big });
  }
  return out;
}

export function diffChips(a: Metrics, b: Metrics): Chip[] {
  return diffRows(a, b).map((r) => ({ label: r.label, delta: r.to - r.from, good: r.good }));
}

export const QUADRANT_LABEL: Record<string, string> = {
  HH: '성과↑ 정당성↑',
  HL: '성과↑ 정당성↓',
  LH: '성과↓ 정당성↑',
  LL: '성과↓ 정당성↓',
};

export interface Advice {
  text: string;
  tone: 'urgent' | 'tip' | 'done';
}

/** 보좌관 조언 — 지금 가장 급한 것 1–2개 */
export function advise(sc: Scenario, s: GameState): Advice[] {
  if (s.phase !== 'strategy') return [];
  const me = s.playerSide;
  const g = s.parties[me].gauges;
  const role = playerRole(sc, s);
  const np = !!role?.nonpartisan;
  const camp = np ? (me === 'ruling' ? '여당' : '야당') : '우리';
  const mate = role ? (np ? role.teammate : `${role.teammate}(동료)`) : '';
  const out: Advice[] = [];
  // 플레이어가 직접 쓸 수 있는 카드만 추천한다 — 「무대 › 카드」
  const mine = sc.actions.filter((a) => roleAllows(sc, s, a) && !a.outOfProcedure && !a.covert);
  const where = (a: Action) => `${venueName(venueOf(a), role)} › 「${a.label}」`;
  const raising = (path: string, sign = 1) =>
    mine.filter((a) => a.effects.some((e) => e.path === path && (e.delta ?? 0) * sign > 0)).slice(0, 2).map(where).join(' 또는 ');
  const against = s.issues.filter((i) => issueById(sc, i.id)?.against === me);
  // 다음 회의에서 언론 대응을 참모진에게 맡길 수 있으면 알려 준다
  const nextMeet = sc.clock?.scenes && s.clock ? upcomingSlots(sc, s).find((f) => canAttend(sc, s, f) && sc.clock!.scenes!.some((x) => x.slots.includes(f.id))) : undefined;
  const handOff = nextMeet ? ` ${hhmm(nextMeet.at)} ${nextMeet.label}에 참석하면 논평은 대변인실에 맡길 수도 있어요.` : '';
  // 시간 모드: 마감 시각 안내
  const deadline = (a: Action) => {
    const d = deadlineOf(sc, a.kind);
    return d !== undefined && s.clock ? ` (마감 ${hhmm(d)})` : '';
  };
  if (sc.clock && s.clock) {
    if (s.clock.now >= dayEnd(sc, s)) return [{ text: `${hhmm(s.clock.now)} — 밤샘 중입니다. 더 일할수록 내일 늦게 시작해요. 「오늘 일 마치기」로 하루를 닫으세요.`, tone: 'done' }];
  } else if (s.ap <= 0) return [{ text: '행동력을 다 썼습니다. 「본회의 열기」를 눌러 오늘의 표결을 진행하세요.', tone: 'done' }];
  const live = s.director?.live ? sc.surprises?.find((x) => x.id === s.director!.live!.id) : undefined;
  if (live) out.push({ text: `${live.request ? '📨 요청' : '⚡ 돌발'} ${bracket(live.title)} — ${sc.clock ? `${hhmm(s.director!.live!.deadline)}까지` : '오늘 안에'} 입장을 내지 않으면 기본 대응으로 처리됩니다.`, tone: 'urgent' });
  const hot = (s.scandals ?? []).find((x) => x.target === me && x.stage !== 'done' && x.stage !== 'tip' && !x.picks[me] && !x.covered);
  if (hot) out.push({ text: `🕵 우리 쪽 의혹이 ${x2(hot.stage)} 단계입니다 — 상황 칸의 의혹 카드에서 사실 확인 후 대응하세요. 침묵하면 사실일 때 더 크게 다칩니다.`, tone: 'urgent' });
  if (sc.committee && !sessionClosed(s)) {
    const N = sc.committee.stages.length;
    const mineFirst = (id: string) => (s.priorities?.[me]?.includes(id) ? 0 : 1);
    const inCommittee = sc.bills
      .filter((b) => { const st = s.bills[b.id]; return st.known !== false && st.status === 'pending' && (st.stage ?? N) < N && st.fastTrackDay === undefined && b.weight[me] >= 2; })
      .sort((a, b) => mineFirst(a.id) - mineFirst(b.id) || b.weight[me] - a.weight[me]);
    if (me === sc.committee.autoFor) {
      const held = inCommittee.find((b) => (s.bills[b.id].hold ?? 0) > 0);
      if (held) out.push({ text: `🏛 ${josa(`「${held.title}」`, '이')} 상임위에서 묶여 있습니다 — 국회 무대의 위원장 직권 상정·조정위 맞불·신속처리로 풀 수 있지만, 대부분 정당성이 듭니다.`, tone: 'tip' });
    } else {
      const next = inCommittee.find((b) => { const st = s.bills[b.id]; return !st.hold && st.stage === N - 1; });
      if (next) out.push({ text: `🏛 ${josa(`「${next.title}」`, '이')} 법사위 마지막 관문에 있습니다 — 묶지 않으면 곧 본회의로 갑니다. 묶을수록 「발목 잡기」 비판도 쌓입니다.`, tone: 'tip' });
    }
  }
  const dueToday = (s.promises ?? []).filter((p) => p.side === me && p.state === 'open' && p.dueDay <= s.day);
  if (dueToday.length) out.push({ text: `오늘까지 지켜야 할 약속이 ${dueToday.length}건 — 의원 명부의 📒 약속 장부에서 「지키기」를 누르세요. 넘기면 그 의원이 등을 돌립니다. 약속은 대신 지켜 줄 사람이 없어요.`, tone: 'urgent' });
  if (sessionClosed(s)) {
    if (budgetOpen(sc, s)) {
      const b = s.budget!;
      const left = sc.budget!.deadlineDay - s.day;
      out.push(b.late
        ? { text: sc.budget!.lateTalks ? `💰 예산 법정 기한은 넘겼지만 협상은 오늘까지 — ${budgetAgreed(sc, s) ? '지금 안이면 오늘 밤 합의 처리됩니다.' : '합의가 없으면 오늘 밤 여당 주도 처리로 갑니다.'}` : '💰 예산 법정 기한을 넘겨 정부 원안이 자동 부의됐습니다 — 오늘 밤 표결. 합의가 없으면 여당 주도 처리로 갑니다.', tone: 'urgent' }
        : budgetAgreed(sc, s)
          ? { text: `💰 지금 예산 합의안이면 양쪽 다 합의합니다 — ${left > 0 ? `기한까지 ${left}일, 지키기만 하면` : '오늘 밤 그대로 가면'} 법정 기한 안 처리.`, tone: 'tip' }
          : { text: `💰 예산 ${left > 0 ? `법정 기한까지 ${left}일` : '오늘 밤이 법정 기한'} — ${budgetSatisfied(sc, s, me) ? '상대 요구가 덜 반영돼 합의가 안 됩니다. 상황 칸 예산 협상에서 상대 항목을 하나 받아 주세요.' : `우리 요구가 ${Math.round(budgetAgreeShare(sc, s, me) * 100)}%에 못 미칩니다. 상황 칸 예산 협상에서 상대 항목을 빼고 우리 항목을 넣으세요.`}`, tone: left <= 0 ? 'urgent' : 'tip' });
    }
    const step = hearingStep(sc, s);
    if (step !== 'closed') {
      const att = me === HEARING_ATTACKER;
      out.push(step === 'probe'
        ? { text: `🪑 인사청문회까지 ${sc.hearing!.hearingDay - s.day}일 — ${att ? '의혹을 사실 확인해 두면 청문회 날 헛다리를 피합니다.' : '사전 검증으로 사실인 의혹을 미리 알아 두세요. 해명 준비를 어디에 할지가 걸려 있습니다.'}`, tone: 'tip' }
        : step === 'focus'
          ? { text: `🪑 오늘 인사청문회 — 후보자마다 ${sc.hearing!.maxFocus}건씩 ${att ? '질의를 집중할 의혹을' : '해명을 준비할 의혹을'} 고르세요. 고르지 않으면 ${att ? '질의가 흩어집니다' : '맨몸으로 청문회에 나갑니다'}.`, tone: 'urgent' }
          : { text: `🪑 오늘 밤 ${att ? '경과보고서 채택 여부' : '임명 여부'}가 정해집니다 — 상황 칸 인사청문회 판에서 고르세요.`, tone: 'urgent' });
    }
    if (s.hearing?.impeach && !s.hearing.impeach.result) {
      const f = impeachForecast(sc, s);
      out.push({ text: `🔨 탄핵소추안 표결 ${s.hearing.impeach.day === s.day ? '내일' : '오늘'} 밤 — 찬성 예상 약 ${f.yes}표 / 필요 ${f.needed}표.`, tone: 'urgent' });
    }
    if (campaignOpen(sc, s)) {
      const left = sc.byElection!.day - s.day;
      const tight = sc.byElection!.seats.filter((x) => !seatOutlook(sc, s, x).lead).length;
      out.push({
        text: `🗳 재보궐 ${left ? `개표까지 ${left}일` : '오늘 밤 개표'} — 초접전 ${tight}곳. ${roleCanCampaign(sc, s) ? '상황 칸의 재보궐 판에서 접전 권역으로 유세를 가세요(이동 시간이 큽니다).' : '대통령은 선거 중립 — 유세는 당 지도부가 합니다. 중도 신뢰를 지키는 게 곧 선거 운동입니다.'}`,
        tone: left <= 1 ? 'urgent' : 'tip',
      });
    }
  } else if (caseOn(sc, s)) {
    const cfg = sc.impeachCase!;
    const st = s.impeachCase!;
    const pros = me === prosecutorOf(cfg);
    const f = caseForecast(sc, s);
    if ((st.stage === 'draft' || st.stage === 'filed') && !casePlayerDoes(sc, s, 'file')) {
      out.push({ text: `⚖ ${st.stage === 'draft' ? '발의 전' : `표결 기한 ${lastVoteNight(sc, s)}일째 밤`} — 예상 찬성 ${f.yes} / 가결 ${cfg.passSeats}. 국회 일은 ${josa(mate || '동료', '가')} 합니다. ${role?.home?.label ?? '집무실'}에서 ${pros ? '당론을 정해 표를 모으거나 출구를 여세요' : '사과할지 맞설지 정해 표를 움직이세요'}.`, tone: 'tip' });
    } else if (st.stage === 'draft') {
      if (pros) {
        const n = draftedGrounds(sc, s).length;
        out.push(s.day < cfg.fileFrom
          ? { text: `⚖ 발의는 ${cfg.fileFrom}일째부터 — 그 전에 서류철에서 사유를 고르고, 헌재까지 갈 사유는 사실 확인을 해 두세요. 사실이 아닌 사유는 헌재에서 무너집니다.`, tone: 'tip' }
          : { text: `⚖ 발의 기한 ${cfg.fileTo}일째까지 ${cfg.fileTo - s.day}일 — 사유 ${n}가지, 예상 찬성 ${f.yes} / 발의 ${cfg.proposeSeats} · 가결 ${cfg.passSeats}. ${f.yes >= cfg.passSeats ? '가결선을 넘겼습니다.' : '가결선까지 명분이나 바른길당 표가 더 필요합니다.'}`, tone: s.day >= cfg.fileTo ? 'urgent' : 'tip' });
      } else out.push({ text: `⚖ 상대가 소추 사유를 고르고 있습니다 — 지금 예상 찬성 ${f.yes}, 가결선 ${cfg.passSeats}. 발의 전에 바른길당을 붙잡고 상대 쪽 이탈표를 늘리면 발의 자체를 단념시킬 수 있습니다.`, tone: 'tip' });
    } else if (st.stage === 'filed') {
      const last = lastVoteNight(sc, s)!;
      if (!voteWindow(sc, s)) out.push({ text: `⚖ 소추안이 보고됐습니다 — 내일부터 ${last}일째 밤까지 표결할 수 있고, 넘기면 폐기됩니다.`, tone: 'tip' });
      else out.push(pros
        ? { text: `⚖ 표결 기한 ${last === s.day ? '오늘 밤이 마지막' : `${last}일째 밤까지`} — 예상 찬성 ${f.yes} / 가결 ${cfg.passSeats}. 서류철에서 「표결 요구」를 해야 오늘 밤 표결합니다.`, tone: last === s.day ? 'urgent' : 'tip' }
        : { text: `⚖ 표결 기한 ${last === s.day ? '오늘 밤이 마지막' : `${last}일째 밤까지`} — 예상 찬성 ${f.yes} / 가결 ${cfg.passSeats}. 서류철의 「합법 지연」으로 표결을 미룰 수 있고, 기한을 넘기면 폐기됩니다.`, tone: 'urgent' });
    } else if (st.stage === 'passed' && !st.court) {
      out.push({ text: `⚖ 헌재 결정 ${cfg.court.day}일째 밤 — 서류철에서 사유마다 ${pros ? '증거를 제출' : '해명을 제출'}하세요(사유마다 2번까지). 헌재는 사실과 중대성만 봅니다.`, tone: 'tip' });
    }
    if (sc.election && !s.election && s.day < sc.election.day) out.push({ text: `🗳 ${sc.election.day}일째 밤 총선 — 득표율은 정당성과 지지율 흐름을 따라갑니다.`, tone: 'tip' });
  } else if (s.director?.floorSuspended) {
    out.push({ text: '오늘은 돌발 사태로 본회의 표결이 없습니다 — 상정·필리버스터는 내일로 미루고, 관계·여론을 다지는 날로 쓰세요.', tone: 'tip' });
  } else if (me === 'ruling') {
    const pending = sc.bills.filter((b) => s.bills[b.id].status === 'pending' && s.bills[b.id].known !== false);
    const carried = sc.bills.filter((b) => s.bills[b.id].status === 'filibuster').length;
    const sched = mine.find((a) => a.kind === 'schedule');
    if (sched && s.agenda.length + carried < sc.floorSlotsPerDay && pending.length > 0)
      out.push({
        text: s.agenda.length === 0
          ? `아직 오늘 올린 법안이 없습니다. ${josa(where(sched), '로')} 올려야 오늘 표결합니다${deadline(sched)}. (성과는 법안 통과로 쌓여요)`
          : `본회의 자리가 하나 남았습니다. ${josa(where(sched), '로')} 한 건 더 올릴 수 있어요.`,
        tone: s.agenda.length === 0 ? 'urgent' : 'tip',
      });
    const ally = raising('world.allyRelation');
    if (s.world.allyRelation < 50) out.push({ text: `협력정당 관계 ${s.world.allyRelation} — 50 아래면 바른길당 표가 절반만 옵니다. 필리버스터 종결(180)이 위험해요.${ally ? ` ${josa(ally, '로')} 끌어올리세요.` : ''}`, tone: 'urgent' });
  } else {
    const hot = s.agenda.filter((id) => !s.filibusterTargets.includes(id) && !s.bills[id].amended);
    const fil = mine.find((a) => a.kind === 'filibuster');
    if (hot.length && fil && s.world.filibusterTokens > 0) {
      const t = sc.bills.find((b) => b.id === hot[0])!;
      out.push({ text: `여당이 「${t.title}」 상정 — ${josa(where(fil), '로')} 오늘 표결을 막을 수 있어요${deadline(fil)}. (통과되면 우리 성과가 깎여요)`, tone: 'urgent' });
    }
    const shake = mine.filter((a) => a.kind === 'persuadeAlly' || a.effects.some((e) => e.path === 'world.allyRelation' && (e.delta ?? 0) < 0)).slice(0, 2).map(where).join(' 또는 ');
    if (s.world.allyRelation >= 50) out.push({ text: `협력정당 관계 ${s.world.allyRelation} — 50 아래로 떨어뜨리면 여당의 종결선(180)이 무너집니다.${shake ? ` ${josa(shake, '로')} 흔드세요.` : ''}`, tone: 'tip' });
  }
  const unity = raising('self.gauges.unity');
  if (g.unity < 60) out.push({ text: `당내 결속 ${g.unity} — 60 아래면 쟁점 표결에서 ${np ? '여당' : '우리 쪽'} 이탈표가 나옵니다.${unity ? ` ${josa(unity, '로')} 다잡으세요.` : ''}`, tone: 'urgent' });
  if (against.length) {
    out.push(playerHandlesMedia(sc, s)
      ? { text: `${josa(camp, '을')} 겨냥한 뉴스 이슈 ${against.length}건 — 언론 탭에서 대응하지 않으면 저녁마다 중도 신뢰가 깎입니다.${handOff}`, tone: 'urgent' }
      : { text: `${josa(camp, '을')} 겨냥한 뉴스 이슈 ${against.length}건 — 언론 대응은 ${josa(mate, '가')} 맡습니다. 남은 이슈는 저녁마다 중도 신뢰를 깎아요.`, tone: 'tip' });
  }
  const centrist = raising('self.gauges.centrist');
  if (s.softCap !== undefined && g.centrist >= s.softCap + 20 && g.centrist < 90) out.push({ text: `중도 신뢰 ${g.centrist} — 높을수록 더 올리기 어렵습니다(같은 일도 효과가 줄어요). 지금은 지키는 쪽에 시간을 쓰는 게 낫습니다.`, tone: 'tip' });
  if (g.centrist < 40) out.push({ text: `중도 신뢰 ${g.centrist} — 정당성 축이 떨어지고 있어요.${centrist ? ` ${josa(centrist, '가')} 도움이 됩니다.` : ''}`, tone: 'tip' });
  const talks = availableTalks(sc, s).filter((t) => affordTalk(sc, s, t));
  if (talks.length && out.length < 2) {
    const t = talks.find((x) => x.bill) ?? talks[0];
    out.push({ text: `${venueName(t.venue, role)}에 면담 요청이 ${talks.length}건 있습니다. ${josa(t.who.title, '이')} 만나자고 합니다 — 「${t.topic}」`, tone: 'tip' });
  }
  if (out.length < 2 && s.members) {
    const close = sc.bills.find((b) => {
      const st = s.bills[b.id];
      return st.known !== false && (st.status === 'scheduled' || st.status === 'filibuster') && b.weight[me] >= 2;
    });
    if (close) out.push({ text: `「${close.title}」 표결이 다가옵니다 — 👥 의원 명부에서 흔들리는 의원을 찾아가면 표가 움직여요.`, tone: 'tip' });
  }
  if (out.length === 0) {
    out.push(sc.clock && s.clock
      ? { text: `지금 ${hhmm(s.clock.now)}, 남은 시간 ${duration(Math.max(0, dayEnd(sc, s) - s.clock.now))}. 게이지가 낮은 곳을 보강하거나, 할 일을 마쳤으면 하루를 닫으세요.`, tone: 'tip' }
      : { text: `남은 행동력 ${s.ap}. 게이지가 낮은 곳을 보강하거나, 준비가 됐으면 본회의를 여세요.`, tone: 'tip' });
  }
  return out.slice(0, 2);
}



const VENUE_NAME: Record<string, string> = { assembly: '국회', media: '언론', street: '광장', backroom: '회동·밀실', office: '집무실' };
function venueName(v: string, role?: Role) {
  return v === 'office' ? role?.home?.label ?? VENUE_NAME.office : VENUE_NAME[v];
}

const x2 = (st: string) => (st === 'report' ? '보도' : '확산');

export type Who = 'me' | 'mate' | 'ally' | 'rival' | 'none';

/**
 * 기록 한 줄이 누구의 일인지 — 결과 창에서 '나 / 동료 / 협력정당 / 상대'로 나눠 보여 주기 위해.
 * 문장 앞의 「[사건 제목]」과 「정당명:」「정당명,」 머리말은 떼고, 그 정당으로 주인을 정한다.
 * 머리말이 없으면 fallbackSide(기록의 진영)로 판단하고, 그것도 없으면 'none'.
 */
export function whoDid(s: GameState, l: { text: string; byTeammate?: boolean; side?: Side }, useSide = true): { who: Who; text: string; badge?: string } {
  // 「[사건 제목] …」은 아침 사건에 대한 선택, 「[면담 · 직함] …」은 면담에서 한 말
  const head = l.text.match(/^\[([^\]]*)\]/)?.[1];
  const choice = !!head && !['속보', '제보', '의혹 확산', '의혹 결말', '사실 확인'].includes(head);
  const badge = !choice ? undefined : head!.startsWith('면담') ? head!.replace(/^면담 · /, '면담: ') : head!.startsWith('⚡') ? '돌발 대응' : head!.startsWith('🕵') ? '의혹 대응' : '아침 선택';
  let text = l.text.replace(/^\[[^\]]*\]\s*/, '');
  const me = s.playerSide;
  const names: [Who, string][] = [
    ['me', s.parties[me].name],
    ['rival', s.parties[otherSide(me)].name],
    ['ally', s.parties.ally.name],
  ];
  let who: Who = 'none';
  for (const [w, name] of text.startsWith('👥') ? [] : names) {
    const m = text.match(new RegExp(`^${name}\\s*[:,]\\s*`));
    if (m) { who = w; text = text.slice(m[0].length); break; }
    if (text.startsWith(name)) { who = w; break; }
  }
  // 의원 접촉 기록(👥)은 이름이 의원 소속으로 시작하므로 기록한 진영으로 가린다
  if (who === 'none' && (useSide || l.text.startsWith('👥')) && l.side) who = l.side === me ? 'me' : 'rival';
  // 정당명 없는 아침 선택은 플레이어 자신의 기록 (상대 선택은 「정당명:」으로 남는다)
  if (who === 'none' && choice && (!l.side || l.side === me)) who = 'me';
  if (who === 'none' && l.byTeammate && l.side === me) who = 'me';
  if (who === 'me' && l.byTeammate) who = 'mate';
  if (l.text.startsWith('[속보]')) text = l.text;
  return { who, text, badge };
}

/** 기록의 좋고 나쁨은 기록된 진영 기준 — 플레이어 기준으로 뒤집어 보여 준다 */
export function toneFor(s: GameState, l: { tone?: 'good' | 'bad' | 'neutral'; side?: Side }): 'good' | 'bad' | 'neutral' | undefined {
  if (!l.side || l.side === s.playerSide || !l.tone || l.tone === 'neutral') return l.tone;
  return l.tone === 'good' ? 'bad' : 'good';
}

/** 큰 것부터: 지지율·성과·정당성을 먼저, 나머지는 크기순 */
function rankChips(chips: Chip[]): ChoiceNote['chips'] {
  const key = (c: Chip) => (/^(지지율|예상 성과|예상 정당성)$/.test(c.label) ? 100 : 0) + Math.abs(c.delta ?? 0);
  return chips
    .filter((c): c is Chip & { delta: number } => !!c.delta)
    .sort((a, b) => key(b) - key(a))
    .slice(0, 4)
    .map((c) => ({ label: c.label, delta: c.delta, good: c.good }));
}

/** 나에게 유리한 정도 — 성과·정당성은 결말을 가르니 두 배 */
function chipScore(chips: Chip[]): number {
  return chips.reduce((n, c) => n + (c.good ? 1 : -1) * Math.abs(c.delta ?? 0) * (/성과|정당성/.test(c.label) ? 2 : 1), 0);
}

/** 탄핵소추 결정으로 바뀐 예상 찬성표 — 소추하는 쪽이면 늘수록, 막는 쪽이면 줄수록 유리 */
function caseYesChip(sc: Scenario, before: GameState, after: GameState): Chip[] {
  if (!sc.impeachCase || !before.impeachCase || !after.impeachCase) return [];
  const d = caseForecast(sc, after).yes - caseForecast(sc, before).yes;
  if (!d) return [];
  const mine = before.playerSide === prosecutorOf(sc.impeachCase);
  return [{ label: '예상 찬성', delta: d, good: mine ? d > 0 : d < 0 }];
}

/**
 * 플레이어 결정 하나를 「나의 선택」 기록으로.
 * 아침 사건·법안 보고는 고른 것의 효과로 센다 — 마지막 보고 뒤엔 동료가 바로 움직여 전후 차이에 남의 몫이 섞이므로.
 * 행동·이슈 대응·면담은 그 결정 직후의 수치 차이로 센다(여론 반응까지 포함).
 */
export function noteChoice(sc: Scenario, before: GameState, after: GameState, cmd: Command): ChoiceNote | undefined {
  if (after === before) return undefined;
  const me = before.playerSide;
  const day = before.day;
  const diff = () => diffChips(metrics(sc, before), metrics(sc, after));
  // 탄핵소추 결정은 상대가 결집하는 것이 당연한 반응이라 유리·불리를 셀 때 상대 수치는 뺀다 — 발의가 「대가가 컸던 선택」으로 잡히지 않게
  const scoreOf = (kind: ChoiceNote['kind'], chips: Chip[]) => chipScore(kind === 'case' ? chips.filter((c) => !c.label.startsWith('상대')) : chips);
  const make = (kind: ChoiceNote['kind'], title: string, chips: Chip[], extra: Partial<ChoiceNote> = {}): ChoiceNote => ({ day, kind, title, chips: rankChips(chips), score: scoreOf(kind, chips), ...extra });
  switch (cmd.type) {
    case 'chooseEvent': {
      const ev = sc.events.find((e) => e.id === before.currentEventId);
      const c = ev ? eventChoices(ev, me, before.playerRole)[cmd.index] : undefined;
      return c && ev ? make('event', c.label, effectChips(c.effects, me, me, sc), { about: ev.title }) : undefined;
    }
    case 'brief': {
      const c = sc.briefing?.[me].choices[cmd.index];
      const bill = sc.bills.find((b) => b.id === cmd.billId);
      return c && bill ? make('brief', c.label, effectChips(briefEffects(c, bill), me, me, sc), { about: bill.title, billId: bill.id }) : undefined;
    }
    case 'act': {
      const a = sc.actions.find((x) => x.id === cmd.actionId);
      if (!a) return undefined;
      const opt = cmd.option ? a.options?.find((o) => o.id === cmd.option)?.label : undefined;
      const bill = cmd.billId ? sc.bills.find((b) => b.id === cmd.billId) : undefined;
      return make('act', a.label.replace('⚠ ', '') + (opt ? ` — ${opt}` : ''), diff(), { about: bill?.title, billId: bill?.id });
    }
    case 'respondIssue': {
      const iss = sc.issues?.find((i) => i.id === cmd.issueId);
      const r = iss?.responses[me][cmd.index];
      return r && iss ? make('issue', r.label, diff(), { about: iss.title }) : undefined;
    }
    case 'talk': {
      const t = sc.talks?.find((x) => x.id === cmd.talkId);
      return t ? make('talk', t.topic, diff(), { about: t.who.title, billId: t.bill }) : undefined;
    }
    // 탄핵소추(S04) — 사유 고르기·사실 확인·발의·표결 요구·지연·변론
    case 'caseDraft':
    case 'caseProbe':
    case 'caseArgue': {
      const g = sc.impeachCase?.grounds.find((x) => x.id === cmd.groundId);
      if (!g) return undefined;
      const verb = cmd.type === 'caseDraft' ? (cmd.on ? '소추 사유에 넣기' : '소추 사유에서 빼기') : cmd.type === 'caseProbe' ? '사실 확인' : '헌재 변론';
      return make('case', `${verb} — ${g.label}`, [...diff(), ...caseYesChip(sc, before, after)]);
    }
    // 장면 진행 — 고른 선택지 하나를 한 줄로 (묶인 명령을 따로 적지 않는다)
    case 'scene': {
      const now = menuDay(sc, before) ? sceneMenu(sc, before).find((m) => m.scene.id === cmd.sceneId) : sceneNow(sc, before);
      const o = now?.options.find((x) => x.index === cmd.index)?.option;
      if (!now || !o) return undefined;
      const isCase = o.do.some((c) => c.type.startsWith('case'));
      return make(isCase ? 'case' : 'act', fillScene(o.label, now.facts), [...diff(), ...caseYesChip(sc, before, after)], { about: fillScene(now.scene.title, now.facts) });
    }
    case 'caseFile':
    case 'caseCall':
    case 'caseDelay': {
      const title = cmd.type === 'caseFile' ? '탄핵소추안 발의' : cmd.type === 'caseCall' ? '표결을 요구' : '표결을 미루려 함';
      return make('case', title, [...diff(), ...caseYesChip(sc, before, after)]);
    }
    case 'answerSurprise': {
      const c = liveSurprise(sc, before);
      const ch = c ? eventChoices(c, me, before.playerRole)[cmd.index] : undefined;
      return c && ch ? make('surprise', ch.label, diff(), { about: c.title }) : undefined;
    }
    case 'visit': {
      const m = memberById(sc, cmd.memberId);
      const a = approachById(sc, cmd.approach);
      return m && a ? make('visit', a.label, diff(), { about: `${memberLabel(sc, m)} 의원`, billId: cmd.billId }) : undefined;
    }
    case 'campaign':
      return make('campaign', `${regionName(sc, cmd.region)} 유세`, diff(), { about: '총선' });
    // ── S01 심화판 장치 ──
    case 'meeting': {
      const x = before.meeting ? sceneById(sc, before.meeting.sceneId) : undefined;
      const c = x?.choices[cmd.index];
      return c ? make('meeting', c.label, diff(), { about: x!.speaker }) : undefined;
    }
    case 'budget': {
      const a = askById(sc, cmd.askId);
      return a ? make('budget', `${cmd.put ? '예산안에 넣기' : '예산안에서 빼기'} — ${a.label}`, diff(), { about: `${regionName(sc, a.region)} 예산` }) : undefined;
    }
    case 'budgetNote':
      return make('budget', '⚠ 쪽지 예산', diff(), { about: `${regionName(sc, cmd.region)} 지역 사업` });
    case 'hearingProbe':
    case 'hearingFocus': {
      const n = nomineeById(sc, cmd.nomineeId);
      const d = n?.doubts.find((x) => x.id === cmd.doubtId);
      if (!n || !d) return undefined;
      const verb = cmd.type === 'hearingProbe' ? '사실 확인' : me === HEARING_ATTACKER ? '청문회 집중 질의' : '해명 준비';
      return make('hearing', `${verb} — ${d.label}`, diff(), { about: n.office });
    }
    case 'hearingReport':
    case 'hearingDecide':
    case 'impeach':
    case 'inquiry': {
      const n = nomineeById(sc, cmd.nomineeId);
      if (!n) return undefined;
      const title =
        cmd.type === 'hearingReport' ? (cmd.adopt ? '경과보고서 채택' : '경과보고서 채택 거부')
          : cmd.type === 'hearingDecide' ? (cmd.appoint ? '임명' : '지명 철회')
          : cmd.type === 'impeach' ? '탄핵소추 발의' : '국정조사 요구';
      return make('hearing', title, diff(), { about: n.office });
    }
    case 'impeachRally':
      return make('hearing', me === HEARING_ATTACKER ? '「양심에 따른 표결」 호소' : '탄핵소추 반대 당론 단속', diff(), { about: '탄핵소추 표결' });
    case 'walkout': {
      const bill = sc.bills.find((b) => b.id === cmd.billId);
      return bill ? make('act', cmd.on ? '표결 때 퇴장' : '퇴장 거두기', diff(), { about: bill.title, billId: bill.id }) : undefined;
    }
    case 'scandal': {
      const x = before.scandals?.find((y) => y.id === cmd.arcId);
      const arc = arcById(sc, cmd.arcId);
      if (!x || !arc) return undefined;
      const o = cmd.option === CHECK ? undefined : optionsFor(sc, x, me).find((y) => y.id === cmd.option);
      const label = cmd.option === CHECK ? '사실 확인' : o ? optionText(o, before.playerRole).label : undefined;
      return label ? make('scandal', label, diff(), { about: arc.title }) : undefined;
    }
    case 'keepPromise': {
      const p = before.promises?.find((x) => x.id === cmd.promiseId);
      const k = p ? promiseKindsFor(sc, p.side).find((x) => x.id === p.kind) : undefined;
      const m = p ? memberById(sc, p.memberId) : undefined;
      return k ? make('promise', `약속 지킴 — ${k.label}`, diff(), { about: m ? `${memberLabel(sc, m)} 의원` : undefined, billId: p!.billId }) : undefined;
    }
    case 'prologue': {
      const c = sc.prologue?.chairs.choices[me][cmd.chair];
      const bills = cmd.priorities.map((id) => sc.bills.find((b) => b.id === id)?.title).filter(Boolean).join('·');
      return c ? make('plan', c.label, diff(), { about: `원 구성 · 우선 과제 ${bills}` }) : undefined;
    }
    case 'chooseTransition': {
      const ch = currentChapter(sc, before);
      const c = ch ? chapterTransition(ch, me, before.playerRole)?.choices[cmd.index] : undefined;
      // 장 넘김은 다음 장 목표·성과 기준이 함께 바뀌므로 전후 차이 대신 고른 것의 효과로
      return c ? make('plan', c.label, effectChips(c.effects, me, me, sc), { about: `${ch!.title.split('·')[0].trim()} 마무리` }) : undefined;
    }
    default:
      return undefined;
  }
}

/** 기록에 덧붙인다 (같은 결정을 두 번 넣지 않게 새 배열로) */
export function withNote(s: GameState, note: ChoiceNote | undefined): GameState {
  return note ? { ...s, journal: [...(s.journal ?? []), note] } : s;
}

export const CHOICE_KIND: Record<ChoiceNote['kind'], string> = { event: '아침', brief: '법안', act: '행동', issue: '이슈', talk: '면담', case: '탄핵소추', surprise: '돌발', visit: '의원', campaign: '유세', meeting: '회의', budget: '예산', hearing: '청문회', scandal: '의혹', promise: '약속', plan: '방향' };
