import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { getScenario, scenarioModes, scenarios } from '../src/data/scenarios';
import type { Effect, NightConfig, Side, TalkChoice } from '../src/engine';

const SIDES: Side[] = ['ruling', 'opposition'];
const QUADS = ['HH', 'HL', 'LH', 'LL'];

/** 모드별 판까지 모두 — 학생용·심화도 같은 규칙을 지켜야 한다 */
const variants = scenarios.flatMap((s) => scenarioModes(s.id).map((m) => getScenario(s.id, m)));

describe.each(variants.filter((s) => !s.night).map((s) => ({ ...s, label: `${s.id}${s.mode ? `[${s.mode}]` : ''}` })))('시나리오 $label 데이터', (sc) => {
  it('의석 합계 = 재적', () => {
    expect(sc.parties.reduce((s, p) => s + p.seats, 0)).toBe(sc.totalSeats);
  });

  it('법안 찬반 논거는 개수와 분량이 대칭', () => {
    for (const b of sc.bills) {
      expect(b.argumentsFor.length, b.id).toBe(b.argumentsAgainst.length);
      const lenFor = b.argumentsFor.join('').length;
      const lenAgainst = b.argumentsAgainst.join('').length;
      expect(Math.abs(lenFor - lenAgainst) / Math.max(lenFor, lenAgainst), `${b.id} 분량 차이`).toBeLessThan(0.35);
    }
  });

  it('양 진영 모두 행동이 있고, 절차 밖 행동은 진영당 1개·같은 강도', () => {
    const oop = sc.actions.filter((a) => a.outOfProcedure);
    for (const side of SIDES) {
      expect(sc.actions.filter((a) => a.side === side).length).toBeGreaterThan(3);
      expect(oop.filter((a) => a.side === side).length).toBe(1);
    }
    const penalty = (side: Side) => JSON.stringify(oop.find((a) => a.side === side)!.effects);
    expect(penalty('ruling')).toBe(penalty('opposition'));
  });

  it('이벤트는 양 진영 시점·선택지를 모두 가짐 (역할 전용 사건은 그 진영만)', () => {
    for (const e of sc.events) {
      const sides = e.roles ? [...new Set(e.roles.map((id) => sc.roles!.find((r) => r.id === id)!.side))] : SIDES;
      for (const side of sides) {
        expect(e.body[side], `${e.id} body ${side}`).toBeTruthy();
        expect(e.choices[side]?.length, `${e.id} choices ${side}`).toBeGreaterThanOrEqual(2);
      }
      // 공통 사건은 양 진영 선택지 수가 같다
      if (!e.roles) expect(e.choices.ruling!.length, `${e.id} 선택지 수 대칭`).toBe(e.choices.opposition!.length);
    }
  });

  it('무대별 일반 행동 수가 양 진영 같다 (역할 전용 제외)', () => {
    const count = (side: Side) => {
      const m: Record<string, number> = {};
      for (const a of sc.actions) if (a.side === side && !a.roles && !a.outOfProcedure) m[a.venue ?? 'assembly'] = (m[a.venue ?? 'assembly'] ?? 0) + 1;
      return m;
    };
    expect(count('opposition')).toEqual(count('ruling'));
  });

  it('역할은 진영마다 짝이 맞고, 역할 전용 행동·사건도 대칭', () => {
    if (!sc.roles) return;
    const rolesOf = (side: Side) => sc.roles!.filter((r) => r.side === side);
    expect(rolesOf('ruling').length).toBe(rolesOf('opposition').length);
    rolesOf('ruling').forEach((r, i) => {
      const o = rolesOf('opposition')[i];
      expect([...o.controls].sort(), `${r.id}↔${o.id} 무대`).toEqual([...r.controls].sort());
      const only = (id: string) => sc.actions.filter((a) => a.roles?.includes(id));
      const shape = (id: string) => only(id).map((a) => `${a.venue}:${a.apCost}:${a.effects.length}`).sort();
      expect(shape(o.id), `${r.id}↔${o.id} 전용 행동`).toEqual(shape(r.id));
      expect(sc.events.filter((e) => e.roles?.includes(o.id)).length, `${r.id}↔${o.id} 전용 사건`).toBe(sc.events.filter((e) => e.roles?.includes(r.id)).length);
    });
    for (const a of sc.actions) for (const id of a.roles ?? []) expect(sc.roles.find((r) => r.id === id)?.side, a.id).toBe(a.side);
    // 사건 제외도 짝 단위로 (한쪽 인물만 빼면 비대칭)
    const pairOf = (id: string) => {
      const r = sc.roles!.find((x) => x.id === id)!;
      const i = rolesOf(r.side).indexOf(r);
      return rolesOf(r.side === 'ruling' ? 'opposition' : 'ruling')[i].id;
    };
    for (const e of sc.events) for (const id of e.excludeRoles ?? []) expect(e.excludeRoles, `${e.id} ${id}`).toContain(pairOf(id));
  });

  it('역할별 글(roleText)은 있는 역할에, 선택지 수만큼, 같은 말투로', () => {
    if (!sc.roles?.length) return; // 역할이 없는 판(학생용)에서는 쓰이지 않는다
    const polite = sc.mode === 'student' ? /요[.!?]?["”]?$/ : /(니다|세요|까요)\.?["”]?$/;
    const roleOf = (id: string) => sc.roles?.find((r) => r.id === id);
    for (const e of sc.events) {
      for (const [id, rt] of Object.entries(e.roleText ?? {})) {
        const r = roleOf(id);
        expect(r, `${e.id} ${id}`).toBeDefined();
        expect(e.excludeRoles ?? [], `${e.id} ${id} 빠진 역할에 글`).not.toContain(id);
        if (rt.body) expect(rt.body, `${e.id} ${id}`).toMatch(polite);
        if (rt.labels) expect(rt.labels.length, `${e.id} ${id}`).toBe(e.choices[r!.side]?.length);
      }
    }
    for (const c of sc.surprises ?? []) {
      for (const [id, rt] of Object.entries(c.roleText ?? {})) {
        const r = roleOf(id);
        expect(r, `${c.id} ${id}`).toBeDefined();
        if (rt.labels) expect(rt.labels.length, `${c.id} ${id}`).toBe(c.choices[r!.side].length);
      }
    }
    for (const o of [...(sc.scandalRules?.defend ?? []), ...(sc.scandalRules?.attack ?? [])]) for (const id of Object.keys(o.roleText ?? {})) expect(roleOf(id), `${o.id} ${id}`).toBeDefined();
    for (const ch of sc.chapters ?? []) {
      for (const [id, rt] of Object.entries(ch.roleText ?? {})) {
        const r = roleOf(id);
        expect(r, `${ch.id} ${id}`).toBeDefined();
        if (rt.choices) expect(rt.choices.length, `${ch.id} ${id}`).toBe(ch.transition?.[r!.side].choices.length);
      }
    }
  });

  it('배경음악 슬롯(bgm)을 쓰면 파일이 있다', () => {
    if (!sc.bgm) return;
    expect(['mp3', 'm4a', 'ogg'].some((ext) => existsSync(`src/assets/audio/${sc.bgm}.${ext}`)), sc.bgm).toBe(true);
  });

  it('보좌관 브리핑(사건 본문)은 존댓말 — 학생용은 해요체', () => {
    const polite = sc.mode === 'student' ? /요[.!?]?["”]?$/ : /(니다|세요|까요)\.?["”]?$/;
    for (const e of sc.events) for (const t of Object.values(e.body)) expect(t, e.id).toMatch(polite);
  });

  it('진영마다 4분면 엔딩 + 특수 엔딩', () => {
    for (const side of SIDES) {
      const mine = sc.endings.filter((e) => e.side === side);
      for (const q of QUADS) expect(mine.some((e) => e.quadrant === q), `${side} ${q}`).toBe(true);
      expect(mine.some((e) => e.when)).toBe(true);
    }
  });

  it('무대(국회·언론·광장·밀실)마다 양 진영 모두 행동이 있음', () => {
    if (!sc.media) return;
    for (const venue of ['assembly', 'media', 'street', 'backroom', ...(sc.roles ? ['office'] : [])]) {
      for (const side of SIDES) {
        expect(sc.actions.some((a) => a.side === side && (a.venue ?? 'assembly') === venue), `${side} ${venue}`).toBe(true);
      }
    }
  });

  it('비공개 행동은 양 진영이 짝을 이루고 발각 위험·처벌이 같음', () => {
    const covert = (side: Side) => sc.actions.filter((a) => a.side === side && a.covert).map((a) => ({ key: a.id.slice(2), apCost: a.apCost, covert: { ...a.covert!, scandal: undefined } }));
    const sort = (x: ReturnType<typeof covert>) => JSON.stringify(x.sort((a, b) => a.key.localeCompare(b.key)));
    expect(sort(covert('ruling'))).toBe(sort(covert('opposition')));
    for (const a of sc.actions.filter((x) => x.covert)) {
      const scandal = sc.issues?.find((i) => i.id === a.covert!.scandal);
      expect(scandal, `${a.id} 스캔들 이슈`).toBeDefined();
      expect(scandal!.against, `${a.id} 스캔들은 행동한 진영을 겨냥`).toBe(a.side);
    }
    for (const a of sc.actions.filter((x) => x.spawnIssue)) {
      expect(sc.issues?.find((i) => i.id === a.spawnIssue)?.against, a.id).toBe(a.side === 'ruling' ? 'opposition' : 'ruling');
    }
  });

  it('뉴스 이슈는 양 진영 대응을 모두 갖고, 진영별로 같은 수·같은 열기', () => {
    if (!sc.issues) return;
    for (const i of sc.issues) {
      for (const side of SIDES) expect(i.responses[side]?.length, `${i.id} ${side}`).toBeGreaterThan(0);
    }
    const profile = (side: Side, spawnOnly: boolean) =>
      sc.issues!.filter((i) => i.against === side && !!i.spawnOnly === spawnOnly).map((i) => i.heat).sort().join(',');
    for (const so of [false, true]) expect(profile('ruling', so), `spawnOnly=${so}`).toBe(profile('opposition', so));
  });

  it('모든 법안에 정책 설명(지금·바뀌면·영향·쟁점)이 있음', () => {
    for (const b of sc.bills) {
      for (const k of ['now', 'change', 'affected', 'why'] as const) expect(b.explainer?.[k], `${b.id} ${k}`).toBeTruthy();
    }
  });

  it('면담: 참조가 올바르고, 선택지는 2개 이상, 확률은 마지막 대답에만', () => {
    const ids = new Set<string>();
    const walk = (id: string, cs: TalkChoice[]) => {
      expect(cs.length, id).toBeGreaterThanOrEqual(2);
      for (const c of cs) {
        expect(c.reply, `${id} ${c.label}`).toBeTruthy();
        if (c.next) {
          expect(c.odds, `${id} ${c.label}: 이어지는 대답엔 확률 없음`).toBeUndefined();
          walk(id, c.next.choices);
        }
        if (c.odds !== undefined) expect(c.failReply, `${id} 실패 대답`).toBeTruthy();
      }
    };
    for (const t of sc.talks ?? []) {
      expect(ids.has(t.id), t.id).toBe(false);
      ids.add(t.id);
      expect(t.who.party || t.who.org, `${t.id} 소속`).toBeTruthy();
      if (t.bill) expect(sc.bills.some((b) => b.id === t.bill), t.id).toBe(true);
      for (const r of t.roles ?? []) expect(sc.roles?.find((x) => x.id === r)?.side, `${t.id} ${r}`).toBe(t.side);
      walk(t.id, t.choices);
    }
  });

  it('면담은 양 진영 대칭 — 무대별 개수, 역할 짝별 개수', () => {
    const talks = sc.talks ?? [];
    const venues = [...new Set(talks.map((t) => t.venue))];
    for (const v of venues) {
      const n = (side: Side) => talks.filter((t) => t.side === side && t.venue === v && !t.roles).length;
      expect(n('opposition'), `무대 ${v}`).toBe(n('ruling'));
    }
    if (!sc.roles) return;
    const rolesOf = (side: Side) => sc.roles!.filter((r) => r.side === side);
    const count = (id: string) => {
      const r = sc.roles!.find((x) => x.id === id)!;
      return talks.filter((t) => t.side === r.side && (t.roles ? t.roles.includes(id) : r.controls.includes(t.venue))).length;
    };
    rolesOf('ruling').forEach((r, i) => {
      const o = rolesOf('opposition')[i];
      expect(count(o.id), `${r.id}↔${o.id}`).toBe(count(r.id));
      expect(count(r.id), `${r.id}는 면담이 있어야 함`).toBeGreaterThan(0);
    });
  });

  it('실제 기록 카드에는 출처와 날짜', () => {
    for (const r of sc.realityCards) {
      expect(r.source).toBeTruthy();
      expect(r.date).toBeTruthy();
    }
  });

  it('게임 콘텐츠에 실제 정당명이 없음 (실제 기록 카드 제외)', () => {
    const banned = ['더불어민주당', '민주당', '국민의힘', '조국혁신당', '진보당', '개혁신당', '한나라당', '열린우리당', '새천년민주당', '자민련', '자유민주연합', '민주노동당', '노무현', '최병렬', '정동영'];
    const text = JSON.stringify([sc.parties, sc.bills, sc.actions, sc.events, sc.endings, sc.sideIntro, sc.summary, sc.issues ?? [], sc.talks ?? [], sc.epilogue ?? [], sc.briefing ?? {}, sc.aides ?? {}, sc.roles ?? [], sc.impeachCase ?? {}, sc.chapters ?? []]);
    for (const w of banned) expect(text.includes(w), w).toBe(false);
  });

  it('법안 보고·측근은 양 진영 모두, 역할이 맡은 무대마다 측근이 있다', () => {
    if (!sc.briefing && !sc.aides) return;
    for (const side of SIDES) {
      expect(sc.briefing?.[side]?.choices.length, side).toBeGreaterThan(0);
      for (const r of (sc.roles ?? []).filter((x) => x.side === side))
        for (const v of r.controls) expect(sc.aides?.[side]?.[v], `${r.id} ${v}`).toBeDefined();
    }
    for (const b of sc.bills) expect(b.arrives ?? 1).toBeLessThanOrEqual(sc.days);
  });
});

describe.each(variants.filter((s) => s.night).map((s) => ({ ...s, label: `${s.id}${s.mode ? `[${s.mode}]` : ''}` })))('시계 모드 시나리오 $label 데이터', (sc) => {
  const cfg = sc.night as NightConfig;
  const placeIds = cfg.places.map((p) => p.id);
  const trackIds = cfg.tracks.map((t) => t.id);
  const allEffects: Effect[] = [
    ...cfg.actions.flatMap((a) => [...a.effects, ...(a.failEffects ?? [])]),
    ...cfg.beats.flatMap((b) => [...(b.effects ?? []), ...Object.values(b.choices ?? {}).flat().flatMap((c) => c!.effects)]),
  ];

  it('의석 합계 = 재적, 역할마다 시작 장소가 있음', () => {
    expect(sc.parties.reduce((s, p) => s + p.seats, 0)).toBe(sc.totalSeats);
    for (const r of sc.roles ?? []) expect(placeIds, r.id).toContain(cfg.startPlace[r.id] ?? cfg.startPlace[r.side]);
  });

  it('행동·장면·흐름이 가리키는 장소·트랙이 모두 있음', () => {
    for (const a of cfg.actions) for (const p of a.places) expect(placeIds, a.id).toContain(p);
    for (const f of cfg.flows) {
      expect(trackIds).toContain(f.track);
      for (const m of f.mods ?? []) expect(trackIds).toContain(m.track);
    }
    for (const e of allEffects) {
      if (e.path === 'night.place') expect(placeIds, String(e.set)).toContain(e.set);
      if (e.path.startsWith('night.tracks.')) expect(trackIds, e.path).toContain(e.path.slice('night.tracks.'.length));
    }
    for (const id of cfg.vote.present) expect(trackIds).toContain(id);
    expect(trackIds).toContain(cfg.fail.track);
  });

  // 당적 있는 역할은 여·야 짝으로, 당적 없는 역할(시민 등)은 그 역할만의 밤
  const partisan = (sc.roles ?? []).filter((r) => !r.nonpartisan);
  const pair = (side: Side) => partisan.find((r) => r.side === side)!.id;
  const roleOnly = (id: string) => cfg.actions.filter((a) => a.roles?.length === 1 && a.roles[0] === id).length;
  const asks = (id: string) => cfg.beats.filter((b) => b.choices?.[id]?.length).map((b) => b.choices![id]!.length);

  it('여·야 의원 대칭 — 역할 전용 행동 수, 묻는 장면 수와 선택지 수가 같다', () => {
    expect(roleOnly(pair('ruling'))).toBe(roleOnly(pair('opposition')));
    expect(asks(pair('ruling'))).toEqual(asks(pair('opposition')));
  });

  it('모든 역할 — 할 일과 묻는 장면이 있고, 장면마다 선택지가 2개 이상', () => {
    for (const r of sc.roles ?? []) {
      expect(cfg.actions.filter((a) => !a.roles || a.roles.includes(r.id)).length, r.id).toBeGreaterThanOrEqual(6);
      expect(asks(r.id).length, r.id).toBeGreaterThanOrEqual(2);
    }
    for (const b of cfg.beats) {
      if (!b.choices) continue;
      for (const [who, cs] of Object.entries(b.choices)) expect(cs!.length, `${b.id} ${who}`).toBeGreaterThanOrEqual(2);
      // 이 장면이 터지는 역할은 모두 자기 선택지가 있어야 한다 (진영 키로 새어 들어가지 않게)
      for (const r of sc.roles ?? []) if (!b.roles || b.roles.includes(r.id)) expect(b.choices[r.id]?.length, `${b.id} → ${r.id}`).toBeGreaterThanOrEqual(2);
    }
  });

  it('선 넘는 카드는 양 진영 공용이고 같은 강도', () => {
    const lines = cfg.actions.filter((a) => a.outOfProcedure);
    expect(lines.length).toBeGreaterThan(0);
    for (const a of lines) {
      expect(a.sides, a.id).toBeUndefined();
      expect(a.roles, a.id).toBeUndefined();
      expect(a.label.startsWith('⚠'), a.id).toBe(true);
      expect(a.effects.find((e) => e.path === 'night.tracks.conduct')?.delta, a.id).toBe(-35);
    }
    // 장면 선택지의 ⚠도 같은 강도
    for (const b of cfg.beats) for (const c of Object.values(b.choices ?? {}).flat()) {
      if (!c!.outOfProcedure) continue;
      expect(c!.label.startsWith('⚠'), `${b.id} ${c!.label}`).toBe(true);
      expect(c!.effects.find((e) => e.path === 'night.tracks.conduct')?.delta, b.id).toBe(-35);
    }
  });

  it('엔딩 — 4분면 + 진영별 특수 엔딩 수가 같다, 당적 없는 역할은 자기 엔딩이 있다', () => {
    for (const q of QUADS) expect(sc.endings.some((e) => e.quadrant === q && !e.when), q).toBe(true);
    const special = (side: Side) => sc.endings.filter((e) => e.when && e.side === side).length;
    expect(special('ruling')).toBe(special('opposition'));
    for (const r of (sc.roles ?? []).filter((x) => x.nonpartisan)) {
      expect(sc.endings.filter((e) => e.when?.some((c) => c.path === 'playerRole' && c.value === r.id)).length, r.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('실제 기록 카드에는 출처와 날짜, 진행 중인 재판은 기준 시점', () => {
    for (const r of sc.realityCards) {
      expect(r.source).toBeTruthy();
      expect(r.date).toBeTruthy();
      if (/진행 중|항소심|상고심/.test(r.title + r.body)) expect(r.asOf, r.title).toBeTruthy();
    }
  });

  it('게임 콘텐츠에 실명·실제 정당명이 없음 (실제 기록 카드 제외)', () => {
    const banned = ['더불어민주당', '민주당', '국민의힘', '조국혁신당', '진보당', '개혁신당', '윤석열', '한동훈', '이재명', '우원식', '추경호', '김용현'];
    const text = JSON.stringify([sc.parties, sc.endings, sc.sideIntro, sc.summary, sc.roles, cfg]);
    for (const w of banned) expect(text.includes(w), w).toBe(false);
  });
});
