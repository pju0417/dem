import type { ChapterConfig, ChapterReport, ChapterRules, GameState, Scenario, Side } from './types';
import type { Rng } from './rng';
import { applyEffects, checkAll } from './paths';
import { log } from './actions';
import { roleById } from './roles';

const SIDES: Side[] = ['ruling', 'opposition'];

/** 지금 장 설정 (장 구조가 없으면 undefined) */
export function currentChapter(sc: Scenario, s: GameState): ChapterConfig | undefined {
  return s.chapter ? sc.chapters?.[s.chapter.index] : undefined;
}

/** 장 i가 끝나는 날 */
export function chapterEndDay(sc: Scenario, index: number): number {
  return (sc.chapters ?? []).slice(0, index + 1).reduce((n, c) => n + c.days, 0);
}

/** 하루 행동력 — 장 규칙 > 역할 > 시나리오 */
export function apPerDay(sc: Scenario, s: GameState): number {
  return s.chapter?.rules?.apPerDay ?? roleById(sc, s.playerRole)?.ap ?? sc.apPerDay;
}

/** 하루 본회의 상정 수 — 장 규칙 > 시나리오 */
export function floorSlots(sc: Scenario, s: GameState): number {
  return s.chapter?.rules?.floorSlotsPerDay ?? sc.floorSlotsPerDay;
}

export function initChapters(sc: Scenario, s: GameState) {
  if (!sc.chapters?.length) return;
  s.chapter = { index: 0, startDay: 1, rules: sc.chapters[0].rules ? { ...sc.chapters[0].rules } : undefined, picks: [] };
}

/** 오늘 밤이 이 장의 마지막 밤이고 다음 장이 있는가 */
export function atChapterBreak(sc: Scenario, s: GameState): boolean {
  if (!s.chapter || !sc.chapters) return false;
  const i = s.chapter.index;
  return i < sc.chapters.length - 1 && s.day >= chapterEndDay(sc, i);
}

/** 장 목표 판정·보상 — 결산을 상태에 남긴다 */
export function scoreChapter(sc: Scenario, s: GameState) {
  const ch = currentChapter(sc, s);
  if (!ch) return;
  const report: ChapterReport = { index: s.chapter!.index, goals: { ruling: [], opposition: [] } };
  for (const side of SIDES) {
    for (const g of ch.goals?.[side] ?? []) {
      const met = checkAll(s, g.when, side);
      if (met) {
        applyEffects(s, g.reward, side);
        log(s, `[${ch.title}] ${s.parties[side].name} 목표 달성 — ${g.text}`, side, 'good');
      }
      report.goals[side].push({ text: g.text, met, rewardText: g.rewardText });
    }
  }
  s.chapter!.report = report;
}

/** 장 결산 → 막간 (다음 장 방향 고르기) */
export function closeChapter(sc: Scenario, s: GameState) {
  scoreChapter(sc, s);
  s.phase = 'interlude';
}

/** 막간에서 방향을 고른다 — 상대 진영 AI는 시드로 고른다. 다음 장으로 넘어감 */
export function chooseTransition(sc: Scenario, s: GameState, index: number, rng: Rng): boolean {
  const ch = currentChapter(sc, s);
  const tr = ch?.transition;
  if (!tr) return false;
  const player = s.playerSide;
  const mine = tr[player].choices[index];
  if (!mine) return false;
  const picks = {} as Record<Side, string>;
  let rules: ChapterRules | undefined;
  for (const side of SIDES) {
    const list = tr[side].choices;
    const c = side === player ? mine : list[Math.floor(rng.next() * list.length)];
    if (!c) continue;
    picks[side] = c.id;
    applyEffects(s, c.effects, side);
    log(s, `[${ch!.title} 이후] ${s.parties[side].name}: ${c.log ?? c.label}`, side);
    if (side === player && c.rules) rules = c.rules;
  }
  const next = sc.chapters![s.chapter!.index + 1];
  s.chapter = {
    index: s.chapter!.index + 1,
    startDay: s.day + 1,
    rules: next.rules || rules ? { ...next.rules, ...rules } : undefined,
    picks: [...s.chapter!.picks, picks],
  };
  return true;
}
