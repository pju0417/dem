import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import { canUse, playerCanUse, reduce, restLeft, restOf, type GameState } from '../src/engine';
import { createGame } from './start';

/** 재사용 대기 — 대국민 담화를 매일 하지 않게 (S01 심화판에서 켠다) */
const sc = getScenario('s01-majority', 'adult');
const act = (id: string) => sc.actions.find((a) => a.id === id)!;

function toStrategy(s: GameState): GameState {
  for (let g = 0; g < 30 && s.phase !== 'strategy' && s.phase !== 'ended'; g++) {
    if (s.phase === 'morning') s = s.currentEventId ? reduce(sc, s, { type: 'chooseEvent', index: 0 }) : reduce(sc, s, { type: 'brief', billId: s.briefs![0], index: 0 });
    else if (s.phase === 'evening') s = reduce(sc, s, { type: 'nextDay' });
    else if (s.phase === 'interlude') s = reduce(sc, s, { type: 'chooseTransition', index: 0 });
  }
  return s;
}

describe('행동 카드 재사용 대기', () => {
  it('하루 한 번 카드는 시나리오 기본값, 큰 카드는 더 오래 쉰다 — 양 진영 같은 길이', () => {
    expect(sc.actionRest).toBe(2);
    expect(restOf(sc, act('r_caucus'))).toBe(2);
    expect(restOf(sc, act('r_schedule'))).toBe(0);
    expect(restOf(sc, act('r_address'))).toBeGreaterThan(3);
    const pairs: [string, string][] = [['r_address', 'o_address'], ['r_reshuffle', 'o_recruit'], ['r_cabinetseat', 'o_coalition'], ['r_govparty', 'o_faction'], ['r_speech', 'o_speech'], ['r_presser', 'o_presser'], ['r_summit', 'o_summit']];
    for (const [r, o] of pairs) expect(restOf(sc, act(r))).toBe(restOf(sc, act(o)));
    // 두 진영의 쉬는 날 총합이 같다
    const sum = (side: string) => sc.actions.filter((a) => a.side === side).reduce((n, a) => n + restOf(sc, a), 0);
    expect(sum('ruling')).toBe(sum('opposition'));
  });

  it('쓰면 그날부터 n일 동안 닫히고, AI도 같은 규칙을 따른다', () => {
    const s = toStrategy(createGame(sc, 'ruling', 5, { role: 'r_president' }));
    const a = act('r_address');
    s.lastUsed = { [a.id]: s.day };
    const rest = restOf(sc, a);
    expect(restLeft(sc, s, a)).toBe(rest);
    expect(canUse(sc, s, a, 'ruling')).toBe(false);
    expect(playerCanUse(sc, s, a.id)).toBe(false);
    s.day += rest - 1;
    expect(restLeft(sc, s, a)).toBe(1);
    s.day += 1;
    expect(restLeft(sc, s, a)).toBe(0);
    // 상대 진영 카드도 같다
    const o = act('o_address');
    s.lastUsed[o.id] = s.day;
    expect(canUse(sc, s, o, 'opposition')).toBe(false);
  });

  it('카드를 쓰면 마지막으로 쓴 날이 남는다', () => {
    let s = toStrategy(createGame(sc, 'ruling', 7, { role: 'r_floor' }));
    const a = sc.actions.find((x) => restOf(sc, x) > 1 && playerCanUse(sc, s, x.id) && !x.target)!;
    s = reduce(sc, s, { type: 'act', actionId: a.id });
    expect(s.lastUsed?.[a.id]).toBe(s.day);
    expect(playerCanUse(sc, s, a.id)).toBe(false);
  });

  it('기본판(재사용 대기 없음)은 그대로 — 다음 날 다시 쓸 수 있다', () => {
    const base = getScenario('s01-majority');
    expect(base.actionRest ?? 0).toBe(0);
    expect(base.actions.every((a) => restOf(base, a) <= 1)).toBe(true);
  });
});
