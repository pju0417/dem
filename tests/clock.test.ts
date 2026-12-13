import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import {
  actionCost, canAttend, canBook, availableTalks, dayEnd, hardEnd, hhmm, playerCanUse, reduce, slotsFor, wouldMiss,
  type GameState, type Scenario,
} from '../src/engine';
import { createGame } from './start';

const sc = getScenario('s01-majority', 'adult');
const c = sc.clock!;

/** 아침 사건·보고를 넘기고 전략 회의로 */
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

describe('시간 모드 데이터 (S01 심화판)', () => {
  it('장소·이동·일정이 서로 맞다', () => {
    const ids = new Set([...c.places.map((p) => p.id), 'office']);
    for (const v of Object.values(c.venuePlace)) expect(ids).toContain(v);
    for (const [a, b, m] of c.travel) {
      expect(ids).toContain(a);
      expect(ids).toContain(b);
      expect(m).toBeGreaterThan(0);
    }
    for (const f of c.fixed) {
      expect(ids).toContain(f.place);
      expect(f.at).toBeGreaterThanOrEqual(c.start);
      expect(f.at + f.minutes).toBeLessThanOrEqual(c.end);
      for (const r of f.roles ?? []) expect(sc.roles!.map((x) => x.id)).toContain(r);
    }
    expect(c.start).toBeLessThan(c.end);
  });

  it('맞서는 역할끼리 고정 일정 수와 불참 부담이 같다', () => {
    const load = (role: string) => {
      const fs = c.fixed.filter((f) => !f.roles || f.roles.includes(role));
      return [fs.length, fs.reduce((n, f) => n + (f.absent ?? []).reduce((m, e) => m + (e.delta ?? 0), 0), 0)];
    };
    for (const [a, b] of [['r_floor', 'o_floor'], ['r_leader', 'o_leader'], ['r_president', 'o_hopeful']]) expect(load(a)).toEqual(load(b));
  });
});

describe('시간 모드 진행', () => {
  it('전략 회의는 07:00 국회에서 시작 — 집무실 무대를 맡은 인물은 집무실에서. AP는 쓰지 않는다', () => {
    const s = game('r_floor');
    expect(s.phase).toBe('strategy');
    expect(s.clock).toMatchObject({ now: c.start, place: 'hall', attended: [], missed: [], late: 0 });
    expect(s.ap).toBe(0);
    expect(game('r_president').clock!.place).toBe('office');
  });

  it('행동은 일하는 시간 + 이동 시간을 쓰고, 그 자리로 옮겨 간다. 기록에 시각이 찍힌다', () => {
    let s = game('r_leader');
    const a = sc.actions.find((x) => x.side === 'ruling' && x.venue === 'media' && x.kind === 'generic' && playerCanUse(sc, s, x.id))!;
    const cost = actionCost(sc, s, a);
    expect(cost.travel).toBeGreaterThan(0);
    const from = s.log.length;
    s = reduce(sc, s, { type: 'act', actionId: a.id });
    expect(s.clock!.now).toBe(c.start + cost.total);
    expect(s.clock!.place).toBe('media');
    expect(s.log.slice(from).every((l) => l.at !== undefined && l.at >= c.start)).toBe(true);
  });

  it('고정 일정: 「가기」면 제시각까지 기다렸다 참석, 보상을 받는다', () => {
    let s = game('r_floor');
    const f = slotsFor(sc, s).find((x) => x.id === 'am_floor')!;
    expect(canAttend(sc, s, f)).toBe(true);
    const unity = s.parties.ruling.gauges.unity;
    s = reduce(sc, s, { type: 'attend', slotId: f.id });
    expect(s.clock!.now).toBe(f.at + f.minutes);
    expect(s.clock!.attended).toContain(f.id);
    expect(s.parties.ruling.gauges.unity).toBe(Math.min(100, unity + 2));
    // 두 번은 못 간다
    expect(reduce(sc, s, { type: 'attend', slotId: f.id })).toBe(s);
  });

  it('일하는 사이 일정 시각이 지나면 불참 — 미리 경고할 수 있다', () => {
    let s = game('o_floor');
    s = { ...s, clock: { ...s.clock!, now: 8 * 60 + 30 } };
    const a = sc.actions.find((x) => x.side === 'opposition' && x.kind === 'generic' && x.apCost === 1 && playerCanUse(sc, s, x.id))!;
    const cost = actionCost(sc, s, a);
    expect(wouldMiss(sc, s, cost).map((f) => f.id)).toContain('am_floor');
    s = reduce(sc, s, { type: 'act', actionId: a.id });
    expect(s.clock!.missed).toContain('am_floor');
    expect(s.log.some((l) => l.text.includes('원내대책회의') && l.tone === 'bad')).toBe(true);
  });

  it('상정은 마감(본회의 시작) 전에 끝나야 한다', () => {
    const s = game('r_floor');
    const sched = sc.actions.find((x) => x.side === 'ruling' && x.kind === 'schedule' && x.apCost === 1)!;
    const bill = sc.bills.find((b) => playerCanUse(sc, s, sched.id, b.id));
    expect(bill).toBeDefined();
    const late = { ...s, clock: { ...s.clock!, now: c.deadlines!.schedule! - 10 } };
    expect(playerCanUse(sc, late, sched.id, bill!.id)).toBe(false);
  });

  it('밤샘 한계를 넘는 일은 못 하고, 밤샘한 만큼 다음 날 늦게 시작한다', () => {
    let s = game('r_leader');
    s = { ...s, clock: { ...s.clock!, now: dayEnd(sc, s) + 60, attended: slotsFor(sc, s).map((f) => f.id) } };
    expect(hardEnd(sc, s) - s.clock!.now).toBeLessThan(c.perAp.action);
    expect(sc.actions.filter((a) => a.side === 'ruling' && a.apCost >= 1 && !a.minutes).some((a) => playerCanUse(sc, s, a.id))).toBe(false);
    s = reduce(sc, s, { type: 'endStrategy' });
    s = toStrategy(reduce(sc, s, { type: 'nextDay' }));
    if (s.phase === 'strategy') {
      expect(s.clock!.late).toBe(60);
      expect(hhmm(s.clock!.now)).toBe('08:00');
    }
  });

  it('하루를 마치면 남은 일정은 갈 수 있으면 참석, 아니면 불참', () => {
    let s = game('r_floor');
    s = reduce(sc, s, { type: 'endStrategy' });
    expect(s.clock!.attended).toEqual(['am_floor', 'plenary', 'caucus']);
    expect(s.clock!.missed).toEqual([]);
  });

  it('시간 모드가 아닌 판은 AP 그대로', () => {
    const std: Scenario = getScenario('s01-majority');
    const s = toStrategy(createGame(std, 'ruling', 3, { role: 'r_floor' }), std);
    expect(s.clock).toBeUndefined();
    expect(s.ap).toBeGreaterThan(0);
    expect(reduce(std, s, { type: 'attend', slotId: 'am_floor' })).toBe(s);
  });
});

describe('약속 시각 면담 (밤 9시 생방송)', () => {
  const anchor = (s: GameState) => availableTalks(sc, s).find((t) => t.at !== undefined)!;

  it('지금은 섭외만 — 결과는 약속 시각에 그 자리에 가야 난다', () => {
    let s = game('r_leader');
    const t = anchor(s);
    expect(t).toBeDefined();
    expect(canBook(sc, s, t)).toBe(true);
    const media0 = s.world.media!.ruling;
    const now0 = s.clock!.now;
    s = reduce(sc, s, { type: 'talk', talkId: t.id, path: [1] });
    expect(s.world.media!.ruling).toBe(media0); // 아직 방송 전
    expect(s.clock!.now).toBe(now0 + t.minutes!); // 섭외 통화 시간만
    const slot = slotsFor(sc, s).find((f) => f.id === `talk:${t.id}`)!;
    expect(slot.at).toBe(t.at);
    expect(hhmm(slot.at)).toBe('21:00');
    s = reduce(sc, s, { type: 'attend', slotId: slot.id });
    expect(s.clock!.now).toBe(t.at! + (t.atMinutes ?? 60));
    expect(s.world.media!.ruling).toBeGreaterThan(media0);
    expect(s.log.some((l) => l.at === t.at && l.text.includes('생방송'))).toBe(true);
  });

  it('약속 시각에 닿을 수 없으면 잡을 수 없고, 잡아 놓고 못 가면 펑크', () => {
    let s = game('r_leader');
    const t = anchor(s);
    const late = structuredClone(s);
    late.clock!.now = t.at! - 10;
    expect(canBook(sc, late, t)).toBe(false);
    s = reduce(sc, s, { type: 'talk', talkId: t.id, path: [1] });
    const media = s.world.media!.ruling;
    s.clock!.now = t.at! + 5; // 다른 일로 시간을 넘김
    s = reduce(sc, s, { type: 'endStrategy' });
    expect(s.log.some((l) => l.text.includes('나타나지 않음'))).toBe(true);
    expect(s.world.media!.ruling).toBeLessThan(media + 1);
  });

  it('여야 생방송 약속은 같은 시각·같은 펑크 값', () => {
    const [r, o] = ['TR_anchor', 'TO_anchor'].map((id) => sc.talks!.find((t) => t.id === id)!);
    expect(r.at).toBe(o.at);
    expect(r.noShow).toEqual(o.noShow);
  });
});
