/** 플레이어가 맡은 인물 — 화면 곳곳에서 부르는 이름·직함 */
import { playerRole, type GameState, type Role, type Scenario } from '../engine';

export interface Identity {
  role?: Role;
  /** 예: 한결당 당 대표 */
  title: string;
  /** 플레이어가 정한 이름 (없으면 undefined) */
  name?: string;
  /** 보좌관이 부르는 호칭 — 예: 대표님 */
  honorific: string;
  /** 직접 맡지 않은 무대를 맡는 동료 */
  teammate?: string;
  portrait: string;
}

export function identity(sc: Scenario, s: GameState): Identity {
  const role = playerRole(sc, s);
  const party = s.parties[s.playerSide].name;
  return {
    role,
    title: role ? `${party} ${role.title}` : `${party} 지도부`,
    name: s.playerName,
    honorific: role?.honorific ?? '대표님',
    teammate: role?.teammate,
    portrait: role ? `${sc.id}/role-${role.id}` : `aide-${s.playerSide}`,
  };
}
