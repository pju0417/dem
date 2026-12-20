import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import { reduce } from '../src/engine';
import { createGame } from './start';
import { actionChips, advise, CHOICE_KIND, describePath, diffChips, effectChips, metrics, noteChoice, withNote } from '../src/ui/feedback';
import { chapterTransition, sceneById, slotsFor, type Command, type GameState } from '../src/engine';

const sc = getScenario('s01-majority');

describe('선택 결과 표시', () => {
  it('효과 칩의 좋고 나쁨은 플레이어 진영 기준', () => {
    expect(describePath('world.allyRelation', 'ruling', 'ruling')!.sign).toBe(1);
    expect(describePath('world.allyRelation', 'ruling', 'opposition')!.sign).toBe(-1);
    expect(describePath('world.filibusterTokens', 'opposition', 'opposition')!.sign).toBe(1);
    expect(effectChips([{ path: 'other.gauges.centrist', delta: -5 }], 'ruling', 'ruling')[0]).toMatchObject({ label: '상대 중도 신뢰', good: true });
    expect(effectChips([{ path: 'self.gauges.unity', delta: 8 }], 'opposition', 'opposition')[0]).toMatchObject({ label: '당내 결속', good: true });
  });

  it('모든 행동 카드에 최소 한 개의 결과 설명이 붙는다', () => {
    for (const a of sc.actions) expect(actionChips(sc, a, a.side).length, a.id).toBeGreaterThan(0);
  });

  it('상태 전후 차이를 칩으로 만들고, 조언이 비지 않는다', () => {
    for (const side of ['ruling', 'opposition'] as const) {
      const g0 = createGame(sc, side, 7);
      let g1 = reduce(sc, g0, { type: 'chooseEvent', index: 0 });
      while (g1.phase === 'morning' && g1.briefs?.length) g1 = reduce(sc, g1, { type: 'brief', billId: g1.briefs[0], index: 0 });
      expect(g1.phase).toBe('strategy');
      expect(diffChips(metrics(sc, g0), metrics(sc, g1)).length).toBeGreaterThan(0);
      expect(advise(sc, g1).length).toBeGreaterThan(0);
    }
  });
});

describe('나의 선택 기록 (결산·결말의 「내 선택 → 결과」)', () => {
  const play = (side: 'ruling' | 'opposition') => {
    let s: GameState = createGame(sc, side, 5);
    const go = (c: Command) => { const n = reduce(sc, s, c); s = withNote(n, noteChoice(sc, s, n, c)); };
    go({ type: 'chooseEvent', index: 0 });
    while (s.phase === 'morning' && s.briefs?.length) go({ type: 'brief', billId: s.briefs[0], index: 0 });
    return { s: () => s, go };
  };

  it('아침 사건·법안 보고가 그날 기록으로 남고, 법안 보고는 그 법안을 가리킨다', () => {
    for (const side of ['ruling', 'opposition'] as const) {
      const { s } = play(side);
      const j = s().journal!;
      expect(j[0]).toMatchObject({ day: 1, kind: 'event' });
      expect(j[0].about).toBeTruthy();
      const briefs = j.filter((n) => n.kind === 'brief');
      expect(briefs.length, side).toBeGreaterThan(0);
      for (const b of briefs) expect(sc.bills.some((x) => x.id === b.billId)).toBe(true);
    }
  });

  it('행동은 그 결정 직후 바뀐 수치로 남고, 칩은 많아야 넷', () => {
    const { s, go } = play('ruling');
    const a = sc.actions.find((x) => x.side === 'ruling' && x.kind === 'generic' && x.apCost > 0 && !x.outOfProcedure && reduce(sc, s(), { type: 'act', actionId: x.id }) !== s())!;
    go({ type: 'act', actionId: a.id });
    const n = s().journal!.at(-1)!;
    expect(n.kind).toBe('act');
    expect(n.chips.length).toBeLessThanOrEqual(4);
    expect(Math.sign(n.score)).toBe(Math.sign(n.chips.reduce((x, c) => x + (c.good ? 1 : -1) * Math.abs(c.delta) * (/성과|정당성/.test(c.label) ? 2 : 1), 0)));
  });

  it('받아들여지지 않은 명령은 기록하지 않는다', () => {
    const { s } = play('ruling');
    const before = s();
    const n = reduce(sc, before, { type: 'brief', billId: 'NOPE', index: 0 });
    expect(noteChoice(sc, before, n, { type: 'brief', billId: 'NOPE', index: 0 })).toBeUndefined();
  });
});

describe('나의 선택 기록 — S04 탄핵소추 결정', () => {
  const s4 = getScenario('s04-impeachment');
  it('소추 사유 넣기·사실 확인은 「탄핵소추」 기록으로, 사유 이름과 함께 남는다', () => {
    let s: GameState = createGame(s4, 'opposition', 5, { role: 'o_floor' });
    for (let g = 0; g < 10 && s.phase === 'morning'; g++) {
      const c: Command = { type: 'chooseEvent', index: 0 };
      const n = reduce(s4, s, c);
      if (n === s) break;
      s = withNote(n, noteChoice(s4, s, n, c));
    }
    const ground = s4.impeachCase!.grounds[0];
    for (const c of [{ type: 'caseDraft', groundId: ground.id, on: true }, { type: 'caseProbe', groundId: ground.id }] as Command[]) {
      const n = reduce(s4, s, c);
      expect(n).not.toBe(s);
      s = withNote(n, noteChoice(s4, s, n, c));
    }
    const notes = s.journal!.filter((x) => x.kind === 'case');
    expect(notes.map((x) => x.title)).toEqual([`소추 사유에 넣기 — ${ground.label}`, `사실 확인 — ${ground.label}`]);
    // 사유를 넣으면 예상 찬성이 바뀐다 — 소추하는 쪽(야당)에게 늘면 유리
    expect(notes[0].chips.find((c) => c.label === '예상 찬성')).toMatchObject({ good: true });
  });
});

describe('나의 선택 기록 — 심화판 장치', () => {
  const adult = getScenario('s01-majority', 'adult');
  // 한 판을 굴리며 심화판 결정(원 구성·장 전환·청문회·의혹·예산)을 될 때마다 해 본다
  function playAdult(role: string) {
    const r = adult.roles!.find((x) => x.id === role)!;
    let s: GameState = createGame(adult, r.side, 7, { role });
    const go = (c: Command) => { const n = reduce(adult, s, c); if (n === s) return false; s = withNote(n, noteChoice(adult, s, n, c)); return true; };
    for (let g = 0; g < 400 && s.phase !== 'ended'; g++) {
      if (s.phase === 'prologue') {
        const ids = adult.bills.filter((b) => b.weight[s.playerSide] > 0).slice(0, adult.prologue!.priorities.count).map((b) => b.id);
        go({ type: 'prologue', priorities: ids, chair: 0 });
      } else if (s.phase === 'interlude') go({ type: 'chooseTransition', index: 0 });
      else if (s.phase === 'morning') s.currentEventId ? go({ type: 'chooseEvent', index: 0 }) : go({ type: 'brief', billId: s.briefs![0], index: 0 });
      else if (s.phase === 'evening') go({ type: 'nextDay' });
      else if (s.phase === 'strategy') {
        if (s.meeting) { go({ type: 'meeting', index: 0 }); continue; }
        for (const n of adult.hearing?.nominees ?? []) for (const d of n.doubts) go({ type: 'hearingProbe', nomineeId: n.id, doubtId: d.id });
        for (const x of s.scandals ?? []) go({ type: 'scandal', arcId: x.id, option: 'check' });
        for (const a of adult.budget?.asks ?? []) if (a.owner === s.playerSide) go({ type: 'budget', askId: a.id, put: true });
        go({ type: 'endStrategy' });
      } else go({ type: 'endStrategy' });
    }
    return s;
  }

  it('심화판 결정도 기록되고, 모든 기록에 이름과 종류 꼬리표가 있다', () => {
    const kinds = new Set<string>();
    for (const role of ['o_floor', 'r_floor']) {
      const s = playAdult(role);
      for (const n of s.journal ?? []) {
        expect(n.title, `${role} ${n.kind}`).toBeTruthy();
        expect(CHOICE_KIND[n.kind], n.kind).toBeTruthy();
        kinds.add(n.kind);
      }
    }
    for (const k of ['plan', 'hearing']) expect(kinds, k).toContain(k);
    expect(['scandal', 'budget'].some((k) => kinds.has(k)), [...kinds].join(',')).toBe(true);
  });

  it('장 마무리 선택은 장이 바뀌며 생긴 변화가 아니라 고른 것의 효과로 기록된다', () => {
    const s = playAdult('o_floor');
    const notes = (s.journal ?? []).filter((n) => n.kind === 'plan' && n.about?.endsWith('마무리'));
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) {
      const ch = adult.chapters!.find((c) => n.about!.startsWith(c.title.split('·')[0].trim()))!;
      const c = chapterTransition(ch, s.playerSide, s.playerRole)!.choices.find((x) => x.label === n.title)!;
      const want = effectChips(c.effects, s.playerSide, s.playerSide, adult).map((x) => `${x.label}${x.delta}`).sort();
      for (const chip of n.chips) expect(want, n.title).toContain(`${chip.label}${chip.delta}`);
    }
  });

  it('회의 장면에서 고른 것은 말한 사람과 함께 남는다', () => {
    const r = adult.roles!.find((x) => x.id === 'r_leader')!;
    let s: GameState = createGame(adult, r.side, 3, { role: r.id });
    for (let g = 0; g < 20 && s.phase === 'morning'; g++) s = s.currentEventId ? reduce(adult, s, { type: 'chooseEvent', index: 0 }) : reduce(adult, s, { type: 'brief', billId: s.briefs![0], index: 0 });
    const f = slotsFor(adult, s).find((x) => x.at === 540)!;
    s = reduce(adult, s, { type: 'attend', slotId: f.id });
    expect(s.meeting).toBeDefined();
    const x = sceneById(adult, s.meeting!.sceneId)!;
    const n = noteChoice(adult, s, reduce(adult, s, { type: 'meeting', index: 0 }), { type: 'meeting', index: 0 })!;
    expect(n).toMatchObject({ kind: 'meeting', title: x.choices[0].label, about: x.speaker });
  });

  it('S04: 발의는 상대가 결집해도 「대가가 컸던 선택」(score < 0)으로 잡히지 않는다', () => {
    const s4 = getScenario('s04-impeachment');
    let s: GameState = createGame(s4, 'opposition', 5, { role: 'o_floor' });
    const go = (c: Command) => { const n = reduce(s4, s, c); s = withNote(n, noteChoice(s4, s, n, c)); };
    for (let g = 0; g < 40 && !(s.phase === 'strategy' && s.day >= 3); g++) {
      if (s.phase === 'morning' && s.currentEventId) go({ type: 'chooseEvent', index: 0 });
      else if (s.phase === 'strategy') { if (s.day === 2) for (const gr of s4.impeachCase!.grounds.slice(0, 3)) go({ type: 'caseDraft', groundId: gr.id, on: true }); go({ type: 'endStrategy' }); }
      else if (s.phase === 'evening') go({ type: 'nextDay' });
      else if (s.phase === 'interlude') go({ type: 'chooseTransition', index: 0 });
      else break;
    }
    go({ type: 'caseFile' });
    const n = s.journal!.find((x) => x.title === '탄핵소추안 발의');
    expect(n).toBeTruthy();
    expect(n!.score).toBeGreaterThanOrEqual(0);
  });
});
