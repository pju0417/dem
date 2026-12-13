import type { Effect, FixedSlot, GameState, Scenario, TalkCard, TalkChoice } from './types';
import { Rng } from './rng';
import { applyEffects, checkAll } from './paths';
import { log } from './actions';
import { playerRole } from './roles';
import { book, hhmm } from './clock';

export const talkById = (sc: Scenario, id: string): TalkCard | undefined => sc.talks?.find((t) => t.id === id);

/** 플레이어(역할)가 이 면담을 할 수 있는 사람인가 */
export function talkAllowed(sc: Scenario, s: GameState, t: TalkCard): boolean {
  if (t.side !== s.playerSide) return false;
  const role = playerRole(sc, s);
  if (t.roles) return !!role && t.roles.includes(role.id);
  return !role || role.controls.includes(t.venue);
}

/** 지금 들어와 있는 면담 요청 (AP와 무관) */
export function availableTalks(sc: Scenario, s: GameState): TalkCard[] {
  const done = s.talksDone ?? [];
  return (sc.talks ?? []).filter(
    (t) =>
      !done.includes(t.id) &&
      (!t.bill || s.bills[t.bill]?.known !== false) &&
      talkAllowed(sc, s, t) &&
      (!t.dayRange || (s.day >= t.dayRange[0] && s.day <= t.dayRange[1])) &&
      checkAll(s, t.trigger, s.playerSide),
  );
}

/** 지금 고를 수 있는 선택지인가 */
export const choiceOpen = (s: GameState, c: TalkChoice) => checkAll(s, c.requires, s.playerSide);

/** 고른 길(인덱스 목록)을 따라간 선택들 — 길이 끝까지(next 없는 선택) 이어지지 않거나 막힌 선택이 있으면 undefined */
export function followPath(s: GameState, t: TalkCard, path: number[]): TalkChoice[] | undefined {
  const out: TalkChoice[] = [];
  let choices = t.choices;
  for (const i of path) {
    const c = choices[i];
    if (!c || !choiceOpen(s, c)) return undefined;
    out.push(c);
    if (!c.next) return out.length === path.length ? out : undefined;
    choices = c.next.choices;
  }
  return undefined; // 마지막 선택에 next가 남아 있음
}

/**
 * 면담 진행. 검증(단계·AP·길)은 호출 측 책임.
 * slot이 있으면(약속 시각 면담) 지금은 섭외만 — 결과(효과·답)는 그 일정에 참석할 때 난다. 성패는 지금 정해 둔다(시드 RNG).
 */
export function runTalk(s: GameState, t: TalkCard, chosen: TalkChoice[], path: number[], rng: Rng, slot?: FixedSlot) {
  const side = s.playerSide;
  s.talksDone = [...(s.talksDone ?? []), t.id];
  const leaf = chosen[chosen.length - 1];
  const ok = leaf.odds === undefined ? true : rng.chance(leaf.odds);
  const effects: Effect[] = [...chosen.slice(0, -1).flatMap((c) => c.effects), ...(ok ? leaf.effects : leaf.failEffects ?? [])];
  s.lastTalk = { id: t.id, path, ok };
  const tone = leaf.odds === undefined ? 'neutral' : ok ? 'good' : 'bad';
  if (slot) {
    const reply = ok ? leaf.reply : leaf.failReply ?? leaf.reply;
    book(s, {
      ...slot,
      present: effects,
      presentTone: tone,
      presentText: `${hhmm(slot.at)} ${slot.label} — ${leaf.label} ${reply}`,
      absent: t.noShow ?? [],
      absentText: `${hhmm(slot.at)} ${slot.label}에 나타나지 않음 — "약속을 펑크 냈다"`,
    });
    log(s, `[약속 · ${t.who.title}] ${hhmm(slot.at)} ${slot.label} 잡음 — ${leaf.label}`, side);
    return;
  }
  applyEffects(s, effects, side);
  log(s, `[면담 · ${t.who.title}] ${leaf.label}${leaf.odds === undefined ? '' : ok ? ' — 성공' : ' — 실패'}`, side, tone);
}
