import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import { delegateCount, delegationOf, reduce, sceneById, slotsFor, type GameState, type Scenario } from '../src/engine';
import { createGame } from './start';

const sc = getScenario('s01-majority', 'adult');
const scenes = sc.clock!.scenes!;

function toStrategy(s: GameState, on: Scenario = sc): GameState {
  for (let g = 0; g < 20 && s.phase === 'morning'; g++) {
    s = s.currentEventId ? reduce(on, s, { type: 'chooseEvent', index: 0 }) : reduce(on, s, { type: 'brief', billId: s.briefs![0], index: 0 });
  }
  return s;
}
const game = (role: string, seed = 3) => {
  const r = sc.roles!.find((x) => x.id === role)!;
  return toStrategy(createGame(sc, r.side, seed, { role }));
};
/** 아침 회의에 참석해 장면을 연다 — 원하는 장면으로 바꿔 끼울 수 있다 */
const meet = (role: string, sceneId?: string) => {
  let s = game(role);
  const f = slotsFor(sc, s).find((x) => x.at === 540)!;
  s = reduce(sc, s, { type: 'attend', slotId: f.id });
  if (sceneId) s.meeting = { ...s.meeting!, sceneId };
  return s;
};

describe('회의 장면 데이터', () => {
  it('장면마다 일정 id가 맞고, 선택지 2~3개, 자동 선택은 맡기지 않는 무난한 쪽', () => {
    const ids = new Set(sc.clock!.fixed.map((f) => f.id));
    for (const x of scenes) {
      for (const id of x.slots) expect(ids).toContain(id);
      expect(x.choices.length).toBeGreaterThanOrEqual(2);
      expect(x.choices.length).toBeLessThanOrEqual(3);
      const auto = x.choices[x.autoChoice ?? 0];
      expect(auto.delegate).toBeUndefined();
      expect(x.choices.some((c) => !c.delegate)).toBe(true);
    }
  });

  it('맞서는 역할끼리 회의 장면 수가 같다', () => {
    const count = (role: string) =>
      sc.clock!.fixed.filter((f) => f.roles?.includes(role)).reduce((n, f) => n + scenes.filter((x) => x.slots.includes(f.id)).length, 0);
    expect(count('r_floor')).toBe(count('o_floor'));
    expect(count('r_leader')).toBe(count('o_leader'));
    expect(count('r_president')).toBe(count('o_hopeful'));
  });

  it('장마다 그 장에만 나오는 장면이 일정마다 2개씩 — 같은 장면이 판 내내 되풀이되지 않게', () => {
    let from = 1;
    for (const ch of sc.chapters!) {
      const to = from + ch.days - 1;
      for (const f of sc.clock!.fixed) {
        const only = scenes.filter((x) => x.slots.includes(f.id) && x.dayRange && x.dayRange[0] === from && x.dayRange[1] === to);
        expect(only.length, `${ch.id} ${f.id}`).toBeGreaterThanOrEqual(2);
        expect(only.every((x) => !x.side)).toBe(true);
      }
      from = to + 1;
    }
  });
});

describe('회의 장면 진행', () => {
  it('직접 참석하면 장면이 열리고, 고를 때까지 다른 일은 못 한다', () => {
    const s = meet('r_leader');
    expect(s.meeting).toBeDefined();
    expect(reduce(sc, s, { type: 'act', actionId: sc.actions.find((a) => a.side === 'ruling')!.id })).toBe(s);
    const x = sceneById(sc, s.meeting!.sceneId)!;
    const i = x.choices.findIndex((c) => !c.delegate);
    const t = reduce(sc, s, { type: 'meeting', index: i });
    expect(t.meeting).toBeUndefined();
    expect(t.log[t.log.length - 1].at).toBe(540);
    expect(t.clock!.now).toBe(s.clock!.now); // 고르는 데 시간이 들지 않는다
  });

  it('뉴스 대응을 맡기면 우리를 겨냥한 이슈가 시간 없이 처리된다', () => {
    let s = meet('r_leader', 'M_message');
    const issue = sc.issues!.find((i) => i.against === 'ruling' && i.responses.ruling.some((r) => r.resolve && !r.inPerson))!;
    s.issues = [{ id: issue.id, heat: 1, age: 0 }];
    expect(delegateCount(sc, s, 'issues')).toBe(1);
    const now = s.clock!.now;
    s = reduce(sc, s, { type: 'meeting', index: 0 });
    expect(s.issues.some((i) => i.id === issue.id)).toBe(false);
    expect(s.clock!.now).toBe(now);
  });

  it('대변인실이 정리할 이슈가 없으면 맡기는 선택지는 닫힌다 — 사과는 본인이 해야 한다', () => {
    const s = meet('r_leader', 'M_message');
    s.issues = [];
    expect(reduce(sc, s, { type: 'meeting', index: 0 })).toBe(s);
    const scandal = sc.issues!.find((i) => i.against === 'ruling' && i.responses.ruling.some((r) => r.resolve && r.inPerson))!;
    expect(scandal.responses.ruling.some((r) => r.resolve && !r.inPerson)).toBe(false);
    s.issues = [{ id: scandal.id, heat: 3, age: 0 }];
    expect(delegateCount(sc, s, 'issues')).toBe(0);
    expect(reduce(sc, s, { type: 'meeting', index: 0 })).toBe(s);
  });

  it('참모진은 언론 대응만 — 의원 약속·상임위는 맡길 수 없다', () => {
    for (const x of scenes) for (const c of x.choices) for (const k of c.delegate ?? []) expect(k).toBe('issues');
    // 약속 알림 장면은 기한 약속이 있을 때만 뜨고, 골라도 약속은 열린 채로 남는다
    let s = meet('r_floor', 'M_promises');
    const m = sc.members![0];
    const kind = sc.memberRules!.promiseKinds.ruling[0];
    s.promises = [{ id: 'p1', side: 'ruling', memberId: m.id, kind: kind.id, madeDay: s.day, dueDay: s.day, state: 'open' }];
    s = reduce(sc, s, { type: 'meeting', index: 0 });
    expect(s.meeting).toBeUndefined();
    expect(s.promises![0].state).toBe('open');
  });

  it('하루를 닫으면 열린 장면·남은 회의는 무난한 쪽으로 자동 정리된다', () => {
    let s = meet('r_floor');
    s = reduce(sc, s, { type: 'endStrategy' });
    expect(s.meeting).toBeUndefined();
    expect(s.phase).toBe('evening');
    const auto = s.log.filter((l) => l.day === s.day && /^\d\d:\d\d \[/.test(l.text));
    expect(auto.length).toBeGreaterThanOrEqual(2); // 아침 회의 + 본회의 개의·의원총회
    expect(auto.every((l) => !l.text.includes('참모진이 처리'))).toBe(true);
  });

  it('맡긴 일은 직접보다 약하고 양에 한계가 있다 — 뉴스는 열기 높은 2건만, 효과 절반', () => {
    const rules = delegationOf(sc);
    expect(rules.scale).toBeLessThan(1);
    let s = meet('r_leader', 'M_message');
    const mine = sc.issues!.filter((i) => i.against === 'ruling' && i.responses.ruling.some((r) => r.resolve && !r.inPerson)).slice(0, 3);
    expect(mine.length).toBe(3);
    s.issues = mine.map((i, k) => ({ id: i.id, heat: k + 1, age: 0 }));
    expect(delegateCount(sc, s, 'issues')).toBe(rules.issues);
    s = reduce(sc, s, { type: 'meeting', index: 0 });
    expect(s.issues.map((i) => i.id)).toEqual([mine[0].id]); // 열기 가장 낮은 것만 남는다
  });
});
