import { aiPriorities, createGame as create, reduce, type GameState, type Scenario, type Side } from '../src/engine';

/** 서장이 있는 판은 AI와 같은 우선순위·첫 번째 원 구성 태도로 넘기고 첫날 아침에서 시작한다 */
export function skipPrologue(sc: Scenario, s: GameState): GameState {
  return s.phase === 'prologue' ? reduce(sc, s, { type: 'prologue', priorities: aiPriorities(sc, s.playerSide), chair: 0 }) : s;
}

export const createGame = (sc: Scenario, side: Side, seed: number, opts?: { role?: string; name?: string }) => skipPrologue(sc, create(sc, side, seed, opts));
