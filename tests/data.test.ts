import { describe, expect, it } from 'vitest';
import { scenarios } from '../src/data/scenarios';
import type { Side, TalkChoice } from '../src/engine';

const SIDES: Side[] = ['ruling', 'opposition'];
const QUADS = ['HH', 'HL', 'LH', 'LL'];

describe.each(scenarios)('시나리오 $id 데이터', (sc) => {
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

  it('보좌관 브리핑(사건 본문)은 존댓말', () => {
    for (const e of sc.events) for (const t of Object.values(e.body)) expect(t, e.id).toMatch(/(니다|세요|까요)\.?["”]?$/);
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
    const banned = ['더불어민주당', '민주당', '국민의힘', '조국혁신당', '진보당', '개혁신당'];
    const text = JSON.stringify([sc.parties, sc.bills, sc.actions, sc.events, sc.endings, sc.sideIntro, sc.summary, sc.issues ?? [], sc.talks ?? [], sc.epilogue ?? [], sc.briefing ?? {}, sc.aides ?? {}]);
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
