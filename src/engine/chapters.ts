import type { ActionKind, ChapterChoice, ChapterConfig, ChapterReport, ChapterRules, GameState, Scenario, Side } from './types';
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

/** 날짜 창 — dayRange가 있으면 그 안, 없으면 장 규칙이 datedOnly가 아닐 때만 */
export function inWindow(s: GameState, range?: [number, number]): boolean {
  if (range) return s.day >= range[0] && s.day <= range[1];
  return !s.chapter?.rules?.datedOnly;
}

/** 회기(법안을 처리할 수 있는 기간)의 마지막 날 — closeSession 장이 있으면 그 장 끝, 없으면 판 끝 */
export function sessionEndDay(sc: Scenario): number {
  const i = (sc.chapters ?? []).findIndex((c) => c.closeSession);
  return i >= 0 ? chapterEndDay(sc, i) : sc.days;
}

/** 회기가 끝났나 (closeSession 장이 끝난 뒤) */
export const sessionClosed = (s: GameState) => !!s.flags.sessionClosed;

/** 이 장에서 이 행동을 쓸 수 있나 */
export function chapterAllows(s: GameState, a: { id: string; kind: ActionKind }): boolean {
  const r = s.chapter?.rules;
  return !r || (!r.offKinds?.includes(a.kind) && !r.offActions?.includes(a.id));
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

/** 플레이어 역할에 맞춘 장 글 — roleText가 있으면 그 인물의 자리에서. 효과는 원래 선택지 그대로 */
export function chapterIntro(ch: ChapterConfig, side: Side, role?: string): string {
  return (role && ch.roleText?.[role]?.intro) || ch.intro[side];
}
/** 이 진영(플레이어면 그 역할)의 장 목표 — 역할 목표가 있으면 진영 목표 대신 */
export function chapterGoals(ch: ChapterConfig, side: Side, role?: string) {
  return (role && ch.roleGoals?.[role]) || ch.goals?.[side] || [];
}
export function chapterTransition(ch: ChapterConfig, side: Side, role?: string): { prompt: string; choices: ChapterChoice[] } | undefined {
  const tr = ch.transition?.[side];
  const rt = role ? ch.roleText?.[role] : undefined;
  if (!tr || !rt) return tr;
  return {
    prompt: rt.prompt ?? tr.prompt,
    choices: tr.choices.map((c, i) => (rt.choices?.[i] ? { ...c, ...rt.choices[i], log: undefined } : c)),
  };
}

/** 역할별 글을 받을 수 있는 카드 — 아침 사건·돌발 사건 */
interface RoleWorded<C extends { label: string }> {
  body: Partial<Record<Side, string>>;
  choices: Partial<Record<Side, C[]>>;
  roleText?: Record<string, { body?: string; labels?: string[] }>;
}

/** 플레이어 역할에 맞춘 사건 글 */
export function eventBody(e: RoleWorded<{ label: string }>, side: Side, role?: string): string {
  return (role && e.roleText?.[role]?.body) || e.body[side] || '';
}
export function eventChoices<C extends { label: string }>(e: RoleWorded<C>, side: Side, role?: string): C[] {
  const list = e.choices[side] ?? [];
  const labels = role ? e.roleText?.[role]?.labels : undefined;
  return labels ? list.map((c, i) => ({ ...c, label: labels[i] ?? c.label })) : list;
}

/** 장 목표 판정·보상 — 결산을 상태에 남긴다 */
export function scoreChapter(sc: Scenario, s: GameState) {
  const ch = currentChapter(sc, s);
  if (!ch) return;
  const report: ChapterReport = { index: s.chapter!.index, goals: { ruling: [], opposition: [] } };
  for (const side of SIDES) {
    for (const g of chapterGoals(ch, side, side === s.playerSide ? s.playerRole : undefined)) {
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

/** 회기 종료 — 상정·필리버스터 중이던 법안은 무산되고, 상임위도 멈춘다 */
export function closeSession(sc: Scenario, s: GameState) {
  if (sessionClosed(s)) return;
  for (const b of sc.bills) {
    const st = s.bills[b.id];
    if (st.status === 'filibuster' || st.status === 'scheduled') {
      st.status = 'pending';
      log(s, `회기 종료로 「${b.title}」 처리 무산`, 'opposition', 'good');
    }
  }
  s.agenda = [];
  s.filibusterTargets = [];
  s.flags.sessionClosed = true;
  log(s, '정기회 회기 종료 — 남은 법안은 다음 회기로');
}

/** 장 결산 → 막간 (다음 장 방향 고르기) */
export function closeChapter(sc: Scenario, s: GameState) {
  if (currentChapter(sc, s)?.closeSession) closeSession(sc, s);
  scoreChapter(sc, s);
  s.phase = 'interlude';
}

/** 막간에서 방향을 고른다 — 상대 진영 AI는 시드로 고른다. 다음 장으로 넘어감 */
export function chooseTransition(sc: Scenario, s: GameState, index: number, rng: Rng): boolean {
  const ch = currentChapter(sc, s);
  const tr = ch?.transition;
  if (!tr) return false;
  const player = s.playerSide;
  const mine = chapterTransition(ch!, player, s.playerRole)!.choices[index];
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
