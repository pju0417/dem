import { describe, expect, it } from 'vitest';
import { projectRegions } from '../src/engine';
import type { GameState } from '../src/engine/types';
import regions from '../src/data/regions.json';

const R = (regions as { regions?: { id: string; districtSeats: number }[] }).regions ?? (regions as unknown as { id: string; districtSeats: number }[]);
const st = (lean: Record<string, number> = {}) => ({ regionLean: lean }) as unknown as GameState;

describe('권역별 총선 예측', () => {
  const seats = { ruling: 160, opposition: 120, others: 20 };

  it('권역마다 의석 합이 지역구 수와 같다', () => {
    const out = projectRegions(st({ capital: 3, honam: -4 }), seats, R);
    for (const r of R) {
      const o = out[r.id];
      expect(o.ruling + o.opposition + o.independent).toBe(r.districtSeats);
      expect(Math.min(o.ruling, o.opposition, o.independent)).toBeGreaterThanOrEqual(0);
    }
  });

  it('전국 지역구 여당 몫이 전국 예측 비율을 따른다', () => {
    const out = projectRegions(st(), seats, R);
    const district = R.reduce((n, r) => n + r.districtSeats, 0);
    const ru = Object.values(out).reduce((n, x) => n + x.ruling, 0);
    const ind = Object.values(out).reduce((n, x) => n + x.independent, 0);
    expect(ind).toBeLessThan((seats.others * district) / 300);
    expect(Math.abs(ru - Math.round(((district - ind) * seats.ruling) / (seats.ruling + seats.opposition)))).toBeLessThanOrEqual(1);
  });

  it('판세가 기운 권역일수록 그쪽 의석이 늘어난다', () => {
    const flat = projectRegions(st(), seats, R).capital.ruling;
    const up = projectRegions(st({ capital: 5 }), seats, R).capital.ruling;
    const down = projectRegions(st({ capital: -5 }), seats, R).capital.ruling;
    expect(up).toBeGreaterThan(flat);
    expect(down).toBeLessThan(flat);
  });
});
