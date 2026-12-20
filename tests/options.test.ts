import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import { actionOptions, actionOptionUses, canUse, pickOption, playerCanUse, reduce, type Action, type GameState } from '../src/engine';
import { createGame } from './start';

/** 고를 거리 — 같은 카드라도 내용에 따라 반응이 다르고, 피로는 내용별로 (공통 장치, S01 심화판에서 켬) */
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
const game = (role: string, seed = 3) => {
  const r = sc.roles!.find((x) => x.id === role)!;
  return toStrategy(createGame(sc, r.side, seed, { role }));
};
const gauges = (s: GameState) => ({ ...s.parties[s.playerSide].gauges, media: s.world.media![s.playerSide], legit: s.world.legitimacy[s.playerSide] });

describe('아침 사건 기록 (SNS 글감)', () => {
  it('사건에서 양 진영이 고른 것을 남긴다', () => {
    const s = game('r_leader');
    const rec = s.eventsMade?.[0];
    expect(rec).toBeDefined();
    expect(rec!.day).toBe(s.day);
    expect(rec!.picks.ruling?.label).toBeTruthy();
  });
});

describe('SNS에 글 올리기', () => {
  const post = act('r_post');

  it('세 역할 모두 쓸 수 있고, 겪은 사건마다 「내 선택」 글이 열린다', () => {
    for (const role of ['r_floor', 'r_leader', 'r_president']) {
      const s = game(role);
      expect(playerCanUse(sc, s, 'r_post'), role).toBe(true);
      const ids = actionOptions(sc, s, post, 'ruling').map((o) => o.id);
      expect(ids).toContain('live');
      expect(ids).toContain(`ev.${s.eventsMade![0].id}.mine`);
    }
  });

  it('「내 선택을 알린다」는 그 선택의 효과를 되울린다 — 무슨 선택이었느냐에 따라 반응이 다르다', () => {
    const s = game('r_leader');
    s.eventsMade = [{ id: 'X', title: '가상 사건', day: s.day, picks: { ruling: { label: '강하게', effects: [{ path: 'self.gauges.base', delta: 5 }, { path: 'self.gauges.centrist', delta: -5 }] } } }];
    const o = actionOptions(sc, s, post, 'ruling').find((x) => x.id === 'ev.X.mine')!;
    expect(o.effects).toEqual([{ path: 'self.gauges.base', delta: 3 }, { path: 'self.gauges.centrist', delta: -3 }, { path: 'world.media.self', delta: 1 }]);
    s.eventsMade[0].picks.ruling!.effects = [{ path: 'self.gauges.centrist', delta: 5 }];
    expect(actionOptions(sc, s, post, 'ruling').find((x) => x.id === 'ev.X.mine')!.effects[0]).toEqual({ path: 'self.gauges.centrist', delta: 3 });
  });

  it('「상대의 선택을 꼬집는다」 — 상대가 무리수였으면 먹히고, 호응을 얻은 선택이면 트집으로 보인다', () => {
    const s = game('r_leader');
    const rec = (theirs: number) => [{ id: 'X', title: '가상 사건', day: s.day, picks: { ruling: { label: '가', effects: [] }, opposition: { label: '나', effects: [{ path: 'self.gauges.centrist', delta: theirs }] } } }];
    const jab = () => actionOptions(sc, s, post, 'ruling').find((x) => x.id === 'ev.X.jab')!;
    s.eventsMade = rec(-3);
    expect(jab().effects).toEqual(post.posts!.jab!.hit);
    s.eventsMade = rec(3);
    expect(jab().effects).toEqual(post.posts!.jab!.miss);
  });

  it('지난 사건은 이틀이 지나면 글감에서 빠진다', () => {
    const s = game('r_leader');
    s.eventsMade = [{ id: 'X', title: '가상 사건', day: s.day - 3, picks: { ruling: { label: '가', effects: [] } } }];
    expect(actionOptions(sc, s, post, 'ruling').map((o) => o.id)).toEqual(['live']);
  });

  it('하루에 여러 번 올려도 되지만, 같은 글은 시들고 다른 글은 새로 반응한다', () => {
    let s = game('r_leader');
    s.eventsMade = [{ id: 'X', title: '가상 사건', day: s.day, picks: { ruling: { label: '가', effects: [{ path: 'self.gauges.base', delta: 5 }] } } }];
    s.parties.ruling.gauges.base = 50;
    s = reduce(sc, s, { type: 'act', actionId: 'r_post', option: 'ev.X.mine' });
    expect(s.parties.ruling.gauges.base).toBe(53);
    expect(playerCanUse(sc, s, 'r_post')).toBe(true);
    s = reduce(sc, s, { type: 'act', actionId: 'r_post', option: 'ev.X.mine' });
    expect(s.parties.ruling.gauges.base).toBe(55); // 3 × 0.67 → 2
    expect(actionOptionUses(s, post, actionOptions(sc, s, post, 'ruling').find((o) => o.id === 'ev.X.mine')!)).toBe(2);
    const before = gauges(s);
    s = reduce(sc, s, { type: 'act', actionId: 'r_post', option: 'live' });
    expect(gauges(s).base - before.base).toBe(4);
    expect(s.log.slice(-2).some((l) => l.text.includes('지지층 채널에서 생방송'))).toBe(true);
  });
});

describe('카드의 고를 거리', () => {
  it('조건(when)이 맞을 때만 열리는 내용 — 3장에는 헌재 결정 브리핑', () => {
    const s = game('r_leader');
    const a = act('r_briefing');
    expect(actionOptions(sc, s, a, 'ruling').some((o) => o.id === 'court')).toBe(false);
    s.day = 9;
    expect(actionOptions(sc, s, a, 'ruling').some((o) => o.id === 'court')).toBe(true);
  });

  it('맞서는 짝 카드는 같은 고를 거리를 가진다', () => {
    const pairs = [['r_briefing', 'o_briefing'], ['r_field', 'o_field'], ['r_tour', 'o_tour'], ['r_rally', 'o_rally'], ['r_caucus', 'o_caucus'], ['r_cabinetmtg', 'o_vision'], ['r_post', 'o_post']];
    for (const [r, o] of pairs) expect(act(r).options, r).toEqual(act(o).options);
    expect(act('r_post').posts).toEqual(act('o_post').posts);
  });

  it('고르지 않으면 덜 쓴 내용, 열린 내용이 없으면 카드도 못 쓴다', () => {
    const s = game('r_leader');
    const a: Action = { ...act('r_briefing'), options: [{ id: 'x', label: 'x', effects: [], when: [{ path: 'day', op: '>=', value: 99 }] }] };
    expect(canUse(sc, s, a, 'ruling')).toBe(false);
    const b = act('r_briefing');
    s.usedCount = { 'r_briefing:bill': 2 };
    expect(pickOption(sc, s, b, 'ruling')!.id).toBe('blame');
  });
});
