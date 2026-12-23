import { describe, expect, it } from 'vitest';
import { getScenario, scenarios, scenarioModes } from '../src/data/scenarios';
import { createGame, reduce, sceneNow, sceneStep, type GameState, type Scenario } from '../src/engine';

const s04 = getScenario('s04-impeachment');

function toStrategy(sc: Scenario, s: GameState): GameState {
  for (let g = 0; g < 20 && s.phase !== 'strategy' && s.phase !== 'ended'; g++) {
    if (s.phase === 'morning') { const n = reduce(sc, s, { type: 'chooseEvent', index: 0 }); s = n === s ? reduce(sc, s, { type: 'endStrategy' }) : n; }
    else if (s.phase === 'interlude') s = reduce(sc, s, { type: 'chooseTransition', index: 0 });
    else if (s.phase === 'evening') s = reduce(sc, s, { type: 'nextDay' });
    else break;
  }
  return s;
}

describe('장면 진행 — 데이터', () => {
  it('선택지의 명령은 있는 행동 카드·소추 사유만 가리키고, 장면마다 선택지가 둘 이상이다', () => {
    for (const meta of scenarios) for (const mode of scenarioModes(meta.id)) {
      const sc = getScenario(meta.id, mode);
      if (!sc.scenes) continue;
      const roles = new Set((sc.roles ?? []).map((r) => r.id));
      for (const r of sc.scenes.roles ?? []) expect(roles.has(r), r).toBe(true);
      const ids = new Set<string>();
      for (const scene of sc.scenes.list) {
        expect(ids.has(scene.id), scene.id).toBe(false);
        ids.add(scene.id);
        expect(scene.slot).toBeLessThan(sc.scenes.slots);
        expect(scene.options.filter((o) => o.do.length > 0).length, scene.id).toBeGreaterThanOrEqual(2);
        for (const o of scene.options) for (const c of o.do) {
          if (c.type === 'act') expect(sc.actions.some((a) => a.id === c.actionId && !a.outOfProcedure), `${scene.id}: ${c.actionId}`).toBe(true);
          if (c.type === 'caseDraft' || c.type === 'caseProbe') expect(sc.impeachCase?.grounds.some((g) => g.id === c.groundId), `${scene.id}: ${c.groundId}`).toBe(true);
        }
      }
    }
  });
});

describe('장면 진행 — S04 원내대표 1~2장', () => {
  it('1~6일째에는 낮·밤 장면이 빠짐없이 나오고, 고르면 다음 장면으로 넘어간다', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let s = createGame(s04, 'opposition', seed, { role: 'o_floor' });
      for (let g = 0; g < 60 && s.phase !== 'ended' && s.day <= 6; g++) {
        s = toStrategy(s04, s);
        if (s.phase !== 'strategy' || s.day > 6) break;
        for (let k = 0; k < 2; k++) {
          const now = sceneNow(s04, s);
          expect(now, `seed ${seed} day ${s.day} slot ${k}`).toBeDefined();
          const pick = now!.options[(seed + s.day + k) % now!.options.length];
          const next = reduce(s04, s, { type: 'scene', sceneId: now!.scene.id, index: pick.index });
          expect(next).not.toBe(s);
          expect(sceneStep(next)).toBe(k + 1);
          s = next;
        }
        expect(sceneNow(s04, s)).toBeUndefined();
        s = reduce(s04, s, { type: 'endStrategy' });
      }
    }
  });

  it('선택지는 묶인 행동 카드와 같은 결과를 낸다 (수치 규칙은 그대로)', () => {
    const s = toStrategy(s04, createGame(s04, 'opposition', 5, { role: 'o_floor' }));
    const now = sceneNow(s04, s)!;
    const pick = now.options[1];
    const viaScene = reduce(s04, s, { type: 'scene', sceneId: now.scene.id, index: pick.index });
    let direct = s;
    for (const c of pick.option.do) direct = reduce(s04, direct, c);
    expect(viaScene.parties).toEqual(direct.parties);
    expect(viaScene.impeachCase).toEqual(direct.impeachCase);
    expect(viaScene.ap).toBe(direct.ap);
    expect(viaScene.rngState).toBe(direct.rngState);
  });

  it('행동력이 모자라 통하지 않는 선택지는 나오지 않고, 틀린 장면·번호는 무시한다', () => {
    const s = toStrategy(s04, createGame(s04, 'opposition', 7, { role: 'o_floor' }));
    const now = sceneNow(s04, s)!;
    expect(reduce(s04, s, { type: 'scene', sceneId: 'nope', index: 0 })).toBe(s);
    expect(reduce(s04, s, { type: 'scene', sceneId: now.scene.id, index: 99 })).toBe(s);
    const broke = { ...s, ap: 0 };
    expect(sceneNow(s04, broke)).toBeUndefined();
  });

  it('다른 역할과 7일째부터는 기존 화면 그대로다', () => {
    for (const role of s04.roles!.filter((r) => r.id !== 'o_floor')) {
      const s = toStrategy(s04, createGame(s04, role.side, 3, { role: role.id }));
      expect(sceneNow(s04, s), role.id).toBeUndefined();
    }
    let s = createGame(s04, 'opposition', 3, { role: 'o_floor' });
    for (let g = 0; g < 200 && s.phase !== 'ended' && s.day < 7; g++) { s = toStrategy(s04, s); if (s.phase === 'strategy') s = reduce(s04, s, { type: 'endStrategy' }); }
    s = toStrategy(s04, s);
    if (s.phase === 'strategy') expect(sceneNow(s04, s)).toBeUndefined();
  });
});
