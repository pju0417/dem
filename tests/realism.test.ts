import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import { reduce, type GameState } from '../src/engine';
import { applyEffect } from '../src/engine/paths';
import { createGame } from './start';

const sc = getScenario('s01-majority', 'adult');
const base = getScenario('s01-majority');

function play(role: string, seed: number, until = sc.days + 1): GameState {
  const r = sc.roles!.find((x) => x.id === role)!;
  let s: GameState = createGame(sc, r.side, seed, { role });
  for (let g = 0; g < 400 && s.phase !== 'ended' && s.day < until; g++) {
    if (s.phase === 'interlude') s = reduce(sc, s, { type: 'chooseTransition', index: 0 });
    else if (s.phase === 'morning') s = s.currentEventId ? reduce(sc, s, { type: 'chooseEvent', index: 0 }) : s.briefs?.length ? reduce(sc, s, { type: 'brief', billId: s.briefs[0], index: 0 }) : reduce(sc, s, { type: 'endStrategy' });
    else if (s.phase === 'strategy') s = reduce(sc, s, { type: 'endStrategy' });
    else if (s.phase === 'evening') s = reduce(sc, s, { type: 'nextDay' });
    else break;
  }
  return s;
}

describe('정당성·중도 바닥 (softFloor) — 낮을수록 덜 떨어진다', () => {
  const s0 = createGame(sc, 'ruling', 1, { role: 'r_floor' });
  it('심화판에 켜져 있고, 기본판은 그대로', () => {
    expect(s0.softFloor).toBe(sc.softFloor!.from);
    expect(createGame(base, 'ruling', 1, { role: 'r_floor' }).softFloor).toBeUndefined();
  });
  it('바닥 위에서는 그대로, 아래에서는 (값/기준)만큼만 깎인다 — 오를 때는 그대로', () => {
    const s = structuredClone(s0);
    s.world.legitimacy.ruling = 60;
    applyEffect(s, { path: 'world.legitimacy.self', delta: -6 }, 'ruling');
    expect(s.world.legitimacy.ruling).toBe(54);
    s.world.legitimacy.ruling = 20; // 기준 40의 절반 — (1/2)^2 = 1/4만 깎인다 (−1.5 → −1, 나머지는 이월)
    applyEffect(s, { path: 'world.legitimacy.self', delta: -6 }, 'ruling');
    expect(s.world.legitimacy.ruling).toBe(19);
    s.parties.ruling.gauges.centrist = 3;
    for (let i = 0; i < 10; i++) applyEffect(s, { path: 'self.gauges.centrist', delta: -5 }, 'ruling');
    expect(s.parties.ruling.gauges.centrist).toBeGreaterThan(0);
    applyEffect(s, { path: 'world.legitimacy.self', delta: 4 }, 'ruling');
    expect(s.world.legitimacy.ruling).toBe(23);
  });
});

describe('당이 알아서 하는 몫 (autoAgenda)', () => {
  it('여당 원내대표가 손을 놓아도 묵은 법안은 원내수석부대표가 올려 처리된다', () => {
    let passed = 0;
    for (const seed of [1, 2, 3]) {
      const s = play('r_floor', seed);
      expect(s.log.some((l) => l.text.includes('지도부 지시 없이'))).toBe(true);
      passed += Object.values(s.bills).filter((b) => b.status === 'passed').length;
    }
    expect(passed).toBeGreaterThan(3);
  });
  it('「보류」 방침 법안은 건드리지 않는다', () => {
    let s = play('r_floor', 1, 3);
    for (const st of Object.values(s.bills)) st.stance = 'hold';
    s = reduce(sc, s, { type: 'endStrategy' });
    s = reduce(sc, s, { type: 'nextDay' });
    const today = s.log.filter((l) => l.day === s.day && l.text.includes('지도부 지시 없이'));
    expect(today.length).toBe(0);
  });
});

describe('핵심 쟁점 수정 합의 (core)', () => {
  it('대법관 증원·선거법은 핵심 쟁점, 수정 합의 확률이 낮다', () => {
    expect(sc.bills.filter((b) => b.core).map((b) => b.id).sort()).toEqual(['B1', 'B9']);
    expect(sc.coreAmend!.accept + sc.coreAmend!.exhausted).toBeLessThan(0.35);
  });
});
