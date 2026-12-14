import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import { reduce, type GameState, type Scenario, type ScandalState, type Side } from '../src/engine';
import { createGame } from './start';
import { Rng } from '../src/engine/rng';
import { advanceScandals, canScandal, CHECK, eveningScandals, finalScandals } from '../src/engine/scandals';

const sc = getScenario('s01-majority', 'adult');
const arcs = sc.scandals!;
const R = sc.scandalRules!;

function toStrategy(s: GameState, on: Scenario = sc): GameState {
  for (let g = 0; g < 30 && s.phase !== 'strategy' && s.phase !== 'ended'; g++) {
    if (s.phase === 'morning') s = s.currentEventId ? reduce(on, s, { type: 'chooseEvent', index: 0 }) : reduce(on, s, { type: 'brief', billId: s.briefs![0], index: 0 });
    else if (s.phase === 'evening') s = reduce(on, s, { type: 'nextDay' });
    else if (s.phase === 'interlude') s = reduce(on, s, { type: 'chooseTransition', index: 0 });
  }
  return s;
}

const game = (seed = 3, role = 'r_floor') => {
  const s = toStrategy(createGame(sc, sc.roles!.find((r) => r.id === role)!.side, seed, { role }));
  s.scandals = []; // 판마다 다른 자연 발생 의혹은 지우고 직접 심는다
  s.softCap = undefined; // 정확한 수치를 보려고 「높을수록 오르기 어렵다」는 끈다
  return s;
};

const plant = (s: GameState, id: string, truth: boolean, stage: ScandalState['stage'] = 'report'): ScandalState => {
  const arc = arcs.find((a) => a.id === id)!;
  const x: ScandalState = { id, target: arc.target, stage, startDay: s.day, truth, heat: stage === 'tip' ? 0 : 30, checked: [], picks: {} };
  s.scandals!.push(x);
  return x;
};

const legit = (s: GameState, side: Side) => s.world.legitimacy[side];

describe('스캔들 데이터 (S01 심화판)', () => {
  it('종류마다 양 진영 짝 — 같은 사실 확률, 받는 쪽 의원은 그 당 명부 의원', () => {
    const kinds = new Set(arcs.map((a) => a.kind));
    expect(kinds.size).toBe(6);
    for (const k of kinds) {
      const pair = arcs.filter((a) => a.kind === k);
      expect(pair.map((a) => a.target).sort()).toEqual(['opposition', 'ruling']);
      expect(pair[0].truthChance).toBe(pair[1].truthChance);
      expect(!!pair[0].boostWhen).toBe(!!pair[1].boostWhen);
    }
    for (const a of arcs) {
      const m = sc.members!.find((x) => x.id === a.member)!;
      expect(m.party).toBe(a.target);
      expect(a.text.target).toContain('{who}');
      expect(a.text.attacker).toContain('{who}');
    }
  });

  it('⚠ 은폐가 드러나면 다른 ⚠ 행동과 같은 강도', () => {
    const cover = R.defend.find((o) => o.cover)!;
    expect(cover.outOfProcedure).toBe(true);
    expect(cover.cover!.exposed).toEqual(sc.actions.find((a) => a.outOfProcedure)!.effects);
  });

  it('상대 AI가 쓰는 대응이 모두 있다', () => {
    for (const id of ['apologize', 'rebut', 'distance']) expect(R.defend.map((o) => o.id)).toContain(id);
    for (const id of ['press', 'restrain']) expect(R.attack.map((o) => o.id)).toContain(id);
  });
});

describe('스캔들 진행', () => {
  it('제보 → 보도 → 확산 → 결말, 하루에 한 단계', () => {
    const s = game();
    const x = plant(s, 'SC_stock_r', true, 'tip');
    const rng = new Rng(1);
    const stages = [];
    for (let i = 0; i < 3; i++) {
      advanceScandals(sc, s, rng);
      stages.push(x.stage);
    }
    expect(stages).toEqual(['report', 'spread', 'done']);
    expect(s.log.some((l) => l.text.includes('[의혹 결말]') && l.text.includes('사실로 드러남'))).toBe(true);
  });

  it('살아 있는 의혹은 저녁마다 받는 쪽 중도 신뢰를 깎는다', () => {
    const s = game();
    plant(s, 'SC_rec_r', true).heat = 60;
    const c0 = s.parties.ruling.gauges.centrist;
    eveningScandals(sc, s, new Rng(1));
    expect(s.parties.ruling.gauges.centrist).toBe(c0 - 60 / R.heat.hitDivisor);
  });

  it('사실 확인 — 시간을 쓰고 진실을 미리 안다', () => {
    const s = game();
    plant(s, 'SC_split_r', false);
    const t = reduce(sc, s, { type: 'scandal', arcId: 'SC_split_r', option: CHECK });
    expect(t.scandals![0].checked).toContain('ruling');
    expect(t.clock!.now).toBe(s.clock!.now + R.check.minutes);
    expect(t.log.some((l) => l.text.includes('사실이 아닌 것으로'))).toBe(true);
    expect(canScandal(sc, t, 'ruling', 'SC_split_r', CHECK)).toBe(false);
  });

  it('해명은 도박 — 사실무근이면 이득, 사실이면 크게 잃는다', () => {
    for (const truth of [false, true]) {
      let s = game();
      plant(s, 'SC_staff_r', truth);
      s = reduce(sc, s, { type: 'scandal', arcId: 'SC_staff_r', option: 'rebut' });
      const before = legit(s, 'ruling');
      s.scandals![0].stage = 'spread';
      advanceScandals(sc, s, new Rng(1));
      expect(legit(s, 'ruling') - before).toBe(truth ? -8 : 3);
    }
  });

  it('사과는 사실일 때 만회, 대응을 안 하면 사실일 때 손해', () => {
    let s = game();
    plant(s, 'SC_fake_r', true);
    s = reduce(sc, s, { type: 'scandal', arcId: 'SC_fake_r', option: 'apologize' });
    let before = legit(s, 'ruling');
    s.scandals![0].stage = 'spread';
    advanceScandals(sc, s, new Rng(1));
    expect(legit(s, 'ruling') - before).toBe(5);

    s = game();
    plant(s, 'SC_fake_r', true, 'spread');
    before = legit(s, 'ruling');
    advanceScandals(sc, s, new Rng(1));
    expect(legit(s, 'ruling') - before).toBe(-5);
  });

  it('상대 의혹 — 제보 단계에선 손을 못 대고, 사실무근인데 공세하면 역풍', () => {
    let s = game();
    plant(s, 'SC_rec_o', false, 'tip');
    expect(canScandal(sc, s, 'ruling', 'SC_rec_o', 'press')).toBe(false);
    s.scandals![0].stage = 'report';
    s.scandals![0].heat = 30;
    s = reduce(sc, s, { type: 'scandal', arcId: 'SC_rec_o', option: 'press' });
    expect(s.scandals![0].heat).toBe(50);
    expect(canScandal(sc, s, 'ruling', 'SC_rec_o', 'restrain')).toBe(false); // 의혹마다 한 번
    const before = legit(s, 'ruling');
    s.scandals![0].stage = 'spread';
    advanceScandals(sc, s, new Rng(1));
    expect(legit(s, 'ruling') - before).toBe(-6);
  });

  it('역공은 상대를 겨눈 다른 의혹의 열기를 올린다', () => {
    let s = game();
    plant(s, 'SC_memo_r', true);
    const theirs = plant(s, 'SC_split_o', true);
    s = reduce(sc, s, { type: 'scandal', arcId: 'SC_memo_r', option: 'counter' });
    expect(s.scandals!.find((x) => x.id === theirs.id)!.heat).toBe(30 + 15);
  });

  it('⚠ 은폐 — 열기가 꺼지고 결말이 덮이지만, 드러나면 처벌과 스캔들 엔딩 깃발', () => {
    let s = game();
    plant(s, 'SC_stock_r', true);
    s = reduce(sc, s, { type: 'scandal', arcId: 'SC_stock_r', option: 'cover' });
    const x = s.scandals![0];
    expect(x.covered).toBe(true);
    expect(x.heat).toBe(0);
    advanceScandals(sc, s, new Rng(1));
    expect(x.stage).toBe('report'); // 덮인 의혹은 넘어가지 않는다
    const sure: Scenario = { ...sc, scandalRules: { ...R, defend: R.defend.map((o) => (o.cover ? { ...o, cover: { ...o.cover, risk: 1 } } : o)) } };
    const before = legit(s, 'ruling');
    eveningScandals(sure, s, new Rng(1));
    expect(x.exposed).toBe(true);
    expect(legit(s, 'ruling')).toBe(Math.max(0, before - 30));
    expect(s.flags.scandal_ruling).toBe(1);
  });

  it('회기가 끝난 뒤에도 덮인 의혹은 드러날 수 있다', () => {
    const s = game();
    const x = plant(s, 'SC_rec_r', true);
    x.picks.ruling = 'cover';
    x.covered = true;
    const sure: Scenario = { ...sc, scandalRules: { ...R, defend: R.defend.map((o) => (o.cover ? { ...o, cover: { ...o.cover, risk: 1 } } : o)) } };
    finalScandals(sure, s, new Rng(1));
    expect(x.exposed).toBe(true);
  });

  it('7일 동안 양 진영이 받는 의혹 수는 거의 같다 (받은 게 적은 쪽부터)', () => {
    let diff = 0;
    let total = 0;
    for (let seed = 1; seed <= 30; seed++) {
      let s = toStrategy(createGame(sc, 'ruling', seed, { role: 'r_floor' }));
      for (let d = 0; d < 7 && s.phase !== 'ended'; d++) s = toStrategy(reduce(sc, s, { type: 'endStrategy' }));
      const n = (side: Side) => s.scandals!.filter((x) => x.target === side).length;
      diff = Math.max(diff, Math.abs(n('ruling') - n('opposition')));
      total += n('ruling') + n('opposition');
    }
    expect(diff).toBeLessThanOrEqual(1);
    expect(total / 30).toBeGreaterThanOrEqual(2);
  });

  it('기본 모드에는 스캔들 아크가 없다', () => {
    expect(createGame(getScenario('s01-majority'), 'ruling', 3).scandals).toBeUndefined();
  });
});
