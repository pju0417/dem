import { describe, expect, it } from 'vitest';
import { allyYesVotes, createGame, quorum, reduce, rulingDefectors, type GameState, type Scenario } from '../src/engine';
import { Rng } from '../src/engine/rng';
import { clotureVote } from '../src/engine/rules';
import { applyEffect, getAt } from '../src/engine/paths';
import { getScenario } from '../src/data/scenarios';

const sc: Scenario = getScenario('s01-majority');

/** 아침 이벤트가 있으면 첫 선택지로 넘김 */
function toStrategy(s: GameState): GameState {
  return s.phase === 'morning' ? reduce(sc, s, { type: 'chooseEvent', index: 0 }) : s;
}

describe('정족수', () => {
  it('재적 300 기준 151 / 180 / 200', () => {
    expect(quorum.majority(300)).toBe(151);
    expect(quorum.threeFifths(300)).toBe(180);
    expect(quorum.twoThirds(300)).toBe(200);
    expect(quorum.threeFifths(296)).toBe(178);
  });
  it('이탈표: 결속 60 미만 5포인트당 1명', () => {
    expect(rulingDefectors(75)).toBe(0);
    expect(rulingDefectors(60)).toBe(0);
    expect(rulingDefectors(55)).toBe(1);
    expect(rulingDefectors(40)).toBe(4);
  });
  it('협력정당 표: 50↑ 전원 / 30–49 절반 / 30↓ 0', () => {
    expect(allyYesVotes(60, 14)).toBe(14);
    expect(allyYesVotes(40, 14)).toBe(7);
    expect(allyYesVotes(20, 14)).toBe(0);
  });
  it('협력정당 전원 + 여당 전원이면 종결선 통과, 협력정당 이탈 시 무소속 없이는 실패', () => {
    const s = createGame(sc, 'ruling', 1);
    s.parties.independent.seats = 0;
    expect(clotureVote(s, 300, new Rng(1)).passed).toBe(true);
    s.world.allyRelation = 40;
    expect(clotureVote(s, 300, new Rng(1)).passed).toBe(false);
  });
});

describe('경로와 효과', () => {
  it('self/other 별칭과 클램프', () => {
    const s = createGame(sc, 'ruling', 1);
    applyEffect(s, { path: 'self.gauges.base', delta: 100 }, 'opposition');
    expect(s.parties.opposition.gauges.base).toBe(100);
    applyEffect(s, { path: 'other.gauges.unity', delta: -500 }, 'opposition');
    expect(s.parties.ruling.gauges.unity).toBe(0);
    applyEffect(s, { path: 'world.legitimacy.self', delta: 5 }, 'ruling');
    expect(getAt(s, 'world.legitimacy.ruling', 'ruling')).toBe(65);
  });
});

describe('턴 진행', () => {
  it('reduce는 이전 상태를 바꾸지 않는다', () => {
    const s0 = createGame(sc, 'ruling', 7);
    const snap = JSON.stringify(s0);
    toStrategy(s0);
    expect(JSON.stringify(s0)).toBe(snap);
  });

  it('같은 시드면 같은 결과 (결정적)', () => {
    const play = (seed: number) => {
      let s = toStrategy(createGame(sc, 'ruling', seed));
      s = reduce(sc, s, { type: 'act', actionId: 'r_schedule', billId: 'B1' });
      s = reduce(sc, s, { type: 'endStrategy' });
      return JSON.stringify(s);
    };
    expect(play(42)).toBe(play(42));
  });

  it('필버 없는 법안은 하루 2건까지 처리', () => {
    let s = toStrategy(createGame(sc, 'ruling', 3));
    s.world.filibusterTokens = 0;
    s = reduce(sc, s, { type: 'act', actionId: 'r_schedule', billId: 'B6' });
    s = reduce(sc, s, { type: 'act', actionId: 'r_schedule', billId: 'B5' });
    s = reduce(sc, s, { type: 'act', actionId: 'r_schedule', billId: 'B4' }); // 3번째는 거부
    expect(s.agenda).toEqual(['B6', 'B5']);
    s = reduce(sc, s, { type: 'endStrategy' });
    expect(s.bills.B6.status).toBe('passed');
    expect(s.bills.B5.status).toBe('passed');
  });

  it('필버가 걸리면 그날 처리 중단, 다음 날 종결 표결 후 처리', () => {
    let s = toStrategy(createGame(sc, 'opposition', 5));
    // 여당 AI가 상정한 첫 법안에 필버
    const target = s.agenda[0];
    expect(target).toBeDefined();
    s = reduce(sc, s, { type: 'act', actionId: 'o_filibuster', billId: target });
    s = reduce(sc, s, { type: 'endStrategy' });
    expect(s.bills[target].status).toBe('filibuster');
    if (s.agenda.length === 0) {
      // 같은 날 두 번째 법안은 처리되지 않음
      expect(Object.values(s.bills).filter((b) => b.status === 'passed').length).toBe(0);
    }
    s = reduce(sc, s, { type: 'nextDay' });
    s = toStrategy(s);
    s = reduce(sc, s, { type: 'endStrategy' });
    expect(['passed', 'filibuster']).toContain(s.bills[target].status);
  });

  it('AP가 모자라면 행동 거부', () => {
    let s = toStrategy(createGame(sc, 'ruling', 9));
    s = reduce(sc, s, { type: 'act', actionId: 'r_amend', billId: 'B1' });
    const ap = s.ap;
    s = reduce(sc, s, { type: 'act', actionId: 'r_amend', billId: 'B2' });
    if (ap < 2) expect(s.ap).toBe(ap);
  });

  it('절차 밖 행동은 특수 엔딩으로', () => {
    let s = toStrategy(createGame(sc, 'opposition', 11));
    s = reduce(sc, s, { type: 'act', actionId: 'o_occupy' });
    expect(s.flags.occupyUsed).toBe(true);
    for (let i = 0; i < 20 && s.phase !== 'ended'; i++) {
      s = toStrategy(s);
      if (s.phase === 'strategy') s = reduce(sc, s, { type: 'endStrategy' });
      if (s.phase === 'evening') s = reduce(sc, s, { type: 'nextDay' });
    }
    expect(s.phase).toBe('ended');
    expect(s.ending?.endingId).toBe('O_OCCUPY');
  });

  it('여당·야당 모두 회기 종료 후 엔딩에 도달', () => {
    for (const side of ['ruling', 'opposition'] as const) {
      let s = createGame(sc, side, 21);
      for (let i = 0; i < 30 && s.phase !== 'ended'; i++) {
        s = toStrategy(s);
        if (s.phase === 'strategy') s = reduce(sc, s, { type: 'endStrategy' });
        if (s.phase === 'evening') s = reduce(sc, s, { type: 'nextDay' });
      }
      expect(s.phase).toBe('ended');
      expect(s.day).toBe(sc.days);
      expect(s.ending).toBeDefined();
    }
  });
});
