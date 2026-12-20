import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import { budgetAgreed, budgetSatisfied, budgetUsed, canMoveBudget, canNote, reduce, type GameState, type Scenario } from '../src/engine';
import { createGame } from './start';

const sc = getScenario('s01-majority', 'adult');
const bc = sc.budget!;

function toStrategy(s: GameState): GameState {
  for (let g = 0; g < 30 && (s.phase === 'morning' || s.phase === 'interlude'); g++) {
    if (s.phase === 'interlude') s = reduce(sc, s, { type: 'chooseTransition', index: 0 });
    else if (s.currentEventId) s = reduce(sc, s, { type: 'chooseEvent', index: 0 });
    else if (s.briefs?.length) s = reduce(sc, s, { type: 'brief', billId: s.briefs[0], index: 0 });
  }
  return s;
}
function toDay(on: Scenario, role: string, day: number, seed = 4): GameState {
  const r = on.roles!.find((x) => x.id === role)!;
  let s = toStrategy(createGame(on, r.side, seed, { role }));
  for (let g = 0; g < 80 && s.day < day && s.phase !== 'ended'; g++) {
    if (s.phase === 'strategy') s = reduce(on, s, { type: 'endStrategy' });
    if (s.phase === 'evening') s = reduce(on, s, { type: 'nextDay' });
    s = toStrategy(s);
  }
  return s;
}
const cost = (owner: string) => bc.asks.filter((a) => a.owner === owner).reduce((n, a) => n + a.cost, 0);

describe('예산 데이터', () => {
  it('여야 요구가 같은 수·같은 칸, 정부 원안은 여당 요구, 칸은 원안보다 하나 많다', () => {
    const r = bc.asks.filter((a) => a.owner === 'ruling');
    const o = bc.asks.filter((a) => a.owner === 'opposition');
    expect(r.length).toBe(o.length);
    expect(r.map((a) => a.cost).sort()).toEqual(o.map((a) => a.cost).sort());
    expect(bc.asks.filter((a) => a.original).every((a) => a.owner === 'ruling')).toBe(true);
    expect(bc.pool).toBe(cost('ruling') + 1);
    expect(bc.deadlineDay).toBeLessThan(bc.voteDay);
    expect(bc.voteDay).toBe(sc.days);
  });
});

describe('예산 정국 진행', () => {
  it('4장 첫날: 정부 원안만 테이블에 — 여당은 만족, 야당은 아직', () => {
    const s = toDay(sc, 'o_floor', bc.fromDay);
    expect(s.day).toBe(bc.fromDay);
    expect(budgetSatisfied(sc, s, 'ruling')).toBe(true);
    expect(budgetSatisfied(sc, s, 'opposition')).toBe(false);
  });

  it('칸이 모자라면 못 넣는다 — 기한 전에는 상대 AI가 버텨서 더 내줘야 합의한다', () => {
    let s = toDay(sc, 'o_floor', bc.fromDay);
    s.budget!.table = bc.asks.filter((a) => a.original).map((a) => a.id);
    expect(canMoveBudget(sc, s, 'O1', true)).toBe(false); // 2칸 필요, 1칸 남음
    const now = s.clock!.now;
    s = reduce(sc, s, { type: 'budget', askId: 'R3', put: false });
    expect(s.clock!.now).toBeGreaterThan(now);
    s = reduce(sc, s, { type: 'budget', askId: 'O1', put: true });
    expect(budgetUsed(sc, s)).toBeLessThanOrEqual(bc.pool);
    // 여당(AI) 4/5칸 ≥ 70%, 야당(나) 2/5칸 ≥ 40%
    expect(budgetSatisfied(sc, s, 'opposition')).toBe(true);
    expect(budgetSatisfied(sc, s, 'ruling')).toBe(true);
    expect(budgetAgreed(sc, s)).toBe(true);
    // 우리 몫을 더 가져오면(3/5) 여당 AI는 60%라 기한 전에는 버틴다
    s.budget!.table = ['R1', 'R3', 'O1', 'O3'];
    expect(budgetSatisfied(sc, s, 'ruling')).toBe(false);
    expect(budgetAgreed(sc, s)).toBe(false);
  });

  // 같은 판(시드)에서 길만 달리해 견준다 — 그 밖의 사건(스캔들 발각 등)은 두 길에 같이 든다
  const finish = (role: string, before: string[], after?: string[]) => {
    let s = toDay(sc, role, bc.deadlineDay);
    s.budget!.table = [...before];
    s = reduce(sc, s, { type: 'endStrategy' });
    s.budget!.table = [...before];
    s = reduce(sc, s, { type: 'nextDay' });
    s = toStrategy(s);
    s.budget!.table = [...(s.budget!.onTime ? before : after ?? before)];
    s = reduce(sc, s, { type: 'endStrategy' });
    s.budget!.table = [...(s.budget!.onTime ? before : after ?? before)];
    return reduce(sc, s, { type: 'nextDay' });
  };

  it('기한까지 합의하면 법정 기한 안 합의 처리 — 기한 넘긴 합의보다, 단독 처리보다 정당성이 높다', () => {
    const onTime = finish('r_floor', ['R1', 'O1', 'O2']);
    expect(onTime.flags.budgetOnTime).toBe(true);
    expect(onTime.phase).toBe('ended');
    expect(onTime.budget!.result).toBe('agreed');
    const lateDeal = finish('r_floor', ['R1', 'R2', 'R3'], ['R1', 'R2', 'O1']);
    expect(lateDeal.budget!.result).toBe('agreed');
    expect(lateDeal.flags.budgetOnTime).toBeFalsy();
    const solo = finish('r_floor', ['R1', 'R2', 'R3']);
    expect(solo.budget!.result).toBe('solo');
    for (const side of ['ruling', 'opposition'] as const) {
      expect(onTime.world.legitimacy[side], side).toBeGreaterThan(lateDeal.world.legitimacy[side]);
    }
    expect(lateDeal.world.legitimacy.ruling).toBeGreaterThan(solo.world.legitimacy.ruling);
  });

  it('표결 장면용으로 찬성·반대를 남긴다 — 처리되면 과반, 합의 처리는 반대 없음', () => {
    const half = Math.floor(sc.totalSeats / 2) + 1;
    const onTime = finish('r_floor', ['R1', 'O1', 'O2']);
    expect(onTime.budget!.vote).toMatchObject({ day: bc.voteDay, no: 0 });
    expect(onTime.budget!.vote!.yes).toBeGreaterThanOrEqual(half);
    const solo = finish('r_floor', ['R1', 'R2', 'R3']);
    const v = solo.budget!.vote!;
    expect(v.yes).toBeGreaterThanOrEqual(half);
    expect(v.no).toBeGreaterThan(0);
    expect(v.yes + v.no).toBeLessThanOrEqual(sc.totalSeats);
  });

  it('기한을 넘겨도 협상은 표결 날까지 — 테이블이 열려 있고, 상대 AI의 문턱이 내려온다', () => {
    let s = toDay(sc, 'r_floor', bc.deadlineDay);
    s.budget!.table = ['R1', 'R2', 'R3'];
    s = reduce(sc, s, { type: 'endStrategy' });
    s.budget!.table = ['R1', 'R2', 'R3'];
    s = reduce(sc, s, { type: 'nextDay' });
    expect(s.budget!.late).toBe(true);
    expect(s.budget!.table).toEqual(['R1', 'R2', 'R3']); // 원안을 되돌리지 않는다
    s = toStrategy(s);
    expect(s.day).toBe(bc.voteDay);
    expect(canMoveBudget(sc, s, 'R3', false)).toBe(true);
    s = reduce(sc, s, { type: 'budget', askId: 'R3', put: false });
    s = reduce(sc, s, { type: 'budget', askId: 'O1', put: true });
    expect(budgetSatisfied(sc, s, 'opposition')).toBe(true); // 2/5 = 40%면 이제 받는다
    s = reduce(sc, s, { type: 'endStrategy' });
    s = reduce(sc, s, { type: 'nextDay' });
    expect(s.budget!.result).toBe('agreed');
    expect(s.log.some((l) => l.text.includes('기한은 넘겼지만'))).toBe(true);
  });

  it('쪽지 예산: 권역 판세가 우리 쪽으로, 한 번만', () => {
    let s = toDay(sc, 'o_floor', bc.fromDay);
    const region = 'chungcheong';
    expect(canNote(sc, s, region)).toBe(true);
    const before = s.regionLean?.[region] ?? 0;
    s = reduce(sc, s, { type: 'budgetNote', region });
    expect(s.regionLean![region]).toBe(before - bc.note!.lean);
    expect(canNote(sc, s, 'capital')).toBe(false);
  });
});
