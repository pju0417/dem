import { describe, expect, it } from 'vitest';
import { scenarios } from '../src/data/scenarios';
import type { Side } from '../src/engine';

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

  it('이벤트는 양 진영 시점·선택지를 모두 가짐', () => {
    for (const e of sc.events) {
      for (const side of SIDES) {
        expect(e.body[side], `${e.id} body ${side}`).toBeTruthy();
        expect(e.choices[side]?.length, `${e.id} choices ${side}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('진영마다 4분면 엔딩 + 특수 엔딩', () => {
    for (const side of SIDES) {
      const mine = sc.endings.filter((e) => e.side === side);
      for (const q of QUADS) expect(mine.some((e) => e.quadrant === q), `${side} ${q}`).toBe(true);
      expect(mine.some((e) => e.when)).toBe(true);
    }
  });

  it('실제 기록 카드에는 출처와 날짜', () => {
    for (const r of sc.realityCards) {
      expect(r.source).toBeTruthy();
      expect(r.date).toBeTruthy();
    }
  });

  it('게임 콘텐츠에 실제 정당명이 없음 (실제 기록 카드 제외)', () => {
    const banned = ['더불어민주당', '민주당', '국민의힘', '조국혁신당', '진보당', '개혁신당'];
    const text = JSON.stringify([sc.parties, sc.bills, sc.actions, sc.events, sc.endings, sc.sideIntro, sc.summary]);
    for (const w of banned) expect(text.includes(w), w).toBe(false);
  });
});
