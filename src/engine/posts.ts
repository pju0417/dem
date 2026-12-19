/**
 * 행동 안의 고를 거리 — SNS처럼 「무엇을 올리느냐」를 고르는 카드.
 * 고정된 의견(options)과, 플레이어가 최근 사건·돌발·요청에서 고른 것을 알리는 글(recap)이 있다.
 * 같은 카드는 횟수 제한 없이 되풀이해도 되고, 되풀이 피로는 글마다 따로 센다(내용을 바꾸면 새 반응).
 */
import type { Action, ActionOption, GameState, Scenario, Side } from './types';
import { checkAll } from './paths';

export interface ResolvedOption extends ActionOption {
  /** 내 선택을 알리는 글 */
  recap?: boolean;
}

const KEEP = 8;

/** 플레이어가 고른 것을 기억한다 */
export function recordSaid(s: GameState, title: string, label: string, tone?: string) {
  s.said = [...(s.said ?? []), { day: s.day, title, label, tone }].slice(-KEEP);
}

/** 지금 고를 수 있는 것 — 최근 선택 알리기가 먼저, 그다음 의견 */
export function actionOptions(sc: Scenario, s: GameState, a: Action, side: Side): ResolvedOption[] {
  const out: ResolvedOption[] = [];
  if (a.recap && side === s.playerSide) {
    const seen = new Set<string>();
    for (const x of [...(s.said ?? [])].reverse()) {
      if (s.day - x.day >= a.recap.days) continue;
      const key = `${x.title}|${x.label}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id: `recap:${key}`, label: `「${x.title}」 — 「${x.label}」라고 한 것을 알린다`, effects: a.recap.effects, tone: x.tone, recap: true });
    }
  }
  for (const o of a.options ?? []) if (checkAll(s, o.when, side)) out.push(o);
  return out;
}

export const hasOptions = (a: Action) => !!a.options?.length || !!a.recap;

/** 고른 것 (없으면 첫 번째 — AI용) */
export function pickOption(sc: Scenario, s: GameState, a: Action, side: Side, id?: string): ResolvedOption | undefined {
  const list = actionOptions(sc, s, a, side);
  return id === undefined ? list[0] : list.find((o) => o.id === id);
}
