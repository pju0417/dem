import { describe, expect, it } from 'vitest';
import { applyEffect } from '../src/engine/paths';
import type { GameState } from '../src/engine/types';

const st = (centrist: number, legit: number, cap?: number, power?: number) =>
  ({ softCap: cap, softCapPower: power, parties: { ruling: { gauges: { centrist } } }, world: { legitimacy: { ruling: legit } } }) as unknown as GameState;

describe('높을수록 오르기 어렵다 (softCap)', () => {
  it('기준 아래에서는 그대로, 위에서는 줄어든다', () => {
    const low = st(30, 30, 50);
    applyEffect(low, { path: 'self.gauges.centrist', delta: 4 }, 'ruling');
    expect(low.parties.ruling.gauges.centrist).toBe(34);
    const high = st(75, 75, 50);
    applyEffect(high, { path: 'self.gauges.centrist', delta: 4 }, 'ruling');
    applyEffect(high, { path: 'world.legitimacy.self', delta: 4 }, 'ruling');
    expect(high.parties.ruling.gauges.centrist).toBe(77);
    expect(high.world.legitimacy.ruling).toBe(77);
  });

  it('내리는 효과는 그대로', () => {
    const s = st(90, 90, 50);
    applyEffect(s, { path: 'self.gauges.centrist', delta: -5 }, 'ruling');
    expect(s.parties.ruling.gauges.centrist).toBe(85);
  });

  it('작은 +1도 소수점을 모아 언젠가는 오른다', () => {
    const s = st(75, 50, 50);
    for (let i = 0; i < 4; i++) applyEffect(s, { path: 'self.gauges.centrist', delta: 1 }, 'ruling');
    expect(s.parties.ruling.gauges.centrist).toBeGreaterThan(75);
  });

  it('지수가 크면 더 가파르다, 장치가 없으면 그대로', () => {
    const a = st(80, 50, 40, 1);
    const b = st(80, 50, 40, 2);
    const c = st(80, 50);
    for (const s of [a, b, c]) applyEffect(s, { path: 'self.gauges.centrist', delta: 9 }, 'ruling');
    expect(b.parties.ruling.gauges.centrist).toBeLessThan(a.parties.ruling.gauges.centrist);
    expect(c.parties.ruling.gauges.centrist).toBe(89);
  });
});
