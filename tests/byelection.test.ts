import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import { canCampaign, campaignCost, playerCanUse, reduce, rulingWinChance, type GameState, type Scenario } from '../src/engine';
import { createGame } from './start';

const sc = getScenario('s01-majority', 'adult');
const be = sc.byElection!;

/** 아침을 넘기고 전략 회의로 */
function toStrategy(s: GameState): GameState {
  for (let g = 0; g < 30 && (s.phase === 'morning' || s.phase === 'interlude'); g++) {
    if (s.phase === 'interlude') s = reduce(sc, s, { type: 'chooseTransition', index: 0 });
    else if (s.currentEventId) s = reduce(sc, s, { type: 'chooseEvent', index: 0 });
    else if (s.briefs?.length) s = reduce(sc, s, { type: 'brief', billId: s.briefs[0], index: 0 });
  }
  return s;
}
/** day 날 전략 회의까지 */
function toDay(on: Scenario, role: string, day: number, seed = 4): GameState {
  const r = on.roles!.find((x) => x.id === role)!;
  let s = toStrategy(createGame(on, r.side, seed, { role }));
  for (let g = 0; g < 60 && s.day < day; g++) {
    if (s.phase === 'strategy') s = reduce(on, s, { type: 'endStrategy' });
    if (s.phase === 'evening') s = reduce(on, s, { type: 'nextDay' });
    s = toStrategy(s);
  }
  return s;
}

describe('재보궐 데이터', () => {
  it('다섯 석이 권역에 있고, 직전 의원 진영과 기본 판세가 양쪽에 고르다', () => {
    expect(be.seats.length).toBe(5);
    const holders = be.seats.map((x) => x.holder);
    expect(holders.filter((h) => h === 'ruling').length).toBe(holders.filter((h) => h === 'opposition').length);
    expect(be.seats.reduce((n, x) => n + x.lean, 0)).toBe(0);
    const regions = sc.clock!.regions!.map((r) => r.id);
    for (const x of be.seats) expect(regions).toContain(x.region);
    expect(be.day).toBe(sc.chapters!.slice(0, 3).reduce((n, c) => n + c.days, 0));
  });
  it('국정조사 카드는 양쪽에 같은 값으로', () => {
    for (const [r, o] of [['r_probe', 'o_probe'], ['r_probedef', 'o_probedef']]) {
      const a = sc.actions.find((x) => x.id === r)!;
      const b = sc.actions.find((x) => x.id === o)!;
      expect(a.effects.filter((e) => e.delta).map((e) => [e.path, e.delta])).toEqual(b.effects.filter((e) => e.delta).map((e) => [e.path, e.delta]));
    }
  });
});

describe('회기 종료와 3장', () => {
  it('2장이 끝나면 회기가 닫히고 — 상정·상임위 카드는 못 쓰고, 3장 첫날 헌재 결정', () => {
    const s = toDay(sc, 'r_floor', 8);
    expect(s.day).toBe(8);
    expect(s.flags.sessionClosed).toBe(true);
    expect(s.flags.courtDone).toBe(true);
    expect(s.agenda).toEqual([]);
    for (const a of sc.actions.filter((x) => x.side === 'ruling' && (x.kind === 'schedule' || x.kind === 'advance'))) {
      expect(sc.bills.some((b) => playerCanUse(sc, s, a.id, b.id))).toBe(false);
    }
    expect(playerCanUse(sc, s, 'r_probe')).toBe(true);
  });

  it('유세: 권역 사무실까지 가서 판세를 움직이고, 같은 권역은 하루 한 번', () => {
    let s = toDay(sc, 'o_floor', 8);
    const seat = be.seats[0];
    const p0 = rulingWinChance(sc, s, seat);
    const cost = campaignCost(sc, s, seat.region);
    const now = s.clock!.now;
    expect(canCampaign(sc, s, seat.region)).toBe(true);
    s = reduce(sc, s, { type: 'campaign', region: seat.region });
    expect(s.clock!.now).toBe(now + cost.total);
    expect(s.clock!.place).toBe(`region:${seat.region}`);
    expect(rulingWinChance(sc, s, seat)).toBeLessThan(p0); // 야당 유세 → 여당 승률이 준다
    expect(canCampaign(sc, s, seat.region)).toBe(false);
  });

  it('대통령은 선거 중립 — 직접 유세는 못 하고 당 지도부가 대신 뛴다', () => {
    const s = toDay(sc, 'r_president', 8);
    expect(canCampaign(sc, s, be.seats[0].region)).toBe(false);
    const t = reduce(sc, s, { type: 'endStrategy' });
    const ours = t.log.filter((l) => l.day === 8 && l.text.includes(`${t.parties.ruling.name} 지도부`));
    expect(ours.length).toBe(be.aiPerDay);
  });

  it('개표 날 밤 의석이 실제로 바뀌고(합은 그대로), 3장 목표가 판정된다', () => {
    const s0 = createGame(sc, 'ruling', 9, { role: 'r_floor' });
    const total = (s: GameState) => Object.values(s.parties).reduce((n, p) => n + p.seats, 0);
    const s = toDay(sc, 'r_floor', be.day + 1, 9);
    expect(s.byElection!.results!.length).toBe(5);
    expect(total(s)).toBe(total(s0));
    const wins = (s.flags.byWins_ruling as number) + (s.flags.byWins_opposition as number);
    expect(wins).toBe(5);
    expect(s.parties.ruling.seats - s0.parties.ruling.seats).toBe((s.flags.byWins_ruling as number) - be.seats.filter((x) => x.holder === 'ruling').length);
    expect(s.log.some((l) => l.text.startsWith('🗳 재보궐선거 개표'))).toBe(true);
  });
});
