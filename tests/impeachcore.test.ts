import { describe, expect, it } from 'vitest';
import { atLeast, ballotYes, courtResult, judgeVotes, perJudgeChance, thresholdVotes } from '../src/engine/impeachCore';
import { Rng } from '../src/engine/rng';

describe('탄핵 공통 — 표결·헌재', () => {
  it('무기명 표결: 의석 − 이탈 + 건너온 표 + 협력정당 + 무소속 + 설득, 0~최대로 자른다', () => {
    expect(ballotYes({ own: 100, defect: 5, cross: 3, ally: 10, independent: 2, push: -1, max: 300 })).toBe(109);
    expect(ballotYes({ own: 100, noise: -200, max: 300 })).toBe(0);
    expect(ballotYes({ own: 100, ally: 300, max: 250 })).toBe(250);
  });
  it('인용 확률을 재판관 한 명씩으로 나눠도 9명 중 6명 이상일 확률은 그대로', () => {
    for (const target of [0.05, 0.3, 0.5, 0.8, 0.95]) {
      const p = perJudgeChance(target, 9, 6);
      expect(atLeast(9, 6, p)).toBeCloseTo(target, 6);
    }
  });
  it('굴려 본 인용 비율이 목표 확률에 가깝다', () => {
    const rng = new Rng(11);
    const p = perJudgeChance(0.4, 9, 6);
    let up = 0;
    for (let i = 0; i < 4000; i++) if (courtResult(judgeVotes(rng, 9, p), 6) === 'upheld') up++;
    expect(up / 4000).toBeGreaterThan(0.36);
    expect(up / 4000).toBeLessThan(0.44);
  });
  it('문턱 재판관: 인정된 무게가 문턱 이상인 재판관만 인용', () => {
    expect(thresholdVotes([3, 4, 5, 6, 7], 5)).toBe(3);
    expect(courtResult(6, 6)).toBe('upheld');
    expect(courtResult(5, 6)).toBe('dismissed');
  });
});
