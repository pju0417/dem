import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import regions from '../src/data/regions.json';
import {
  aiVisits, callsLeft, phoneAnswer, visitChance, canAskOn, annexFloors, canAskAide, canWalk, roomFloor, walkCost, whereKnown, budgetCovers, budgetPromises, chapterEndDay, crossesChapter, dueLabel, promiseDueDay, promiseKindsBy,
  canKeep, canVisit, forecastBill, memberById, promiseKindsOn, memberLabel, memberPlace, memberSwing, openPromises, placeOf, reachMember, reduce, travelTime,
  type GameState, type MemberConfig as MemberConfigT, type Scenario, type Side,
} from '../src/engine';
import { Rng } from '../src/engine/rng';
import { createGame } from './start';

const sc = getScenario('s01-majority', 'adult');
const rules = sc.memberRules!;

function toStrategy(s: GameState, on: Scenario = sc): GameState {
  for (let g = 0; g < 30 && s.phase !== 'strategy' && s.phase !== 'ended'; g++) {
    if (s.phase === 'morning') s = s.currentEventId ? reduce(on, s, { type: 'chooseEvent', index: 0 }) : reduce(on, s, { type: 'brief', billId: s.briefs![0], index: 0 });
    else if (s.phase === 'evening') s = reduce(on, s, { type: 'nextDay' });
    else if (s.phase === 'interlude') s = reduce(on, s, { type: 'chooseTransition', index: 0 });
  }
  return s;
}

/** 보좌진에게 다 물어본 셈 — 위치 찾기와 상관없는 테스트용 */
const knowAll = (s: GameState) => {
  for (const ms of Object.values(s.members ?? {})) ms.seen = { day: s.day, until: 9999 };
  return s;
};

const game = (role: string, seed = 3, reveal = true) => {
  const r = sc.roles!.find((x) => x.id === role)!;
  const s = toStrategy(createGame(sc, r.side, seed, { role }));
  return reveal ? knowAll(s) : s;
};

const nextDay = (s: GameState) => toStrategy(reduce(sc, reduce(sc, s, { type: 'endStrategy' }), { type: 'nextDay' }));

describe('의원 명부 데이터 (S01 심화판)', () => {
  const ms = sc.members!;

  it('24명 — 이름 없이 부르는 말이 서로 겹치지 않고, 권역·일정표가 있다', () => {
    expect(ms.length).toBe(24);
    const labels = ms.map((m) => memberLabel(sc, m));
    expect(new Set(labels).size).toBe(ms.length);
    const regionIds = regions.regions.map((r) => r.id);
    for (const m of ms) {
      expect(regionIds).toContain(m.region);
      expect(sc.clock!.regions!.map((r) => r.id)).toContain(m.region);
      expect(Object.keys(rules.schedules)).toContain(m.schedule);
      expect(m.lines.length).toBeGreaterThanOrEqual(2);
      expect(m.lines.length).toBeLessThanOrEqual(3);
      for (const v of Object.values(m.lean)) expect(Math.abs(v!)).toBeLessThanOrEqual(2);
      expect(rules.promiseKinds.ruling.map((k) => k.want)).toContain(m.wants);
    }
    const lines = ms.flatMap((m) => m.lines);
    expect(new Set(lines).size).toBe(lines.length);
  });

  it('양 진영 대칭 — 여당·야당 의원 수, 처음부터 고민 중인 의원 수가 같다', () => {
    const count = (p: string) => ms.filter((m) => m.party === p).length;
    expect(count('ruling')).toBe(count('opposition'));
    const torn = (party: string, sign: number) => ms.filter((m) => m.party === party && Object.values(m.lean).some((v) => v! * sign >= 2)).length;
    expect(torn('ruling', -1)).toBe(torn('opposition', 1));
  });

  it('약속 종류는 진영마다 같은 수·같은 무게, 원하는 것 셋을 하나씩 맞춘다', () => {
    const weight = (side: Side) =>
      rules.promiseKinds[side].map((k) => [k.want, k.due, k.dueChapters ?? -1, k.keptBy ?? '', k.keepMinutes, k.keepEffects.reduce((n, e) => n + (e.delta ?? 0), 0), k.brokenEffects.reduce((n, e) => n + (e.delta ?? 0), 0)]).sort();
    expect(weight('ruling')).toEqual(weight('opposition'));
    expect(new Set(rules.promiseKinds.ruling.map((k) => k.want))).toEqual(new Set(['region', 'stage', 'leader']));
  });

  it('⚠ 절차 밖 접근은 다른 절차 밖 행동과 같은 강도로 처벌', () => {
    const oop = rules.approaches.filter((a) => a.outOfProcedure);
    expect(oop.length).toBe(1);
    const action = sc.actions.find((a) => a.outOfProcedure)!;
    expect(oop[0].effects).toEqual(action.effects);
  });

  it('일정표의 장소는 모두 아는 곳이고, 시간 블록이 겹치지 않는다', () => {
    const ids = new Set([...sc.clock!.places.map((p) => p.id), 'region', 'transit']);
    for (const variants of Object.values(rules.schedules)) {
      for (const day of variants) {
        for (let i = 0; i < day.length; i++) {
          expect(ids).toContain(day[i].place);
          expect(day[i].from).toBeLessThan(day[i].to);
          if (i) expect(day[i].from).toBeGreaterThanOrEqual(day[i - 1].to);
        }
      }
    }
  });
});

describe('의원 표 → 표결', () => {
  it('야당 의원 찬성은 +1, 여당 의원 반대는 −1, 고민 중·당론은 0', () => {
    const s = game('r_floor');
    const b = sc.bills.find((x) => x.id === 'B1')!;
    for (const m of Object.values(s.members!)) for (const k of Object.keys(m.stance)) m.stance[k] = 'line';
    const base = forecastBill(s, b, 300).vote.yes;
    s.members!.m_o1.stance.B1 = 'yes';
    expect(memberSwing(s, 'B1')).toBe(1);
    expect(forecastBill(s, b, 300).vote.yes).toBe(base + 1);
    s.members!.m_r1.stance.B1 = 'no';
    s.members!.m_r2.stance.B1 = 'undecided';
    expect(memberSwing(s, 'B1')).toBe(0);
    expect(forecastBill(s, b, 300).vote.yes).toBe(base);
  });

  it('처음 입장 — 당과 성향이 크게 어긋나는 의원은 그 분야 법안에서 고민 중', () => {
    const s = createGame(sc, 'ruling', 5, { role: 'r_floor' });
    expect(s.members!.m_r1.stance.B1).toBe('undecided'); // 사법 −2 여당 의원
    expect(s.members!.m_o2.stance.B5).toBe('undecided'); // 경제 +2 야당 의원
    expect(s.members!.m_r6.stance.B1).toBe('line');
  });
});

describe('찾아가기', () => {
  it('어디 있는지는 날·시드로 정해지고, 들여다봐도 판이 바뀌지 않는다', () => {
    const s = game('r_floor');
    const m = memberById(sc, 'm_r5')!;
    const before = s.rngState;
    const a = memberPlace(sc, s, m, 600);
    expect(memberPlace(sc, s, m, 600)).toBe(a);
    expect(s.rngState).toBe(before);
  });

  it('권역 지역 사무실은 멀다 — 이름은 권역까지만', () => {
    const s = game('r_floor');
    expect(travelTime(sc.clock!, 'hall', 'region:honam')).toBe(160);
    expect(travelTime(sc.clock!, 'region:jeju', 'region:honam')).toBe(310);
    expect(placeOf(sc, s, 'region:honam').name).toBe('호남 지역 사무실');
  });

  it('찾아가면 이동+대화 시간을 쓰고, 같은 의원은 하루 한 번', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = game('r_floor', seed);
      const target = sc.members!.find((m) => m.party === 'opposition' && reachMember(sc, s, m).ok && canVisit(sc, s, m.id, 'chat'));
      if (!target) continue;
      const r = reachMember(sc, s, target);
      const t = reduce(sc, s, { type: 'visit', memberId: target.id, approach: 'chat' });
      expect(t.clock!.now).toBe(s.clock!.now + r.travel + rules.approaches.find((a) => a.id === 'chat')!.minutes);
      expect(t.clock!.place).toBe(r.place);
      expect(t.members![target.id].rel.ruling).toBeGreaterThan(s.members![target.id].rel.ruling);
      expect(t.log[t.log.length - 1].at).toBeDefined();
      expect(reduce(sc, t, { type: 'visit', memberId: target.id, approach: 'chat' })).toBe(t);
      return;
    }
    throw new Error('찾아갈 수 있는 의원이 없음');
  });

  it('이동 중인 의원은 만날 수 없다', () => {
    const s = game('r_floor');
    const m = sc.members![0];
    s.clock!.now = 1300; // 저녁 — 대부분 이동 중
    if (memberPlace(sc, s, m, 1300) === 'transit') expect(canVisit(sc, s, m.id, 'chat')).toBe(false);
  });

  it('설득에 성공하면 그 법안 입장이 바뀌고, 이미 원하는 입장이면 다시 묻지 않는다', () => {
    for (let seed = 1; seed < 60; seed++) {
      const s = game('o_floor', seed);
      const bill = 'B1';
      if (!s.bills[bill].known) continue;
      const m = sc.members!.find((x) => x.party === 'ruling' && canVisit(sc, s, x.id, 'persuade', bill));
      if (!m) continue;
      const t = reduce(sc, s, { type: 'visit', memberId: m.id, approach: 'persuade', billId: bill });
      if (t.members![m.id].stance[bill] !== 'no') continue;
      expect(memberSwing(t, bill)).toBeLessThan(memberSwing(s, bill));
      return;
    }
    throw new Error('설득 성공 사례가 없음');
  });
});

describe('약속 장부', () => {
  /** 약속하고 부탁해서 성공한 판을 찾는다 */
  function promised(): GameState {
    for (let seed = 1; seed < 80; seed++) {
      const s = game('r_floor', seed);
      for (const m of sc.members!.filter((x) => x.party !== 'ruling')) {
        const k = promiseKindsOn(sc, s, 'ruling', m).find((x) => x.want === m.wants)!;
        const bill = sc.bills.find((b) => canVisit(sc, s, m.id, 'promise', b.id, k.id));
        if (!bill) continue;
        const t = reduce(sc, s, { type: 'visit', memberId: m.id, approach: 'promise', billId: bill.id, promiseKind: k.id });
        if (openPromises(t, 'ruling').length) return t;
        break;
      }
    }
    throw new Error('약속 성공 사례가 없음');
  }

  it('약속은 장부에 남고, 지키면 값을 치르고 관계가 오른다', () => {
    const s = promised();
    const p = openPromises(s, 'ruling')[0];
    expect(p.dueDay).toBeGreaterThan(s.day);
    s.clock!.now = 600; // 시간 넉넉히
    expect(canKeep(sc, s, p.id)).toBe(true);
    const t = reduce(sc, s, { type: 'keepPromise', promiseId: p.id });
    expect(t.promises!.find((x) => x.id === p.id)!.state).toBe('kept');
    expect(t.members![p.memberId].rel.ruling).toBe(s.members![p.memberId].rel.ruling + 5);
  });

  it('기한을 넘기면 깨진다 — 관계 −25, 표가 돌아서고, 기록이 남는다', () => {
    let s = promised();
    const p = openPromises(s, 'ruling')[0];
    const rel = s.members![p.memberId].rel.ruling;
    for (let d = s.day; d <= p.dueDay && s.phase !== 'ended'; d++) s = nextDay(s);
    const after = s.promises!.find((x) => x.id === p.id)!;
    expect(after.state).toBe('broken');
    expect(s.members![p.memberId].rel.ruling).toBeLessThanOrEqual(rel - 25 + 10);
    expect(s.members![p.memberId].stance[p.billId!]).toBe('no');
    expect(s.flags.brokenPromises_ruling).toBe(1);
    expect(s.log.some((l) => l.text.includes('약속 깨짐'))).toBe(true);
  });
});

describe('시간 모드가 없는 판', () => {
  it('기본 모드에는 의원 명부가 없고 표결은 그대로', () => {
    const std = getScenario('s01-majority');
    const s = createGame(std, 'ruling', 3);
    expect(s.members).toBeUndefined();
    expect(memberSwing(s, 'B1')).toBe(0);
  });
});

describe('약속은 받을 수 있는 사람에게만', () => {
  const memberOf = (party: string, want?: string) => sc.members!.find((m) => m.party === party && (!want || m.wants === want))!;
  it('다른 당 의원에게 우리 당 지도부 선거·당 보직을 약속할 수 없다', () => {
    const s = game('o_hopeful');
    const ids = promiseKindsOn(sc, s, 'opposition', memberOf('ruling', 'leader')).map((k) => k.id);
    expect(ids).not.toContain('o_p_leader');
    expect(ids).not.toContain('o_p_post');
    expect(ids).toContain('o_p_voice');
    const r = game('r_floor');
    const rids = promiseKindsOn(sc, r, 'ruling', memberOf('opposition', 'leader')).map((k) => k.id);
    expect(rids).not.toContain('r_p_leader');
    expect(rids).not.toContain('r_p_stage');
  });
  it('같은 당 의원에게는 지도부 선거 지지를, 무소속에게는 당 밖 약속만', () => {
    const s = game('o_leader');
    expect(promiseKindsOn(sc, s, 'opposition', memberOf('opposition', 'leader')).map((k) => k.id)).toContain('o_p_leader');
    const ind = promiseKindsOn(sc, s, 'opposition', memberOf('independent')).map((k) => k.id);
    expect(ind).not.toContain('o_p_leader');
    expect(ind).not.toContain('o_p_post');
  });
  it('어느 의원이 무엇을 원하든, 양 진영 모두 맞춰 줄 약속이 하나는 있다', () => {
    for (const role of ['r_floor', 'o_floor', 'r_leader', 'o_leader', 'r_president', 'o_hopeful'] as const) {
      const s = game(role);
      for (const m of sc.members!) expect(promiseKindsOn(sc, s, s.playerSide, m).some((k) => k.want === m.wants)).toBe(true);
    }
  });
  it('당직 없는 인물은 당 자리를 약속하지 못하고, 대신 자기 자리의 약속을 건넨다 (짝 역할끼리 같은 무게)', () => {
    const own = (role: string, side: Side) => { const s = game(role); return promiseKindsOn(sc, s, side, memberOf(side, 'leader')).map((k) => k.id); };
    const pres = own('r_president', 'ruling');
    expect(pres).not.toContain('r_p_leader');
    expect(pres).toContain('r_p_partner');
    const hope = own('o_hopeful', 'opposition');
    expect(hope).not.toContain('o_p_leader');
    expect(hope).toContain('o_p_core');
    const stage = (role: string, side: Side) => { const s = game(role); return promiseKindsOn(sc, s, side, memberOf(side, 'stage')).filter((k) => k.want === 'stage').map((k) => k.id); };
    expect(stage('r_president', 'ruling')).toEqual(['r_p_gov']);
    expect(stage('o_hopeful', 'opposition')).toEqual(['o_p_camp']);
    expect(stage('r_floor', 'ruling')).not.toContain('r_p_gov'); // 역할 전용 약속은 그 역할만
    const gated = (side: Side) => rules.promiseKinds[side].filter((k) => k.roles || k.excludeRoles).map((k) => [k.want, k.roles?.length ?? 0, k.excludeRoles?.length ?? 0]).sort();
    expect(gated('ruling')).toEqual(gated('opposition'));
  });
  it('엔진도 막는다 — 다른 당 의원에게 지도부 선거 약속으로는 찾아갈 수 없다', () => {
    const s = game('o_hopeful');
    const m = memberOf('ruling', 'leader');
    for (const b of sc.bills) expect(canVisit(sc, s, m.id, 'promise', b.id, 'o_p_leader')).toBe(false);
  });
});

describe('약속 — 탄핵 시나리오의 바른길당 대표', () => {
  const s4 = getScenario('s04-impeachment');
  it('바른길당 대표에게 「우리 당」은 바른길당 — 새솔당 의원에게는 지도부 선거를 약속할 수 없다', () => {
    const s = createGame(s4, 'opposition', 1, { role: 'a_leader' });
    const ally = s4.members!.find((m) => m.party === 'ally' && m.wants === 'leader')!;
    const opp = s4.members!.find((m) => m.party === 'opposition' && m.wants === 'leader')!;
    expect(promiseKindsOn(s4, s, 'opposition', ally).map((k) => k.id)).toContain('o_p_leader');
    expect(promiseKindsOn(s4, s, 'opposition', opp).map((k) => k.id)).not.toContain('o_p_leader');
  });
});

describe('엇갈린 방문 — 같은 날 양쪽을 다 만난 의원 (S01 심화판)', () => {
  it('심화판에서 켜져 있다', () => {
    expect(rules.contested).toBe(true);
  });

  it('상대 진영이 먼저 다녀간 의원은 설득이 먹혀도 「고민 중」에 그치고, 약속도 장부에 남지 않는다', () => {
    let seen = 0;
    for (let seed = 1; seed < 120 && seen < 3; seed++) {
      const s = game('r_floor', seed);
      for (const m of sc.members!) {
        const ms = s.members![m.id];
        if (!ms.metToday.includes('opposition')) continue;
        const k = promiseKindsOn(sc, s, 'ruling', m).find((x) => x.want === m.wants);
        const bill = sc.bills.find((b) => k && canVisit(sc, s, m.id, 'promise', b.id, k.id));
        if (!bill || !k) continue;
        // 성공할 때까지 같은 판을 다른 rng로 굴려 본다
        for (let r = 0; r < 40; r++) {
          const t = reduce(sc, { ...s, rngState: (s.rngState ?? 0) + r * 7919 }, { type: 'visit', memberId: m.id, approach: 'promise', billId: bill.id, promiseKind: k.id });
          const last = t.log[t.log.length - 1].text;
          if (!last.includes('고민 중')) continue;
          expect(t.members![m.id].stance[bill.id]).toBe('undecided');
          expect(openPromises(t, 'ruling').length).toBe(openPromises(s, 'ruling').length);
          seen++;
          break;
        }
        break;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('먼저 찾아간 쪽은 그대로 넘어온다 — 아무도 안 다녀간 의원은 원하는 입장으로', () => {
    for (let seed = 1; seed < 80; seed++) {
      const s = game('o_floor', seed);
      const bill = sc.bills.find((b) => s.bills[b.id].known);
      if (!bill) continue;
      const m = sc.members!.find((x) => x.party === 'ruling' && !s.members![x.id].metToday.length && canVisit(sc, s, x.id, 'persuade', bill.id));
      if (!m) continue;
      const t = reduce(sc, s, { type: 'visit', memberId: m.id, approach: 'persuade', billId: bill.id });
      const st = t.members![m.id].stance[bill.id];
      if (st === (s.members![m.id].stance[bill.id] ?? 'line')) continue; // 실패
      expect(st).toBe('no');
      return;
    }
    throw new Error('먼저 찾아가 성공한 사례가 없음');
  });

  it('상대 AI는 플레이어가 먼저 다녀간 의원을 피한다', () => {
    const s = game('r_floor');
    for (const m of sc.members!) s.members![m.id].metToday = ['ruling'];
    const before = JSON.stringify(Object.values(s.members!).map((x) => x.stance));
    aiVisits(sc, s, 'opposition', new Rng(1));
    expect(JSON.stringify(Object.values(s.members!).map((x) => x.stance))).toBe(before);
  });
});

describe('장을 넘는 약속', () => {
  const kinds = (side: Side) => rules.promiseKinds[side];

  it('지도부 선거 지지(입지) 약속은 다음 장 끝까지, 지역 약속은 예산안 표결까지 — 양 진영 같다', () => {
    for (const side of ['ruling', 'opposition'] as Side[]) {
      for (const k of kinds(side)) {
        if (k.want === 'leader') expect(k.dueChapters).toBe(1);
        if (k.want === 'region') expect(k.keptBy).toBe('budget');
        if (k.want === 'stage') expect(k.dueChapters ?? k.keptBy).toBeUndefined();
      }
    }
  });

  it('기한 — 1장에서 한 입지 약속은 2장 끝, 지역 약속은 예산안 표결일', () => {
    const s = game('r_floor');
    expect(s.chapter!.index).toBe(0);
    const leader = kinds('ruling').find((k) => k.id === 'r_p_leader')!;
    const region = kinds('ruling').find((k) => k.id === 'r_p_region')!;
    expect(promiseDueDay(sc, s, leader)).toBe(chapterEndDay(sc, 1));
    expect(promiseDueDay(sc, s, region)).toBe(sc.budget!.voteDay);
    expect(dueLabel(sc, leader, chapterEndDay(sc, 1))).toBe(`2장 끝(${chapterEndDay(sc, 1)}일째)까지`);
    // 마지막 장에서는 판 끝까지
    const late = { ...s, chapter: { ...s.chapter!, index: sc.chapters!.length - 1 }, day: sc.days - 1 };
    expect(promiseDueDay(sc, late, leader)).toBe(sc.days);
  });

  it('예산안 표결이 끝났거나 예산 정국이 없으면 지역 약속은 건넬 수 없다', () => {
    const s = game('r_floor');
    s.budget!.result = 'agreed';
    expect(promiseKindsBy(sc, s, 'ruling').some((k) => k.keptBy === 'budget')).toBe(false);
  });

  it('장 결산을 지나도 장부에 남고, 장 사이에 깨지지 않는다', () => {
    const s = game('r_floor');
    const m = sc.members!.find((x) => x.party === 'ruling' && x.wants === 'leader')!;
    s.promises!.push({ id: 'pX', side: 'ruling', memberId: m.id, kind: 'r_p_leader', madeDay: 1, dueDay: chapterEndDay(sc, 1), state: 'open' });
    let t = s;
    for (let g = 0; g < 40 && t.day <= chapterEndDay(sc, 0) && t.phase !== 'ended'; g++) t = nextDay(t);
    expect(t.chapter!.index).toBe(1);
    expect(t.promises!.find((p) => p.id === 'pX')!.state).toBe('open');
    expect(crossesChapter(sc, s, s.promises!.find((p) => p.id === 'pX')!)).toBe(true);
  });

  it('예산안에 그 권역 사업이 들어가 처리되면 저절로 지킨 것, 빠지거나 부결이면 그대로 남아 깨진다', () => {
    const s = game('r_floor');
    const ask = sc.budget!.asks.find((a) => a.owner === 'ruling')!;
    const m = sc.members!.find((x) => x.region === ask.region)!;
    const other = sc.members!.find((x) => !sc.budget!.asks.some((a) => a.owner === 'ruling' && a.region === x.region))!;
    s.day = sc.budget!.voteDay;
    s.promises!.push(
      { id: 'pA', side: 'ruling', memberId: m.id, kind: 'r_p_region', madeDay: 1, dueDay: s.day, state: 'open' },
      { id: 'pB', side: 'ruling', memberId: other.id, kind: 'r_p_region', madeDay: 1, dueDay: s.day, state: 'open' },
    );
    s.budget!.table = [...s.budget!.table.filter((x) => x !== ask.id), ask.id];
    s.budget!.result = 'agreed';
    expect(budgetCovers(sc, s, 'ruling', m.region)).toBe(true);
    const rel = s.members![m.id].rel.ruling;
    budgetPromises(sc, s);
    expect(s.promises!.find((p) => p.id === 'pA')!.state).toBe('kept');
    expect(s.members![m.id].rel.ruling).toBe(Math.min(100, rel + 5));
    expect(s.promises!.find((p) => p.id === 'pB')!.state).toBe('open');
    // 부결이면 지켜지지 않는다
    const f = game('r_floor');
    f.day = sc.budget!.voteDay;
    f.promises!.push({ id: 'pC', side: 'ruling', memberId: m.id, kind: 'r_p_region', madeDay: 1, dueDay: f.day, state: 'open' });
    f.budget!.table = [ask.id];
    f.budget!.result = 'failed';
    budgetPromises(sc, f);
    expect(f.promises!.find((p) => p.id === 'pC')!.state).toBe('open');
  });

  it('예산으로 지킬 수 있는 권역 수가 양 진영 같다 (협력정당 항목은 세지 않음)', () => {
    const regionsOf = (side: Side) => new Set(sc.budget!.asks.filter((a) => a.owner === side).map((a) => a.region)).size;
    expect(regionsOf('ruling')).toBe(regionsOf('opposition'));
  });

  it('쪽지 예산으로 그 권역을 챙겨도 지킨 셈', () => {
    const s = game('o_floor');
    const m = sc.members!.find((x) => !sc.budget!.asks.some((a) => a.owner === 'opposition' && a.region === x.region))!;
    expect(budgetCovers(sc, s, 'opposition', m.region)).toBe(false);
    s.budget!.notes.opposition = [m.region];
    expect(budgetCovers(sc, s, 'opposition', m.region)).toBe(true);
  });
});

describe('의원회관과 보좌진에게 묻기', () => {
  const a = rules.annex!;

  it('24명 모두 방이 있고, 방 번호가 겹치지 않으며, 층은 설정에 있다', () => {
    const rooms = sc.members!.map((m) => m.room!);
    expect(rooms.every(Boolean)).toBe(true);
    expect(new Set(rooms).size).toBe(rooms.length);
    for (const m of sc.members!) expect(a.floors).toContain(roomFloor(m));
    expect(sc.clock!.places.map((p) => p.id)).toContain(a.place);
  });

  it('처음엔 어디 있는지 모른다 — 다른 곳에 있는 의원은 찾아갈 수 없다', () => {
    const s = game('r_floor', 5, false);
    const far = sc.members!.find((m) => memberPlace(sc, s, m, s.clock!.now) !== s.clock!.place)!;
    expect(whereKnown(sc, s, far)).toBe(false);
    expect(canVisit(sc, s, far.id, 'chat')).toBe(false);
    expect(reachMember(sc, s, far).why).toContain('모름');
  });

  it('보좌진에게 물으면 5분이 들고, 그 일정이 끝날 때까지 안다', () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = game('r_floor', seed, false);
      const m = sc.members!.find((x) => !whereKnown(sc, s, x) && memberPlace(sc, s, x, s.clock!.now + a.askMinutes) !== 'transit');
      if (!m || !canAskAide(sc, s, m.id)) continue;
      const t = reduce(sc, s, { type: 'askAide', memberId: m.id });
      expect(t.clock!.now).toBe(s.clock!.now + a.askMinutes);
      expect(t.clock!.place).toBe(s.clock!.place);
      expect(whereKnown(sc, t, m)).toBe(true);
      expect(t.log[t.log.length - 1].text).toContain('보좌진');
      expect(t.log[t.log.length - 1].offRecord).toBe(true);
      // 이미 알면 다시 묻지 않는다
      expect(canAskAide(sc, t, m.id)).toBe(false);
      // 그 일정이 끝나면 다시 모른다
      const later = { ...t, clock: { ...t.clock!, now: t.members![m.id].seen!.until } };
      if (memberPlace(sc, later, m, later.clock.now) !== later.clock.place) expect(whereKnown(sc, later, m)).toBe(false);
      return;
    }
    throw new Error('물어볼 의원이 없음');
  });

  it('의원회관에 가면 불 켜진 방(지금 방에 있는 의원)이 보이고, 그 의원은 바로 찾아갈 수 있다', () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = game('o_floor', seed, false);
      expect(annexFloors(sc, s).every((f) => f.rooms.every((r) => r.lit === undefined || s.clock!.place === a.place))).toBe(true);
      if (!canWalk(sc, s, a.place)) continue;
      const t = reduce(sc, s, { type: 'walk', place: a.place });
      expect(t.clock!.place).toBe(a.place);
      expect(t.clock!.now).toBe(s.clock!.now + walkCost(sc, s, a.place).travel);
      const floors = annexFloors(sc, t);
      expect(floors.map((f) => f.floor)).toEqual(a.floors);
      const lit = floors.flatMap((f) => f.rooms).filter((r) => r.lit);
      if (!lit.length) continue;
      for (const r of lit) expect(whereKnown(sc, t, r.m)).toBe(true);
      expect(reachMember(sc, t, lit[0].m).travel).toBe(0);
      return;
    }
    throw new Error('불 켜진 방이 없음');
  });

  it('묻기·이동은 rng를 쓰지 않는다', () => {
    const s = game('r_floor', 2, false);
    const m = sc.members!.find((x) => canAskAide(sc, s, x.id))!;
    expect(reduce(sc, s, { type: 'askAide', memberId: m.id }).rngState).toBe(s.rngState);
  });

  it('의원회관 장치가 없는 판(탄핵 정국)은 위치를 따지지 않는다', () => {
    const s4 = getScenario('s04-impeachment');
    expect(s4.memberRules?.annex).toBeUndefined();
  });
});

describe('전화 — 이동 없이, 어디 있든', () => {
  const ph = rules.phone!;
  const calls = rules.approaches.filter((a) => a.remote);
  const callChat = calls.find((a) => a.kind === 'chat')!;
  const callAsk = calls.find((a) => a.kind === 'persuade')!;

  /** 전화를 받을 만한 상대 — 관계를 올려 두고, 회의 중이 아닌 의원 */
  function callable(s: GameState, pred: (m: MemberConfigT) => boolean = () => true) {
    const m = sc.members!.find((x) => pred(x) && !ph.busyPlaces.includes(memberPlace(sc, s, x, s.clock!.now)))!;
    s.members![m.id].rel[s.playerSide] = 70;
    return m;
  }

  it('전화는 안부·설득 두 가지뿐 — 약속·⚠ 거래는 얼굴 보고, 찾아가기보다 짧고 약하다', () => {
    expect(calls.map((a) => a.kind).sort()).toEqual(['chat', 'persuade']);
    const chat = rules.approaches.find((a) => a.kind === 'chat' && !a.remote)!;
    const ask = rules.approaches.find((a) => a.kind === 'persuade' && !a.remote)!;
    expect(callChat.minutes).toBeLessThan(chat.minutes);
    expect(callChat.rel!).toBeLessThan(chat.rel!);
    expect(callAsk.base!).toBeCloseTo(ask.base! - 0.15);
  });

  it('어디 있는지 몰라도 걸 수 있고, 이동 없이 제자리에서 분만 쓴다', () => {
    const s = game('r_floor', 4, false);
    const m = callable(s, (x) => !whereKnown(sc, s, x));
    expect(canVisit(sc, s, m.id, 'chat')).toBe(false);
    expect(canVisit(sc, s, m.id, callChat.id)).toBe(true);
    const t = reduce(sc, s, { type: 'visit', memberId: m.id, approach: callChat.id });
    expect(t.clock!.now).toBe(s.clock!.now + callChat.minutes);
    expect(t.clock!.place).toBe(s.clock!.place);
    expect(t.members![m.id].rel.ruling).toBe(70 + callChat.rel!);
    expect(t.members![m.id].metToday).toContain('ruling');
  });

  it('관계가 기준 아래면 보좌진이 메모만 — 관계 조금, 오늘은 다시 못 걸지만 찾아가는 건 된다', () => {
    const s = game('r_floor', 4);
    const m = sc.members!.find((x) => s.members![x.id].rel.ruling < ph.minRel && reachMember(sc, s, x).ok && !ph.busyPlaces.includes(memberPlace(sc, s, x, s.clock!.now)))!;
    const rel = s.members![m.id].rel.ruling;
    expect(phoneAnswer(sc, s, 'ruling', m)).toEqual({ ok: false, why: 'rel' });
    const t = reduce(sc, s, { type: 'visit', memberId: m.id, approach: callChat.id });
    expect(t.members![m.id].rel.ruling).toBe(rel + ph.memoRel);
    expect(t.members![m.id].metToday).not.toContain('ruling');
    expect(t.log[t.log.length - 1].text).toContain('메모');
    expect(canVisit(sc, t, m.id, callChat.id)).toBe(false);
    expect(canVisit(sc, t, m.id, 'chat')).toBe(true);
  });

  it('회의·방송·비공개 회동 중이면 가까운 사이여도 못 받는다', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = game('o_floor', seed);
      for (let at = s.clock!.now; at < 1200; at += 30) {
        const m = sc.members!.find((x) => ph.busyPlaces.includes(memberPlace(sc, s, x, at)));
        if (!m) continue;
        s.clock!.now = at;
        s.members![m.id].rel.opposition = 90;
        expect(phoneAnswer(sc, s, 'opposition', m)).toEqual({ ok: false, why: 'busy' });
        return;
      }
    }
    throw new Error('회의 중인 의원이 없음');
  });

  it('전화 설득도 엇갈린 방문 규칙을 따르고, 찾아가기보다 확률이 낮다', () => {
    const s = game('r_floor', 6);
    const bill = sc.bills.find((b) => s.bills[b.id].known)!;
    const m = callable(s, (x) => x.party === 'opposition' && canAskOn(sc, s, 'ruling', x.id, bill.id));
    const ask = rules.approaches.find((a) => a.id === 'persuade')!;
    expect(visitChance(sc, s, 'ruling', m, callAsk, bill.id)).toBeLessThan(visitChance(sc, s, 'ruling', m, ask, bill.id));
    s.members![m.id].metToday = ['opposition'];
    for (let r = 0; r < 60; r++) {
      const t = reduce(sc, { ...s, rngState: (s.rngState ?? 0) + r * 104729 }, { type: 'visit', memberId: m.id, approach: callAsk.id, billId: bill.id });
      if (t.members![m.id].stance[bill.id] === 'yes') throw new Error('고민 중이어야 함');
      if (t.members![m.id].stance[bill.id] === 'undecided') return;
    }
  });

  it('하루에 걸 수 있는 전화는 정해져 있다 — 다 걸면 전화는 닫히고 찾아가기는 된다', () => {
    const s = game('r_floor', 4);
    expect(ph.perDay).toBeGreaterThan(0);
    expect(callsLeft(sc, s)).toBe(ph.perDay);
    const free = sc.members!.filter((x) => !s.members![x.id].metToday.length);
    const m = free.find((x) => reachMember(sc, s, x).ok)!;
    for (const x of free.filter((x) => x.id !== m.id).slice(0, ph.perDay!)) s.members![x.id].calledToday = ['ruling'];
    expect(callsLeft(sc, s)).toBe(0);
    s.members![m.id].rel.ruling = 90;
    expect(canVisit(sc, s, m.id, callChat.id)).toBe(false);
    expect(canVisit(sc, s, m.id, 'chat')).toBe(true);
    expect(callsLeft(sc, s, 'opposition')).toBe(ph.perDay);
  });

  it('상대 AI는 전화를 쓰지 않는다 (찾아가는 설득만)', () => {
    const s = game('r_floor');
    const before = s.log.length;
    aiVisits(sc, s, 'opposition', new Rng(9));
    expect(s.log.slice(before).every((l) => !l.text.includes('📞'))).toBe(true);
  });
});
