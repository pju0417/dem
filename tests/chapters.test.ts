import { describe, expect, it } from 'vitest';
import { getScenario, scenarioModes, scenarios } from '../src/data/scenarios';
import { apPerDay, createGame, reduce, type GameState, type Scenario, type Side } from '../src/engine';
import { CHAPTER_SLOTS, chapterStart, clearCheckpoints, readSlot, writeChapterStart, type KV } from '../src/store/saves';

const variants = scenarios.flatMap((s) => scenarioModes(s.id).map((m) => getScenario(s.id, m))).filter((s) => s.chapters?.length);
const SIDES: Side[] = ['ruling', 'opposition'];
const PATH_ROOTS = ['self', 'other', 'world', 'bills', 'flags', 'ruling', 'opposition', 'ally'];

describe.each(variants.map((s) => ({ ...s, label: `${s.id}[${s.mode}]` })))('장 구조 $label 데이터', (sc) => {
  const chapters = sc.chapters!;
  it('장의 날 수를 더하면 회기 날 수', () => {
    expect(chapters.reduce((n, c) => n + c.days, 0)).toBe(sc.days);
    expect(chapters.every((c) => c.days >= 1)).toBe(true);
  });
  it('장 id가 겹치지 않고, 양 진영 시작 글이 있다', () => {
    expect(new Set(chapters.map((c) => c.id)).size).toBe(chapters.length);
    for (const c of chapters) for (const side of SIDES) expect(c.intro[side]?.length).toBeGreaterThan(20);
  });
  it('마지막 장만 다음 방향(전환)이 없다 — 양 진영 선택지 수가 같다', () => {
    chapters.forEach((c, i) => {
      if (i === chapters.length - 1) return expect(c.transition).toBeUndefined();
      expect(c.transition).toBeDefined();
      const [r, o] = SIDES.map((side) => c.transition![side].choices);
      expect(r.length).toBeGreaterThanOrEqual(2);
      expect(r.length).toBe(o.length);
      for (const ch of [...r, ...o]) {
        expect(ch.desc.length).toBeGreaterThan(10);
        for (const e of ch.effects) expect(PATH_ROOTS).toContain(e.path.split('.')[0]);
      }
    });
  });
  it('목표는 양 진영이 같은 수, 경로가 올바르다', () => {
    for (const c of chapters) {
      expect(c.goals?.ruling?.length ?? 0).toBe(c.goals?.opposition?.length ?? 0);
      for (const side of SIDES) {
        for (const g of c.goals?.[side] ?? []) {
          expect(g.when.length).toBeGreaterThan(0);
          for (const w of g.when) expect(PATH_ROOTS).toContain(w.path.split('.')[0]);
          for (const w of g.when) if (w.path.startsWith('bills.')) expect(sc.bills.map((b) => b.id)).toContain(w.path.split('.')[1]);
          if (g.reward?.length) expect(g.rewardText).toBeTruthy();
        }
      }
    }
  });
});

/** 저녁이나 막간이 될 때까지 아침·전략을 넘긴다 */
function toEvening(sc: Scenario, s: GameState): GameState {
  for (let guard = 0; guard < 50 && s.phase !== 'evening' && s.phase !== 'ended' && s.phase !== 'interlude'; guard++) {
    if (s.phase === 'morning' && !s.currentEventId && s.briefs?.length) s = reduce(sc, s, { type: 'brief', billId: s.briefs[0], index: 0 });
    else if (s.phase === 'morning') s = reduce(sc, s, { type: 'chooseEvent', index: 0 });
    else if (s.phase === 'strategy') s = reduce(sc, s, { type: 'endStrategy' });
  }
  return s;
}

describe('장 진행 (S01 심화판)', () => {
  const sc = getScenario('s01-majority', 'adult');
  const ch1 = sc.chapters![0];

  const play = (side: Side, seed = 7) => {
    let s = createGame(sc, side, seed);
    expect(s.chapter).toMatchObject({ index: 0, startDay: 1 });
    while (s.day < ch1.days || s.phase !== 'evening') {
      s = toEvening(sc, s);
      if (s.day < ch1.days) s = reduce(sc, s, { type: 'nextDay' });
    }
    return s;
  };

  it('장의 마지막 밤이 지나면 막간 — 목표 판정이 남고, 날은 그대로', () => {
    for (const side of SIDES) {
      const s = reduce(sc, play(side), { type: 'nextDay' });
      expect(s.phase).toBe('interlude');
      expect(s.day).toBe(ch1.days);
      expect(s.chapter!.report!.index).toBe(0);
      expect(s.chapter!.report!.goals[side]).toHaveLength(ch1.goals![side]!.length);
      // 막간에는 다른 명령이 먹지 않는다
      expect(reduce(sc, s, { type: 'nextDay' })).toBe(s);
      expect(reduce(sc, s, { type: 'endStrategy' })).toBe(s);
    }
  });

  it('달성한 목표는 보상을 준다', () => {
    const s = play('opposition');
    const before = s.parties.opposition.gauges.base;
    const after = reduce(sc, s, { type: 'nextDay' });
    const met = after.chapter!.report!.goals.opposition[0].met;
    expect(met).toBe(s.bills.B1.status !== 'passed');
    if (met) expect(after.parties.opposition.gauges.base).toBeGreaterThan(before);
  });

  it('방향을 고르면 다음 장 첫날 아침 — 양 진영 선택이 기록되고, 없는 선택지는 무시', () => {
    const s = reduce(sc, play('ruling'), { type: 'nextDay' });
    expect(reduce(sc, s, { type: 'chooseTransition', index: 99 })).toBe(s);
    const n = reduce(sc, s, { type: 'chooseTransition', index: 1 });
    expect(n.phase === 'morning' || n.phase === 'strategy').toBe(true);
    expect(n.day).toBe(ch1.days + 1);
    expect(n.chapter).toMatchObject({ index: 1, startDay: ch1.days + 1 });
    expect(n.chapter!.picks[0].ruling).toBe(ch1.transition!.ruling.choices[1].id);
    expect(ch1.transition!.opposition.choices.map((c) => c.id)).toContain(n.chapter!.picks[0].opposition);
    // 같은 시드면 같은 결과 (상대 AI의 선택도 시드로)
    expect(reduce(sc, s, { type: 'chooseTransition', index: 1 })).toEqual(n);
  });

  it('하루 행동을 늘리는 방향을 고르면 다음 장 내내 행동력이 는다', () => {
    for (const side of SIDES) {
      const s = reduce(sc, play(side), { type: 'nextDay' });
      const i = ch1.transition![side].choices.findIndex((c) => c.rules?.apPerDay);
      expect(i).toBeGreaterThanOrEqual(0);
      let n = reduce(sc, s, { type: 'chooseTransition', index: i });
      const want = ch1.transition![side].choices[i].rules!.apPerDay;
      expect(apPerDay(sc, n)).toBe(want);
      while (n.phase === 'morning') n = n.currentEventId ? reduce(sc, n, { type: 'chooseEvent', index: 0 }) : reduce(sc, n, { type: 'brief', billId: n.briefs![0], index: 0 });
      expect(n.phase).toBe('strategy');
      expect(n.ap).toBe(want);
      // 다음 날에도
      n = reduce(sc, reduce(sc, toEvening(sc, n), { type: 'nextDay' }), { type: 'nextDay' });
      while (n.phase === 'morning') n = n.currentEventId ? reduce(sc, n, { type: 'chooseEvent', index: 0 }) : reduce(sc, n, { type: 'brief', billId: n.briefs![0], index: 0 });
      if (n.phase === 'strategy') expect(n.ap).toBe(want);
    }
  });

  it('마지막 장이 끝나면 엔딩 — 마지막 장 목표도 판정된다', () => {
    let s = reduce(sc, play('opposition'), { type: 'nextDay' });
    s = reduce(sc, s, { type: 'chooseTransition', index: 0 });
    for (let guard = 0; guard < 20 && s.phase !== 'ended'; guard++) {
      s = toEvening(sc, s);
      if (s.phase === 'evening') s = reduce(sc, s, { type: 'nextDay' });
    }
    expect(s.phase).toBe('ended');
    expect(s.chapter!.report!.index).toBe(sc.chapters!.length - 1);
  });

  it('장 구조가 없는 판은 그대로', () => {
    const std = getScenario('s01-majority');
    const s = createGame(std, 'ruling', 3);
    expect(s.chapter).toBeUndefined();
    expect(apPerDay(std, s)).toBe(std.apPerDay);
  });
});

describe('장 시작 칸', () => {
  const sc = getScenario('s01-majority', 'adult');
  const memory = (): KV => {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
  };
  it('장 번호 칸에 쓰고, 같은 판일 때만 결산 비교에 쓴다', () => {
    const kv = memory();
    const g = createGame(sc, 'ruling', 11);
    writeChapterStart(g, kv);
    expect(readSlot(CHAPTER_SLOTS[0], kv)?.game.day).toBe(1);
    expect(chapterStart(g, 0, kv)?.seed).toBe(11);
    expect(chapterStart(createGame(sc, 'ruling', 12), 0, kv)).toBeUndefined();
    clearCheckpoints(kv);
    expect(readSlot(CHAPTER_SLOTS[0], kv)).toBeUndefined();
  });
  it('장 구조가 없는 판은 장 칸에 쓰지 않는다', () => {
    const kv = memory();
    writeChapterStart(createGame(getScenario('s01-majority'), 'ruling', 1), kv);
    expect(CHAPTER_SLOTS.every((k) => !readSlot(k, kv))).toBe(true);
  });
});
