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

/** 행동이 벌어지는 무대 — UI에서 탭으로 나뉜다. 기본값 assembly */
/** 무대. office = 역할의 근거지(대통령실·대선 캠프 등 — 역할의 home으로 이름을 붙임) */
export type Venue = 'assembly' | 'media' | 'street' | 'backroom' | 'office';

/**
 * 플레이어가 맡는 인물. 시나리오 roles로 켠다.
 * controls 무대의 행동은 직접 하고, 나머지 무대는 같은 편 동료(AI)가 매일 아침 알아서 움직인다.
 * 행동에 roles가 있으면 그 역할만 쓸 수 있다(무대와 무관). 상대 진영 AI는 roles 행동을 쓰지 않는다.
 */
export interface Role {
  id: string;
  side: Side;
  /** 직함 — 예: 당 대표 */
  title: string;
  /** 보좌관이 부르는 호칭 — 예: 대표님 */
  honorific: string;
  /** 한 줄 소개 */
  summary: string;
  /** 이 역할의 플레이 방식 설명 */
  playstyle: string;
  controls: Venue[];
  /** 직접 맡지 않은 무대를 움직이는 동료의 직함 */
  teammate: string;
  /** 플레이어의 하루 행동력 (없으면 시나리오 apPerDay) */
  ap?: number;
  /** 동료가 하루에 쓰는 행동력 (기본 2) */
  teammateAp?: number;
  /** office 무대의 이름·아이콘·설명 */
  home?: { label: string; glyph: string; blurb: string };
}

/**
 * 경로 문법
 *  self.gauges.base / other.gauges.centrist  — 행동·선택한 진영 기준 상대 경로
 *  ruling.gauges.unity / opposition.gauges.base — 절대 경로
 *  world.allyRelation / world.legitimacy.self / world.legitimacy.ruling / world.filibusterTokens
 *  world.media.self / world.media.other — 언론 주도권(미디어 시스템을 켠 시나리오만)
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
  /** 무대. 없으면 assembly(국회) */
  venue?: Venue;
  /** 이 역할만 쓸 수 있는 행동(역할 id). 무대 통제와 무관하게 허용 */
  roles?: string[];
  /** 비공개(불법·편법) 행동 — 효과는 즉시, 저녁마다 risk 확률로 발각 */
  covert?: CovertSpec;
  /** 이슈 보드에 이 이슈를 띄운다 (가짜뉴스 등, spawnOnly 이슈) */
  spawnIssue?: string;
  /** 내 진영을 겨냥한 이슈들의 열기를 n만큼 식힌다 (물타기) */
  smokescreen?: number;
}

export interface CovertSpec {
  /** 저녁마다 발각될 확률 (0–1). 회기 종료 후 한 번 더 굴린다 */
  risk: number;
  /** 발각 시 이슈 보드에 뜨는 스캔들 이슈 id (해당 진영 것) */
  scandal: string;
  /** 발각 시 즉시 적용되는 처벌 (self = 행동한 진영) */
  exposed: Effect[];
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
  /** 이 역할을 맡은 플레이어에게만 나오는 사건 */
  roles?: string[];
  /** 이 역할에게는 나오지 않는 사건 (그 인물의 일이 아닌 경우) */
  excludeRoles?: string[];
  choices: Partial<Record<Side, EventChoice[]>>;
}

/** ── 미디어 시스템 (시나리오 JSON의 media 블록으로 켬) ── */
export type Outlet = 'broadcast' | 'paper' | 'online' | 'sns';

export interface IssueResponse {
  label: string;
  apCost: number;
  effects: Effect[];
  /** true면 이슈가 정리되어 사라짐 */
  resolve?: boolean;
  /** 이슈 열기 변화(+1 키우기 / −1 식히기). 0이 되면 사라짐 */
  heat?: number;
}

/** 국회 밖에서 터지는 뉴스 이슈. 대응하지 않으면 저녁마다 against 진영에 unanswered × 열기 만큼 타격 */
export interface IssueCard {
  id: string;
  title: string;
  summary: string;
  outlet: Outlet;
  /** 이 이슈로 타격받는 진영 (unanswered의 self) */
  against: Side;
  /** 시작 열기 1–3 */
  heat: number;
  trigger?: Condition[];
  dayRange?: [number, number];
  weight?: number;
  unanswered: Effect[];
  responses: Record<Side, IssueResponse[]>;
  /** true면 아침 추첨에 나오지 않고, 행동(spawnIssue)·발각(covert)으로만 등장 */
  spawnOnly?: boolean;
}

export interface MediaConfig {
  /** 시작 언론 주도권 */
  start: Record<Side, number>;
  /** 아침마다 새로 터지는 이슈 수 */
  issuesPerDay: number;
  /** 동시에 살아 있을 수 있는 이슈 수 */
  maxActive: number;
  /** 이슈가 뉴스 사이클에 머무는 저녁 수 */
  lifetime: number;
  /** 주도권 차이 ÷ divisor 만큼 저녁에 중도 신뢰 이동 (진영당 최대 ±maxDrift) */
  driftDivisor: number;
  maxDrift: number;
  /** 저녁마다 주도권이 50으로 돌아가는 비율 (0–1) */
  decay: number;
}

/** 아직 발각되지 않은 비공개 행동 */
export interface CovertOp {
  actionId: string;
  side: Side;
  day: number;
}

export interface ActiveIssue {
  id: string;
  heat: number;
  /** 지나간 저녁 수 */
  age: number;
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
  /** 있으면 미디어 시스템(언론 주도권·이슈 보드) 활성 */
  media?: MediaConfig;
  issues?: IssueCard[];
  /** 플레이어가 고를 수 있는 인물(역할). 없으면 진영 전체를 직접 지휘 */
  roles?: Role[];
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
  /** 플레이어 편 동료(AI)가 한 일 */
  byTeammate?: boolean;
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
  /** 플레이어가 맡은 역할 id (시나리오 roles 사용 시) */
  playerRole?: string;
  /** 플레이어가 정한 이름 (표시용) */
  playerName?: string;
  day: number;
  phase: Phase;
  ap: number;
  parties: Record<PartyRole, PartyState>;
  world: { allyRelation: number; legitimacy: Record<Side, number>; filibusterTokens: number; media?: Record<Side, number> };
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
  /** 진행 중인 뉴스 이슈 */
  issues: ActiveIssue[];
  covertOps: CovertOp[];
  rngState: number;
  dayStart?: Record<Side, Gauges>;
  ending?: EndingResult;
}

export type Command =
  | { type: 'chooseEvent'; index: number }
  | { type: 'act'; actionId: string; billId?: string }
  | { type: 'respondIssue'; issueId: string; index: number }
  | { type: 'endStrategy' }
  | { type: 'nextDay' };
