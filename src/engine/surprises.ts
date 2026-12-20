/**
 * 돌발 이벤트 + 감독(director).
 * 아침 사건과 달리 하루 중간, 행동 사이에 끼어든다. 감독은 간격(minGap·maxGap)과 긴장도(필리버스터·⚠·장외 행동)로
 * 오늘 돌발이 올지, 몇 시에 올지 정한다. 터지면 양 진영이 모두 반응하고, 플레이어가 마감까지 입장을 안 내면 「침묵」으로 처리.
 * 모든 우연은 시드 RNG.
 */
import type { Action, GameState, Scenario, Side, SurpriseCard, SurpriseChoice } from './types';
import { Rng } from './rng';
import { applyEffects, otherSide } from './paths';
import { log } from './actions';
import { clamp } from './rules';
import { chapterEndDay, currentChapter, eventChoices } from './chapters';
import { canSpend, hhmm, spend } from './clock';
import { legitimacyOf } from './endings';
import { applyReaction, asParty, planReaction, reactionScore } from './reaction';
import { playerParty } from './roles';
import { recordSaid } from './posts';

const SIDES: Side[] = ['ruling', 'opposition'];

export const surprisesOn = (sc: Scenario) => !!sc.director && !!sc.surprises?.length;

export const surpriseById = (sc: Scenario, id: string): SurpriseCard | undefined => sc.surprises?.find((x) => x.id === id);

export function initDirector(sc: Scenario, s: GameState) {
  if (surprisesOn(sc)) s.director = { tension: 0, lastDay: 0, seen: [] };
}

/** 행동이 판을 달굴 때 — 필리버스터·⚠·장외(광장) 행동 */
export function noteTension(sc: Scenario, s: GameState, a: Action) {
  if (!s.director || !sc.director) return;
  const t = sc.director.tension;
  let up = 0;
  if (a.kind === 'filibuster') up += t.filibuster;
  if (a.outOfProcedure) up += t.outOfProcedure;
  if (a.venue === 'street') up += t.street;
  s.director.tension = clamp(s.director.tension + up);
}

/** 밤마다 긴장도가 조금씩 가라앉는다 */
export function coolDown(sc: Scenario, s: GameState) {
  if (!s.director || !sc.director) return;
  s.director.tension = Math.round(s.director.tension * (1 - sc.director.decay));
}

/** 오늘이 이 장의 마지막 날인가 (장 결산 직전에는 돌발이 오지 않는다) */
function lastDayOfChapter(sc: Scenario, s: GameState): boolean {
  if (s.chapter && sc.chapters) return s.day >= chapterEndDay(sc, s.chapter.index);
  return s.day >= sc.days;
}

export function eligibleSurprises(sc: Scenario, s: GameState): SurpriseCard[] {
  const ch = currentChapter(sc, s)?.id;
  return (sc.surprises ?? []).filter(
    (c) =>
      !c.request &&
      !c.triggered &&
      !s.director!.seen.includes(c.id) &&
      (!c.chapters || (!!ch && c.chapters.includes(ch))) &&
      (!c.dayRange || (s.day >= c.dayRange[0] && s.day <= c.dayRange[1])),
  );
}

/** 오늘 돌발이 올 확률 (0이면 못 온다, 1이면 반드시) */
export function surpriseChance(sc: Scenario, s: GameState): number {
  const d = sc.director!;
  const st = s.director!;
  const gap = s.day - st.lastDay;
  if (st.lastDay && gap <= d.minGap) return 0;
  if (lastDayOfChapter(sc, s)) return 0;
  if (gap >= d.maxGap) return 1;
  return clamp(d.base + d.perTension * st.tension, 0, 1);
}

/**
 * 판세 — 지지율과 정당성(정당성 점수·중도 신뢰)의 평균.
 * 성과(법안 처리율)는 처음에 야당 100·여당 0에서 출발하므로 판세 비교에 쓰지 않는다.
 */
export const standingOf = (s: GameState, side: Side) => (s.parties[side].gauges.approval + legitimacyOf(s, side)) / 2;

/** 판세 보정 무게 — 어느 쪽이든 크게 뒤지면 그쪽을 돕는 돌발이 두 배 (진영 불문 같은 식) */
export function surpriseWeight(sc: Scenario, s: GameState, c: SurpriseCard): number {
  const w = c.weight ?? 1;
  if (!c.helps) return w;
  const mine = standingOf(s, c.helps);
  const theirs = standingOf(s, otherSide(c.helps));
  return theirs - mine >= sc.director!.comebackGap ? w * 2 : w;
}

/** 전략 회의 시작 — 오늘 돌발을 정한다. 시간 모드가 아니면 바로 터진다 */
export function planSurprise(sc: Scenario, s: GameState, rng: Rng) {
  if (!s.director) return;
  s.director.scheduled = undefined;
  s.director.live = undefined;
  s.director.floorSuspended = false;
  // 엔진이 부른 돌발(국정조사 조사계획서 등)이 먼저
  const q = s.director.queued?.shift();
  const forced = q ? surpriseById(sc, q) : undefined;
  if (forced) return schedule(sc, s, forced, rng);
  const p = surpriseChance(sc, s);
  if (p <= 0 || !rng.chance(p)) return planRequest(sc, s, rng);
  const c = rng.pickWeighted(eligibleSurprises(sc, s), (x) => surpriseWeight(sc, s, x));
  if (!c) return planRequest(sc, s, rng);
  schedule(sc, s, c, rng);
}

/** 요청이 올 수 있는가 — 같은 요청은 again일이 지나야, 장 결산 날에는 오지 않는다 */
export function eligibleRequests(sc: Scenario, s: GameState): SurpriseCard[] {
  const ch = currentChapter(sc, s)?.id;
  const seen = s.director?.requestSeen ?? {};
  return (sc.surprises ?? []).filter(
    (c) =>
      c.request &&
      !c.triggered &&
      (seen[c.id] === undefined || s.day - seen[c.id] >= (c.again ?? 3)) &&
      (!c.chapters || (!!ch && c.chapters.includes(ch))) &&
      (!c.dayRange || (s.day >= c.dayRange[0] && s.day <= c.dayRange[1])),
  );
}

/** 돌발이 없는 날 — 담화·인터뷰·토론 요청이 들어온다 (감독의 requests 규칙) */
function planRequest(sc: Scenario, s: GameState, rng: Rng) {
  const r = sc.director?.requests;
  const d = s.director!;
  if (!r || lastDayOfChapter(sc, s)) return;
  const gap = s.day - (d.requestDay ?? 0);
  if (gap < r.maxGap && !rng.chance(r.base)) return;
  const c = rng.pickWeighted(eligibleRequests(sc, s), (x) => x.weight ?? 1);
  if (c) schedule(sc, s, c, rng);
}

function schedule(sc: Scenario, s: GameState, c: SurpriseCard, rng: Rng) {
  const [a, b] = c.window;
  let at = a + Math.round((rng.next() * (b - a)) / 5) * 5;
  if (s.clock) at = Math.max(at, s.clock.now);
  s.director!.scheduled = { id: c.id, at };
  if (!sc.clock) fireSurprise(sc, s, rng);
}

/** 돌발이 터진다 — 양쪽에 생기는 일, 상대 AI의 반응 */
function fireSurprise(sc: Scenario, s: GameState, rng: Rng) {
  const d = s.director!;
  const sch = d.scheduled!;
  const c = surpriseById(sc, sch.id)!;
  d.scheduled = undefined;
  if (c.request) {
    (d.requestSeen ??= {})[c.id] = s.day;
    d.requestDay = s.day;
  } else {
    d.seen.push(c.id);
    d.lastDay = s.day;
  }
  // 다른 일(본회의·긴 일정)을 하는 사이 터졌으면 그 일이 끝나고서야 보고를 받는다 — 응답 시간은 그때부터
  const heard = s.clock ? Math.max(sch.at, s.clock.now) : sch.at;
  d.live = { id: c.id, at: sch.at, deadline: heard + c.respondWithin };
  const from = s.log.length;
  log(s, c.request ? `[요청] ${c.glyph} ${c.title}` : `[속보] ${c.glyph} ${c.title}`);
  stampAt(s, sch.at);
  for (const side of SIDES) applyEffects(s, c.onFire, side);
  if (c.suspendFloor) d.floorSuspended = true;
  const ai = otherSide(s.playerSide);
  const theirs = c.choices[ai];
  const pick = theirs[aiSurprisePick(theirs, rng, (x) => reactionScore(sc, s, ai, x.tone))];
  const r = planReaction(sc, s, ai, pick.tone);
  applyEffects(s, pick.effects, ai);
  log(s, pick.log ? `${s.parties[ai].name}: ${pick.log}` : `[⚡ ${c.title}] ${s.parties[ai].name}: ${pick.label}`, ai);
  stampAt(s, sch.at);
  applyReaction(s, ai, r);
  stampAt(s, sch.at);
  inOrder(s, from, sch.at);
}

/** 늦게 알게 된 기록은 그 시각 자리로 옮긴다 — 같은 날 그보다 늦은 시각 기록 앞에 */
function inOrder(s: GameState, from: number, at: number) {
  if (!s.clock) return;
  const later = s.log.findIndex((l, i) => i < from && l.day === s.day && l.at !== undefined && l.at > at);
  if (later < 0) return;
  const moved = s.log.splice(from);
  s.log.splice(later, 0, ...moved);
}

function stampAt(s: GameState, at: number) {
  const l = s.log[s.log.length - 1];
  if (s.clock && l.at === undefined) l.at = at;
}

/** 상대 AI의 반응 — 대체로 제게 이로운 쪽, 가끔은 다른 길 */
function aiSurprisePick(choices: SurpriseChoice[], rng: Rng, bonus: (c: SurpriseChoice) => number = () => 0): number {
  const score = (c: SurpriseChoice) => c.effects.reduce((n, e) => n + (e.delta ?? 0) * (e.path.startsWith('other') ? -1 : 1), 0) + bonus(c);
  if (rng.chance(0.25)) return Math.floor(rng.next() * choices.length);
  let best = 0;
  choices.forEach((c, i) => { if (score(c) > score(choices[best])) best = i; });
  return best;
}

/** 시간이 흐른 뒤 — 예정 시각이 지났으면 터뜨리고, 마감이 지났으면 침묵 처리 */
export function tickSurprise(sc: Scenario, s: GameState, rng: Rng) {
  const d = s.director;
  if (!d || !s.clock) return;
  if (d.scheduled && s.clock.now >= d.scheduled.at) fireSurprise(sc, s, rng);
  if (d.live && s.clock.now > d.live.deadline) silence(sc, s, `연락이 닿지 않아 ${hhmm(d.live.deadline)} 마감까지 입장을 못 냄`);
}

/** 입장을 내지 않음 — 기본값(silence) 선택지 */
function silence(sc: Scenario, s: GameState, why: string) {
  const d = s.director!;
  const c = surpriseById(sc, d.live!.id)!;
  const ch = eventChoices(c, s.playerSide, s.playerRole)[c.silence[s.playerSide]];
  const r = planReaction(sc, s, s.playerSide, ch.tone, playerParty(sc, s));
  applyEffects(s, answerEffects(sc, s, c, ch), s.playerSide);
  applyReaction(s, s.playerSide, r);
  log(s, `[⚡ ${c.title}] ${why} — ${ch.label}`, s.playerSide, 'bad');
  stampAt(s, d.live!.deadline);
  d.live = undefined;
}

/** 플레이어 답의 효과 — 요청은 그 인물의 당 몫(협력정당 대표면 그 당 게이지) */
export function answerEffects(sc: Scenario, s: GameState, c: SurpriseCard, ch: SurpriseChoice) {
  return c.request ? asParty(ch.effects, playerParty(sc, s), s.playerSide) : ch.effects;
}

/** 하루 마치기 — 아직 안 터진 돌발은 오늘은 오지 않고, 터졌는데 답 안 한 것은 침묵 */
export function closeSurprise(sc: Scenario, s: GameState, rng: Rng) {
  const d = s.director;
  if (!d) return;
  // 엔진이 부른 일(조사계획서 표결 등)은 하루를 일찍 닫아도 그날 처리된다 — 답하지 않으면 침묵 선택지
  if (d.scheduled && !d.live && surpriseById(sc, d.scheduled.id)?.triggered) fireSurprise(sc, s, rng);
  d.scheduled = undefined;
  if (d.live) silence(sc, s, '입장 없이 하루를 닫음');
}

export const liveSurprise = (sc: Scenario, s: GameState): SurpriseCard | undefined =>
  s.director?.live ? surpriseById(sc, s.director.live.id) : undefined;

export const answerCost = (ch: SurpriseChoice) => ({ work: ch.minutes ?? 0, travel: 0, total: ch.minutes ?? 0 });

export function canAnswer(sc: Scenario, s: GameState, index: number): boolean {
  const c = liveSurprise(sc, s);
  const ch = c?.choices[s.playerSide][index];
  if (!c || !ch || s.phase !== 'strategy') return false;
  return !sc.clock || canSpend(sc, s, answerCost(ch));
}

export function answerSurprise(sc: Scenario, s: GameState, index: number, rng: Rng): boolean {
  if (!canAnswer(sc, s, index)) return false;
  const c = liveSurprise(sc, s)!;
  const ch = eventChoices(c, s.playerSide, s.playerRole)[index];
  const from = s.log.length;
  const r = planReaction(sc, s, s.playerSide, ch.tone, playerParty(sc, s));
  applyEffects(s, answerEffects(sc, s, c, ch), s.playerSide);
  log(s, ch.log ?? `[⚡ ${c.title}] ${ch.label}`, s.playerSide);
  applyReaction(s, s.playerSide, r);
  recordSaid(s, c.title, ch.label, ch.tone);
  s.director!.live = undefined;
  if (sc.clock) {
    spend(sc, s, answerCost(ch), from);
    tickSurprise(sc, s, rng);
  }
  return true;
}
