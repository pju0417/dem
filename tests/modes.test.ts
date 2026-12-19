import { describe, expect, it } from 'vitest';
import { getScenario, overlays, scenarioModes, scenarioOf, scenarios } from '../src/data/scenarios';
import { applyMode, deepMerge } from '../src/data/scenarios/modes';
import { reduce, type ModeOverlay } from '../src/engine';
import { createGame } from './start';

describe('모드 오버레이 장치', () => {
  it('깊은 병합 — 객체 배열은 같은 자리끼리, 문자열 배열은 통째로', () => {
    const base = { a: 1, list: [{ x: 1, y: 2 }, { x: 3, y: 4 }], tags: ['p', 'q'], o: { k: 1, j: 2 } };
    const out = deepMerge(base, { list: [{ x: 9 }], tags: ['z'], o: { j: 5 } });
    expect(out).toEqual({ a: 1, list: [{ x: 9, y: 2 }, { x: 3, y: 4 }], tags: ['z'], o: { k: 1, j: 5 } });
    expect(base.list[0].x).toBe(1); // 원본은 그대로
  });

  it('없는 id를 고르거나 고치면 바로 알려 준다', () => {
    const base = getScenario('s01-majority');
    expect(() => applyMode(base, { mode: 'student', include: { bills: ['NOPE'] } })).toThrow(/NOPE/);
    expect(() => applyMode(base, { mode: 'student', patch: { actions: { nope: { label: 'x' } } } })).toThrow(/nope/);
  });

  it('역할을 비우면 역할 없이(진영 전체 지휘) 진행한다', () => {
    const sc = applyMode(getScenario('s01-majority'), { mode: 'student', include: { roles: [] } } as ModeOverlay);
    expect(sc.roles).toBeUndefined();
    expect(getScenario('s01-majority').roles?.length).toBeGreaterThan(0); // 기본판은 그대로
  });

  it('기본 모드는 원래 데이터 그대로, 없는 모드는 기본으로', () => {
    for (const s of scenarios) {
      expect(getScenario(s.id, 'standard')).toBe(s);
      if (!overlays[s.id]?.adult) expect(getScenario(s.id, 'adult')).toBe(s);
      expect(scenarioModes(s.id)).toContain('standard');
    }
  });

  it('게임 상태에 모드가 저장되고, 이어하기도 같은 모드로', () => {
    const sc = getScenario('s01-majority', 'student');
    const g = createGame(sc, 'ruling', 1);
    expect(g.mode).toBe('student');
    expect(scenarioOf(g).days).toBe(sc.days);
    expect(createGame(getScenario('s01-majority'), 'ruling', 1).mode).toBeUndefined();
  });
});

describe('S01 학생용 (초등 6학년)', () => {
  const sc = getScenario('s01-majority', 'student');
  const base = getScenario('s01-majority');

  it('기본보다 짧고 단순하다 — 날·법안·행동·사건이 적고, 역할·면담 없음', () => {
    expect(sc.days).toBeLessThan(base.days);
    expect(sc.bills.length).toBeLessThan(base.bills.length);
    expect(sc.actions.length).toBeLessThan(base.actions.length);
    expect(sc.events.length).toBeLessThan(base.events.length);
    expect(sc.roles).toBeUndefined();
    expect(sc.talks).toBeUndefined();
  });

  it('비공개 거래·가짜뉴스·스캔들은 빼고, ⚠ 절차 밖 행동은 양쪽 모두 남긴다', () => {
    expect(sc.actions.some((a) => a.covert)).toBe(false);
    expect((sc.issues ?? []).some((i) => i.spawnOnly)).toBe(false);
    expect(sc.endings.some((e) => /SCANDAL/.test(e.id))).toBe(false);
    for (const side of ['ruling', 'opposition'] as const) {
      expect(sc.actions.filter((a) => a.side === side && a.outOfProcedure).length).toBe(1);
    }
  });

  it('남은 사건 조건이 고른 콘텐츠만 가리킨다 (역할 사건 없음)', () => {
    for (const e of sc.events) expect(e.roles, e.id).toBeUndefined();
  });

  it('용어 풀이·생각해 볼 질문·안내·효과 표시', () => {
    expect(sc.glossary!.length).toBeGreaterThanOrEqual(10);
    expect(sc.questions!.length).toBeGreaterThanOrEqual(3);
    expect(sc.tutorial!.length).toBeGreaterThanOrEqual(3);
    expect(sc.forceEffects).toBe(true);
    // 게임 속 핵심 용어는 풀이가 있어야 한다
    const terms = sc.glossary!.map((g) => g.term).join(' ');
    for (const w of ['필리버스터', '정족수', '과반', '180석', '헌법재판소', '수정안', '공청회']) expect(terms).toContain(w);
  });

  it('글은 해요체 — 행동 설명·법안 요약·엔딩', () => {
    const ends = /요[.!?]?["”]?$/;
    for (const a of sc.actions) expect(a.description, a.id).toMatch(ends);
    for (const b of sc.bills) expect(b.summary, b.id).toMatch(ends);
    for (const e of sc.endings) expect(e.body, e.id).toMatch(ends);
  });

  it('학생용 판도 끝까지 진행된다', () => {
    let s = createGame(sc, 'opposition', 7);
    for (let guard = 0; s.phase !== 'ended' && guard < 200; guard++) {
      if (s.phase === 'morning' && !s.currentEventId && s.briefs?.length) s = reduce(sc, s, { type: 'brief', billId: s.briefs[0], index: 0 });
      else if (s.phase === 'morning') s = reduce(sc, s, { type: 'chooseEvent', index: 0 });
      else if (s.phase === 'strategy') s = reduce(sc, s, { type: 'endStrategy' });
      else s = reduce(sc, s, { type: 'nextDay' });
    }
    expect(s.phase).toBe('ended');
    expect(s.day).toBe(sc.days);
  });
});

describe('S01 심화판', () => {
  const sc = getScenario('s01-majority', 'adult');
  const base = getScenario('s01-majority');

  it('기본보다 길고 많다 — 날·법안·사건·이슈, 기본 콘텐츠는 모두 유지', () => {
    expect(sc.days).toBeGreaterThanOrEqual(7);
    expect(sc.bills.length).toBeGreaterThan(base.bills.length);
    expect(sc.events.length).toBeGreaterThan(base.events.length);
    expect(sc.issues!.length).toBeGreaterThan(base.issues!.length);
    for (const b of base.bills) expect(sc.bills.some((x) => x.id === b.id), b.id).toBe(true);
    expect(sc.roles).toEqual(base.roles);
    // 기본 면담은 그대로 (담화·인터뷰 요청은 면담이 아니라 돌발 요청 카드)
    expect(sc.talks).toEqual(base.talks);
  });

  it('담화·기자회견·방송 출연은 카드가 아니라 요청으로 — 장마다 오고, 사양할 수 있다', () => {
    for (const id of ['r_address', 'o_address', 'r_presser', 'o_presser', 'r_tv', 'o_tv']) expect(sc.actions.some((a) => a.id === id), id).toBe(false);
    expect(sc.director?.requests).toBeDefined();
    const req = sc.surprises!.filter((c) => c.request);
    for (const ch of sc.chapters!) expect(req.some((c) => c.chapters?.includes(ch.id)), ch.id).toBe(true);
    for (const c of req) {
      for (const side of ['ruling', 'opposition'] as const) {
        const ch = c.choices[side];
        // 침묵 = 사양, 나머지는 결이 서로 다른 말
        expect(ch[c.silence[side]].label, c.id).toContain('사양');
        const tones = ch.filter((_, i) => i !== c.silence[side]).map((x) => x.tone);
        expect(tones.every(Boolean), c.id).toBe(true);
        expect(new Set(tones).size, c.id).toBe(tones.length);
      }
    }
  });

  it('여론의 결 — 장마다 국민이 듣고 싶은 말이 다르다', () => {
    const pm = sc.publicMood!;
    expect(pm).toBeDefined();
    for (let i = 0; i < sc.chapters!.length; i++) expect(pm.moods.some((m) => m.when?.some((w) => w.path === 'chapter.index' && w.value === i)), `장 ${i}`).toBe(true);
    expect(pm.moods.at(-1)!.when).toBeUndefined();
    // 고를 거리·SNS 글에도 결이 붙는다
    const post = sc.actions.find((a) => a.id === 'r_post')!;
    expect(post.posts?.jabTone).toBe('attack');
    expect(sc.actions.filter((a) => a.options?.some((o) => o.tone)).length).toBeGreaterThan(4);
  });

  it('새 법안은 회기 후반에 들어오고, 기한 안에 도착한다', () => {
    const extra = sc.bills.filter((b) => !base.bills.some((x) => x.id === b.id));
    for (const b of extra) {
      expect(b.arrives!, b.id).toBeGreaterThan(base.days - 1);
      expect(b.arrives!, b.id).toBeLessThanOrEqual(sc.days - 1);
    }
  });

  it('뉴스 이슈가 판 끝까지 날마다 나온다', () => {
    for (let day = 1; day <= sc.days; day++) {
      expect(sc.issues!.some((i) => !i.spawnOnly && (!i.dayRange || (day >= i.dayRange[0] && day <= i.dayRange[1]))), `day ${day}`).toBe(true);
    }
  });

  it('난이도 손잡이 — 효과 숨김·예상 표 흐림·AI 추가 행동·협력정당 냉각', () => {
    expect(sc.difficulty?.lockEffects).toBe(true);
    expect(sc.difficulty?.forecastFog).toBeGreaterThan(0);
    expect(sc.difficulty?.aiExtraMoves).toBeGreaterThan(0);
    expect(sc.difficulty?.allyDecay).toBeGreaterThan(0);
  });

  it('협력정당 관계는 밤마다 식고, 40 아래로는 더 식지 않는다', () => {
    let s = createGame(sc, 'ruling', 5, { role: 'r_floor' });
    const run = () => {
      for (let g = 0; s.phase !== 'evening' && g < 50; g++) {
        if (s.phase === 'morning' && !s.currentEventId && s.briefs?.length) s = reduce(sc, s, { type: 'brief', billId: s.briefs[0], index: 0 });
        else if (s.phase === 'morning') s = reduce(sc, s, { type: 'chooseEvent', index: 1 });
        else s = reduce(sc, s, { type: 'endStrategy' });
      }
    };
    run();
    const before = s.world.allyRelation;
    s = reduce(sc, s, { type: 'nextDay' });
    expect(s.world.allyRelation).toBe(before > 40 ? Math.max(0, before - sc.difficulty!.allyDecay!) : before);
  });

  it('상대 AI는 하루에 일반 행동을 더 쓴다', () => {
    const count = (scn: typeof sc) => [11, 12, 13, 14, 15].reduce((n, seed) => n + countOne(scn, seed), 0);
    const countOne = (scn: typeof sc, seed: number) => {
      let s = createGame(scn, 'opposition', seed, { role: 'o_floor' });
      for (let g = 0; s.phase === 'morning' && g < 10; g++) {
        s = !s.currentEventId && s.briefs?.length ? reduce(scn, s, { type: 'brief', billId: s.briefs[0], index: 0 }) : reduce(scn, s, { type: 'chooseEvent', index: 0 });
      }
      return s.log.filter((l) => l.side === 'ruling' && /^한결당, /.test(l.text) && !/상정/.test(l.text)).length;
    };
    const fewer = applyMode(base, { mode: 'adult', set: { difficulty: { aiExtraMoves: 0 } } });
    const more = applyMode(base, { mode: 'adult', set: { difficulty: { aiExtraMoves: 2 } } });
    expect(count(more)).toBeGreaterThan(count(fewer));
  });
});

describe('S06 계엄의 밤 학생용', () => {
  const base = getScenario('s06-martial-law');
  const sc = getScenario('s06-martial-law', 'student');
  const cfg = sc.night!;

  it('시계 모드도 오버레이로 고르고 고친다 — 없는 id는 바로 알려 준다', () => {
    expect(() => applyMode(base, { mode: 'student', night: { include: { beats: ['nope'] } } } as ModeOverlay)).toThrow(/nope/);
    expect(() => applyMode(base, { mode: 'student', night: { patch: { actions: { nope: { label: 'x' } } } } } as ModeOverlay)).toThrow(/nope/);
    const out = applyMode(base, { mode: 'student', night: { include: { flows: ['f_troops'] } } } as ModeOverlay);
    expect(out.night!.flows.filter((f) => f.id).map((f) => f.id)).toEqual(['f_troops']);
    expect(out.night!.flows.length).toBe(base.night!.flows.filter((f) => !f.id).length + 1); // id 없는 흐름은 그대로
  });

  it('역할은 여·야 의원과 시민 셋, 국무위원·군 지휘관 콘텐츠는 빠진다', () => {
    expect(sc.roles!.map((r) => r.id).sort()).toEqual(['c_citizen', 'o_mp', 'r_mp']);
    expect(cfg.actions.some((a) => /^[mk]_/.test(a.id))).toBe(false);
    expect(cfg.beats.some((b) => /^b_[mk]_/.test(b.id))).toBe(false);
    expect(cfg.places.some((p) => /^[mk]_/.test(p.id))).toBe(false);
    expect(sc.endings.some((e) => /^n_[mk]_/.test(e.id))).toBe(false);
    expect(base.roles!.length).toBeGreaterThan(3); // 기본판은 그대로
  });

  it('⚠ 선 넘는 카드는 학생용에도 남고 같은 강도', () => {
    const lines = cfg.actions.filter((a) => a.outOfProcedure);
    expect(lines.map((a) => a.id).sort()).toEqual(base.night!.actions.filter((a) => a.outOfProcedure).map((a) => a.id).sort());
    for (const a of lines) expect(a.effects.find((e) => e.path === 'night.tracks.conduct')?.delta).toBe(-35);
  });

  it('용어·질문·안내가 있고 효과는 늘 보인다, 군 진입은 조금 느리다', () => {
    expect(sc.glossary!.length).toBeGreaterThanOrEqual(10);
    expect(sc.questions!.length).toBeGreaterThanOrEqual(3);
    expect(sc.tutorial!.length).toBeGreaterThanOrEqual(3);
    expect(sc.forceEffects).toBe(true);
    const rate = (s: typeof sc) => s.night!.flows.find((f) => f.id === 'f_troops')!.perMinute;
    expect(rate(sc)).toBeLessThan(rate(base));
  });

  it('장면 본문·선택지·엔딩은 해요체', () => {
    // 학생용에서 빠진 역할(국무위원·군 지휘관)의 본문 키는 남아 있어도 쓰이지 않는다
    const keys = ['both', 'ruling', 'opposition', ...sc.roles!.map((r) => r.id)];
    const yo = /(요[.!?]?|[.!?]['"”])$/; // 끝이 인물의 말(따옴표)이면 그대로 둔다
    for (const b of cfg.beats) for (const [k, t] of Object.entries(b.body)) if (keys.includes(k)) expect(yo.test(t!.trim()), `${b.id}: ${t}`).toBe(true);
    for (const e of sc.endings) expect(yo.test(e.body.trim()), e.id).toBe(true);
  });

  it('세 역할 모두 끝까지 플레이된다', () => {
    for (const r of sc.roles!) {
      let s = createGame(sc, r.side, 7, { role: r.id });
      expect(s.mode).toBe('student');
      for (let i = 0; i < 400 && !s.night!.result; i++) {
        s = s.night!.pending.length ? reduce(sc, s, { type: 'nightChoose', index: 0 }) : reduce(sc, s, { type: 'nightWait' });
      }
      expect(s.night!.result, r.id).toBeTruthy();
      expect(scenarioOf(s)).toBe(sc);
    }
  });
});
