import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import { chapterGoals, otherSide, previewEnding, reduce, type GameState, type Scenario, type Side } from '../src/engine';
import { caseForecast, caseNight, casePerformance, caseTruth, decideCourt, defenderOf, delayOdds, lastVoteNight, prosecutorOf } from '../src/engine/impeachCase';
import { selectEnding } from '../src/engine/endings';
import { CASE, canAskOn, canVisit, caseMemberSwing, playerVisits } from '../src/engine/members';
import { caseSwingOf, electionNight, electionOutlook, electionSeats, electionShares } from '../src/engine/election';
import { Rng } from '../src/engine/rng';
import { createGame } from './start';

const sc = getScenario('s04-impeachment');
const cfg = sc.impeachCase!;
const P = prosecutorOf(cfg);
const D = defenderOf(cfg);
const roleOf = (side: Side) => sc.roles!.find((r) => r.side === side)!.id;
const clone = (s: GameState): GameState => structuredClone(s);

function toStrategy(on: Scenario, s: GameState): GameState {
  for (let g = 0; g < 30 && (s.phase === 'morning' || s.phase === 'interlude'); g++) {
    if (s.phase === 'interlude') s = reduce(on, s, { type: 'chooseTransition', index: 0 });
    else if (s.currentEventId) s = reduce(on, s, { type: 'chooseEvent', index: 0 });
    else break;
  }
  return s;
}
function next(on: Scenario, s: GameState): GameState {
  if (s.phase === 'strategy') s = reduce(on, s, { type: 'endStrategy' });
  if (s.phase === 'evening') s = reduce(on, s, { type: 'nextDay' });
  return toStrategy(on, s);
}
const start = (side: Side, seed = 7, on: Scenario = sc) => toStrategy(on, createGame(on, side, seed, { role: roleOf(side) }));

describe('탄핵 정국 — 데이터', () => {
  it('소추 측은 야당, 발의·의결 정족수는 재적 과반·2/3', () => {
    expect(P).toBe('opposition');
    expect(cfg.proposeSeats).toBe(Math.floor(sc.totalSeats / 2) + 1);
    expect(cfg.passSeats).toBe(Math.ceil((sc.totalSeats * 2) / 3));
    expect(cfg.court.needed).toBe(6);
    expect(cfg.court.judges).toBe(9);
  });
  it('판단 대상이 아닌 사유가 하나 이상, 발의 기한은 헌재보다 앞', () => {
    expect(cfg.grounds.some((g) => !g.judiciable)).toBe(true);
    expect(cfg.fileTo + cfg.voteNights).toBeLessThan(cfg.court.day);
  });
});

describe('탄핵 정국 — 사유와 사실 확인', () => {
  it('사유의 진실은 시드로 정해지고, 방어 측은 처음부터 안다', () => {
    const a = start(P, 3);
    const b = start(P, 3);
    expect(a.impeachCase!.grounds).toEqual(b.impeachCase!.grounds);
    for (const g of cfg.grounds) {
      expect(caseTruth(a, g.id, D)).toBe(a.impeachCase!.grounds[g.id].truth);
      expect(caseTruth(a, g.id, P)).toBeUndefined();
    }
  });
  it('사실 확인은 AP를 쓰고 소추 측에만 진실을 알려 준다 (비공개 기록)', () => {
    const s0 = start(P);
    const s1 = reduce(sc, s0, { type: 'caseProbe', groundId: 'G4' });
    expect(s1.ap).toBe(s0.ap - cfg.ap.probe);
    expect(caseTruth(s1, 'G4', P)).toBe(s1.impeachCase!.grounds.G4.truth);
    expect(s1.log[s1.log.length - 1].offRecord).toBe(true);
    // 같은 사유를 두 번 확인할 수 없다
    expect(reduce(sc, s1, { type: 'caseProbe', groundId: 'G4' })).toBe(s1);
  });
  it('방어 측은 사유를 고르거나 발의할 수 없다', () => {
    const s = start(D);
    expect(reduce(sc, s, { type: 'caseDraft', groundId: 'G1', on: true })).toBe(s);
    expect(reduce(sc, s, { type: 'caseFile' })).toBe(s);
  });
  it('판단 대상이 아닌 사유를 넣으면 정당성이 깎이고 지지층은 오른다', () => {
    const g5 = cfg.grounds.find((g) => !g.judiciable)!;
    const s0 = start(P);
    const s1 = reduce(sc, s0, { type: 'caseDraft', groundId: g5.id, on: true });
    expect(s1.impeachCase!.grounds[g5.id].drafted).toBe(true);
    expect(s1.world.legitimacy[P]).toBeLessThan(s0.world.legitimacy[P]);
    expect(s1.parties[P].gauges.base).toBeGreaterThan(s0.parties[P].gauges.base);
  });
});

describe('탄핵 정국 — 발의·표결', () => {
  it('발의 가능 날짜 전에는 발의할 수 없고, 사유가 없어도 안 된다', () => {
    const s = start(P);
    expect(s.day).toBeLessThan(cfg.fileFrom);
    const d = reduce(sc, s, { type: 'caseDraft', groundId: 'G1', on: true });
    expect(reduce(sc, d, { type: 'caseFile' })).toBe(d);
    let s2 = next(sc, s);
    expect(s2.day).toBe(cfg.fileFrom);
    expect(reduce(sc, s2, { type: 'caseFile' })).toBe(s2);
    s2 = reduce(sc, s2, { type: 'caseDraft', groundId: 'G1', on: true });
    const f = reduce(sc, s2, { type: 'caseFile' });
    expect(f.impeachCase!.stage).toBe('filed');
    expect(f.impeachCase!.filedDay).toBe(cfg.fileFrom);
  });

  function filed(seed = 7): GameState {
    let s = next(sc, start(P, seed));
    s = reduce(sc, s, { type: 'caseDraft', groundId: 'G1', on: true });
    s = reduce(sc, s, { type: 'caseFile' });
    expect(s.impeachCase!.stage).toBe('filed');
    return s;
  }

  it('표결 요구가 없으면 기한(voteNights 밤)을 넘겨 폐기된다', () => {
    const s = clone(filed());
    const rng = new Rng(1);
    for (let d = s.day; d <= s.impeachCase!.filedDay! + cfg.voteNights; d++) {
      s.day = d;
      caseNight(sc, s, rng);
    }
    expect(s.impeachCase!.stage).toBe('lapsed');
  });
  it('발의한 날 밤에는 표결하지 않는다 (보고 다음 날부터)', () => {
    const s = clone(filed());
    s.impeachCase!.callTonight = true;
    caseNight(sc, s, new Rng(1));
    expect(s.impeachCase!.stage).toBe('filed');
  });
  it('지연 확률이 1이면 표결 요구가 미뤄진다', () => {
    const on: Scenario = { ...sc, impeachCase: { ...cfg, delayChance: 1, delayChances: undefined } };
    const s = clone(filed());
    s.day += 1;
    s.impeachCase!.callTonight = true;
    s.impeachCase!.delayTonight = true;
    caseNight(on, s, new Rng(1));
    expect(s.impeachCase!.stage).toBe('filed');
    expect(s.impeachCase!.voteDay).toBeUndefined();
  });
  it('합법 지연은 통할수록 약해지고, 마지막 밤에는 의장이 표결을 강행한다', () => {
    const s = clone(filed());
    s.day += 1;
    const first = delayOdds(sc, s);
    s.impeachCase!.delayed = 1;
    expect(delayOdds(sc, s)).toBeLessThan(first);
    s.day = lastVoteNight(sc, s)!;
    expect(delayOdds(sc, s)).toBe(cfg.delayLastNight);
    expect(cfg.delayLastNight!).toBeLessThanOrEqual(0.15);
  });
  it('지연이 통하면 센다', () => {
    const on: Scenario = { ...sc, impeachCase: { ...cfg, delayChances: [1], delayLastNight: undefined } };
    const s = clone(filed());
    s.day += 1;
    s.impeachCase!.callTonight = true;
    s.impeachCase!.delayTonight = true;
    caseNight(on, s, new Rng(1));
    expect(s.impeachCase!.delayed).toBe(1);
  });
  it('방어 측의 ⚠ 의장석 점거는 표결을 한 번만 막는다', () => {
    const s = clone(filed());
    s.impeachCase!.crossed = { [D]: true };
    s.day += 1;
    s.impeachCase!.callTonight = true;
    caseNight(sc, s, new Rng(1));
    expect(s.impeachCase!.stage).toBe('filed');
    expect(s.impeachCase!.blocked).toBe(1);
    s.day += 1;
    s.impeachCase!.callTonight = true;
    caseNight(sc, s, new Rng(1));
    expect(['passed', 'failed']).toContain(s.impeachCase!.stage);
    expect(s.impeachCase!.voteDay).toBe(s.day);
  });
  it('소추 측의 ⚠ 선 넘기는 당 이탈을 없애 찬성 예상을 늘린다', () => {
    const s = clone(filed());
    const before = caseForecast(sc, s);
    s.impeachCase!.crossed = { [P]: true };
    const after = caseForecast(sc, s);
    expect(after.parts.defect).toBe(0);
    expect(after.yes).toBeGreaterThan(before.yes);
  });
  it('가결 기준을 넘으면 가결, 아니면 부결', () => {
    const s = clone(filed());
    s.day += 1;
    s.impeachCase!.callTonight = true;
    s.impeachCase!.push.yes = 200;
    caseNight(sc, s, new Rng(1));
    expect(s.impeachCase!.stage).toBe('passed');
    const t = clone(filed());
    t.day += 1;
    t.impeachCase!.callTonight = true;
    t.impeachCase!.push.no = 200;
    caseNight(sc, t, new Rng(1));
    expect(t.impeachCase!.stage).toBe('failed');
  });
});

describe('탄핵 정국 — 헌재', () => {
  function passed(drafts: string[], truth: Record<string, boolean>): GameState {
    const s = clone(start(P));
    const st = s.impeachCase!;
    st.stage = 'passed';
    for (const id of drafts) st.grounds[id].drafted = true;
    for (const [id, t] of Object.entries(truth)) st.grounds[id].truth = t;
    return s;
  }
  it('사실이 아니거나 판단 대상이 아닌 사유는 인정되지 않는다', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = passed(['G4', 'G5'], { G4: false, G5: true });
      decideCourt(sc, s, new Rng(seed));
      expect(s.impeachCase!.grounds.G4.recognized).toBe(false);
      expect(s.impeachCase!.grounds.G5.recognized).toBeUndefined();
      expect(s.impeachCase!.court).toBe('dismissed');
      expect(s.impeachCase!.courtVotes).toBe(0);
    }
  });
  it('헌재 결정은 지지율·중도층·정당성과 무관하다', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const a = passed(['G1', 'G2', 'G3', 'G4'], { G1: true, G2: true, G3: true, G4: true });
      const b = clone(a);
      for (const side of ['ruling', 'opposition'] as const) {
        b.parties[side].gauges.approval = side === P ? 95 : 5;
        b.parties[side].gauges.centrist = side === P ? 95 : 5;
      }
      b.world.legitimacy[P] = 95;
      b.world.legitimacy[D] = 5;
      decideCourt(sc, a, new Rng(seed));
      decideCourt(sc, b, new Rng(seed));
      expect(b.impeachCase!.court).toBe(a.impeachCase!.court);
      expect(b.impeachCase!.courtVotes).toBe(a.impeachCase!.courtVotes);
    }
  });
  it('변론(증거)이 쌓일수록 인정될 가능성이 커진다', () => {
    let lo = 0;
    let hi = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const a = passed(['G4'], { G4: true });
      a.impeachCase!.grounds.G4.defense = 2;
      const b = passed(['G4'], { G4: true });
      b.impeachCase!.grounds.G4.evidence = 2;
      decideCourt(sc, a, new Rng(seed));
      decideCourt(sc, b, new Rng(seed));
      lo += a.impeachCase!.grounds.G4.recognized ? 1 : 0;
      hi += b.impeachCase!.grounds.G4.recognized ? 1 : 0;
    }
    expect(hi).toBeGreaterThan(lo);
  });
  it('변론은 가결 뒤, 넣은 판단 대상 사유에만, 진영마다 2번까지', () => {
    let s = passed(['G1', 'G5'], {});
    s.ap = 9;
    expect(reduce(sc, s, { type: 'caseArgue', groundId: 'G5' })).toBe(s);
    expect(reduce(sc, s, { type: 'caseArgue', groundId: 'G2' })).toBe(s);
    s = reduce(sc, s, { type: 'caseArgue', groundId: 'G1' });
    s = reduce(sc, s, { type: 'caseArgue', groundId: 'G1' });
    expect(s.impeachCase!.grounds.G1.evidence).toBe(2);
    expect(reduce(sc, s, { type: 'caseArgue', groundId: 'G1' })).toBe(s);
  });
});

describe('탄핵 정국 — 현실성 (5-4.18)', () => {
  it('날마다 실제 시기 표시가 있고, 총선·선고 날과 맞는다', () => {
    expect(sc.dayLabels).toHaveLength(sc.days);
    expect(sc.dayLabels![sc.election!.day - 1]).toContain('총선');
    // 아침 신문 머리는 S01의 「임시회」 문구가 아니라 이 판의 것
    expect(sc.newspaper?.session).toBeTruthy();
    expect(sc.newspaper?.opening).not.toContain('임시회');
    expect(sc.dayLabels![cfg.court.day - 1]).toContain('선고');
  });
  it('당론이 찬성이어도 끝까지 찬성하지 않는 의원이 남는다 (표 단속이 없으면)', () => {
    const s = clone(start(P));
    s.impeachCase!.allyLine = 'yes';
    s.parties[P].gauges.unity = 100;
    s.impeachCase!.push = { yes: 0, no: 0 };
    const f = caseForecast(sc, s);
    const h = cfg.vote.holdouts!;
    expect(f.parts.defect).toBeGreaterThanOrEqual(Math.round(s.parties[P].seats * h.own!));
    expect(f.parts.ally).toBeLessThanOrEqual(Math.round(s.parties.ally.seats * (1 - h.ally!)));
  });
  it('설득으로 움직이는 표는 양쪽 같은 상한까지', () => {
    const cap = cfg.vote.pushCap!;
    const s = clone(start(P));
    s.impeachCase!.push = { yes: 0, no: 0 };
    const base = caseForecast(sc, s).yes;
    s.impeachCase!.push = { yes: cap + 20, no: 0 };
    expect(caseForecast(sc, s).parts.push).toBe(cap);
    s.impeachCase!.push = { yes: 0, no: cap + 20 };
    expect(caseForecast(sc, s).parts.push).toBe(-cap);
    expect(caseForecast(sc, s).yes).toBeGreaterThanOrEqual(base - cap);
  });
  it('2004년 SNS는 없었다 — 글 올리기는 홈페이지·게시판', () => {
    for (const id of ['r_sns', 'o_sns']) expect(sc.actions.find((a) => a.id === id)!.label).toContain('홈페이지');
    expect(JSON.stringify(sc.actions) + JSON.stringify(sc.issues ?? [])).not.toMatch(/SNS|"sns"/);
  });
});

describe('탄핵 정국 — 총선', () => {
  it('총선 의석 합은 새 재적과 같고, 재적이 바뀐다', () => {
    const s = clone(start(D));
    const e = sc.election!;
    const seats = electionSeats(sc, electionShares(sc, s));
    expect(Object.values(seats).reduce((a, b) => a + b, 0)).toBe(e.totalSeats);
    s.day = e.day;
    electionNight(sc, s);
    expect(s.totalSeats).toBe(e.totalSeats);
    expect(s.election).toBeDefined();
    const total = (['ruling', 'opposition', 'ally', 'independent'] as const).reduce((n, r) => n + s.parties[r].seats, 0);
    expect(total).toBe(e.totalSeats);
  });
  it('가결되면 탄핵 역풍 — 방어 측 득표율이 오르고, 부결·폐기·무산이면 바람이 없다', () => {
    const s = clone(start(D));
    s.impeachCase!.stage = 'filed';
    const none = electionShares(sc, s);
    s.impeachCase!.stage = 'passed';
    const passed = electionShares(sc, s);
    expect(passed[D]).toBeGreaterThan(none[D] + 0.03);
    expect(passed[P]).toBeLessThan(none[P] - 0.03);
    for (const stage of ['failed', 'lapsed', 'dropped'] as const) {
      s.impeachCase!.stage = stage;
      expect(electionShares(sc, s)[D]).toBeCloseTo(none[D], 10);
    }
  });
  it('역풍은 명분으로 줄일 수 있어도 없앨 수는 없고, 사과 뒤 가결이면 커진다', () => {
    const cs = sc.election!.caseSwing!;
    const s = clone(start(D));
    s.impeachCase!.stage = 'passed';
    const plain = caseSwingOf(sc, s).amount;
    expect(plain).toBe(cs.passed);
    s.world.legitimacy[P] = 90;
    s.uses = { ...(s.uses ?? {}), o_offramp: 1 };
    const eased = caseSwingOf(sc, s);
    expect(eased.amount).toBeLessThan(plain);
    expect(eased.amount).toBeGreaterThanOrEqual(cs.passed! * cs.floor!);
    expect(eased.notes.length).toBe(2);
    s.world.legitimacy[P] = 40;
    s.uses = { p_apology: 1 };
    expect(caseSwingOf(sc, s).amount).toBeGreaterThan(plain);
  });
  it('이미 크게 앞선 쪽에는 역풍이 덜 분다 (maxLead)', () => {
    const s = clone(start(D));
    s.impeachCase!.stage = 'passed';
    s.parties[D].gauges.approval = 100;
    s.world.legitimacy[D] = 100;
    s.parties[D].gauges.centrist = 100;
    expect(Math.abs(electionOutlook(sc, s).swing.amount)).toBeLessThan(caseSwingOf(sc, s).amount);
  });
  it('총선 밤 기록에 역풍이 남는다', () => {
    const s = clone(start(D));
    s.impeachCase!.stage = 'passed';
    s.day = sc.election!.day;
    electionNight(sc, s);
    expect(s.election!.swing!.amount).toBeGreaterThan(0);
    expect(s.log.some((l) => l.text.includes('탄핵 가결의 바람'))).toBe(true);
  });
  it('정당성이 높은 쪽이 더 많은 득표율을 얻는다', () => {
    const s = clone(start(D));
    const base = electionShares(sc, s);
    s.world.legitimacy[D] = 80;
    s.parties[D].gauges.centrist = 80;
    expect(electionShares(sc, s)[D]).toBeGreaterThan(base[D]);
  });
});

describe('탄핵 정국 — 성과와 판 전체', () => {
  it('방어 측은 저지하면, 소추 측은 가결·인용되면 성과가 오른다', () => {
    const s = clone(start(P));
    s.impeachCase!.stage = 'lapsed';
    const blocked = casePerformance(sc, s, D);
    s.impeachCase!.stage = 'passed';
    s.impeachCase!.court = 'upheld';
    expect(casePerformance(sc, s, D)).toBeLessThan(blocked);
    const won = casePerformance(sc, s, P);
    s.impeachCase!.court = 'dismissed';
    expect(casePerformance(sc, s, P)).toBeLessThan(won);
    for (const side of [P, D]) {
      expect(casePerformance(sc, s, side)).toBeGreaterThanOrEqual(0);
      expect(casePerformance(sc, s, side)).toBeLessThanOrEqual(100);
    }
  });
  it.each(['ruling', 'opposition'] as const)('%s 원내대표로 끝까지 — 엔딩·총선·헌재 결정(가결 시)', (side) => {
    for (let seed = 1; seed <= 6; seed++) {
      let s = start(side, seed);
      for (let g = 0; g < 60 && s.phase !== 'ended'; g++) s = next(sc, s);
      expect(s.phase).toBe('ended');
      expect(s.election).toBeDefined();
      expect(s.totalSeats).toBe(sc.election!.totalSeats);
      if (s.impeachCase!.stage === 'passed') expect(s.impeachCase!.court).toBeDefined();
      expect(s.impeachCase!.stage).not.toBe('draft');
      expect(s.impeachCase!.stage).not.toBe('filed');
    }
  });
});

describe('탄핵 정국 — 역할(대통령·당 대표)', () => {
  const startAs = (role: string, seed = 7) => {
    const r = sc.roles!.find((x) => x.id === role)!;
    return toStrategy(sc, createGame(sc, r.side, seed, { role }));
  };
  it('대통령·당 대표는 국회 소추 조작(사유·발의·표결 요구·지연)을 직접 하지 않는다', () => {
    const lead = next(sc, startAs('o_leader'));
    expect(reduce(sc, lead, { type: 'caseDraft', groundId: 'G1', on: true })).toBe(lead);
    expect(reduce(sc, lead, { type: 'caseProbe', groundId: 'G1' })).toBe(lead);
    expect(reduce(sc, lead, { type: 'caseFile' })).toBe(lead);
  });
  it('플레이어가 당 대표면 원내대표(동료 AI)가 사유를 고르고 발의한다', () => {
    let filedBy = 0;
    for (let seed = 1; seed <= 6; seed++) {
      let s = startAs('o_leader', seed);
      for (let g = 0; g < 30 && s.day <= cfg.fileTo && s.phase !== 'ended'; g++) s = next(sc, s);
      if (s.impeachCase!.stage !== 'draft' && s.impeachCase!.stage !== 'dropped') filedBy++;
    }
    expect(filedBy).toBeGreaterThan(0);
  });
  it('대통령이면 여당 지도부(동료 AI)가 표결 요구에 지연으로 맞선다', () => {
    let delayed = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let s = startAs('r_president', seed);
      for (let g = 0; g < 40 && s.phase !== 'ended'; g++) {
        s = next(sc, s);
        if (s.log.some((l) => l.text.includes('표결을 늦춘다'))) { delayed++; break; }
      }
    }
    expect(delayed).toBeGreaterThan(0);
  });
  it('가결되면 대통령은 직무 정지 — 국정 카드가 막히고 대리인단 회의가 열린다', () => {
    const s = clone(startAs('r_president'));
    const can = (id: string, x: GameState) => reduce(sc, x, { type: 'act', actionId: id }) !== x;
    expect(can('p_cabinet', s)).toBe(true);
    expect(can('p_counsel', s)).toBe(false);
    s.impeachCase!.stage = 'passed';
    s.impeachCase!.suspended = true;
    expect(can('p_cabinet', s)).toBe(false);
    expect(can('p_counsel', s)).toBe(true);
    decideCourt(sc, s, new Rng(1));
    expect(s.impeachCase!.suspended).toBe(s.impeachCase!.court === 'upheld');
  });
});

describe('탄핵 정국 — 역할(국무총리·바른길당 대표)', () => {
  const startAs = (role: string, seed = 7) => {
    const r = sc.roles!.find((x) => x.id === role)!;
    return toStrategy(sc, createGame(sc, r.side, seed, { role }));
  };
  const act = (s: GameState, id: string) => reduce(sc, s, { type: 'act', actionId: id });
  it('바른길당 대표는 소추 조작을 하지 않고, 당론으로 바른길당 표를 움직인다', () => {
    const s = startAs('a_leader');
    expect(reduce(sc, s, { type: 'caseDraft', groundId: 'G1', on: true })).toBe(s);
    const base = caseForecast(sc, s).parts.ally;
    const yes = act(s, 'a_yes');
    expect(yes.impeachCase!.allyLine).toBe('yes');
    expect(caseForecast(sc, yes).parts.ally).toBe(Math.round(s.parties.ally.seats * cfg.allyLineShare!.yes));
    const no = act(s, 'a_no');
    expect(no.impeachCase!.allyLine).toBe('no');
    expect(caseForecast(sc, no).parts.ally).toBeLessThan(base);
  });
  it('바른길당 대표의 성과 — 당론이 옳았는가(인용이면 찬성, 저지·기각이면 불참) + 의석', () => {
    const s = clone(startAs('a_leader'));
    const k = cfg.score.party!;
    s.parties.ally.seats = 0;
    s.impeachCase!.allyLine = 'yes';
    s.impeachCase!.stage = 'passed';
    s.impeachCase!.court = 'upheld';
    expect(casePerformance(sc, s, 'opposition', 'ally')).toBe(k.line);
    s.impeachCase!.court = 'dismissed';
    expect(casePerformance(sc, s, 'opposition', 'ally')).toBe(Math.round(k.line / 2));
    s.impeachCase!.allyLine = 'no';
    expect(casePerformance(sc, s, 'opposition', 'ally')).toBe(k.line);
    s.impeachCase!.stage = 'failed';
    s.impeachCase!.court = undefined;
    expect(casePerformance(sc, s, 'opposition', 'ally')).toBe(k.line);
    s.parties.ally.seats = k.seatPar;
    expect(casePerformance(sc, s, 'opposition', 'ally')).toBe(k.line + k.seats);
  });
  it('바른길당 대표의 판에서는 바른길당 게이지가 정당성 축이 된다', () => {
    const s = clone(startAs('a_leader'));
    s.parties.ally.gauges.centrist = 90;
    const hi = previewEnding(sc, s).legitimacy;
    s.parties.ally.gauges.centrist = 10;
    expect(previewEnding(sc, s).legitimacy).toBeLessThan(hi);
  });
  it('총리는 소추 조작을 하지 않고, 가결되면 권한대행 카드가 열린다', () => {
    const s = clone(startAs('r_pm'));
    expect(reduce(sc, s, { type: 'caseDelay' })).toBe(s);
    expect(act(s, 'pm_acting')).toBe(s);
    s.impeachCase!.stage = 'passed';
    s.impeachCase!.suspended = true;
    expect(act(s, 'pm_acting')).not.toBe(s);
  });
  it('역할 전용 엔딩 — 같은 4분면이면 역할 엔딩이 일반 엔딩보다 먼저', () => {
    for (const [role, side] of [['a_leader', 'opposition'], ['r_pm', 'ruling']] as const) {
      const s = startAs(role);
      for (const q of ['HH', 'HL', 'LH', 'LL'] as const) {
        const e = selectEnding(sc, s, side, q);
        expect(e.when?.[0]?.value, `${role} ${q}`).toBe(role);
        expect(e.quadrant).toBe(q);
      }
    }
    const other = startAs('o_floor');
    expect(selectEnding(sc, other, 'opposition', 'HH').when?.some((c) => c.path === 'playerRole')).toBeFalsy();
  });
});

describe('탄핵 정국 — 의원 명부 (AP 모드)', () => {
  const startAs = (role: string, seed = 7) => {
    const r = sc.roles!.find((x) => x.id === role)!;
    return toStrategy(sc, createGame(sc, r.side, seed, { role }));
  };
  it('처음엔 명부가 예상 찬성을 움직이지 않고, 입장이 바뀐 만큼만 움직인다', () => {
    const s = clone(startAs('r_floor'));
    for (const m of sc.members!) s.members![m.id].stance[CASE] = structuredClone(createGame(sc, 'ruling', 1, { role: 'r_floor' }).members![m.id].stance[CASE]);
    expect(caseMemberSwing(sc, s)).toBe(0);
    const base = caseForecast(sc, s).yes;
    const r = sc.members!.find((m) => m.party === D)!;
    s.members![r.id].stance[CASE] = 'yes';
    expect(caseForecast(sc, s).yes).toBe(base + 1);
    const p = sc.members!.find((m) => m.party === P)!;
    s.members![p.id].stance[CASE] = 'no';
    expect(caseForecast(sc, s).yes).toBe(base);
  });
  it('원내대표는 행동력 1로 의원을 찾아가 소추안을 묻는다', () => {
    const s = startAs('r_floor');
    expect(playerVisits(sc, s)).toBe(true);
    const target = sc.members!.find((m) => canAskOn(sc, s, 'ruling', m.id, CASE) && !s.members![m.id].metToday.includes('ruling'))!;
    expect(target).toBeDefined();
    expect(canVisit(sc, s, target.id, 'persuade', CASE)).toBe(true);
    const after = reduce(sc, s, { type: 'visit', memberId: target.id, approach: 'persuade', billId: CASE });
    expect(after.ap).toBe(s.ap - 1);
    expect(after.members![target.id].metToday).toContain('ruling');
  });
  it('국회를 맡지 않은 역할은 직접 찾아가지 않고, 동료가 대신 찾아간다', () => {
    const s = startAs('o_leader');
    expect(playerVisits(sc, s)).toBe(false);
    const m = sc.members![0];
    expect(canVisit(sc, s, m.id, 'chat')).toBe(false);
    expect(Object.values(s.members!).some((ms) => ms.metToday.includes('opposition'))).toBe(true);
  });
});

describe('탄핵 정국 — 역할별 장 목표', () => {
  const ch1 = sc.chapters![0];
  const toInterlude = (role: string, seed = 7) => {
    const r = sc.roles!.find((x) => x.id === role)!;
    let s = toStrategy(sc, createGame(sc, r.side, seed, { role }));
    for (let g = 0; g < 40 && s.phase !== 'interlude' && s.phase !== 'ended'; g++) {
      if (s.phase === 'strategy') s = reduce(sc, s, { type: 'endStrategy' });
      else if (s.phase === 'evening') s = reduce(sc, s, { type: 'nextDay' });
      else if (s.currentEventId) s = reduce(sc, s, { type: 'chooseEvent', index: 0 });
      else break;
    }
    expect(s.phase).toBe('interlude');
    return s;
  };
  it('바른길당 대표·국무총리는 진영 목표 대신 역할 목표로 결산한다 — 상대 AI는 진영 목표', () => {
    for (const role of ['a_leader', 'r_pm']) {
      const s = toInterlude(role);
      const side = s.playerSide;
      expect(s.chapter!.report!.goals[side].map((g) => g.text)).toEqual(ch1.roleGoals![role].map((g) => g.text));
      expect(s.chapter!.report!.goals[otherSide(side)].map((g) => g.text)).toEqual(ch1.goals![otherSide(side)]!.map((g) => g.text));
    }
  });
  it('바른길당 대표에게는 새솔당의 「소추안 발의」 목표가 뜨지 않는다', () => {
    for (const ch of sc.chapters!) {
      const texts = chapterGoals(ch, 'opposition', 'a_leader').map((g) => g.text).join(' ');
      expect(texts).not.toMatch(/소추안 (발의|가결)/);
      expect(texts).toContain('바른길당');
    }
    // 역할 목표가 없는 역할은 진영 목표 그대로
    expect(chapterGoals(ch1, 'opposition', 'o_floor')).toBe(ch1.goals!.opposition);
  });
  it('바른길당 대표가 당론을 정하면 1장 목표 달성이 결산과 기록에 남는다', () => {
    let s = toStrategy(sc, createGame(sc, 'opposition', 7, { role: 'a_leader' }));
    s = reduce(sc, s, { type: 'act', actionId: 'a_free' });
    expect(s.impeachCase!.allyLine).toBe('free');
    for (let g = 0; g < 40 && s.phase !== 'interlude' && s.phase !== 'ended'; g++) {
      if (s.phase === 'strategy') s = reduce(sc, s, { type: 'endStrategy' });
      else if (s.phase === 'evening') s = reduce(sc, s, { type: 'nextDay' });
      else if (s.currentEventId) s = reduce(sc, s, { type: 'chooseEvent', index: 0 });
      else break;
    }
    const goal = s.chapter!.report!.goals.opposition[0];
    expect(goal.met).toBe(true);
    expect(s.log.some((l) => l.text.includes(ch1.roleGoals!.a_leader[0].text))).toBe(true);
  });
});

describe('탄핵 정국 — 동료의 의원 방문 기록', () => {
  it('무대를 맡지 않은 역할이면 우리 편 의원 방문은 동료가 한 일로 남는다 (결과 창에서 「나」로 보이지 않게)', () => {
    for (const role of ['r_pm', 'a_leader', 'r_president', 'o_leader']) {
      const r = sc.roles!.find((x) => x.id === role)!;
      let s = toStrategy(sc, createGame(sc, r.side, 3, { role }));
      for (let d = 0; d < 3; d++) s = next(sc, s);
      const mine = s.log.filter((l) => l.text.startsWith('👥') && l.side === r.side);
      expect(mine.length).toBeGreaterThan(0);
      expect(mine.every((l) => l.byTeammate)).toBe(true);
    }
  });
  it('의원 방문 기록의 어조는 찾아간 진영 기준 — 성공은 good, 실패는 bad (화면이 플레이어 기준으로 뒤집는다)', () => {
    let s = toStrategy(sc, createGame(sc, 'opposition', 5, { role: 'a_leader' }));
    for (let d = 0; d < 4; d++) s = next(sc, s);
    const visits = s.log.filter((l) => l.text.startsWith('👥') && l.text.includes('찾아가'));
    expect(visits.some((l) => l.side === 'ruling')).toBe(true);
    for (const l of visits) expect(l.tone).toBe(l.text.includes('확답 없이') ? 'bad' : 'good');
  });
});
