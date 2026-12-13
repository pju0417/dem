import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import { createGame, reduce } from '../src/engine';
import {
  CHECKPOINTS, LEGACY_KEY, clearCheckpoints, clearSlot, fileName, listSlots, makeSave, parseSave, pushCheckpoint, readSlot, writeSlot, type KV,
} from '../src/store/saves';

const memory = (): KV & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

const s01 = getScenario('s01-majority');
const game = () => createGame(s01, 'ruling', 42, { role: s01.roles?.find((r) => r.side === 'ruling')?.id });

describe('저장 칸', () => {
  it('칸에 쓰고 읽으면 같은 판이 나온다 — 어디쯤인지·누구인지도 함께', () => {
    const kv = memory();
    const g = game();
    expect(writeSlot('m1', g, kv, 1000)).toBe(true);
    const f = readSlot('m1', kv)!;
    expect(f.game).toEqual(g);
    expect(f.meta.where).toBe('1일째 · 아침');
    expect(f.meta.who).toContain('한결당');
    expect(f.meta.scenarioTitle).toBe(s01.title);
    expect(readSlot('m2', kv)).toBeUndefined();
    clearSlot('m1', kv);
    expect(readSlot('m1', kv)).toBeUndefined();
  });

  it('모드와 시계 모드도 저장된다 — 시계 모드는 시각으로 표시', () => {
    const kv = memory();
    const sc = getScenario('s06-martial-law', 'student');
    const g = createGame(sc, 'opposition', 1, { role: 'o_mp' });
    writeSlot('m2', g, kv);
    const f = readSlot('m2', kv)!;
    expect(f.game.mode).toBe('student');
    expect(f.meta.where).toMatch(/^\d\d:\d\d$/);
    expect(f.meta.mode).toBe('student');
  });

  it('하루 시작 기록은 최근 3개만 밀려서 남는다', () => {
    const kv = memory();
    let g = game();
    for (let d = 1; d <= 4; d++) {
      g = { ...g, day: d };
      pushCheckpoint(g, kv);
    }
    expect(CHECKPOINTS.map((c) => readSlot(c, kv)?.game.day)).toEqual([4, 3, 2]);
    clearCheckpoints(kv);
    expect(CHECKPOINTS.map((c) => readSlot(c, kv))).toEqual([undefined, undefined, undefined]);
  });

  it('예전 한 칸짜리 자동 저장은 새 자동 칸으로 옮긴다', () => {
    const kv = memory();
    const g = game();
    kv.setItem(LEGACY_KEY, JSON.stringify(g));
    expect(readSlot('auto', kv)?.game).toEqual(g);
    expect(kv.getItem(LEGACY_KEY)).toBeNull();
    expect(listSlots(kv).find((x) => x.slot === 'auto')?.save).toBeTruthy();
  });

  it('저장소가 꽉 차도 게임이 멈추지 않는다', () => {
    const full: KV = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); }, removeItem: () => {} };
    expect(writeSlot('m1', game(), full)).toBe(false);
    expect(() => pushCheckpoint(game(), full)).not.toThrow();
  });
});

describe('저장 파일', () => {
  it('내보낸 파일을 다시 읽으면 그대로 — 이어서 플레이할 수 있다', () => {
    const g = game();
    const f = parseSave(JSON.stringify(makeSave(g, 5)));
    expect('error' in f).toBe(false);
    if ('error' in f) return;
    expect(f.game).toEqual(g);
    const next = reduce(s01, f.game, { type: 'nextDay' });
    expect(next).toBeTruthy();
  });

  it('잘못된 파일은 이유와 함께 거절한다', () => {
    const g = game();
    const bad = (o: unknown) => parseSave(typeof o === 'string' ? o : JSON.stringify(o));
    expect(bad('not json')).toHaveProperty('error');
    expect(bad({ hello: 1 })).toHaveProperty('error');
    expect(bad({ ...makeSave(g), version: 99 })).toHaveProperty('error');
    const withGame = (patch: object) => ({ ...makeSave(g), game: { ...g, ...patch } });
    expect(bad(withGame({ scenarioId: 'nope' }))).toHaveProperty('error');
    expect(bad(withGame({ phase: 'ended' }))).toHaveProperty('error');
    expect(bad(withGame({ playerRole: 'ghost' }))).toHaveProperty('error');
    expect(bad(withGame({ playerSide: 'x' }))).toHaveProperty('error');
    expect(bad(withGame({ mode: 'student', scenarioId: 's06-martial-law', night: undefined, playerRole: undefined }))).toHaveProperty('error');
  });

  it('파일 이름은 파일 시스템에 안전하다', () => {
    const name = fileName(makeSave(game()));
    expect(name).toMatch(/^jeongjoksu-s01-majority-day1-\d{8}-\d{4}\.json$/);
    const night = fileName(makeSave(createGame(getScenario('s06-martial-law', 'student'), 'opposition', 1, { role: 'o_mp' })));
    expect(night).toMatch(/^jeongjoksu-s06-martial-law-student-t\d{4}-/);
  });
});
