import type { Action, Bill, Ending, EpilogueShot, EventCard, GameMode, IssueCard, ModeOverlay, NightConfig, RealityCard, Scenario, TalkCard } from '../../engine/types';
import { applyMode } from './modes';
import s01 from './s01-majority/scenario.json';
import s01Bills from './s01-majority/bills.json';
import s01Actions from './s01-majority/actions.json';
import s01Events from './s01-majority/events.json';
import s01Endings from './s01-majority/endings.json';
import s01Reality from './s01-majority/reality.json';
import s01Issues from './s01-majority/issues.json';
import s01Talks from './s01-majority/talks.json';
import s01Epilogue from './s01-majority/epilogue.json';
import s01Student from './s01-majority/modes/student.json';
import s01Adult from './s01-majority/modes/adult.json';
import s04 from './s04-impeachment/scenario.json';
import s04Actions from './s04-impeachment/actions.json';
import s04Events from './s04-impeachment/events.json';
import s04Endings from './s04-impeachment/endings.json';
import s04Reality from './s04-impeachment/reality.json';
import s04Issues from './s04-impeachment/issues.json';
import s04Talks from './s04-impeachment/talks.json';
import s06 from './s06-martial-law/scenario.json';
import s06Night from './s06-martial-law/night.json';
import s06Endings from './s06-martial-law/endings.json';
import s06Reality from './s06-martial-law/reality.json';
import s06Student from './s06-martial-law/modes/student.json';
import s06Adult from './s06-martial-law/modes/adult.json';

export const scenarios: Scenario[] = [
  {
    ...(s01 as Omit<Scenario, 'bills' | 'actions' | 'events' | 'endings' | 'realityCards' | 'issues' | 'talks' | 'epilogue'>),
    bills: s01Bills as Bill[],
    actions: s01Actions as Action[],
    events: s01Events as EventCard[],
    endings: s01Endings as Ending[],
    realityCards: s01Reality as RealityCard[],
    issues: s01Issues as IssueCard[],
    talks: s01Talks as TalkCard[],
    epilogue: s01Epilogue as EpilogueShot[],
  },
  {
    // 탄핵 정국 — 법안 대신 impeachCase가 판을 만든다 (AP 모드, 장 4개, 장 중간 총선)
    ...(s04 as unknown as Omit<Scenario, 'bills' | 'actions' | 'events' | 'endings' | 'realityCards' | 'issues' | 'talks'>),
    bills: [],
    actions: s04Actions as Action[],
    events: s04Events as EventCard[],
    endings: s04Endings as Ending[],
    realityCards: s04Reality as RealityCard[],
    issues: s04Issues as IssueCard[],
    talks: s04Talks as TalkCard[],
  },
  {
    // 시계 모드 — 법안·행동·사건 대신 night 블록이 판을 만든다
    ...(s06 as Omit<Scenario, 'bills' | 'actions' | 'events' | 'endings' | 'realityCards' | 'night'>),
    bills: [],
    actions: [],
    events: [],
    endings: s06Endings as Ending[],
    realityCards: s06Reality as RealityCard[],
    night: s06Night as NightConfig,
  },
];

/** 아직 공개하지 않은 시나리오 — 첫 화면에서 숨김 (개발 서버나 주소에 ?preview를 붙이면 보임) */
export const unreleased: string[] = [];

/** 연대기에 「준비 중」 시나리오를 보여줄지 — 지금은 열린 시나리오만 보인다 */
export const showUpcoming = false;

/** 아직 구현되지 않은 후속 시나리오 (연대기 화면 표시용) */
export const upcoming = [
  { year: '1987', title: '6월의 개헌 협상' },
  { year: '1990', title: '3당 합당' },
  { year: '2004', title: '대통령 탄핵소추' },
  { year: '2016', title: '촛불과 탄핵' },
  { year: '2024', title: '12·3 계엄의 밤' },
  { year: '2025', title: '60일 조기 대선' },
];

/** 시나리오별 모드 오버레이 — 기본(standard)과 다른 점만 담는다 */
export const overlays: Record<string, Partial<Record<GameMode, ModeOverlay>>> = {
  's01-majority': { student: s01Student as ModeOverlay, adult: s01Adult as ModeOverlay },
  's06-martial-law': { student: s06Student as ModeOverlay, adult: s06Adult as ModeOverlay },
};

/** 이 시나리오에서 고를 수 있는 모드 (학생 → 기본 → 심화 순) */
export const scenarioModes = (id: string): GameMode[] =>
  (['student', 'standard', 'adult'] as GameMode[]).filter((m) => m === 'standard' || !!overlays[id]?.[m]);

const cache = new Map<string, Scenario>();

/** 시나리오 데이터 — mode를 주면 그 모드 오버레이를 입힌 판 (없는 모드는 기본) */
export const getScenario = (id: string, mode: GameMode = 'standard'): Scenario => {
  const base = scenarios.find((x) => x.id === id);
  if (!base) throw new Error(`unknown scenario ${id}`);
  const o = overlays[id]?.[mode];
  if (!o) return base;
  const key = `${id}:${mode}`;
  if (!cache.has(key)) cache.set(key, applyMode(base, o));
  return cache.get(key)!;
};

/** 진행 중인 게임의 시나리오 (저장된 모드 포함) */
export const scenarioOf = (g: { scenarioId: string; mode?: GameMode }) => getScenario(g.scenarioId, g.mode);
