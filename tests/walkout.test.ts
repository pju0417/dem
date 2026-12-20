import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import { billVote, forecastBill, reduce, walkoutOpen, type GameState } from '../src/engine';
import { createGame } from './start';

const sc = getScenario('s01-majority', 'adult');
const toStrategy = (s: GameState) => {
  for (let g = 0; g < 30 && (s.phase === 'morning' || s.phase === 'interlude'); g++) {
    if (s.phase === 'interlude') s = reduce(sc, s, { type: 'chooseTransition', index: 0 });
    else if (s.currentEventId) s = reduce(sc, s, { type: 'chooseEvent', index: 0 });
    else if (s.briefs?.length) s = reduce(sc, s, { type: 'brief', billId: s.briefs[0], index: 0 });
  }
  return s;
};

describe('야당 퇴장 (walkout)', () => {
  it('심화판에 켜져 있다 — 나가는 비율과 효과', () => {
    expect(sc.walkout).toBeDefined();
    expect(sc.walkout!.leave).toBeGreaterThan(0);
    expect(sc.walkout!.leave).toBeLessThan(1);
  });

  it('퇴장하면 재석이 줄고 출석 과반으로 의결 — 찬성표는 그대로', () => {
    const s = toStrategy(createGame(sc, 'ruling', 3, { role: 'r_floor' }));
    const bill = sc.bills.find((b) => b.id === 'B1') ?? sc.bills[0];
    const stay = billVote(s, bill, sc.totalSeats, false);
    const walk = billVote(s, bill, sc.totalSeats, false, undefined, sc.walkout!.leave);
    expect(stay.present).toBeUndefined();
    expect(walk.yes).toBe(stay.yes);
    expect(walk.walkedOut).toBeGreaterThan(0);
    expect(walk.present).toBe(sc.totalSeats - walk.walkedOut!);
    expect(walk.no).toBe(walk.present! - walk.yes);
    expect(walk.needed).toBe(Math.floor(walk.present! / 2) + 1);
    expect(walk.needed).toBeLessThan(stay.needed);
  });

  it('야당 플레이어는 「저지」 법안에서만 정할 수 있고, 예상 표에 재석이 보인다', () => {
    let s = toStrategy(createGame(sc, 'opposition', 3, { role: 'o_floor' }));
    const block = sc.bills.find((b) => s.bills[b.id]?.known !== false && walkoutOpen(s, b));
    const other = sc.bills.find((b) => s.bills[b.id] && !walkoutOpen(s, b));
    expect(block).toBeDefined();
    if (other) expect(reduce(sc, s, { type: 'walkout', billId: other.id, on: true })).toBe(s);
    s = reduce(sc, s, { type: 'walkout', billId: block!.id, on: true });
    expect(s.bills[block!.id].walkout).toBe(true);
    const f = forecastBill(s, block!, sc.totalSeats, sc.walkout!.leave);
    expect(f.vote.present).toBeLessThan(sc.totalSeats);
    // 여당 플레이어는 못 정한다
    const r = toStrategy(createGame(sc, 'ruling', 3, { role: 'r_floor' }));
    expect(reduce(sc, r, { type: 'walkout', billId: block!.id, on: true })).toBe(r);
  });
});
