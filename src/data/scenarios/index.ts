import type { Action, Bill, Ending, EpilogueShot, EventCard, IssueCard, RealityCard, Scenario, TalkCard } from '../../engine/types';
import s01 from './s01-majority/scenario.json';
import s01Bills from './s01-majority/bills.json';
import s01Actions from './s01-majority/actions.json';
import s01Events from './s01-majority/events.json';
import s01Endings from './s01-majority/endings.json';
import s01Reality from './s01-majority/reality.json';
import s01Issues from './s01-majority/issues.json';
import s01Talks from './s01-majority/talks.json';
import s01Epilogue from './s01-majority/epilogue.json';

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
];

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

export const getScenario = (id: string) => {
  const s = scenarios.find((x) => x.id === id);
  if (!s) throw new Error(`unknown scenario ${id}`);
  return s;
};
