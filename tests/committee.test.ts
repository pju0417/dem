import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import {
  aiPriorities, createGame as create, floorReady, playerCanUse, priorityCandidates, reduce, performanceOf,
  type GameState, type Scenario, type Side,
} from '../src/engine';
import { createGame, skipPrologue } from './start';
import { morningCommittee } from '../src/engine/committee';

const sc = getScenario('s01-majority', 'adult') as Scenario;
const std = getScenario('s01-majority') as Scenario;

function toStrategy(s: GameState): GameState {
  for (let g = 0; g < 30 && s.phase !== 'strategy' && s.phase !== 'ended'; g++) {
    if (s.phase === 'prologue') s = skipPrologue(sc, s);
    else if (s.phase === 'morning') s = s.currentEventId ? reduce(sc, s, { type: 'chooseEvent', index: 0 }) : reduce(sc, s, { type: 'brief', billId: s.briefs![0], index: 0 });
    else if (s.phase === 'evening') s = reduce(sc, s, { type: 'nextDay' });
    else if (s.phase === 'interlude') s = reduce(sc, s, { type: 'chooseTransition', index: 0 });
  }
  return s;
}
const game = (side: Side = 'ruling', seed = 3, role = side === 'ruling' ? 'r_floor' : 'o_floor') => toStrategy(createGame(sc, side, seed, { role }));
const act = (s: GameState, id: string, billId?: string) => reduce(sc, s, { type: 'act', actionId: id, billId });
/** 법안을 원하는 단계·위원장으로 맞춰 둔다 */
function setBill(s: GameState, id: string, stage: number, chairs?: Record<string, Side>): GameState {
  const t = structuredClone(s);
  t.bills[id] = { ...t.bills[id], known: true, status: 'pending', stage, hold: 0, holdBy: undefined, fastTrackDay: undefined, movedDay: undefined, waited: 0, used: undefined };
  if (chairs) t.committee = { chairs };
  t.usedToday = [];
  return t;
}
const pass = (s: GameState) => {
  let t = reduce(sc, s, { type: 'endStrategy' });
  t = reduce(sc, t, { type: 'nextDay' });
  return toStrategy(t);
};

describe('서장 — 우선순위·원 구성', () => {
  it('어른 모드는 서장에서 시작하고, 기본 모드는 바로 아침', () => {
    expect(create(sc, 'ruling', 1).phase).toBe('prologue');
    expect(create(std, 'ruling', 1).phase).not.toBe('prologue');
    expect(create(std, 'ruling', 1).committee).toBeUndefined();
  });

  it('우선순위는 정해진 수만큼, 이 진영에 의미 있는 법안만', () => {
    const s = create(sc, 'opposition', 1);
    const cands = priorityCandidates(sc, 'opposition').map((b) => b.id);
    expect(cands).not.toContain('B6'); // 야당 무게 0
    expect(reduce(sc, s, { type: 'prologue', priorities: ['B1', 'B2'], chair: 0 })).toBe(s);
    expect(reduce(sc, s, { type: 'prologue', priorities: ['B1', 'B1', 'B2'], chair: 0 })).toBe(s);
    expect(reduce(sc, s, { type: 'prologue', priorities: ['B1', 'B2', 'B6'], chair: 0 })).toBe(s);
    const t = reduce(sc, s, { type: 'prologue', priorities: ['B1', 'B2', 'B9'], chair: 0 });
    expect(t.phase).not.toBe('prologue');
    expect(t.day).toBe(1);
    expect(t.priorities!.opposition).toEqual(['B1', 'B2', 'B9']);
    expect(t.priorities!.ruling).toEqual(aiPriorities(sc, 'ruling'));
  });

  it('원 구성 결과표는 모든 조합을 덮고, 맞교환 합의면 위원장이 뒤바뀐다', () => {
    const p = sc.prologue!.chairs;
    for (const r of p.choices.ruling) for (const o of p.choices.opposition) {
      expect(p.outcomes.filter((x) => x.ruling === r.id && x.opposition === o.id)).toHaveLength(1);
    }
    expect(p.choices.ruling.length).toBe(p.choices.opposition.length);
    // 시드를 바꿔 가며 야당 AI가 맞교환을 고른 판을 찾는다
    let found = false;
    for (let seed = 1; seed < 40 && !found; seed++) {
      const t = reduce(sc, create(sc, 'ruling', seed), { type: 'prologue', priorities: aiPriorities(sc, 'ruling'), chair: 2 });
      if (t.log.some((l) => l.text.includes('맞교환 합의'))) {
        expect(t.committee!.chairs).toEqual({ standing: 'opposition', legis: 'ruling' });
        found = true;
      }
    }
    expect(found).toBe(true);
  });

  it('우선 법안은 성과에 두 배, 놓치면 회기 끝에 지지층 감점', () => {
    const s = game('ruling');
    const t = structuredClone(s);
    t.priorities = { ruling: ['B1', 'B2', 'B9'], opposition: ['B1', 'B2', 'B3'] };
    t.bills.B1.status = 'passed';
    const u = structuredClone(t);
    u.priorities = { ruling: ['B4', 'B5', 'B6'], opposition: ['B1', 'B2', 'B3'] };
    expect(performanceOf(sc, t, 'ruling')).toBeGreaterThan(performanceOf(sc, u, 'ruling'));
    // 끝까지 가서 감점 기록 확인
    let e = t;
    for (let g = 0; g < 200 && e.phase !== 'ended'; g++) {
      if (e.phase === 'strategy') e = reduce(sc, e, { type: 'endStrategy' });
      else if (e.phase === 'evening') e = reduce(sc, e, { type: 'nextDay' });
      else e = toStrategy(e);
    }
    expect(e.log.some((l) => l.text.includes('우선 과제') && l.text.includes('놓쳐'))).toBe(true);
  });
});

describe('상임위 단계', () => {
  it('단계를 다 밟지 않은 법안은 본회의에 올릴 수 없다', () => {
    const s = setBill(game('ruling'), 'B2', 1);
    expect(floorReady(sc, s.bills.B2)).toBe(false);
    expect(playerCanUse(sc, s, 'r_schedule', 'B2')).toBe(false);
    const t = setBill(s, 'B2', 3);
    expect(playerCanUse(sc, t, 'r_schedule', 'B2')).toBe(true);
  });

  it('밤마다 여당 위원장 단계는 한 단계씩, 야당 위원장 단계(법사위)는 이틀 밤이 걸린다', () => {
    const s = setBill(game('ruling'), 'B2', 1, { standing: 'ruling', legis: 'opposition' });
    morningCommittee(sc, s);
    expect(s.bills.B2.stage).toBe(2);
    morningCommittee(sc, s);
    expect(s.bills.B2.stage).toBe(2);
    morningCommittee(sc, s);
    expect(floorReady(sc, s.bills.B2)).toBe(true);
  });

  it('자료 요구로 묶이면 그날 밤 나아가지 못하고, 묶인 법안은 밀 수 없다', () => {
    let s = setBill(game('opposition'), 'B2', 0, { standing: 'ruling', legis: 'opposition' });
    s = act(s, 'o_data', 'B2');
    expect(s.bills.B2.hold).toBe(1);
    expect(playerCanUse(sc, s, 'o_data', 'B2')).toBe(false); // 겹쳐 묶지 않는다
    const r = structuredClone(s);
    r.playerSide = 'ruling';
    expect(playerCanUse(sc, r, 'r_sub', 'B2')).toBe(false);
    morningCommittee(sc, s); // 그날 밤: 묶여 있어 그대로, 묶임이 풀린다
    expect(s.bills.B2.stage).toBe(0);
    expect(s.bills.B2.hold ?? 0).toBe(0);
    morningCommittee(sc, s);
    expect(s.bills.B2.stage).toBe(1);
  });

  it('안건조정위는 법안마다 한 번, 이틀 묶는다 — 바른길당과 함께면 여당이 맞불로 푼다', () => {
    let s = setBill(game('opposition'), 'B4', 1);
    s = act(s, 'o_adjust', 'B4');
    expect(s.bills.B4.hold).toBe(2);
    expect(playerCanUse(sc, s, 'o_data', 'B4')).toBe(false);
    const r = setBill(game('ruling'), 'B4', 1);
    r.bills.B4.hold = 2;
    r.bills.B4.holdBy = 'o_adjust';
    r.world.allyRelation = 60;
    expect(playerCanUse(sc, r, 'r_adjvote', 'B4')).toBe(true);
    const t = act(r, 'r_adjvote', 'B4');
    expect(t.bills.B4.stage).toBe(2);
    expect(t.bills.B4.hold).toBe(0);
    r.world.allyRelation = 40;
    expect(playerCanUse(sc, r, 'r_adjvote', 'B4')).toBe(false);
    // 한 번 쓴 조정위는 다시 못 쓴다
    const again = setBill(s, 'B4', 1);
    again.bills.B4.used = ['o_adjust'];
    expect(playerCanUse(sc, again, 'o_adjust', 'B4')).toBe(false);
  });

  it('신속처리는 바른길당 표가 있어야 하고, 사흘 뒤 아침 자동 부의 — 그동안 묶을 수 없다', () => {
    let s = setBill(game('ruling'), 'B4', 0);
    s.world.allyRelation = 40;
    expect(playerCanUse(sc, s, 'r_fast', 'B4')).toBe(false);
    s.world.allyRelation = 70;
    s = act(s, 'r_fast', 'B4');
    expect(s.bills.B4.fastTrackDay).toBe(s.day + 3);
    const o = structuredClone(s);
    o.playerSide = 'opposition';
    expect(playerCanUse(sc, o, 'o_data', 'B4')).toBe(false);
    const day = s.day;
    for (let i = 0; i < 3 && s.phase !== 'ended'; i++) s = pass(s);
    if (s.day >= day + 3) expect(floorReady(sc, s.bills.B4)).toBe(true);
  });

  it('법사위: 위원장 진영에 따라 쓸 수 있는 카드가 갈린다 — 우회는 소관 위원장·5분의 3·하룻밤 계류가 있어야', () => {
    const oChair = setBill(game('ruling'), 'B1', 2, { standing: 'ruling', legis: 'opposition' });
    oChair.world.allyRelation = 70;
    expect(playerCanUse(sc, oChair, 'r_legis', 'B1')).toBe(false);
    expect(playerCanUse(sc, oChair, 'r_bypass', 'B1')).toBe(false); // 아직 법사위에서 하룻밤도 안 묵음
    oChair.bills.B1.waited = 1;
    expect(playerCanUse(sc, oChair, 'r_bypass', 'B1')).toBe(true);
    const t = act(oChair, 'r_bypass', 'B1');
    expect(floorReady(sc, t.bills.B1)).toBe(true);
    expect(t.world.legitimacy.ruling).toBeLessThan(oChair.world.legitimacy.ruling);
    const noAlly = structuredClone(oChair);
    noAlly.world.allyRelation = 40;
    expect(playerCanUse(sc, noAlly, 'r_bypass', 'B1')).toBe(false);
    const notMine = setBill(oChair, 'B1', 2, { standing: 'opposition', legis: 'opposition' });
    notMine.bills.B1.waited = 1;
    expect(playerCanUse(sc, notMine, 'r_bypass', 'B1')).toBe(false); // 소관 위원장이 아니면 부의 요구를 못 한다
    const rChair = setBill(game('ruling'), 'B1', 2, { standing: 'ruling', legis: 'ruling' });
    expect(playerCanUse(sc, rChair, 'r_legis', 'B1')).toBe(true);
    expect(playerCanUse(sc, rChair, 'r_bypass', 'B1')).toBe(false);
    const o = setBill(game('opposition'), 'B1', 2, { standing: 'ruling', legis: 'ruling' });
    expect(playerCanUse(sc, o, 'o_legis', 'B1')).toBe(false);
    expect(playerCanUse(sc, o, 'o_minor', 'B1')).toBe(true);
    expect(playerCanUse(sc, o, 'o_adjust', 'B1')).toBe(false); // 체계·자구 심사 안건은 조정위 대상이 아니다
  });

  it('위원장 권한 남용 카드는 진영 불문 하루당 같은 값 — 직권 상정=상정 보류, 법사위 하룻밤 당기기=이틀 계류의 절반', () => {
    const fx = (id: string) => sc.actions.find((x) => x.id === id)!.effects!;
    expect(fx('r_chairpush')).toEqual(fx('o_chairhold'));
    const legis = sc.actions.find((x) => x.id === 'o_legis')!.committee!.days!;
    expect(legis).toBe(2);
    expect(fx('r_legis').map((e) => e.delta! * legis)).toEqual(fx('o_legis').map((e) => e.delta));
  });

  it('숙려: 한 법안은 행동으로 하루에 한 단계까지', () => {
    const s = setBill(game('ruling'), 'B2', 0, { standing: 'ruling', legis: 'opposition' });
    const t = act(s, 'r_sub', 'B2');
    expect(t.bills.B2.stage).toBe(1);
    expect(playerCanUse(sc, t, 'r_sub', 'B2')).toBe(false);
    expect(playerCanUse(sc, t, 'r_chairpush', 'B2')).toBe(false);
    const u = setBill(game('ruling'), 'B2', 0, { standing: 'opposition', legis: 'opposition' });
    expect(playerCanUse(sc, u, 'r_sub', 'B2')).toBe(false); // 회의는 위원장이 연다
  });

  it('여당 AI는 법안을 밀고 야당 AI는 묶는다 — 상임위 기록이 남는다', () => {
    let s = game('opposition', 5);
    s = pass(s);
    expect(s.log.some((l) => l.side === 'ruling' && /(심사|신속처리|부의|직권|맞불)/.test(l.text))).toBe(true);
    let r = game('ruling', 5);
    r = pass(r);
    expect(r.log.some((l) => l.side === 'opposition' && /묶임/.test(l.text))).toBe(true);
  });
});
