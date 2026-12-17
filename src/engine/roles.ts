import type { Action, GameState, PartyRole, Role, Scenario, Venue } from './types';

export const venueOf = (a: Action): Venue => a.venue ?? 'assembly';

export function roleById(sc: Scenario, id?: string): Role | undefined {
  return id ? sc.roles?.find((r) => r.id === id) : undefined;
}

export function playerRole(sc: Scenario, s: GameState): Role | undefined {
  return roleById(sc, s.playerRole);
}

/** 플레이어가 이끄는 정당 — 역할의 party(협력정당 대표 등), 없으면 진영의 주 정당 */
export function playerParty(sc: Scenario, s: GameState): PartyRole {
  return playerRole(sc, s)?.party ?? s.playerSide;
}

/** 플레이어(역할)가 이 행동을 직접 할 수 있는가 — 역할이 없으면 진영 행동 전부 */
export function roleAllows(sc: Scenario, s: GameState, a: Action): boolean {
  if (a.side !== s.playerSide) return false;
  const role = playerRole(sc, s);
  if (!role) return !a.roles;
  if (a.roles) return a.roles.includes(role.id);
  return role.controls.includes(venueOf(a));
}

/** 플레이어가 언론 이슈에 직접 대응하는가 (언론 무대를 맡았을 때) */
export function playerHandlesMedia(sc: Scenario, s: GameState): boolean {
  const role = playerRole(sc, s);
  return !role || role.controls.includes('media');
}

/** 같은 편 동료(AI)가 맡는 행동: 역할 전용이 아니고, 플레이어가 맡지 않은 무대, 절차 밖·비공개는 하지 않음 */
export function teammateAllows(sc: Scenario, s: GameState, a: Action): boolean {
  const role = playerRole(sc, s);
  if (!role || a.side !== s.playerSide || a.roles || a.outOfProcedure || a.covert) return false;
  return !role.controls.includes(venueOf(a));
}
