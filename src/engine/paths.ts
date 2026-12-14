import type { Condition, Effect, GameState, Side } from './types';
import { clamp } from './rules';

export const otherSide = (s: Side): Side => (s === 'ruling' ? 'opposition' : 'ruling');

/** self/other 별칭을 절대 경로로 변환 */
export function resolvePath(path: string, side: Side): string[] {
  const parts = path.split('.');
  return parts.map((p) => (p === 'self' ? side : p === 'other' ? otherSide(side) : p)).map((p, i, arr) => {
    // ruling.gauges.x → parties.ruling.gauges.x
    if (i === 0 && ['ruling', 'opposition', 'ally', 'independent'].includes(p) && arr.length > 1) return `parties.${p}`;
    return p;
  }).join('.').split('.');
}

export function getAt(state: GameState, path: string, side: Side): unknown {
  let cur: unknown = state;
  for (const key of resolvePath(path, side)) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

const isGaugeLike = (keys: string[]) =>
  keys.includes('gauges') || keys[0] === 'world' && (keys[1] === 'allyRelation' || keys[1] === 'legitimacy' || keys[1] === 'media');

/** 상태를 직접 변경(호출 측에서 복사본을 넘김). 게이지류는 0–100 클램프 */
export function applyEffect(state: GameState, effect: Effect, side: Side): void {
  const keys = resolvePath(effect.path, side);
  let cur: Record<string, unknown> = state as unknown as Record<string, unknown>;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = {};
    cur = cur[k] as Record<string, unknown>;
  }
  const last = keys[keys.length - 1];
  if (effect.set !== undefined) {
    cur[last] = effect.set;
  } else if (effect.delta !== undefined) {
    const prev = typeof cur[last] === 'number' ? (cur[last] as number) : 0;
    let delta = effect.delta;
    // 높을수록 오르기 어렵다 (softCap) — 중도 신뢰·정당성만
    const capped = last === 'centrist' && keys.includes('gauges') || keys[0] === 'world' && keys[1] === 'legitimacy';
    if (state.softCap !== undefined && capped && delta > 0 && prev > state.softCap) {
      // 줄어든 몫의 소수점은 버리지 않고 모아 두었다가 1이 차면 더한다(작은 +1이 통째로 사라지지 않게)
      const carry = (state.softCarry ??= {});
      const key = keys.join('.');
      const exact = delta * Math.max(0, (100 - prev) / (100 - state.softCap)) ** (state.softCapPower ?? 1) + (carry[key] ?? 0);
      delta = Math.floor(exact);
      carry[key] = exact - delta;
    }
    const next = prev + delta;
    // 법안별 표 이동은 음수(이탈표)도 가능, ±30표로 제한
    cur[last] = isGaugeLike(keys) ? clamp(next) : keys[0] === 'bills' && last === 'support' ? clamp(next, -30, 30) : Math.max(0, next);
  }
}

export function applyEffects(state: GameState, effects: Effect[] | undefined, side: Side): void {
  for (const e of effects ?? []) applyEffect(state, e, side);
}

export function checkCondition(state: GameState, c: Condition, side: Side): boolean {
  const v = getAt(state, c.path, side);
  switch (c.op) {
    case '>=': return typeof v === 'number' && v >= (c.value as number);
    case '<=': return typeof v === 'number' && v <= (c.value as number);
    case '==': return (v ?? false) === c.value;
    case '!=': return (v ?? false) !== c.value;
    case 'in': return Array.isArray(c.value) && (c.value as unknown[]).includes(v);
  }
}

export const checkAll = (state: GameState, cs: Condition[] | undefined, side: Side) =>
  (cs ?? []).every((c) => checkCondition(state, c, side));
