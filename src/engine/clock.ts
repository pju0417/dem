/**
 * 시간 모드 — 하루를 AP 대신 분으로 쓴다.
 * 행동·면담·이슈 대응은 일하는 시간 + 이동 시간을 먹는다. 고정 일정(회의·본회의)은 그 시각에 그 자리에 가야 참석.
 * 남는 시간을 어디에 쓸지보다 무엇을 포기할지가 고민이 되게 한다.
 */
import type { Action, ActionKind, ClockRules, FixedSlot, GameState, IssueResponse, Scenario, TalkCard, Venue } from './types';
import { applyEffects } from './paths';
import { log } from './actions';
import { roleById } from './roles';
import { josa } from './josa';

export interface TimeCost {
  /** 일하는 분 */
  work: number;
  /** 이동 분 */
  travel: number;
  total: number;
  /** 일하러 가는 곳 (없으면 제자리 — 전화·성명) */
  to?: string;
}

export const clockOf = (sc: Scenario): ClockRules | undefined => sc.clock;

/** 분 → 「HH:MM」 (자정 넘으면 다시 0시부터) */
export function hhmm(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** 분 길이 → 「1시간 30분」 */
export function duration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h && m ? `${h}시간 ${m}분` : h ? `${h}시간` : `${m}분`;
}

/** 오늘 일을 마쳐야 하는 시각 (장 규칙으로 늘어날 수 있다). 밤샘은 여기서 overtime까지 */
export function dayEnd(sc: Scenario, s: GameState): number {
  return sc.clock!.end + (s.chapter?.rules?.extraMinutes ?? 0);
}

export function hardEnd(sc: Scenario, s: GameState): number {
  return dayEnd(sc, s) + sc.clock!.overtime;
}

/** 하루를 시작하는 곳 — 집무실 무대를 맡은 인물은 집무실, 아니면 국회 */
export function homePlace(sc: Scenario, s: GameState): string {
  const c = sc.clock!;
  return roleById(sc, s.playerRole)?.controls?.includes('office') ? 'office' : c.venuePlace.assembly ?? c.places[0].id;
}

export const REGION = 'region:';

export function placeOf(sc: Scenario, s: GameState, id: string): { name: string; glyph: string } {
  const home = roleById(sc, s.playerRole)?.home;
  if (id === 'office' && home) return { name: home.label, glyph: home.glyph };
  if (id.startsWith(REGION)) {
    const r = sc.clock?.regions?.find((x) => x.id === id.slice(REGION.length));
    return { name: `${r?.name ?? id} 지역 사무실`, glyph: '🗺' };
  }
  const p = sc.clock?.places.find((x) => x.id === id);
  return p ? { name: p.name, glyph: p.glyph } : { name: id, glyph: '📍' };
}

export function travelTime(c: ClockRules, a: string, b: string): number {
  if (a === b) return 0;
  const far = (x: string) => (x.startsWith(REGION) ? (c.regions?.find((r) => r.id === x.slice(REGION.length))?.minutes ?? 120) : 0);
  if (far(a) || far(b)) return far(a) + far(b);
  const hit = c.travel.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
  return hit ? hit[2] : c.travelDefault;
}

function costTo(sc: Scenario, s: GameState, work: number, venue?: Venue): TimeCost {
  const c = sc.clock!;
  const to = venue ? c.venuePlace[venue] : undefined;
  const travel = to && s.clock ? travelTime(c, s.clock.place, to) : 0;
  return { work, travel, total: work + travel, to };
}

export const actionCost = (sc: Scenario, s: GameState, a: Action) =>
  costTo(sc, s, a.minutes ?? sc.clock!.kindMinutes?.[a.kind] ?? a.apCost * sc.clock!.perAp.action, a.venue ?? 'assembly');

/** 면담 시간 — 약속 시각이 있는 면담은 제자리에서 섭외·준비 통화만 (그 자리에는 약속 시각에 간다) */
export const talkCost = (sc: Scenario, s: GameState, t: TalkCard): TimeCost => {
  const work = t.minutes ?? t.apCost * sc.clock!.perAp.talk;
  return t.at !== undefined ? { work, travel: 0, total: work } : costTo(sc, s, work, t.venue);
};

/** 약속 시각 면담이 놓일 일정 칸 */
export function talkSlot(sc: Scenario, t: TalkCard): FixedSlot {
  const c = sc.clock!;
  return { id: `talk:${t.id}`, at: t.at!, minutes: t.atMinutes ?? 60, place: c.venuePlace[t.venue] ?? c.places[0].id, label: t.atLabel ?? t.who.title };
}

/** 약속 시각 면담을 지금 잡을 수 있나 — 섭외 뒤 제시각에 닿을 수 있고, 다른 일정과 겹치지 않아야 */
export function canBook(sc: Scenario, s: GameState, t: TalkCard): boolean {
  if (!s.clock || t.at === undefined) return false;
  const f = talkSlot(sc, t);
  const ready = s.clock.now + talkCost(sc, s, t).total + travelTime(sc.clock!, s.clock.place, f.place);
  if (ready > f.at || f.at + f.minutes > hardEnd(sc, s)) return false;
  return !upcomingSlots(sc, s).some((x) => x.at < f.at + f.minutes && f.at < x.at + x.minutes);
}

/** 약속을 일정표에 넣는다 */
export function book(s: GameState, f: FixedSlot) {
  s.clock!.booked = [...(s.clock!.booked ?? []), f];
}

/** 이슈 대응은 전화·성명 — 이동 없음 */
export const issueCost = (sc: Scenario, _s: GameState, r: IssueResponse): TimeCost => {
  const work = r.minutes ?? r.apCost * sc.clock!.perAp.issue;
  return { work, travel: 0, total: work };
};

/** 이 행동 종류의 마감 시각 (없으면 undefined) */
export const deadlineOf = (sc: Scenario, kind: ActionKind): number | undefined => sc.clock?.deadlines?.[kind];

/** 이 시간을 오늘 쓸 수 있나 — 밤샘 한계 안, 마감이 있으면 마감 전에 끝나야 */
export function canSpend(sc: Scenario, s: GameState, cost: TimeCost, kind?: ActionKind): boolean {
  if (!s.clock) return false;
  const endAt = s.clock.now + cost.total;
  if (endAt > hardEnd(sc, s)) return false;
  const dl = kind ? deadlineOf(sc, kind) : undefined;
  return dl === undefined || endAt <= dl;
}

/** 오늘 내 고정 일정 */
export function slotsFor(sc: Scenario, s: GameState): FixedSlot[] {
  const fixed = (sc.clock?.fixed ?? []).filter((f) => !f.roles || (!!s.playerRole && f.roles.includes(s.playerRole)));
  return [...fixed, ...(s.clock?.booked ?? [])];
}

const handled = (s: GameState, f: FixedSlot) => s.clock!.attended.includes(f.id) || s.clock!.missed.includes(f.id);

/** 아직 남은 고정 일정 (시각 순) */
export function upcomingSlots(sc: Scenario, s: GameState): FixedSlot[] {
  if (!s.clock) return [];
  return slotsFor(sc, s).filter((f) => !handled(s, f)).sort((a, b) => a.at - b.at);
}

/** 지금 출발해서 제시각에 닿을 수 있나 */
export function canAttend(sc: Scenario, s: GameState, f: FixedSlot): boolean {
  return !!s.clock && !handled(s, f) && s.clock.now + travelTime(sc.clock!, s.clock.place, f.place) <= f.at;
}

/** 이 일을 하면 빠지게 되는 고정 일정 — 일하는 동안 시작하거나, 끝난 뒤 제시각에 못 닿는 것 */
export function wouldMiss(sc: Scenario, s: GameState, cost: TimeCost): FixedSlot[] {
  if (!s.clock) return [];
  const endAt = s.clock.now + cost.total;
  const place = cost.to ?? s.clock.place;
  return upcomingSlots(sc, s).filter((f) => canAttend(sc, s, f) && endAt + travelTime(sc.clock!, place, f.place) > f.at);
}

function miss(s: GameState, f: FixedSlot) {
  s.clock!.missed.push(f.id);
  applyEffects(s, f.absent, s.playerSide);
  log(s, f.absentText ?? `${hhmm(f.at)} ${f.label} 불참`, s.playerSide, f.absent?.length ? 'bad' : 'neutral');
  stamp(s, f.at);
}

/** 제시각이 지나도록 가지 않은 일정은 불참으로 처리 */
function settleMissed(sc: Scenario, s: GameState, upTo: number) {
  for (const f of upcomingSlots(sc, s)) if (f.at < upTo) miss(s, f);
}

/** 마지막 기록에 시각을 찍는다 */
function stamp(s: GameState, at: number) {
  const l = s.log[s.log.length - 1];
  if (l && l.at === undefined) l.at = at;
}

/** 시간을 쓴다 — 그동안 시작한 일정은 빠진다. 새로 생긴 기록에는 시작 시각을 찍는다 */
export function spend(sc: Scenario, s: GameState, cost: TimeCost, fromLog: number) {
  const c = s.clock!;
  const start = c.now;
  // 출발했는데 제시각에 못 닿게 되는 일정도 여기서 빠진다
  const missed = wouldMiss(sc, s, cost).map((f) => f.id);
  c.now += cost.total;
  if (cost.to) c.place = cost.to;
  for (const l of s.log.slice(fromLog)) if (l.at === undefined) l.at = start;
  settleMissed(sc, s, c.now);
  for (const f of upcomingSlots(sc, s)) if (missed.includes(f.id)) miss(s, f);
}

export function attend(sc: Scenario, s: GameState, f: FixedSlot) {
  settleMissed(sc, s, f.at);
  const c = s.clock!;
  c.now = f.at + f.minutes;
  c.place = f.place;
  c.attended.push(f.id);
  applyEffects(s, f.present, s.playerSide);
  log(s, f.presentText ?? `${hhmm(f.at)} ${f.label} 참석`, s.playerSide, f.presentTone ?? (f.present?.length ? 'good' : 'neutral'));
  stamp(s, f.at);
}

/** 전략 회의 시작 — 어젯밤 밤샘만큼 늦게 시작 */
export function startClock(sc: Scenario, s: GameState) {
  const prev = s.clock;
  const late = prev ? Math.max(0, prev.now - dayEnd(sc, s)) : 0;
  s.clock = { now: sc.clock!.start + late, place: homePlace(sc, s), attended: [], missed: [], late };
}

/** 하루 마치기 — 남은 일정은 닿을 수 있으면 가고, 아니면 불참 */
export function closeClock(sc: Scenario, s: GameState, onAttend?: (f: FixedSlot) => void) {
  for (const f of upcomingSlots(sc, s)) {
    if (canAttend(sc, s, f)) {
      attend(sc, s, f);
      onAttend?.(f);
    } else miss(s, f);
  }
}

/** 일 없이 옮겨 가기 — 장소 목록에 있는 곳(또는 내 집무실)으로, 이동 시간만 쓴다 */
export function walkCost(sc: Scenario, s: GameState, place: string): TimeCost {
  const travel = s.clock ? travelTime(sc.clock!, s.clock.place, place) : 0;
  return { work: 0, travel, total: travel, to: place };
}

export function canWalk(sc: Scenario, s: GameState, place: string): boolean {
  if (s.phase !== 'strategy' || !sc.clock || !s.clock || s.clock.place === place) return false;
  const known = sc.clock.places.some((p) => p.id === place) || (place === 'office' && !!roleById(sc, s.playerRole)?.home);
  return known && canSpend(sc, s, walkCost(sc, s, place));
}

export function walk(sc: Scenario, s: GameState, place: string): boolean {
  if (!canWalk(sc, s, place)) return false;
  const from = s.log.length;
  const p = placeOf(sc, s, place);
  log(s, `${p.glyph} ${josa(p.name, '로')} 이동`, s.playerSide);
  s.log[s.log.length - 1].offRecord = true;
  spend(sc, s, walkCost(sc, s, place), from);
  return true;
}
