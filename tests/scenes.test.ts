import { describe, expect, it } from 'vitest';
import { getScenario, scenarios, scenarioModes } from '../src/data/scenarios';
import { createGame, menuDay, reduce, sceneMenu, sceneNow, sceneStep, type GameState, type Scenario } from '../src/engine';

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
        if (scene.menu) { expect(scene.lines?.length, scene.id).toBeGreaterThan(0); expect(scene.blurb, scene.id).toBeTruthy(); for (const o of scene.options) expect(o.reply?.length, `${scene.id}: ${o.label}`).toBeGreaterThan(0); }
        else expect(scene.slot).toBeLessThan(sc.scenes.slots);
        expect(scene.options.filter((o) => o.do.length > 0).length, scene.id).toBeGreaterThanOrEqual(1);
        expect(scene.options.length, scene.id).toBeGreaterThanOrEqual(2);
        for (const o of scene.options) for (const c of o.do) {
          if (c.type === 'act') expect(sc.actions.some((a) => a.id === c.actionId && !a.outOfProcedure), `${scene.id}: ${c.actionId}`).toBe(true);
          if (c.type === 'caseDraft' || c.type === 'caseProbe') expect(sc.impeachCase?.grounds.some((g) => g.id === c.groundId), `${scene.id}: ${c.groundId}`).toBe(true);
        }
      }
    }
  });
});

describe('장면 진행 — S04 원내대표 1~2장', () => {
  it('4~6일째에는 낮·밤 장면이 빠짐없이 나오고, 고르면 다음 장면으로 넘어간다', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let s = createGame(s04, 'opposition', seed, { role: 'o_floor' });
      for (let g = 0; g < 60 && s.phase !== 'ended' && s.day <= 6; g++) {
        s = toStrategy(s04, s);
        if (s.phase !== 'strategy' || s.day > 6) break;
        if (menuDay(s04, s)) { s = reduce(s04, s, { type: 'endStrategy' }); continue; }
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

  it('1장(1~3일째)은 고르는 장면 — 행동력이 남는 동안 여러 곳에 가고, 간 곳은 그날 다시 나오지 않는다', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let s = createGame(s04, 'opposition', seed, { role: 'o_floor' });
      for (let g = 0; g < 60 && s.phase !== 'ended' && s.day <= 3; g++) {
        s = toStrategy(s04, s);
        if (s.phase !== 'strategy' || s.day > 3) break;
        expect(sceneNow(s04, s)).toBeUndefined();
        const first = sceneMenu(s04, s);
        expect(first.length, `seed ${seed} day ${s.day}`).toBeGreaterThanOrEqual(3);
        for (let k = 0; k < 8; k++) {
          const menu = sceneMenu(s04, s);
          if (!menu.length) break;
          const m = menu[(seed + k) % menu.length];
          expect(m.cost).toBeLessThanOrEqual(s.ap);
          const o = m.options[(seed + s.day) % m.options.length];
          const next = reduce(s04, s, { type: 'scene', sceneId: m.scene.id, index: o.index });
          expect(next).not.toBe(s);
          expect(next.ap).toBeGreaterThanOrEqual(0);
          expect(sceneMenu(s04, next).some((x) => x.scene.id === m.scene.id)).toBe(false);
          s = next;
        }
        s = reduce(s04, s, { type: 'endStrategy' });
      }
    }
  });

  it('선택지는 묶인 행동 카드와 같은 결과를 낸다 (수치 규칙은 그대로)', () => {
    const s = toStrategy(s04, createGame(s04, 'opposition', 5, { role: 'o_floor' }));
    const m = sceneMenu(s04, s).find((x) => x.scene.id === 'rp_grounds')!;
    const pick = m.options[1];
    const viaScene = reduce(s04, s, { type: 'scene', sceneId: m.scene.id, index: pick.index });
    let direct = s;
    for (const c of pick.option.do) direct = reduce(s04, direct, c);
    expect(viaScene.parties).toEqual(direct.parties);
    expect(viaScene.impeachCase).toEqual(direct.impeachCase);
    expect(viaScene.ap).toBe(direct.ap);
    expect(viaScene.rngState).toBe(direct.rngState);
  });

  it('행동력이 없으면 갈 곳이 없고, 틀린 장면·번호는 무시한다', () => {
    const s = toStrategy(s04, createGame(s04, 'opposition', 7, { role: 'o_floor' }));
    const m = sceneMenu(s04, s)[0];
    expect(reduce(s04, s, { type: 'scene', sceneId: 'nope', index: 0 })).toBe(s);
    expect(reduce(s04, s, { type: 'scene', sceneId: m.scene.id, index: 99 })).toBe(s);
    expect(sceneMenu(s04, { ...s, ap: 0 })).toEqual([]);
  });

  it('다른 역할과 7일째부터는 기존 화면 그대로다', () => {
    for (const role of s04.roles!.filter((r) => r.id !== 'o_floor')) {
      const s = toStrategy(s04, createGame(s04, role.side, 3, { role: role.id }));
      expect(sceneNow(s04, s), role.id).toBeUndefined();
      expect(sceneMenu(s04, s), role.id).toEqual([]);
    }
    let s = createGame(s04, 'opposition', 3, { role: 'o_floor' });
    for (let g = 0; g < 200 && s.phase !== 'ended' && s.day < 7; g++) { s = toStrategy(s04, s); if (s.phase === 'strategy') s = reduce(s04, s, { type: 'endStrategy' }); }
    s = toStrategy(s04, s);
    if (s.phase === 'strategy') expect(sceneNow(s04, s)).toBeUndefined();
  });
});
