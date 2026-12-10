export type Side = 'ruling' | 'opposition';
export type PartyRole = Side | 'ally' | 'independent';
export type GaugeKey = 'approval' | 'centrist' | 'base' | 'unity';
export type Gauges = Record<GaugeKey, number>;

export interface PartyConfig {
  role: PartyRole;
  name: string;
  color: string;
  seats: number;
  gauges?: Gauges;
}

/**
 * 경로 문법
 *  self.gauges.base / other.gauges.centrist  — 행동·선택한 진영 기준 상대 경로
 *  ruling.gauges.unity / opposition.gauges.base — 절대 경로
 *  world.allyRelation / world.legitimacy.self / world.legitimacy.ruling / world.filibusterTokens
 *  bills.B3.status / flags.someFlag / day
 */
export interface Condition {
  path: string;
  op: '>=' | '<=' | '==' | '!=' | 'in';
  value: number | string | boolean | (string | number)[];
}

export interface Effect {
  path: string;
  delta?: number;
  set?: number | string | boolean;
}

export type BillCategory = 'judicial' | 'procedural' | 'economic' | 'welfare';

export interface Bill {
  id: string;
  title: string;
  summary: string;
  category: BillCategory;
  weight: Record<Side, number>;
  centristStance: -2 | -1 | 0 | 1 | 2;
  amendment?: { title: string; summary: string };
  constitutionalRisk: number;
  argumentsFor: string[];
  argumentsAgainst: string[];
  onPass?: Effect[];
}

/** 엔진이 특별 처리하는 행동 종류. 'generic'은 effects만 적용 */
export type ActionKind =
  | 'generic'
  | 'schedule'
  | 'filibuster'
  | 'amend'
  | 'persuadeAlly'
  | 'challenge'
  | 'forcePass'
  | 'occupy';

export interface Action {
  id: string;
  side: Side;
  kind: ActionKind;
  label: string;
  description: string;
  apCost: number;
  tokenCost?: number;
  target?: 'pendingBill' | 'scheduledBill' | 'passedBill' | 'amendableBill';
  requires?: Condition[];
  effects: Effect[];
  outOfProcedure?: boolean;
  oncePerDay?: boolean;
}

export interface EventChoice {
  label: string;
  effects: Effect[];
}

export interface EventCard {
  id: string;
  title: string;
  body: Partial<Record<Side, string>>;
  trigger?: Condition[];
  dayRange?: [number, number];
  weight?: number;
  choices: Partial<Record<Side, EventChoice[]>>;
}

export type Quadrant = 'HH' | 'HL' | 'LH' | 'LL';

export interface Ending {
  id: string;
  side: Side | 'both';
  title: string;
  body: string;
  quadrant?: Quadrant;
  when?: Condition[];
  priority: number;
}

export interface RealityCard {
  title: string;
  body: string;
  source: string;
  date: string;
  asOf?: string;
}

export interface Scenario {
  id: string;
  title: string;
  era: string;
  summary: string;
  motif: string;
  totalSeats: number;
  days: number;
  apPerDay: number;
  floorSlotsPerDay: number;
  parties: PartyConfig[];
  world: { allyRelation: number; legitimacy: Record<Side, number>; filibusterTokens: number };
  sideIntro: Record<Side, { goal: string; strengths: string[]; risks: string[] }>;
  bills: Bill[];
  actions: Action[];
  events: EventCard[];
  endings: Ending[];
  realityCards: RealityCard[];
  playableSides: Side[];
}

export type BillStatus =
  | 'pending'
  | 'scheduled'
  | 'filibuster'
  | 'passed'
  | 'withheld';

export interface BillState {
  status: BillStatus;
  amended: boolean;
  passedDay?: number;
  challenged?: boolean;
  struck?: boolean;
  forced?: boolean;
}

export interface PartyState extends PartyConfig {
  gauges: Gauges;
}

export type Phase = 'morning' | 'strategy' | 'evening' | 'ended';

export interface LogEntry {
  day: number;
  side?: Side;
  text: string;
  tone?: 'good' | 'bad' | 'neutral';
}

export interface EndingResult {
  endingId: string;
  performance: number;
  legitimacy: number;
  quadrant: Quadrant;
  projectedSeats: Record<Side | 'others', number>;
}

export interface VoteRecord {
  day: number;
  billId: string;
  kind: 'cloture' | 'bill';
  yes: number;
  needed: number;
  passed: boolean;
  breakdown: { ruling: number; ally: number; independent: number; opposition: number; defectors: number };
}

export interface GameState {
  scenarioId: string;
  playerSide: Side;
  day: number;
  phase: Phase;
  ap: number;
  parties: Record<PartyRole, PartyState>;
  world: { allyRelation: number; legitimacy: Record<Side, number>; filibusterTokens: number };
  bills: Record<string, BillState>;
  agenda: string[];
  filibusterTargets: string[];
  usedToday: string[];
  flags: Record<string, boolean | number>;
  currentEventId?: string;
  seenEvents: string[];
  log: LogEntry[];
  headlines: string[];
  votes: VoteRecord[];
  rngState: number;
  dayStart?: Record<Side, Gauges>;
  ending?: EndingResult;
}

export type Command =
  | { type: 'chooseEvent'; index: number }
  | { type: 'act'; actionId: string; billId?: string }
  | { type: 'endStrategy' }
  | { type: 'nextDay' };
