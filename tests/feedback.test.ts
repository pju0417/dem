import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import { reduce } from '../src/engine';
import { createGame } from './start';
import { actionChips, advise, describePath, diffChips, effectChips, metrics } from '../src/ui/feedback';

const sc = getScenario('s01-majority');

describe('선택 결과 표시', () => {
  it('효과 칩의 좋고 나쁨은 플레이어 진영 기준', () => {
    expect(describePath('world.allyRelation', 'ruling', 'ruling')!.sign).toBe(1);
    expect(describePath('world.allyRelation', 'ruling', 'opposition')!.sign).toBe(-1);
    expect(describePath('world.filibusterTokens', 'opposition', 'opposition')!.sign).toBe(1);
    expect(effectChips([{ path: 'other.gauges.centrist', delta: -5 }], 'ruling', 'ruling')[0]).toMatchObject({ label: '상대 중도 신뢰', good: true });
    expect(effectChips([{ path: 'self.gauges.unity', delta: 8 }], 'opposition', 'opposition')[0]).toMatchObject({ label: '당내 결속', good: true });
  });

  it('모든 행동 카드에 최소 한 개의 결과 설명이 붙는다', () => {
    for (const a of sc.actions) expect(actionChips(sc, a, a.side).length, a.id).toBeGreaterThan(0);
  });

  it('상태 전후 차이를 칩으로 만들고, 조언이 비지 않는다', () => {
    for (const side of ['ruling', 'opposition'] as const) {
      const g0 = createGame(sc, side, 7);
      let g1 = reduce(sc, g0, { type: 'chooseEvent', index: 0 });
      while (g1.phase === 'morning' && g1.briefs?.length) g1 = reduce(sc, g1, { type: 'brief', billId: g1.briefs[0], index: 0 });
      expect(g1.phase).toBe('strategy');
      expect(diffChips(metrics(sc, g0), metrics(sc, g1)).length).toBeGreaterThan(0);
      expect(advise(sc, g1).length).toBeGreaterThan(0);
    }
  });
});
