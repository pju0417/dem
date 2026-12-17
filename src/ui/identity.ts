/** 플레이어가 맡은 인물 — 화면 곳곳에서 부르는 이름·직함 */
import { playerRole, type GameState, type Role, type Scenario, type Side } from '../engine';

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
  /** 당적 없는 인물(대통령) — '우리 편·동료' 대신 여당/야당과 당 이름으로 부른다 */
  nonpartisan: boolean;
  /** 우리 진영을 부르는 말: '우리' 또는 '여당' */
  camp: string;
  /** 동료를 부르는 말: '원내대표(동료)' 또는 '여당 지도부' */
  mate: string;
  /** 아침 브리핑하는 참모 */
  aide: string;
  aidePortrait: string | string[];
}

export function identity(sc: Scenario, s: GameState): Identity {
  const role = playerRole(sc, s);
  const party = s.parties[s.playerSide].name;
  const np = !!role?.nonpartisan;
  const defaultAidePortrait = `aide-${s.playerSide}`;
  return {
    role,
    title: role ? (np ? role.title : `${party} ${role.title}`) : `${party} 지도부`,
    name: s.playerName,
    honorific: role?.honorific ?? '대표님',
    teammate: role?.teammate,
    portrait: role ? `${sc.id}/role-${role.id}` : `aide-${s.playerSide}`,
    nonpartisan: np,
    camp: role?.party ? s.parties[role.party].name : np ? (s.playerSide === 'ruling' ? '여당' : '야당') : '우리',
    mate: role ? (np ? role.teammate : `${role.teammate}(동료)`) : '',
    aide: role?.aide ?? `${party} 보좌관`,
    aidePortrait: role?.aide ? [`${sc.id}/aide-${role.id}`, defaultAidePortrait] : defaultAidePortrait,
  };
}

/** 무소속·당적 없는 인물의 색 */
export const NEUTRAL_COLOR = '#8A8A8A';

/** 역할의 대표 색 — 당적 없는 인물은 무소속 회색 */
export function roleColor(sc: Scenario, role: Role | undefined, side: Side): string {
  if (role?.party) return sc.parties.find((p) => p.role === role.party)!.color;
  if (role?.nonpartisan) return NEUTRAL_COLOR;
  return sc.parties.find((p) => p.role === side)!.color;
}

/** 시계 모드 선택 카드의 이름 — 「새솔당 의원」 / 「시민」 */
export function roleCardName(sc: Scenario, role: Role): string {
  if (role.nonpartisan) return role.title;
  return `${sc.parties.find((p) => p.role === role.side)!.name} 의원`;
}
