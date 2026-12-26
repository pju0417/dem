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
  /** 당적이 없는 인물(대통령 등) — 화면에서 '우리 편·동료' 대신 여당/야당과 당 이름으로 부른다 */
  nonpartisan?: boolean;
  /** 아침 브리핑을 하는 참모 (없으면 '정당명 보좌관') */
  aide?: string;
  /** 진영 대신 역할로 고르는 시나리오(시계 모드)의 선택 카드 소개 — 없으면 sideIntro */
  intro?: { goal: string; strengths: string[]; risks: string[] };
  /** 진영의 주 정당이 아닌 정당을 이끄는 인물(예: 협력정당 대표) — 정당성·성과·총선을 이 정당 기준으로 본다. 화면은 당적 없는 인물처럼 진영을 여당/야당으로 부른다 */
  party?: PartyRole;
  /** 탄핵 정국에서 직접 하는 소추 조작 (없으면 맡은 무대로 정한다) */
  caseOps?: CaseOp[];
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
  /** 핵심 쟁점 — 양 진영의 정체성이 걸린 법안. 수정 합의가 드물다(`Scenario.coreAmend`) */
  core?: boolean;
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
  /**
   * 당론이 정해지지 않았을 때 야당 의원 중 찬성하는 비율(0–1). 민생 법안일수록 크다.
   * 야당 방침이 「저지」면 줄고(당론 반대, 소수만 이탈), 「지켜보기」면 늘어난다(사실상 자유투표).
   */
  crossVote?: number;
  /** 이 날 아침에 사람이 들고 와 서류철에 들어온다 (없으면 처음부터 있음). 시나리오에 briefing이 있으면 그 자리에서 방침을 정한다 */
  arrives?: number;
  /** 정책 설명 — 법안 자세히 보기 */
  explainer?: {
    /** 지금은 어떻게 돼 있나 */
    now: string;
    /** 통과되면 무엇이 바뀌나 */
    change: string;
    /** 누가 영향을 받나 */
    affected: string;
    /** 왜 지금 쟁점인가 */
    why: string;
  };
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
  | 'occupy'
  /** 상임위: 법안을 다음 단계로 (또는 본회의 부의까지) */
  | 'advance'
  /** 상임위: 법안 심사를 며칠 묶어 둔다 */
  | 'hold';

export interface Action {
  id: string;
  side: Side;
  kind: ActionKind;
  label: string;
  description: string;
  apCost: number;
  /** 시간 모드: 걸리는 분 (없으면 apCost × 시계의 분 단위) */
  minutes?: number;
  tokenCost?: number;
  target?: 'pendingBill' | 'scheduledBill' | 'passedBill' | 'amendableBill' | 'committeeBill';
  /** 상임위 행동(advance·hold)의 세부 */
  committee?: CommitteeMove;
  requires?: Condition[];
  effects: Effect[];
  outOfProcedure?: boolean;
  oncePerDay?: boolean;
  /** 쓴 뒤 이 날 수 동안 다시 쓸 수 없다 — 2면 1일째에 쓰고 4일째부터 (현실에서 매일 할 수 없는 일: 담화·기자회견) */
  cooldown?: number;
  /** 한 판에 이 횟수까지만 (사과·쇄신·선언처럼 한 번이면 되는 일) */
  maxUses?: number;
  /**
   * 고를 거리 — 같은 카드라도 무슨 내용으로 하느냐를 고른다(브리핑 주제, 현장 방문지 등).
   * 효과는 카드 effects + 고른 것의 effects. 되풀이 피로는 카드가 아니라 내용별로 붙는다 — 같은 카드를 매일 써도 내용이 다르면 반응이 산다.
   */
  options?: ActionOption[];
  /** SNS처럼 최근 사건에서 고를 거리를 만든다 — 내 선택을 알리거나 상대의 선택을 꼬집는다. 반응은 그 선택의 내용에 따라 다르다 */
  posts?: PostRules;
  /** 무대. 없으면 assembly(국회) */
  venue?: Venue;
  /** 이 역할만 쓸 수 있는 행동(역할 id). 무대 통제와 무관하게 허용 */
  roles?: string[];
  /** 비공개(불법·편법) 행동 — 효과는 즉시, 저녁마다 risk 확률로 발각 */
  covert?: CovertSpec;
  /** 상대 AI는 쓰지 않는다 — 현실에서 사실상 없는 일(예: 의원 금품 회유). 플레이어 선택지로만 남는다 */
  aiSkip?: boolean;
  /** 이슈 보드에 이 이슈를 띄운다 (가짜뉴스 등, spawnOnly 이슈) */
  spawnIssue?: string;
  /** 내 진영을 겨냥한 이슈들의 열기를 n만큼 식힌다 (물타기) */
  smokescreen?: number;
  /**
   * 역풍 — chance 확률로 effects가 더해진다(말실수·토론 완패 등). 같은 행동을 되풀이할수록 확률이 오른다.
   * 효과는 미리 보이지 않으므로, 이득만 있는 카드가 없게 하는 장치.
   */
  backfire?: { chance: number; text: string; effects: Effect[] };
  /** 말의 결 — 시나리오 `publicMood`가 있으면 그날 여론이 이 결을 반기는지에 따라 반응이 더해진다 */
  tone?: string;
  /**
   * 내가 한 선택 알리기 — 최근 days일 동안 플레이어가 사건·돌발·요청에서 고른 것을 고를 거리로 더한다.
   * 효과는 effects, 결은 그때 고른 말의 결. 이미 한 말을 퍼뜨리는 것이라 「식상」 판정은 받지 않는다.
   */
  recap?: { days: number; effects: Effect[] };
  /** 하루에 이만큼까지만 여론이 반응한다 — 더 올려도 되지만 묻힌다(효과·반응 없음). 횟수 제한이 아니라 주목의 한계 */
  buzz?: number;
}

/** 행동 안의 고를 거리 (밤 모드의 NightActionOption과 같은 생각) */
export interface ActionOption {
  id: string;
  label: string;
  /** 설명 한 줄 (S04 데이터는 description, S01은 desc — 화면은 둘 중 있는 것을 보인다) */
  description?: string;
  desc?: string;
  effects: Effect[];
  /** 이 조건일 때만 고를 수 있다 (self = 행동하는 진영) */
  when?: Condition[];
  /** 고른 뒤 기록에 붙는 반응 한 줄 */
  text?: string;
  /** 말의 결 — 있으면 카드의 tone 대신 이것으로 여론 반응(publicMood)을 판정 */
  tone?: string;
}

/** 최근 사건으로 글 고를 거리 만들기 (행동 posts) */
export interface PostRules {
  /** 며칠 전 사건까지 (1이면 오늘·어제) */
  days: number;
  /** 사건 몇 개까지 (최근 것부터, 기본 3) */
  max?: number;
  /** 「내 선택을 알린다」 — 그 선택이 내 게이지에 준 변화를 이 배율로 한 번 더 (기본 0.6) */
  echo?: number;
  /** 글마다 붙는 언론 변화 (기본 +2) */
  media?: number;
  /** 「상대의 선택을 꼬집는다」 — 상대 선택이 중도·정당성을 잃은 것이면 hit, 얻은 것이면 miss, 그 사이면 even */
  jab?: { hit: Effect[]; miss: Effect[]; even: Effect[] };
  /** 「상대의 선택을 꼬집는다」 글의 결 (publicMood, 기본 attack) */
  jabTone?: string;
}

/** 아침 사건에서 고른 것 — 양 진영 (SNS 글감) */
export interface EventRecord {
  id: string;
  title: string;
  day: number;
  /** 진영별로 고른 선택지 */
  picks: Partial<Record<Side, { label: string; effects: Effect[]; tone?: string }>>;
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
  /** 말의 결 (Action.tone과 같다) */
  tone?: string;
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
  /** 역할별 글 — 같은 사건을 그 인물의 자리에서 읽히게. 효과는 그대로, 본문·선택지 글만 바뀐다 (labels는 선택지 순서대로) */
  roleText?: Record<string, { body?: string; labels?: string[] }>;
}

/**
 * ── 면담(대화) ──
 * 전략 회의 중 인물을 만나 말로 주고받는 장면. 한 판에 한 번씩, AP를 쓴다.
 * 선택지는 내가 하는 말이고, next가 있으면 대화가 한 번 더 이어진다(최대 2단계).
 * odds가 있는 마지막 선택은 확률로 성공/실패가 갈린다.
 * 법안별 표 이동은 bills.<id>.support (+면 찬성표, −면 이탈표) 효과로.
 */
export interface TalkChoice {
  /** 내가 하는 말 */
  label: string;
  /** 상대의 대답 */
  reply: string;
  effects: Effect[];
  /** 이 조건을 만족할 때만 고를 수 있음 */
  requires?: Condition[];
  /** 성공 확률(0–1). 마지막 선택에만 */
  odds?: number;
  failReply?: string;
  failEffects?: Effect[];
  /** 대화가 이어지면 상대의 다음 말과 내 다음 선택 */
  next?: { line: string; choices: TalkChoice[] };
}

export interface TalkCard {
  id: string;
  side: Side;
  /** 이 무대 탭에 나온다 */
  venue: Venue;
  /** 이 역할만 (없으면 그 무대를 맡은 역할, 역할 없는 판이면 누구나) */
  roles?: string[];
  /** 만나는 사람 — 직함과 소속(실명 금지). 정당 소속이 아니면 org(정부·사법부·시민사회 등) */
  who: { title: string; party?: PartyRole; org?: string };
  /** 무슨 일로 — 한 줄 */
  topic: string;
  /** 관련 법안 */
  bill?: string;
  apCost: number;
  /** 시간 모드: 걸리는 분 (약속 시각이 있으면 섭외·준비 통화 시간) */
  minutes?: number;
  /**
   * 시간 모드: 약속 시각(분). 있으면 지금은 섭외만 하고, 결과는 그 시각에 그 자리(무대의 장소)에 가야 난다 —
   * 일정표에 오늘의 약속으로 들어가고, 못 가면 noShow. 시간 모드가 아니면 무시하고 바로 결과.
   */
  at?: number;
  /** 약속에 걸리는 분 (기본 60) */
  atMinutes?: number;
  /** 약속 이름 — 일정표·기록에 (기본: 면담 상대) */
  atLabel?: string;
  /** 약속에 못 가면 */
  noShow?: Effect[];
  trigger?: Condition[];
  dayRange?: [number, number];
  /** 상대의 첫마디 (여러 줄) */
  opening: string[];
  choices: TalkChoice[];
}

/** ── 미디어 시스템 (시나리오 JSON의 media 블록으로 켬) ── */
export type Outlet = 'broadcast' | 'paper' | 'online' | 'sns';

export interface IssueResponse {
  label: string;
  apCost: number;
  /** 시간 모드: 걸리는 분 */
  minutes?: number;
  effects: Effect[];
  /** true면 이슈가 정리되어 사라짐 */
  resolve?: boolean;
  /** 본인이 직접 해야 하는 대응(사과·인터뷰 등) — 참모진에게 맡길 수 없다 */
  inPerson?: boolean;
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

/**
 * 퇴장 — 야당이 「저지」 방침인 법안의 본회의 표결에서 반대표 대신 본회의장을 떠난다(실제로 잦은 항의 방식).
 * 반대할 의원 중 leave 비율이 나가 재석이 줄고, 법안은 출석 과반으로 처리된다 — 막지는 못하고 항의만 남는다.
 */
export interface WalkoutRules {
  /** 상대 AI 야당이 퇴장할 확률 */
  aiChance: number;
  /** 반대할 야당 의원 중 나가는 비율 */
  leave: number;
  /** 퇴장하면 야당에 (self = 야당) */
  effects: Effect[];
}

export interface Scenario {
  id: string;
  title: string;
  era: string;
  summary: string;
  motif: string;
  totalSeats: number;
  /** 쟁점 법안 표결에서 야당 퇴장 */
  walkout?: WalkoutRules;
  /**
   * 당이 알아서 하는 몫 — 플레이어 진영의 법안이 본회의에 올릴 수 있는 채로 idleDays일을 넘게 묵으면
   * 원내 실무(who)가 아침에 하루 한 건 상정한다. 지도부가 손을 놓아도 다수당 법안이 멈추지는 않는다. 「보류」 방침 법안은 건드리지 않는다
   */
  autoAgenda?: { idleDays: number; who: string };
  /** 핵심 쟁점(`Bill.core`) 법안의 수정안을 상대가 받아들일 확률 — 기본 규칙 대신. 저지 수단이 무너졌으면 +exhausted */
  coreAmend?: { accept: number; exhausted: number };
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
  /** 면담(대화) 장면 */
  talks?: TalkCard[];
  /** 엔딩 화면의 에필로그 — 다음 총선 장면(컷·자막) */
  epilogue?: EpilogueShot[];
  /** 법안 보고 — 법안이 서류철에 들어올 때 사람이 들고 와 방침을 묻는다 */
  briefing?: Record<Side, BriefingConfig>;
  /** 무대별 측근 — 하루 일정에서 찾아와 그 무대의 행동을 제안한다 */
  aides?: Record<Side, Partial<Record<Venue, AideConfig>>>;
  /** 있으면 시계 모드 — 턴 대신 게임 안 시계가 흐른다(12·3 계엄의 밤) */
  night?: NightConfig;
  /** 이 시나리오 데이터가 어느 난이도 모드로 만들어졌는지 (없으면 standard) */
  mode?: GameMode;
  /** 용어 풀이 — 학생 모드에서 헤더 「📖」로 연다 */
  glossary?: GlossaryTerm[];
  /** 엔딩 뒤 「생각해 볼 질문」 */
  questions?: string[];
  /** 선택지 효과 수치를 늘 보여 줌 (설정과 무관) */
  forceEffects?: boolean;
  /** 「처음 하는 분께」 안내를 이 글로 바꾼다 (모드별) */
  tutorial?: TutorialPage[];
  /** 무대 배너의 한 줄 설명을 시나리오에 맞게 바꾼다 (없으면 기본 설명) */
  venueBlurbs?: Partial<Record<Venue, string>>;
  /** 날마다 실제로 치면 언제쯤인지 (index = 날 − 1, 예: 「3월 둘째 주」) — 하루가 실제 며칠인 시나리오에서 날짜 칩·아침 보고에 함께 보인다 */
  dayLabels?: string[];
  /** 난이도 손잡이 — 심화 모드에서 켠다 */
  difficulty?: Difficulty;
  /** 시간 모드 — 있으면 하루를 AP 대신 분으로 쓴다 (장 규칙의 clock이 우선) */
  clock?: ClockRules;
  /** 스캔들 아크 — 며칠에 걸쳐 제보→보도→확산→결말로 넘어가는 의혹. scandalRules가 있어야 나온다 */
  scandals?: ScandalArc[];
  scandalRules?: ScandalRules;
  /** 돌발 이벤트 — 하루 중간에 끼어드는 사건. director가 있어야 나온다 */
  surprises?: SurpriseCard[];
  director?: DirectorRules;
  /** 여론의 결 — 말(행동·사건·돌발 선택지의 tone)에 대한 국민 반응 */
  publicMood?: PublicMood;
  /** 의원 명부 — 표를 「사람」으로. 있으면 의원을 찾아가 설득할 수 있다 (시간 모드 필요) */
  members?: MemberConfig[];
  memberRules?: MemberRules;
  /** 장(章) 구조 — 있으면 회기를 여러 장으로 나누고, 장 사이에 결산과 방향 선택(막간)을 둔다. 날 수 합 = days */
  chapters?: ChapterConfig[];
  /** 상임위 단계 장치 (없으면 법안이 바로 본회의에 오를 수 있다) */
  committee?: CommitteeRules;
  /** 서장 — 우선순위·원 구성 (없으면 바로 첫날 아침) */
  prologue?: PrologueConfig;
  /** 재보궐선거 (시간 모드 필요 — 유세는 권역 사무실까지 가서 한다) */
  byElection?: ByElectionConfig;
  /**
   * 높을수록 오르기 어렵다 — 중도 신뢰·정당성이 from 위에 있으면 오르는 효과가 (100−현재)/(100−from)배로 준다.
   * 내리는 효과는 그대로. 엔딩의 정당성 축이 판 내내 쌓기만 하면 되는 축이 되지 않게.
   */
  softCap?: { from: number; power?: number };
  /** 낮을수록 덜 떨어진다 — 중도 신뢰·정당성이 from 아래면 깎이는 폭이 (지금 값/from)^power로 준다(콘크리트 지지층). softCap의 반대 */
  softFloor?: { from: number; power?: number };
  /** 야당 성과 만점 기준(법안 무게 합 대비). 의석 열세를 감안한 값, 기본 0.6 */
  oppositionPar?: number;
  /** 여당 성과 만점 기준(법안 무게 합 대비), 기본 1. 1보다 크면 법안을 다 통과시켜야 만점에 가깝다 */
  rulingPar?: number;
  /** 아침 신문 머리 — session은 날짜 앞 말(「임시회」), opening은 첫날 1면 문구. 없으면 날짜만·시나리오 제목으로 */
  newspaper?: { session?: string; opening?: string };
  /** 헌재에서 뒤집힌 법안을 야당 성과로 얼마나 치나(법안 무게 대비), 기본 1. 표결로 막은 것보다 낮게 둘 수 있다 */
  struckCredit?: number;
  /** 예산 정국 (시간 모드 필요) */
  budget?: BudgetConfig;
  hearing?: HearingConfig;
  /** 탄핵 정국 (AP 모드) */
  impeachCase?: ImpeachCaseConfig;
  /** 장면 진행 — 전략 단계를 상황별 선택지로 이어 간다 (없으면 기존 화면) */
  scenes?: ScenesConfig;
  /** 장 중간 총선 */
  election?: ElectionConfig;
}

/** ── 시간 모드: 하루를 분으로 쓴다 ── 시각은 자정부터의 분 (07:00 = 420) */
export interface ClockRules {
  /** 하루 시작·끝 */
  start: number;
  end: number;
  /** 끝 시각을 넘겨 일할 수 있는 분 (밤샘). 넘긴 만큼 다음 날 늦게 시작 */
  overtime: number;
  /** 분이 따로 없을 때: 행동·면담·이슈 대응의 AP 1당 분 */
  perAp: { action: number; talk: number; issue: number };
  /** 행동 종류별 분 (행동에 minutes가 없을 때 perAp보다 우선) — 예: 상정 신청은 짧다 */
  kindMinutes?: Partial<Record<ActionKind, number>>;
  places: ClockPlace[];
  /** 이동 분 — [장소, 장소, 분]. 없는 쌍은 travelDefault */
  travel: [string, string, number][];
  travelDefault: number;
  /** 무대 → 장소 (office는 역할의 집무실 = 장소 id 'office') */
  venuePlace: Partial<Record<Venue, string>>;
  /** 고정 일정 — 그 시각에 그 자리에 가면 참석, 아니면 불참 */
  fixed: FixedSlot[];
  /** 고정 일정에 직접 참석하면 열리는 짧은 장면 — 그 자리에서 고르고, 할 일을 참모에게 맡길 수도 있다 */
  scenes?: SlotScene[];
  /** 참모진에게 맡길 때 — 효과 배율과 한 번에 맡길 수 있는 양 (직접 하는 것보다 약하고 적다) */
  delegation?: DelegationRules;
  /** 행동 종류별 마감 시각 — 이 시각까지 끝내야 오늘 본회의에 들어간다 */
  deadlines?: Partial<Record<ActionKind, number>>;
  /** 권역 지역구 사무실 — 장소 id 「region:권역id」. 어디서 가든 minutes 분 (두 권역 사이는 합) */
  regions?: { id: string; name: string; minutes: number }[];
}

export interface ClockPlace {
  id: string;
  name: string;
  glyph: string;
}

export interface FixedSlot {
  id: string;
  at: number;
  minutes: number;
  place: string;
  label: string;
  /** 이 역할만 (없으면 모두) */
  roles?: string[];
  present?: Effect[];
  absent?: Effect[];
  /** 참석·불참 결과 기록 */
  presentText?: string;
  absentText?: string;
  /** 참석 기록의 색 (없으면 효과가 있으면 good) */
  presentTone?: 'good' | 'bad' | 'neutral';
}

/** 참모에게 맡길 수 있는 일 — 뉴스 이슈 대응·상임위 수·오늘 기한 약속 */
/** 참모진이 대신할 수 있는 일 — 언론 대응(논평·브리핑)뿐. 의원과의 약속·상임위 수·사과·인터뷰·토론은 본인이 해야 한다 */
export type DelegateKind = 'issues';

export interface DelegationRules {
  /** 맡긴 일 효과 배율 (0~1) */
  scale: number;
  /** 한 번에 처리하는 뉴스 이슈 최대 건수 (열기 높은 것부터) */
  issues: number;
}

export interface SceneChoice {
  label: string;
  effects: Effect[];
  /** 이 선택으로 참모에게 맡기는 일 (맡길 일이 없으면 선택지가 닫힌다) */
  delegate?: DelegateKind[];
  requires?: Condition[];
  /** 기록 (없으면 label) */
  log?: string;
}

export interface SlotScene {
  id: string;
  /** 이 장면이 열리는 일정 id */
  slots: string[];
  /** 이 진영만 (없으면 양쪽 — 문장·효과는 self/other로) */
  side?: Side;
  trigger?: Condition[];
  dayRange?: [number, number];
  /** 말하는 사람 (직함) */
  speaker: string;
  text: string;
  choices: SceneChoice[];
  /** 챙길 일이 있을 때만 쓸모 있는 장면 (promises: 오늘·내일 기한 약속이 있을 때) */
  remind?: 'promises';
  /** 「오늘 일 마치기」로 자동 참석할 때 고르는 선택지 (기본 0) */
  autoChoice?: number;
}

/** 오늘 하루의 시계 */
export interface DayClock {
  now: number;
  place: string;
  attended: string[];
  missed: string[];
  /** 어젯밤 밤샘으로 늦게 시작한 분 */
  late: number;
  /** 오늘 잡은 약속 (면담의 약속 시각) — 고정 일정처럼 다룬다 */
  booked?: FixedSlot[];
}

/** ── 스캔들 아크 ── 진실은 처음에 숨겨져 있고(시드), 대응의 손익은 결말에서 진실에 따라 갈린다 */
export interface ScandalOption {
  id: string;
  label: string;
  desc: string;
  minutes: number;
  /** 고르는 즉시 */
  now: Effect[];
  /** 결말 — 의혹이 사실이면 / 사실무근이면 */
  ifTrue: Effect[];
  ifFalse: Effect[];
  /** 열기 변화 */
  heat?: number;
  /** 역공: 상대를 겨눈 다른 의혹의 열기를 이만큼 올린다 */
  stoke?: number;
  /** ⚠ 은폐 — 열기를 끄고 결말을 덮지만, 밤마다 risk 확률로 드러난다 */
  cover?: { risk: number; exposed: Effect[] };
  outOfProcedure?: boolean;
  /** 역할별 글 — 당직 없는 인물에게 「윤리위 회부」 대신 그 자리에서 할 수 있는 말로. 효과는 그대로 */
  roleText?: Record<string, { label?: string; desc?: string }>;
}

export interface ScandalArc {
  id: string;
  title: string;
  /** 종류 — 막말·이해충돌·후원금·갑질·허위정보·쪽지예산 */
  kind: string;
  glyph: string;
  /** 의혹을 받는 진영 */
  target: Side;
  /** 명부 의원 (부르는 말에 쓴다) */
  member?: string;
  /** 제보 내용 — 받는 쪽 / 다루는 쪽이 읽는 글 */
  text: { target: string; attacker: string };
  /** 사실일 확률 */
  truthChance: number;
  dayRange?: [number, number];
  weight?: number;
  /** 이 조건이면 무게 ×3 (예: 약속을 깬 진영의 쪽지 예산) */
  boostWhen?: Condition[];
}

export interface ScandalRules {
  /** 하루에 새 의혹이 제보될 확률 */
  perDay: number;
  /** 동시에 진행되는 의혹 수 */
  maxActive: number;
  /** 보도 때 열기, 확산 때 더해지는 열기, 저녁마다 받는 쪽 중도 신뢰 −열기/hitDivisor */
  heat: { report: number; spread: number; hitDivisor: number };
  /** 사실 확인 — 진실을 미리 안다 */
  check: { label: string; desc: string; minutes: number };
  /** 의혹을 받는 쪽의 대응 */
  defend: ScandalOption[];
  /** 상대 의혹을 다루는 쪽의 대응 */
  attack: ScandalOption[];
  /** 받는 쪽이 끝까지 대응하지 않으면 */
  silence: { ifTrue: Effect[]; ifFalse: Effect[] };
}

export type ScandalStage = 'tip' | 'report' | 'spread' | 'done';

export interface ScandalState {
  id: string;
  target: Side;
  stage: ScandalStage;
  startDay: number;
  /** 시드로 정해진 진실 — 결말 전에는 사실 확인한 진영만 안다 */
  truth: boolean;
  heat: number;
  checked: Side[];
  picks: Partial<Record<Side, string>>;
  /** 은폐됨 — 아직 안 드러났으면 true */
  covered?: boolean;
  exposed?: boolean;
}

/** ── 돌발 이벤트 ── 행동 사이에 끼어드는 사건. 양 진영 모두 반응하고, 마감까지 입장을 안 내면 기본값 */
export interface SurpriseChoice {
  label: string;
  effects: Effect[];
  /** 대응에 드는 분 (시간 모드) */
  minutes?: number;
  /** 결과 기록 (없으면 「[제목] 고른 말」) */
  log?: string;
  /** 말의 결 (Action.tone과 같다) */
  tone?: string;
}

export interface SurpriseCard {
  id: string;
  title: string;
  /** 종류 표시 — 재난·경제·수사·안보·내분·여론·협력정당 */
  kind: string;
  glyph: string;
  body: Record<Side, string>;
  /** 이 장들에서만 (없으면 모든 장) */
  chapters?: string[];
  dayRange?: [number, number];
  /** 터지는 시각 범위 (분) */
  window: [number, number];
  /** 터진 뒤 이 분 안에 입장을 내야 한다 */
  respondWithin: number;
  weight?: number;
  /** 판세 보정 — 이 진영이 크게 뒤질 때 더 잘 나온다 */
  helps?: Side;
  /** 터지는 순간 양쪽에 같이 일어나는 일 (self = 각 진영) */
  onFire?: Effect[];
  /** 그날 본회의 표결이 멈춘다 */
  suspendFloor?: boolean;
  choices: Record<Side, SurpriseChoice[]>;
  /** 역할별 글 — 사건(EventCard.roleText)과 같다. 효과는 그대로, 본문·선택지 글만 */
  roleText?: Record<string, { body?: string; labels?: string[] }>;
  /** 마감까지 고르지 않으면 이 선택지 (진영별 index) */
  silence: Record<Side, number>;
  /**
   * 요청 — 돌발과 따로 오는 일정 요청(대국민 담화·인터뷰·방송 토론). 플레이어가 고르는 카드가 아니라 들어오면 응한다.
   * 감독의 `requests` 규칙으로 돌발이 없는 날에 온다. 한 판에 여러 번 올 수 있다(같은 요청은 `again`일 뒤에).
   */
  request?: boolean;
  /** 같은 요청이 다시 오기까지 걸리는 날 (기본 3) */
  again?: number;
  /** 감독이 뽑지 않는다 — 엔진이 부를 때만 온다(국정조사 요구 → 조사계획서 승인 등) */
  triggered?: boolean;
}

/**
 * ── 여론의 결 ── 같은 카드라도 그날 여론이 바라는 말이면 통하고, 거슬리는 말이면 반감을 산다.
 * 분위기(mood)는 진영마다 제 게이지로 정해진다 — 진영 불문 같은 규칙.
 */
export interface PublicMood {
  /** 결 id → 화면 이름 (예: apology → 사과) */
  tones: Record<string, string>;
  /** 위에서부터 처음 맞는 분위기. 조건 없는 것을 마지막에 */
  moods: MoodRule[];
  /** 반기는 결일 때 / 거슬리는 결일 때 더해지는 효과 (self = 말한 정당) */
  fit: Effect[];
  miss: Effect[];
  /** 같은 정당이 이 날 수 안에 같은 결의 말을 또 하면 분위기와 상관없이 식상(miss) — 0이면 끔 */
  echo?: number;
  /** 하루에 반기는 반응(fit)을 받는 횟수 — 넘으면 반겨도 더 오르지 않는다(꺼리는 반응은 늘 받는다). 없으면 제한 없음 */
  fitsPerDay?: number;
  /**
   * 우리 지지층의 목소리 — 국민 여론과 따로 판정한다(위에서부터 처음 맞는 것, 조건의 self = 말한 정당).
   * 지지층이 꺼리는 결이면 miss 효과가 더해진다(국민 여론이 반겨도). 국민이 바라는 말과 지지층이 바라는 말이 엇갈리게 해서
   * 「무엇을 말해도 어딘가에는 대가가 있다」를 만든다. 반기는 반응은 없다(지지층은 실망만 크게 말한다).
   */
  base?: { moods: MoodRule[]; miss: Effect[] };
}

export interface MoodRule {
  id: string;
  /** 화면 문구 — 「여론은 사과를 기다린다」 */
  label: string;
  /** self = 판정받는 정당 */
  when?: Condition[];
  wants: string[];
  dislikes: string[];
}

export interface DirectorRules {
  /** 기본 확률 (하루) */
  base: number;
  /** 긴장도 1당 더해지는 확률 */
  perTension: number;
  /** 돌발 사이 최소 간격(일) — 1이면 연달아 두 날은 안 된다 */
  minGap: number;
  /** 이만큼 돌발이 없으면 반드시 하나 */
  maxGap: number;
  /** 판세(지지율·정당성 평균) 차이가 이만큼이면 뒤진 쪽을 돕는 돌발 무게 ×2 */
  comebackGap: number;
  /** 긴장도: 하루마다 줄어드는 비율, 필리버스터·⚠·장외 행동마다 오르는 값 */
  decay: number;
  tension: { filibuster: number; outOfProcedure: number; street: number };
  /** 요청(`request` 카드) — 돌발이 없는 날 base 확률로, maxGap일 동안 없으면 반드시 */
  requests?: { base: number; maxGap: number };
}

export interface DirectorState {
  tension: number;
  /** 마지막 돌발이 터진 날 (없으면 0) */
  lastDay: number;
  seen: string[];
  /** 오늘 예정된 돌발 — 이 시각이 지나면 터진다 */
  scheduled?: { id: string; at: number };
  /** 터져서 플레이어 입장을 기다리는 돌발 */
  live?: { id: string; at: number; deadline: number };
  /** 오늘 본회의가 멈췄나 */
  floorSuspended?: boolean;
  /** 요청이 마지막으로 온 날, 요청별로 온 날 */
  requestDay?: number;
  requestSeen?: Record<string, number>;
  /** 엔진이 부른 돌발(`triggered` 카드) — 다음 전략 회의에 먼저 온다 */
  queued?: string[];
}

/** ── 의원 명부 ── 실명 없이 직함·선수·권역으로만 부른다 */
export type MemberWant = 'region' | 'stage' | 'leader';
export type BillCategoryKey = 'judicial' | 'economic' | 'welfare' | 'procedural';

export interface MemberConfig {
  id: string;
  party: PartyRole;
  /** 선수 (1 = 초선) */
  seniority: number;
  /** 권역 id (src/data/regions.json) */
  region: string;
  /** 소속 상임위 (일반 명사) */
  committee: string;
  /** 분야별 성향 — 여당 의제(그 분야 법안)에 얼마나 우호적인가 (−2~+2) */
  lean: Partial<Record<BillCategoryKey, number>>;
  /** 원하는 것 — 약속 종류와 맞으면 설득이 쉬워진다 */
  wants: MemberWant;
  /** 일정표 틀 (memberRules.schedules의 키) */
  schedule: string;
  /** 이 의원을 기억하게 하는 대사 2~3줄 */
  lines: string[];
  /** 처음 관계 (진영별, 없으면 당이 같으면 60, 아니면 40) */
  rel?: Partial<Record<Side, number>>;
  /** 탄핵 정국: 소추 쪽(찬성)으로 기우는 정도 (−2~+2). 처음 입장과 설득 확률에 쓴다 */
  caseLean?: number;
  /** 의원회관 방 번호 (「512」 — 앞자리가 층). memberRules.annex가 있으면 필수 */
  room?: string;
}

export interface MemberApproach {
  id: string;
  kind: 'chat' | 'persuade' | 'promise' | 'bribe';
  label: string;
  desc: string;
  minutes: number;
  /** 기본 성공 확률 (chat은 무시) */
  base?: number;
  /** 관계 변화 (성공 시, chat은 늘) */
  rel?: number;
  outOfProcedure?: boolean;
  /** 고른 쪽에 바로 오는 효과 (⚠ 처벌 등) */
  effects?: Effect[];
  /** AP 모드에서 드는 행동력 (기본 1) */
  ap?: number;
  /**
   * 전화 — 이동 없이, 어디 있는지 몰라도 건다. 대신 memberRules.phone 규칙으로 안 받을 수 있다.
   * 약속·⚠ 거래는 전화로 하지 않는다(kind는 chat·persuade만, 테스트로 검사).
   */
  remote?: boolean;
}

/** 약속하는 쪽에서 본 의원과의 관계 — 같은 당 / 다른 당 / 무소속 */
export type MemberTie = 'own' | 'other' | 'independent';

export interface PromiseKind {
  id: string;
  label: string;
  desc: string;
  want: MemberWant;
  /** 이 약속을 건넬 수 있는 의원 (없으면 누구에게나). 당 보직·지도부 선거처럼 같은 당 안에서만 말이 되는 약속은 ['own'] */
  to?: MemberTie[];
  /** 이 역할을 맡은 플레이어만 건넬 수 있는 약속 (대통령의 정부 자리, 대권주자의 캠프 자리처럼). 상대 AI는 쓰지 않는다 */
  roles?: string[];
  /** 이 역할은 건넬 수 없는 약속 — 당직이 없는 인물이 당 자리를 약속할 수는 없다 */
  excludeRoles?: string[];
  /** 며칠 안에 지켜야 하나 (dueChapters·keptBy로 기한이 정해지지 않을 때) */
  due: number;
  /**
   * 장을 넘는 약속 — 기한이 날 수가 아니라 「n장 뒤의 장 끝」(0이면 이번 장 끝). 장 구조가 없거나 마지막 장을 넘으면 판 끝.
   * 지도부 선거 지지처럼 당장 갚을 수 없는 약속.
   */
  dueChapters?: number;
  /**
   * 이 일로 지켜진다 — budget: 예산안 표결 밤에 그 의원 권역에 이 진영 요구 항목(또는 쪽지)이 반영돼 처리되면 저절로 지킴.
   * 기한은 예산안 표결일. 표결이 지났거나 예산 정국이 없는 판에서는 건넬 수 없다. 직접 지키기(keepMinutes)도 그대로 된다.
   */
  keptBy?: 'budget';
  keepMinutes: number;
  keepPlace: string;
  /** 지킬 때 치르는 값 */
  keepEffects: Effect[];
  /** 못 지키면 */
  brokenEffects: Effect[];
}

export interface ScheduleBlock {
  from: number;
  to: number;
  /** 장소 id. 'region'은 그 의원의 권역, 'transit'은 이동 중(만날 수 없음) */
  place: string;
}

export interface MemberRules {
  approaches: MemberApproach[];
  promiseKinds: Record<Side, PromiseKind[]>;
  /** 일정표 틀 — 틀마다 하루 변형 여러 개 (날마다 시드로 하나) */
  schedules: Record<string, ScheduleBlock[][]>;
  /** 상대 AI가 하루에 찾아가는 의원 수 */
  aiVisits: number;
  /** AP 모드: 이 무대를 맡은 역할만 직접 찾아간다(기본 assembly). 맡지 않으면 동료가 aiVisits만큼 대신 */
  venue?: Venue;
  /**
   * 엇갈린 방문 — 같은 날 상대 진영이 먼저 다녀간 의원은 설득·부탁이 먹혀도 「고민 중」에 그친다(먼저 만난 쪽이 유리).
   * 고민 중은 표결에서 아직 당론대로 세고, 다음 설득이 조금 쉬워진다.
   */
  contested?: boolean;
  /**
   * 의원회관 — 있으면 의원이 어디 있는지 기본으로 모른다. 같은 곳에 있거나(의원회관에선 불 켜진 방이 보인다),
   * 보좌진에게 물으면(askMinutes, 그 일정이 끝날 때까지) 안다. 모르는 의원은 찾아갈 수 없다.
   */
  annex?: AnnexRules;
  /** 전화 (remote 접근) — 누가 직접 받나 */
  phone?: PhoneRules;
}

export interface PhoneRules {
  /** 관계가 이 값 이상이어야 의원이 직접 받는다. 아니면 보좌진이 메모만 */
  minRel: number;
  /** 메모만 남았을 때 관계 변화 (하루 한 번) */
  memoRel: number;
  /** 이 장소에 있으면 전화를 못 받는다 (회의·방송·비공개 회동) */
  busyPlaces: string[];
  /** 하루에 걸 수 있는 전화 수 (없으면 제한 없음) — 전화로만 하루를 채우지 않게 */
  perDay?: number;
}

export interface AnnexRules {
  /** 의원회관 장소 id (clock.places) */
  place: string;
  /** 층 (위에서부터 보여 줄 순서는 화면이 정한다) */
  floors: number[];
  /** 보좌진에게 묻는 데 드는 분 */
  askMinutes: number;
}

export type MemberStance = 'line' | 'yes' | 'no' | 'undecided';

export interface MemberState {
  party: PartyRole;
  rel: Record<Side, number>;
  /** 법안별 입장 (없으면 당론) */
  stance: Record<string, MemberStance>;
  /** 오늘 찾아온 진영 */
  metToday: Side[];
  /** 지금까지 찾아온 횟수 (되풀이 피로) */
  visits: Record<Side, number>;
  /** 오늘 전화를 건 진영 (받았든 메모만 남았든 하루 한 번) */
  calledToday?: Side[];
  /** 보좌진에게 물어 안 위치 — 그날, 그 시각까지 (의원회관 장치) */
  seen?: { day: number; until: number };
}

export interface PromiseEntry {
  id: string;
  side: Side;
  memberId: string;
  kind: string;
  madeDay: number;
  dueDay: number;
  billId?: string;
  state: 'open' | 'kept' | 'broken';
}

/** 장마다 바꿀 수 있는 기본 규칙 */
export interface ChapterRules {
  /** 시간 모드 — 하루에 더 쓰는 분 (일찍 나와 늦게까지) */
  extraMinutes?: number;
  /** 하루 행동력 (역할의 ap보다 우선) */
  apPerDay?: number;
  /** 하루 본회의 상정 수 */
  floorSlotsPerDay?: number;
  /** 이 장에서 쓸 수 없는 행동 종류 (회기가 끝난 뒤의 상정·상임위 등) */
  offKinds?: ActionKind[];
  /** 이 장에서 쓸 수 없는 행동 id */
  offActions?: string[];
  /** 날짜(dayRange)가 붙은 사건·이슈·면담만 나온다 — 앞 장의 법안 이야기가 끼어들지 않게 */
  datedOnly?: boolean;
}

export interface ChapterGoal {
  text: string;
  /** 장이 끝날 때 이 조건을 모두 만족하면 달성 (self/other는 그 진영 기준) */
  when: Condition[];
  /** 달성하면 받는 것 */
  reward?: Effect[];
  /** 보상 설명 (결산 화면) */
  rewardText?: string;
}

export interface ChapterChoice {
  id: string;
  label: string;
  desc: string;
  effects: Effect[];
  /** 다음 장 동안 바뀌는 규칙 (장 규칙 위에 덮어씀) */
  rules?: ChapterRules;
  /** 선택하면 남는 기록 */
  log?: string;
}

export interface ChapterConfig {
  id: string;
  title: string;
  /** 이 장의 날 수 */
  days: number;
  /** 장 시작 카드의 글 (진영별) */
  intro: Record<Side, string>;
  rules?: ChapterRules;
  goals?: Partial<Record<Side, ChapterGoal[]>>;
  /** 역할별 장 목표 — 플레이어가 이 역할이면 그 진영 목표 대신 쓴다(상대 AI는 진영 목표 그대로). 짝 역할은 같은 수 */
  roleGoals?: Record<string, ChapterGoal[]>;
  /** 이 장이 끝난 뒤 다음 장의 방향 — 마지막 장에는 두지 않는다. 양 진영 같은 수 */
  transition?: Record<Side, { prompt: string; choices: ChapterChoice[] }>;
  /** 역할별 글 — 장 시작 글·막간 질문·선택지(label·desc, 순서대로)를 그 인물의 자리에 맞게. 효과는 그대로 */
  roleText?: Record<string, { intro?: string; prompt?: string; choices?: { label: string; desc: string }[] }>;
  /** 이 장이 끝나면 회기가 끝난다 — 남은 상정·필리버스터 법안은 무산, 상임위도 멈춘다 */
  closeSession?: boolean;
  /** 이 장 첫날 아침에 헌법재판소 결정이 나온다 (회기 끝이 아니라) */
  court?: boolean;
}

/** ── 재보궐선거 ── 권역마다 한 석, 유세로 판세를 움직이고 정한 날 밤에 개표. 의석이 실제로 바뀐다 */
export interface ByElectionSeat {
  id: string;
  /** 권역 id (src/data/regions.json) */
  region: string;
  /** 직전 의원의 진영 (independent면 무소속) */
  holder: PartyRole;
  /** 왜 비었나 */
  why: string;
  /** 권역 기본 판세 (+면 여당 쪽) */
  lean: number;
}

export interface ByElectionConfig {
  /** 유세를 할 수 있는 첫날 */
  fromDay: number;
  /** 개표하는 날 (그날 밤) */
  day: number;
  seats: ByElectionSeat[];
  /** 유세 한 번: 연설·악수에 쓰는 분(이동 따로), 판세 이동(같은 권역에서 거듭할수록 줄어든다) */
  campaign: { minutes: number; swing: number[] };
  /** 판세 가중치 — 중도 신뢰 차이·지지층 차이·의혹 열기 */
  weights: { centrist: number; base: number; scandal: number };
  /** 당 조직이 하루에 저절로 하는 유세 수 (진영마다) */
  machinePerDay: number;
  /** 상대 진영 AI 지도부가 더 하는 유세 수 */
  aiPerDay: number;
  /** 유세할 수 없는 역할 (예: 대통령 — 선거 중립) */
  noCampaignRoles?: string[];
  /** 개표 뒤 과반 의석을 얻은 쪽·잃은 쪽 효과 (self = 그 진영) */
  win: Effect[];
  lose: Effect[];
}

export interface ByElectionState {
  /** 권역별 유세로 쌓인 판세 (+ 여당) */
  swing: Record<string, number>;
  /** 권역·진영별 유세 횟수 */
  visits: Record<string, Record<Side, number>>;
  /** 오늘 유세한 권역 (진영마다 권역당 하루 한 번) */
  today: Record<Side, string[]>;
  results?: { seat: string; winner: PartyRole; margin: number }[];
}

/** ── 예산 정국 ── 증액 칸이 모자라는 협상 테이블 */
export interface BudgetAsk {
  id: string;
  /** 누구의 요구인가 */
  owner: 'ruling' | 'opposition' | 'ally';
  label: string;
  /** 권역 id — 반영되면 그 권역 판세가 주인 쪽으로 */
  region: string;
  /** 차지하는 칸 */
  cost: number;
  /** AI가 먼저 챙기는 순서 */
  weight: number;
  /** 정부 원안에 있는 항목 */
  original?: boolean;
  /** 반영되면 주인 진영에 (self = 주인) */
  effects: Effect[];
  /** 권역 판세 이동 (기본 1) */
  lean?: number;
  /** 협력정당 항목: 반영되면 협력 관계 + */
  ally?: number;
}

/** 인사청문 후보자의 의혹 하나 — 진실은 시드로 정해지고, 검증한 진영만 미리 안다 */
export interface HearingDoubt {
  id: string;
  label: string;
  /** 사실로 드러나면 흠 점수 */
  severity: number;
  truthChance: number;
}
/** 인사청문 후보자 — 실명 없이 직함만 */
export interface Nominee {
  id: string;
  /** 직함 — 예: 국토교통부 장관 후보자 */
  office: string;
  blurb: string;
  doubts: HearingDoubt[];
}
/** 정부 쪽(target)·견제 쪽(attacker) 효과 짝 */
export interface SidedEffects {
  attacker: Effect[];
  target: Effect[];
}
/**
 * 인사청문회 — 정부(여당)가 지명한 후보자를 야당이 검증한다. 지명 → 검증(사실 확인) → 청문회(질의 집중/해명 준비) →
 * 경과보고서(채택/거부) → 임명 또는 지명 철회. 보고서 없이도 임명할 수 있다(인사청문회법) — 대신 정당성 비용.
 * 정부 쪽은 언제나 ruling, 견제 쪽은 opposition (시나리오 구도상).
 */
export interface HearingConfig {
  /** 임명·지명 철회·경질을 직접 하는 역할 (대통령). 같은 진영의 다른 역할에게는 「건의」로 보인다 */
  decider?: string;
  nominateDay: number;
  hearingDay: number;
  /** 보고서·임명 결정 날 (그날 밤 처리) */
  decideDay: number;
  /** 의혹 하나 사실 확인 (분) */
  probeMinutes: number;
  /** 청문회 질의 집중·해명 준비 한 건 (분) */
  focusMinutes: number;
  /** 보고서·임명 결정 (분) */
  decideMinutes: number;
  /** 청문회에서 진영마다 후보자당 고를 수 있는 의혹 수 */
  maxFocus: number;
  /** AI 정부가 지명을 철회하는 흠 점수 */
  withdrawAt: number;
  nominees: Nominee[];
  /** 드러난 흠 1점마다 */
  exposed: SidedEffects;
  /** 사실무근 의혹을 몰아붙임 — 견제 쪽에 */
  falsePress: Effect[];
  /** 사실무근 의혹을 해명 자료로 정리 — 정부 쪽에 */
  cleared: Effect[];
  /** 지명 철회·장관 경질 */
  withdraw: SidedEffects;
  /** 경과보고서 채택 — 견제 쪽에 */
  adopt: Effect[];
  /** 보고서 채택 거부 — 견제 쪽에 */
  refuse: Effect[];
  /** 흠이 거의 없는데(1점 이하) 보고서를 거부 — 견제 쪽에 (발목 잡기) */
  refuseClean: Effect[];
  /** 보고서를 받고 임명 — 정부 쪽에 */
  appoint: Effect[];
  /** 보고서 없이 임명 강행 — 정부 쪽에, 그리고 흠 1점마다 forcePerPoint */
  forceAppoint: Effect[];
  forcePerPoint: Effect[];
  impeachment?: ImpeachConfig;
  inquiry?: InquiryConfig;
}
/**
 * 국정조사 요구 — 재적 4분의 1이면 성립. 조사계획서 승인은 다음 날 본회의(다수당 손)에서 — 돌발 카드(`card`, `triggered`)로 양쪽에 온다.
 * 과반이 안 되는 견제 쪽이 질 게 뻔한 탄핵소추 대신 쓰는 길.
 */
export interface InquiryConfig {
  fromDay: number;
  lastDay: number;
  minutes: number;
  /** 요구 정족수 (재적 1/4) */
  proposeSeats: number;
  /** 다음 날 오는 조사계획서 카드 id */
  card: string;
}
/** 공직자 탄핵소추 — 임명된 국무위원을 대상으로. 재적 1/3 발의, 과반 의결, 무기명. 헌재 심판은 회기 뒤 */
export interface ImpeachConfig {
  fromDay: number;
  /** 발의할 수 있는 마지막 날 (표결은 다음 날 밤) */
  lastDay: number;
  minutes: number;
  /** 발의 정족수 (재적 1/3) */
  proposeSeats: number;
  /** 의결 정족수 (재적 과반) */
  passSeats: number;
  /** 정부 쪽 이탈표 = base + perPoint×흠 + (unityPivot − 결속)/4 ± 3, 단속·호소로 가감 */
  defect: { base: number; perPoint: number; unityPivot: number; whip: number; appeal: number };
  /** 협력정당이 찬성으로 도는 흠 점수 */
  allyAt: number;
  /** 견제 쪽 AI는 예상 찬성이 의결 정족수 − aiMargin 이상일 때만 발의(없으면 제한 없음). 모자라면 국정조사 요구(`inquiry`)로 */
  aiMargin?: number;
  /** 무소속·기타 찬성 비율 */
  independentShare: number;
  /** 이탈표 호소(견제 쪽)·표 단속(정부 쪽) (분) */
  rallyMinutes: number;
  passed: SidedEffects;
  /** 부결 — 흠이 명분 기준(causeAt) 이상이면 failedCause, 아니면 failed */
  causeAt: number;
  failed: SidedEffects;
  failedCause: SidedEffects;
  /** 재판관 수·인용 정족수 (기본 9·6) — 인용 확률을 재판관 한 명씩의 판단으로 나눠 굴린다 */
  court?: { judges: number; needed: number };
  /** 헌재 인용 확률 = courtBase + courtPerPoint×흠 (회기 뒤) */
  courtBase: number;
  courtPerPoint: number;
  upheld: SidedEffects;
  dismissed: SidedEffects;
}
export interface DoubtState {
  truth: boolean;
  /** 사실 확인한 진영 */
  probed: Side[];
  pressed?: boolean;
  defended?: boolean;
  /** 청문회에서 사실로 드러남 */
  exposed?: boolean;
}
export interface NomineeState {
  doubts: Record<string, DoubtState>;
  stage: 'nominated' | 'heard' | 'appointed' | 'withdrawn';
  /** 청문회에서 드러난 흠 점수 */
  verdict?: number;
  report?: 'adopted' | 'refused';
  /** 정부 쪽이 정한 것 (밤에 처리) */
  decision?: 'appoint' | 'withdraw';
  /** 보고서 없이 임명 */
  forced?: boolean;
}
export interface ImpeachState {
  nomineeId: string;
  day: number;
  whip?: boolean;
  appeal?: boolean;
  yes?: number;
  result?: 'passed' | 'failed' | 'void';
  court?: 'upheld' | 'dismissed';
  /** 인용 의견을 낸 재판관 수 */
  courtVotes?: number;
}
export interface HearingState {
  nominees: Record<string, NomineeState>;
  impeach?: ImpeachState;
  inquiry?: { nomineeId: string; day: number };
}

/**
 * ── 탄핵 정국 (대통령 등 고위 공직자) ── 시나리오 impeachCase로 켠다.
 * 소추 측(prosecutor)이 소추 사유를 고르고 발의 → 보고 다음 날부터 기한 안에 표결 → 가결되면 헌재 심판.
 * 헌재는 사유의 사실 여부·중대성과 변론(증거·해명)만 본다 — 지지율·집회·총선은 들어가지 않는다.
 * AP 모드 전용(시간 모드 시나리오에서는 쓰지 않는다).
 */
export interface CaseGround {
  id: string;
  label: string;
  /** 한 줄 설명 — 게임 속 유형으로만(실명·실제 발언 금지) */
  blurb: string;
  /** 위반이 사실일 확률 — 판마다 시드로 정해진다 */
  truthChance: number;
  /** 사실로 인정되면 중대성 점수 */
  severity: number;
  /** 헌재가 판단하는 사유인가 (정치적 책임만 묻는 사유는 false — 헌재에서 힘이 없다) */
  judiciable: boolean;
  /** 표결에서 흔들리는 의원을 끌어오는 힘 (명분) */
  pull: number;
  /** 넣으면 바로 — 소추 측에 (판단 대상이 아닌 사유를 넣으면 「무리한 소추」 등) */
  onDraft?: Effect[];
}
export type CaseOp = 'draft' | 'probe' | 'file' | 'call' | 'delay' | 'argue';

export interface ImpeachCaseConfig {
  /** 대상 직함 — 예: 대통령 */
  office: string;
  /** 소추 조작을 맡는 무대 (역할이 이 무대를 맡지 않으면 같은 편 동료 AI가 한다). 기본: 변론은 office, 나머지는 assembly */
  venues?: Partial<Record<CaseOp, Venue>>;
  /** 소추 측·방어 측 */
  prosecutor: Side;
  /** 사유를 고를 수 있는 마지막 날 = 발의 마지막 날 */
  fileFrom: number;
  fileTo: number;
  /** 발의 정족수(재적 과반)·의결 정족수(재적 2/3) */
  proposeSeats: number;
  passSeats: number;
  /** 보고 다음 날부터 며칠 밤 안에 표결해야 한다 (넘기면 폐기) */
  voteNights: number;
  grounds: CaseGround[];
  /** 행동력 — 사유 넣기·빼기, 사실 확인, 발의, 표결 요구, 지연, 변론 */
  ap: { draft: number; probe: number; file: number; call: number; delay: number; argue: number };
  /** 표 계산: 소추 측 이탈 = base + (unityPivot − 결속)/4 − 명분×pullK. 협력정당 찬성률 = allyBase + (50 − 관계)/100 + 명분×allyPull */
  vote: {
    base: number; unityPivot: number; pullK: number; allyBase: number; allyPull: number; independentShare: number; noise: number;
    /** 당론이 찬성이어도 끝까지 찬성하지 않는(반대·불참) 최소 비율 — 소추 측 own, 협력정당 ally. 표 단속(⚠ crossed)이면 적용하지 않는다 */
    holdouts?: { own?: number; ally?: number };
    /** 면담·설득으로 움직이는 표의 상한 — 찬성 쪽(push.yes)·반대 쪽(push.no) 각각, 진영 불문 같다 */
    pushCap?: number;
  };
  /** 방어 측 합법 지연(의사진행발언 등)이 오늘 밤 표결을 미룰 확률 */
  delayChance: number;
  /** 지연이 이미 n번 성공했을 때 다음 지연의 성공 확률 [첫 번째, 두 번째, …] — 마지막 값을 이어 쓴다. 없으면 늘 delayChance */
  delayChances?: number[];
  /** 표결 기한 마지막 밤의 지연 성공 확률 — 의장이 경호권으로 표결을 강행한다. 없으면 위 확률 */
  delayLastNight?: number;
  /** 결과 효과 (prosecutor/defender 기준 self) */
  filed: { prosecutor: Effect[]; defender: Effect[] };
  passed: { prosecutor: Effect[]; defender: Effect[] };
  failed: { prosecutor: Effect[]; defender: Effect[] };
  lapsed: { prosecutor: Effect[]; defender: Effect[] };
  /** 사실이 아닌 사유에 증거를 밀어붙임 — 소추 측에. 사실이 아닌 사유를 해명으로 정리 — 방어 측에 */
  falseEvidence: Effect[];
  cleared: Effect[];
  /** 헌재: 이 날 밤 결정. 재판관마다 기준(base + 0..spread), 인정된 사유 중대성 합이 기준 이상이면 파면 의견 */
  court: { day: number; judges: number; needed: number; base: number; spread: number; recognize: number; evidence: number; defense: number };
  upheld: { prosecutor: Effect[]; defender: Effect[] };
  dismissed: { prosecutor: Effect[]; defender: Effect[] };
  /** 엔딩 성과 점수 — 진영별 구성 */
  score: {
    prosecutor: { passed: number; upheld: number; perRecognized: number; seats: number; seatPar: number };
    defender: { blocked: number; dismissed: number; seats: number; seatPar: number };
    /** 협력정당을 이끄는 역할(Role.party) — 정한 당론대로 끝나면 line, 자유 투표면 free, 그리고 총선 의석 */
    party?: { line: number; free: number; seats: number; seatPar: number };
  };
  /** 협력정당 당론(impeachCase.allyLine)이 정해졌을 때의 찬성 비율 (기본 찬성 0.9·불참 0.1, 자유 투표는 계산값) */
  allyLineShare?: { yes: number; no: number };
  /** 표결 결과에 따라 당론을 정한 협력정당이 받는 것 — 경로는 절대 경로(ally.gauges…) */
  allyLineEffects?: Partial<Record<AllyLine, { passed?: Effect[]; blocked?: Effect[] }>>;
}
export type AllyLine = 'yes' | 'free' | 'no';
export type CaseStage = 'draft' | 'filed' | 'passed' | 'failed' | 'lapsed' | 'dropped';
export interface CaseGroundState {
  truth: boolean;
  drafted?: boolean;
  /** 사실 확인한 진영 (방어 측은 처음부터 안다) */
  probed: Side[];
  evidence: number;
  defense: number;
  recognized?: boolean;
}
export interface CaseState {
  stage: CaseStage;
  grounds: Record<string, CaseGroundState>;
  filedDay?: number;
  /** 오늘 밤 표결 요구 */
  callTonight?: boolean;
  /** 오늘 밤 합법 지연 */
  delayTonight?: boolean;
  /** 합법 지연이 성공한 밤 수 */
  delayed?: number;
  /** 의장석 점거로 막힌 밤 수 (경호권 이후에는 못 막는다) */
  blocked?: number;
  /** 선 넘는 카드를 쓴 진영 (경로 impeachCase.crossed.self) */
  crossed?: Partial<Record<Side, boolean>>;
  /** 면담·설득으로 움직인 표 (경로 impeachCase.push.yes / .no) */
  push: { yes: number; no: number };
  yes?: number;
  voteDay?: number;
  judges?: number[];
  /** 파면 의견 수 */
  courtVotes?: number;
  court?: 'upheld' | 'dismissed';
  /** 직무 정지 중 (가결~기각, 인용되면 그대로) — 행동 조건 impeachCase.suspended */
  suspended?: boolean;
  /** 협력정당 당론 (경로 impeachCase.allyLine, 효과 set) */
  allyLine?: AllyLine;
}

/** ── 장 중간 총선 ── 그날 밤 의석을 다시 짠다. 득표율 = 기본 + 정당성·지지율, 의석은 득표율^gamma 비례 */
export interface ElectionConfig {
  day: number;
  totalSeats: number;
  /** 기본 득표율 (당 역할별, 합 1) */
  share: Record<PartyRole, number>;
  /** 정당성 축(엔딩 정당성)이 50에서 1 벗어날 때 득표율 변화, 지지율이 시작보다 1 오를 때 */
  k: { legit: number; approval: number };
  gamma: number;
  /** 소추(impeachCase) 결과가 총선에 남기는 바람 — 소추 측 득표율에서 방어 측으로 옮긴다(음수면 반대로) */
  caseSwing?: CaseSwing;
}
/**
 * 소추 결과별 총선 바람. 크기 = 결과별 기본값 × 배율, 배율 = 1 − Σ(맞는 relief의 by), [floor, cap]으로 자른다.
 * by가 음수면 바람이 커진다(예: 사과했는데도 가결). 조건 경로는 소추 측(prosecutor) 기준 self.
 */
export interface CaseSwing {
  passed?: number;
  failed?: number;
  lapsed?: number;
  dropped?: number;
  relief?: { when: Condition[]; by: number; label: string }[];
  /** 배율 하한 — 줄일 수는 있어도 없앨 수는 없다 */
  floor?: number;
  /** 배율 상한 */
  cap?: number;
  /** 바람이 방어 측(음수면 소추 측) 득표율 앞섬을 이 폭 넘게 벌리지 못한다 — 이미 크게 앞선 쪽에는 덜 분다 */
  maxLead?: number;
}
export interface ElectionState {
  /** 소추 결과가 옮긴 득표율(방어 측으로 +)과 그 까닭 */
  swing?: { amount: number; notes: string[] };
  before: Record<PartyRole, number>;
  after: Record<PartyRole, number>;
  share: Record<PartyRole, number>;
  totalBefore: number;
}

export interface BudgetConfig {
  /** 협상이 열리는 첫날 */
  fromDay: number;
  /** 법정 처리 기한 (이날 밤까지 합의가 없으면 정부 원안 자동 부의) */
  deadlineDay: number;
  /** 본회의 표결 날 (그날 밤) */
  voteDay: number;
  /** 증액 칸 수 */
  pool: number;
  /** 자기 요구가 이 비율(칸 기준) 이상 반영되면 합의한다 */
  agreeShare: number;
  /** 테이블에서 한 수 두는 분 (국회 본관) */
  moveMinutes: number;
  asks: BudgetAsk[];
  /** 쪽지 예산 — 회색 지대 */
  note?: { max: number; minutes: number; lean: number; rel: number; exposeChance: number; exposed: Effect[] };
  /** 기한을 넘기면 양쪽에 (책임 공방) */
  lateEffects: Effect[];
  agreedEffects: Effect[];
  /**
   * 기한을 넘겨도 협상은 표결 날까지 이어진다 — 원안 자동 부의는 형식이고 테이블이 닫히지 않는다(실제로 가장 흔한 길).
   * 그 끝에 합의하면 lateAgreedEffects(없으면 agreedEffects).
   */
  lateTalks?: boolean;
  lateAgreedEffects?: Effect[];
  /** 기한 전에는 상대 AI가 더 받아야 합의한다 — 문턱 agreeShare + aiHoldout (버티기). 기한이 지나면 agreeShare로 */
  aiHoldout?: number;
  /** 여당 주도 처리 — 여당에 */
  soloEffects: Effect[];
  failedEffects: Effect[];
}

export interface BudgetState {
  /** 합의안에 올라간 항목 id */
  table: string[];
  /** 진영별 쪽지를 넣은 권역 */
  notes: Record<Side, string[]>;
  moves: Record<Side, number>;
  /** 기한을 넘겨 원안이 자동 부의됨 — 테이블이 닫힌다(lateTalks면 표결 날까지 협상 계속) */
  late?: boolean;
  onTime?: boolean;
  result?: 'agreed' | 'solo' | 'failed';
  /** 본회의 표결 — 그날(밤) 찬성·반대 (표결 장면용) */
  vote?: { day: number; yes: number; no: number };
}

/** 장 진행 상태 */
export interface ChapterState {
  index: number;
  startDay: number;
  /** 이번 장에 적용 중인 규칙 (장 규칙 + 고른 방향) */
  rules?: ChapterRules;
  /** 막간: 방금 끝난 장의 결산 */
  report?: ChapterReport;
  /** 지금까지 고른 방향 (장 순서대로) */
  picks: Record<Side, string>[];
}

export interface ChapterReport {
  index: number;
  goals: Record<Side, { text: string; met: boolean; rewardText?: string }[]>;
}

export interface Difficulty {
  /** 상대 AI가 하루에 더 쓰는 일반 행동 수 (기본 0) */
  aiExtraMoves?: number;
  /** 밤마다 협력정당 관계가 이만큼 식는다 — 긴 회기에서 협력은 공짜가 아니다 (기본 0) */
  allyDecay?: number;
  /** 예상 표를 ±n표 범위로만 보여 준다 (정확한 표 계산은 숨김) */
  forecastFog?: number;
  /** 선택지 효과 미리보기를 끈다 — 설정 토글도 숨김 */
  lockEffects?: boolean;
  /**
   * 시계 모드 안개 — 흐름 막대의 숫자 대신 「낮음·중간·높음」, 성공 가능성은 말로만(%) 없이,
   * 말을 고를 때 「지금 여론이 반긴다/꺼린다」 칩을 숨기고, 국민 반응 기록도 숫자 없이 말로.
   * 의석 수(재석)는 그대로 보인다 — 그 밤에도 셀 수 있던 것.
   */
  nightFog?: boolean;
}

/** ── 난이도 모드 ── student(초등 6학년 눈높이) / standard(기본) / adult(심화) */
export type GameMode = 'student' | 'standard' | 'adult';

export interface GlossaryTerm {
  term: string;
  meaning: string;
}

export interface TutorialPage {
  glyph: string;
  title: string;
  /** 문단들. **굵게** 표시를 쓸 수 있다 */
  body: string[];
}

/** id로 찾는 콘텐츠 묶음 — 모드 오버레이가 고르고(include)·고치고(patch)·더한다(add) */
export type ModeCollection = 'bills' | 'actions' | 'events' | 'endings' | 'issues' | 'talks' | 'roles' | 'epilogue';

/**
 * 모드 오버레이 — 기본 시나리오와 다른 점만 적는다 (src/data/scenarios/<id>/modes/<mode>.json).
 * 적용 순서: set → include → patch → add. patch는 깊은 병합이며, 객체 배열은 같은 자리끼리 병합하고
 * 문자열·숫자 배열은 통째로 바꾼다.
 */
export interface ModeOverlay {
  mode: GameMode;
  /** 시나리오 최상위 값을 덮어쓴다 (days·apPerDay·summary·sideIntro·media 등) — 깊은 병합 */
  set?: Record<string, unknown>;
  /** 남길 id 목록. 빈 배열이면 그 묶음을 끈다 */
  include?: Partial<Record<ModeCollection, string[]>>;
  /** id별 고칠 내용 */
  patch?: Partial<Record<ModeCollection, Record<string, Record<string, unknown>>>>;
  /** 새로 더할 항목 */
  add?: Partial<Record<ModeCollection, { id: string }[]>>;
  glossary?: GlossaryTerm[];
  questions?: string[];
  forceEffects?: boolean;
  tutorial?: TutorialPage[];
  /** 시계 모드 판(night 블록)을 고친다 — 같은 규칙(set → include → patch → add) */
  night?: NightOverlay;
}

export type NightCollection = 'places' | 'tracks' | 'flows' | 'beats' | 'actions';

export interface NightOverlay {
  set?: Record<string, unknown>;
  include?: Partial<Record<NightCollection, string[]>>;
  patch?: Partial<Record<NightCollection, Record<string, Record<string, unknown>>>>;
  add?: Partial<Record<NightCollection, { id: string }[]>>;
}

/** ── 시계 모드 ── 시각은 "HH:MM". 자정을 넘기면 다음 날로 본다(시작 시각보다 이르면 +24h) */
export interface NightPlace {
  id: string;
  label: string;
  glyph: string;
  /** 이 장소의 분위기 한 줄 */
  blurb: string;
  /** 이 장소에서 「지켜본다」 대신 쓰는 말 (예: 의석에서 자리를 지킨다). 없으면 「상황을 지켜본다」 */
  waitLabel?: string;
}

export interface NightTrack {
  id: string;
  label: string;
  start: number;
  max: number;
  /** 단위 (명·% 등). 없으면 게이지 */
  unit?: string;
  /** 기록 한 줄에 쓸 짧은 이름 (예: 국민 반응 — 여론 +5) */
  short?: string;
  /** 이 값(from)을 넘어 늘어나는 몫은 scale배만 — 현실적인 상한(예: 당사에 남은 여당 의원) */
  softCap?: { from: number; scale: number };
  /** 높을수록 플레이어에게 나쁜 트랙 */
  bad?: boolean;
  /** 화면에 숫자를 보여주지 않음 (엔딩에서 공개) */
  hidden?: boolean;
  /** 이 역할 플레이어 화면에만 보임 */
  roles?: string[];
  /** 무엇을 뜻하는지 한 줄 */
  desc: string;
}

/** 분당 변화 = perMinute + Σ coef × 트랙 값 (0 미만이면 0). 정해진 시각·조건에서만 흐른다 */
export interface NightFlow {
  /** 모드 오버레이에서 고칠 때만 필요 */
  id?: string;
  track: string;
  perMinute: number;
  mods?: { track: string; coef: number }[];
  from?: string;
  until?: string;
  when?: Condition[];
  /** 이 진영 플레이어 판에서만 */
  sides?: Side[];
  /** 이 역할 플레이어 판에서만 */
  roles?: string[];
}

export interface NightChoice {
  label: string;
  /** 고른 뒤 한 줄 (기록에 남음) */
  reply?: string;
  /** 이 선택에 드는 시간(분) */
  minutes?: number;
  effects: Effect[];
  /** 선 넘는 선택 */
  outOfProcedure?: boolean;
}

/** 정해진 시각(at) 또는 조건(when)이 되면 한 번 터지는 장면. choices가 있으면 시계를 멈추고 묻는다 */
export interface NightBeat {
  id: string;
  at?: string;
  when?: Condition[];
  title: string;
  /** 본문 — 역할 id → 진영 → both 순으로 찾는다 */
  body: Partial<Record<string, string>>;
  /** 터질 때 바로 적용 (선택과 무관) */
  effects?: Effect[];
  /** 선택지 — 역할 id → 진영 순으로 찾는다 */
  choices?: Partial<Record<string, NightChoice[]>>;
  /** 이 진영 플레이어 판에서만 */
  sides?: Side[];
  /** 이 역할 플레이어 판에서만 */
  roles?: string[];
  /** 뉴스 속보처럼 크게 */
  breaking?: boolean;
}

/** 행동 안의 고를 거리 — 예: SNS에 무엇을 올릴까. 내용에 따라 반응(효과·성공 확률)이 다르다 */
export interface NightActionOption {
  label: string;
  /** 이 조건일 때만 고를 수 있다 — 예: 그 장면을 겪었을 때(flags.seen_<장면>), 그 장면에서 고른 것(flags.beat_<장면> == 번호), 해낸 행동(flags.did_<행동>) */
  when?: Condition[];
  /** 어떤 글·행동인지 한 줄 */
  description?: string;
  effects: Effect[];
  odds?: number;
  oddsMods?: { track: string; coef: number }[];
  /** 결과 한 줄 (기록) */
  text?: string;
  failText?: string;
  failEffects?: Effect[];
}

export interface NightAction {
  id: string;
  /** 쓸 수 있는 진영 (없으면 양쪽) */
  sides?: Side[];
  /** 쓸 수 있는 역할 (없으면 모두) */
  roles?: string[];
  label: string;
  /** 카드에 쓰는 한 줄 (없으면 description). 전체 설명은 고를 거리 창에 */
  brief?: string;
  description: string;
  minutes: number;
  /** 이 장소에서만 */
  places: string[];
  requires?: Condition[];
  effects: Effect[];
  /** 성공 확률 — 기본값 odds, 트랙에 따라 보정 (oddsMods) */
  odds?: number;
  oddsMods?: { track: string; coef: number }[];
  failText?: string;
  failEffects?: Effect[];
  /** 결과 한 줄 (기록) */
  text?: string;
  /** 한 판에 쓸 수 있는 횟수 */
  limit?: number;
  /** 한 번 쓰면 이만큼(분) 지나야 다시 쓸 수 있다 — 같은 카드를 잇달아 누르지 않게 */
  cooldown?: number;
  /** 고를 거리 — 있으면 누를 때 하나를 고른다. 효과·확률·결과는 고른 것을 따른다 */
  options?: NightActionOption[];
  /** 같은 고를 거리를 되풀이하면 반응(효과의 delta)이 이 배율씩 줄어든다 (예: 0.5 → 1, 0.5, 0.25…) */
  fade?: number;
  outOfProcedure?: boolean;
}

export interface NightConfig {
  start: string;
  /** 이 시각까지 표결이 없으면 무산 */
  end: string;
  places: NightPlace[];
  /** 시작 장소 — 역할 id 또는 진영으로 */
  startPlace: Partial<Record<string, string>>;
  tracks: NightTrack[];
  flows: NightFlow[];
  beats: NightBeat[];
  actions: NightAction[];
  /** 언제든 할 수 있는 「지켜본다」 — 시간만 흘려보냄 */
  waitMinutes: number;
  vote: {
    title: string;
    /** 이 트랙들의 합이 본회의장 재석 = 찬성 */
    present: string[];
    needed: number;
    /** 개의 조건 */
    requires: Condition[];
    /** 가결 순간 플레이어가 이 장소에 있으면 「표결에 참여」 (flags.inVote) */
    place: string;
    /** 표결에 참여했을 때 기록에 남는 한 줄 */
    playerText?: string;
  };
  fail: { track: string; at: number; text: string };
  /**
   * 가결 뒤에도 밤이 이어지는 역할 — 표결은 기록만 하고(flags.votePassed) 계속,
   * goal 조건이 채워지면 그 결과로 끝, end 시각이 되면 timeout.
   */
  extend?: {
    roles: string[];
    end: string;
    timeoutText: string;
    goal: { when: Condition[]; result: string; text: string };
    /** 가결 뒤 「지켜본다」 한 번에 흐르는 분 — 없으면 waitMinutes */
    waitMinutes?: number;
  }[];
  /** 시간이 다 됐을 때 기록 */
  timeoutText: string;
  /**
   * 국민 반응 — 플레이어의 말(글·인터뷰·발언)이 `track`(여론)을 움직이면 그 순간 기록에
   * 「국민 반응 — 여론 +5 · 국회 앞 시민 +6」처럼 숫자로 남긴다. `also`는 함께 보여 줄 트랙.
   * 같은 카드라도 무슨 말을 하느냐에 따라 반응이 다르다. 진영 불문 같은 규칙.
   */
  reaction?: { track: string; also?: string[] };
}

export interface NightState {
  /** 시작부터 흐른 분 */
  clock: number;
  place: string;
  tracks: Record<string, number>;
  beatsSeen: string[];
  /** 시계를 멈추고 답을 기다리는 장면들 */
  pending: string[];
  used: Record<string, number>;
  /** 행동을 마지막으로 쓴 시각(분) — cooldown 계산용. 예전 저장에는 없을 수 있다 */
  lastAt?: Record<string, number>;
  /** passed · sealed · timeout, 또는 이어지는 역할의 목표 결과(extend.goal.result) */
  result?: string;
  /** 표결 시각(분) */
  votedAt?: number;
  vote?: { yes: number; needed: number };
  /** 플레이어가 고른 것과 그 자리에서 움직인 트랙 — 「방금 한 일」과 엔딩의 「내 선택이 바꾼 것」. 예전 저장에는 없을 수 있다 */
  picks?: NightPick[];
}

/** 행동 하나 또는 장면 선택 하나 — 흐름(flows)이 아니라 그 선택 자체가 움직인 몫만 */
export interface NightPick {
  /** 고른 시각(분) */
  at: number;
  label: string;
  /** 트랙 id → 변화량 (0은 뺀다) */
  deltas: Record<string, number>;
  /** 행동이 뜻대로 됐는지 (장면 선택은 늘 true) */
  ok: boolean;
  /** 선 넘는 선택 */
  line?: boolean;
}

/** 법안에 대한 진영의 방침 — 당 대표·대통령일 때 동료(원내)는 이 방침대로만 움직인다 */
export type BillStance = 'push' | 'amend' | 'hold' | 'block' | 'watch' | 'support';

export interface BriefChoice {
  label: string;
  /** 내가 하는 말 */
  say?: string;
  stance: BillStance;
  /** 중도층 반응 따라가기: 중도 신뢰 += centristFollow × 법안의 중도 반응. 인기 법안을 밀면 +, 막으면 − */
  centristFollow?: number;
  /** 이 방침이면 원내가 어떻게 움직이는지 한 줄 */
  hint?: string;
  /** 경로의 $bill은 보고하는 법안 id로 바뀐다 */
  effects: Effect[];
  /** 중도 반응이 이 값 이상인 법안에서만 고를 수 있다 (예: 민생 법안 공동 처리) */
  minStance?: number;
}

export interface BriefingConfig {
  /** 보고하러 오는 사람 (당적 없는 역할은 role.aide) */
  who: { title: string };
  /** 첫마디 — {honorific} {bill} 치환 */
  opening: string[];
  choices: BriefChoice[];
}

export interface AideConfig {
  /** 측근 직함 */
  title: string;
  /** 일정 목록에 보이는 첫마디 */
  greeting: string;
}

/** 다음 총선 결과 등급 — 1당 의석 기준 */
export type SeatTier = 'twoThirds' | 'threeFifths' | 'majority' | 'plurality';

/** 에필로그 컷·자막 조건 — 모두 플레이어 시점(나/상대)으로 쓴다 */
export interface EpilogueWhen {
  /** 다음 총선 1당이 나의 진영인가 */
  winner?: 'me' | 'them';
  /** 두 당 의석 차가 근소한가 */
  close?: boolean;
  tier?: SeatTier[];
  quadrant?: Quadrant[];
  /** 당적 없는 인물(대통령 등)로 플레이했는가 */
  nonpartisan?: boolean;
  /** 내 진영 의석이 지금보다 늘었나·줄었나·그대로인가 */
  trend?: SeatTrend[];
}

export type SeatTrend = 'up' | 'down' | 'same';

export interface EpilogueLine {
  /** 치환: {me} {them} {winner} {loser} {winnerSeats} {loserSeats} {others} {margin} {mySeats} {myDelta}(늘거나 준 의석 수) {nowSeats}(지금 의석) {title}. 조사: {me|은} 처럼 받침 있는 형태를 적으면 자동 선택 */
  text: string;
  when?: EpilogueWhen;
}

export interface EpilogueShot {
  id: string;
  /** 그림 슬롯 이름. `{side}`는 플레이어 진영(ruling/opposition)으로 바뀐다. 없으면 id */
  art?: string;
  /** 이미지 브리프. `{party}` `{color}`는 진영별 슬롯에서 정당 이름·색으로 바뀐다 */
  brief: string;
  when?: EpilogueWhen;
  /** 이 컷에서 의석 수를 공개 */
  reveal?: boolean;
  lines: EpilogueLine[];
}

export interface EpilogueOutcome {
  winner: Side;
  loser: Side;
  tier: SeatTier;
  close: boolean;
  margin: number;
}

export type BillStatus =
  | 'pending'
  | 'scheduled'
  | 'filibuster'
  | 'passed'
  | 'withheld';

export interface BillState {
  status: BillStatus;
  /** false면 아직 보고되지 않아 서류철에 없다 (어느 진영도 다룰 수 없음) */
  known?: boolean;
  /** 보고 때 정한 플레이어 진영의 방침 */
  stance?: BillStance;
  amended: boolean;
  /** 이 법안에 수정안을 이미 낸 진영 — 거부되면 같은 진영은 다시 낼 수 없다 */
  amendTried?: Side[];
  passedDay?: number;
  challenged?: boolean;
  struck?: boolean;
  forced?: boolean;
  /** 면담 등으로 움직인 이 법안의 표 (+찬성 / −이탈). 법안·종결 표결에 더해진다 */
  support?: number;
  /** 상임위 단계 (0=첫 단계, stages.length=본회의 부의 가능). 상임위 장치가 있을 때만 */
  stage?: number;
  /** 심사가 묶인 남은 날 */
  hold?: number;
  /** 지금 묶어 둔 수단 id */
  holdBy?: string;
  /** 이 법안에 이미 쓴 한 번짜리 수단 */
  used?: string[];
  /** 야당 다수가 찬성해 함께 처리했다 — 성과·중도 신뢰를 양쪽이 나눈다 */
  coPassed?: boolean;
  /** 야당 플레이어가 정한 표결 방식 — true면 퇴장(`Scenario.walkout`) */
  walkout?: boolean;
  /** 본회의에 올릴 수 있는 채로 아침을 맞은 날 수 (`Scenario.autoAgenda`) */
  readyDays?: number;
  /** 상임위에서 마지막으로 한 단계 나아간 날 (숙려: 하루 한 단계) */
  movedDay?: number;
  /** 지금 단계에서 묶이지 않고 보낸 밤 */
  waited?: number;
  /** 신속처리안건: 이 날 아침 자동으로 본회의에 부의 */
  fastTrackDay?: number;
}

export interface PartyState extends PartyConfig {
  gauges: Gauges;
}

export type Phase = 'prologue' | 'morning' | 'strategy' | 'evening' | 'interlude' | 'ended';

export interface LogEntry {
  day: number;
  /** 시계 모드: 그 일이 일어난 시각(분) */
  at?: number;
  side?: Side;
  text: string;
  tone?: 'good' | 'bad' | 'neutral';
  /** 플레이어 편 동료(AI)가 한 일 */
  byTeammate?: boolean;
  /** 막후 일 (의원 접촉 등) — 저녁 뉴스 머리기사로 쓰지 않는다 */
  offRecord?: boolean;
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
  /** 반대 (표결 장면 표시용 — 예전 저장에는 없다) */
  no?: number;
  /** 재석 (퇴장이 있으면 재적보다 적다) */
  present?: number;
  needed: number;
  passed: boolean;
  breakdown: { ruling: number; ally: number; independent: number; opposition: number; defectors: number; swing?: number };
}

/**
 * 플레이어가 한 결정 하나와 그 자리에서 바뀐 것 — 결산·결말의 「나의 선택 → 결과」.
 * 화면(store)이 결정마다 채우는 표시용 기록이고, 엔진 규칙은 읽지 않는다.
 */
export interface ChoiceNote {
  day: number;
  /** 아침 사건 / 법안 보고 / 행동 / 이슈 대응 / 면담 / 탄핵소추(사유·발의·표결·변론) / 돌발·요청 / 의원 접촉 / 유세 */
  kind: 'event' | 'brief' | 'act' | 'issue' | 'talk' | 'case' | 'surprise' | 'visit' | 'campaign' | 'meeting' | 'budget' | 'hearing' | 'scandal' | 'promise' | 'plan';
  /** 고른 것 */
  title: string;
  /** 무엇에 대한 선택이었나 (사건 제목·법안 이름·면담 상대) */
  about?: string;
  /** 법안에 대한 선택이면 그 법안 — 결과(가결·보류…)를 이어 보여 준다 */
  billId?: string;
  /** 그 자리에서 바뀐 수치 — 큰 것부터 몇 개 (good: 나에게 유리) */
  chips: { label: string; delta: number; good: boolean }[];
  /** 나에게 얼마나 유리했나(+)·불리했나(−) — 결말에서 「크게 움직인 선택」을 고를 때 */
  score: number;
}

export interface GameState {
  /** 나의 선택 기록 (화면이 채움, 없을 수 있음) */
  journal?: ChoiceNote[];
  scenarioId: string;
  /** 난이도 모드 (없으면 standard) */
  mode?: GameMode;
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
  /** 일반 행동을 지난 며칠 동안 쓴 횟수 — 되풀이하면 효과가 줄고 역풍 확률이 오른다 */
  usedCount?: Record<string, number>;
  /** 아침 사건에서 고른 것 (최근 것부터 몇 개만 남긴다) */
  eventsMade?: EventRecord[];
  /** 행동별 마지막으로 쓴 날·쓴 횟수 (cooldown·maxUses 판정, 일반 행동 외에도) */
  lastUsed?: Record<string, number>;
  uses?: Record<string, number>;
  flags: Record<string, boolean | number>;
  currentEventId?: string;
  /** 오늘 아침 보고를 기다리는 법안 (아침 사건 다음, 전략 회의 전) */
  briefs?: string[];
  seenEvents: string[];
  log: LogEntry[];
  headlines: string[];
  votes: VoteRecord[];
  /** 진행 중인 뉴스 이슈 */
  issues: ActiveIssue[];
  covertOps: CovertOp[];
  /** 끝낸 면담 */
  talksDone: string[];
  /** 방금 끝낸 면담 — 고른 길과 성공 여부 (UI가 마지막 대답을 보여 줌) */
  lastTalk?: { id: string; path: number[]; ok: boolean };
  /** 참석해서 열린 회의 장면 (고를 때까지 다른 일은 못 한다) */
  meeting?: { slotId: string; sceneId: string; at: number };
  /** 이번 판에 본 회의 장면 */
  seenScenes?: string[];
  rngState: number;
  /** 판을 시작한 시드 — 같은 판인지 알아보는 데 쓴다 */
  seed?: number;
  /** 시계 모드 상태 */
  night?: NightState;
  /** 장 구조 상태 (시나리오에 chapters가 있을 때) */
  chapter?: ChapterState;
  /** 시간 모드: 오늘의 시계 (전략 회의 동안) */
  clock?: DayClock;
  /** 진행 중이거나 끝난 의혹 */
  scandals?: ScandalState[];
  /** 상임위 상태 — 위원장 배분 */
  committee?: CommitteeState;
  /** 서장에서 고른 진영별 우선 법안 */
  priorities?: Partial<Record<Side, string[]>>;
  /** 돌발 감독 상태 */
  director?: DirectorState;
  /** 플레이어가 사건·돌발·요청에서 고른 것 (최근 몇 개) — SNS 「내 선택 알리기」 재료 */
  said?: { day: number; title: string; label: string; tone?: string }[];
  /** 여론의 결 — 정당마다 마지막으로 한 말의 결과 날 */
  lastTone?: Record<string, { tone: string; day: number }>;
  /** 여론의 결 — 정당마다 오늘 받은 반기는 반응 수 */
  fitsToday?: Record<string, { day: number; n: number }>;
  /** 의원 명부 상태 */
  members?: Record<string, MemberState>;
  /** 약속 장부 */
  promises?: PromiseEntry[];
  /** 재보궐선거 */
  byElection?: ByElectionState;
  /** 예산 정국 */
  budget?: BudgetState;
  hearing?: HearingState;
  impeachCase?: CaseState;
  /** 장면 진행 — 오늘 몇 번째 장면까지 골랐나 */
  scene?: { day: number; step: number; done?: string[] };
  election?: ElectionState;
  /** 재적 — 총선으로 바뀐 뒤 (없으면 시나리오 totalSeats) */
  totalSeats?: number;
  /** 판이 진행되며 쌓인 권역 판세 (+ 여당) — 예산·쪽지 등 */
  regionLean?: Record<string, number>;
  /** 시나리오 softCap.from (판 시작 때 복사) */
  softCap?: number;
  /** softCap 곡선 지수(기본 1) */
  softCapPower?: number;
  /** 시나리오 softFloor.from (판 시작 때 복사) */
  softFloor?: number;
  softFloorPower?: number;
  /** softCap으로 줄어든 효과의 소수점 이월분(경로별) */
  softCarry?: Record<string, number>;
  dayStart?: Record<Side, Gauges>;
  ending?: EndingResult;
}

export type Command =
  | { type: 'chooseEvent'; index: number }
  | { type: 'act'; actionId: string; billId?: string; option?: string }
  | { type: 'respondIssue'; issueId: string; index: number }
  | { type: 'talk'; talkId: string; path: number[] }
  | { type: 'brief'; billId: string; index: number }
  | { type: 'endStrategy' }
  | { type: 'nextDay' }
  | { type: 'chooseTransition'; index: number }
  | { type: 'attend'; slotId: string }
  | { type: 'meeting'; index: number }
  | { type: 'visit'; memberId: string; approach: string; billId?: string; promiseKind?: string }
  /** 보좌진에게 의원 위치 묻기 (의원회관 장치) */
  | { type: 'askAide'; memberId: string }
  /** 시간 모드: 일 없이 다른 장소로 옮겨 가기 */
  | { type: 'walk'; place: string }
  | { type: 'keepPromise'; promiseId: string }
  | { type: 'campaign'; region: string }
  | { type: 'budget'; askId: string; put: boolean }
  | { type: 'budgetNote'; region: string }
  | { type: 'hearingProbe'; nomineeId: string; doubtId: string }
  | { type: 'hearingFocus'; nomineeId: string; doubtId: string }
  | { type: 'hearingReport'; nomineeId: string; adopt: boolean }
  | { type: 'hearingDecide'; nomineeId: string; appoint: boolean }
  | { type: 'impeach'; nomineeId: string }
  | { type: 'inquiry'; nomineeId: string }
  | { type: 'walkout'; billId: string; on: boolean }
  | { type: 'impeachRally' }
  | { type: 'caseDraft'; groundId: string; on: boolean }
  | { type: 'caseProbe'; groundId: string }
  | { type: 'scene'; sceneId: string; index: number }
  | { type: 'caseFile' }
  | { type: 'caseCall' }
  | { type: 'caseDelay' }
  | { type: 'caseArgue'; groundId: string }
  | { type: 'answerSurprise'; index: number }
  | { type: 'scandal'; arcId: string; option: string }
  | { type: 'prologue'; priorities: string[]; chair: number }
  | { type: 'nightAct'; actionId: string; option?: number }
  | { type: 'nightWait' }
  | { type: 'nightChoose'; index: number };

/** 상임위 단계 하나 */
export interface CommitteeStage {
  id: string;
  label: string;
  /** 이 단계를 맡는 위원장 자리 (CommitteeState.chairs의 키) */
  chair: string;
}

export interface CommitteeRules {
  stages: CommitteeStage[];
  /** 위원장 자리 이름 */
  chairs: Record<string, string>;
  /** 위원장 자리의 처음 주인 (서장이 없거나 결정 전) */
  startChairs: Record<string, Side>;
  /** 법안별 시작 단계 (없으면 0) */
  start?: Record<string, number>;
  /** 이 진영이 낸 법안 — 밤마다 묶이지 않으면 저절로 나아간다 */
  autoFor: Side;
  /** 위원장이 상대 진영인 단계는 묶이지 않아도 이만큼의 밤이 지나야 나아간다 (기본 1 = 위원장 상관없음) */
  slowNights?: number;
}

/** 상임위 행동 세부 */
export interface CommitteeMove {
  /** 쓸 수 있는 단계 id (없으면 모든 단계) */
  stages?: string[];
  /** 이 단계 위원장이 누구여야 하나 */
  chair?: 'self' | 'other';
  /** 특정 위원장 자리가 누구여야 하나 (예: 법사위 우회는 소관 상임위원장이 우리, 법사위원장이 상대) */
  chairs?: Record<string, 'self' | 'other'>;
  /** 지금 단계에서 묶이지 않고 이만큼 밤을 보낸 뒤에만 */
  minWaited?: number;
  /** 묶인 법안에도 쓸 수 있다 (묶임을 푼다) */
  ignoreHold?: boolean;
  /** 이 수단으로 묶여 있을 때만 */
  ifHeldBy?: string[];
  /** 한 단계가 아니라 본회의 부의까지 */
  toEnd?: boolean;
  /** 신속처리: 며칠 뒤 아침에 자동 부의 (그동안 묶임 무시) */
  fastTrack?: number;
  /** hold: 며칠 묶나 */
  days?: number;
  /** 법안마다 한 번만 */
  once?: boolean;
}

export interface CommitteeState {
  chairs: Record<string, Side>;
}

export interface PrologueChoice {
  id: string;
  label: string;
  desc: string;
  effects: Effect[];
}

export interface PrologueOutcome {
  ruling: string;
  opposition: string;
  chairs: Record<string, Side>;
  text: string;
  effects?: { ruling?: Effect[]; opposition?: Effect[] };
}

export interface PrologueConfig {
  title: string;
  intro: Record<Side, string>;
  priorities: {
    count: number;
    text: Record<Side, string>;
    /** 우선 법안의 성과 가중치 배율 */
    weight: number;
    /** 회기 끝에 놓친 우선 법안 하나마다 */
    miss: Effect[];
  };
  chairs: {
    text: Record<Side, string>;
    choices: Record<Side, PrologueChoice[]>;
    outcomes: PrologueOutcome[];
  };
}

// ── 장면 진행 ──

/** 장면 속 한 줄 — who가 없으면 지문(서술) */
export interface SceneLine {
  who?: string;
  text: string;
}

export interface SceneOption {
  label: string;
  /** 고른 뒤 이어지는 반응 — 상대의 말과 지문 */
  reply?: SceneLine[];
  /** 선택지 아래 한 줄 — 무엇을 얻고 잃는지 */
  hint?: string;
  /** 위험한 선택 표시 */
  risk?: boolean;
  /** 이 선택지가 보이는 조건 (`scene.gap` 같은 계산값도 쓸 수 있다) */
  when?: Condition[];
  /** 차례로 실행할 명령 — 하나라도 통하지 않으면 선택지가 숨는다. 비우면 「넘어간다」 */
  do: Command[];
}

export interface SceneDef {
  id: string;
  /** 하루 중 몇 번째 장면인가 (0부터) — 차례로 나오는 장면 */
  slot?: number;
  /** 고르는 장면 — 그날 할 수 있는 일 목록에 나오고, 플레이어가 골라 들어간다 (행동력을 쓴다) */
  menu?: boolean;
  /** 목록에 보이는 한 줄 — 누구를 만나 무엇을 하는가 */
  blurb?: string;
  /** 장소·때 */
  place?: string;
  /** 장면의 대화·지문 (선택지 앞) */
  lines?: SceneLine[];
  roles?: string[];
  when?: Condition[];
  /** 장면 머리 — 「낮」 「밤」 같은 때 */
  kicker?: string;
  title: string;
  /** 보좌관이 하는 말. {gap} {yes} {needed} {nights} 등 계산값 틀 */
  text: string;
  options: SceneOption[];
}

export interface ScenesConfig {
  /** 장면 진행으로 하는 역할 (없으면 모두) */
  roles?: string[];
  /** 장면 진행으로 하는 날 [부터, 까지] (없으면 전부) */
  days?: [number, number];
  /** 하루 장면 수 (차례로 나오는 장면) */
  slots: number;
  /** 이 날들은 「고르는 장면」으로 — 그날 할 일을 플레이어가 고른다 [부터, 까지] */
  menuDays?: [number, number];
  /** 하루를 여는 지문 — 조건이 맞는 첫 줄 */
  intros?: { when?: Condition[]; text: string }[];
  /** 한 장면에 보여 줄 선택지 수 (기본 4, 「넘어간다」 제외) */
  maxOptions?: number;
  list: SceneDef[];
}
