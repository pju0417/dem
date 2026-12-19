/**
 * 의원 명부 — 표를 숫자가 아니라 「사람」으로.
 * 의원마다 성향·원하는 것·하루 일정이 있다. 찾아가서(시간·이동) 설득하면 그 법안에 대한 입장이 바뀌고,
 * 바뀐 입장은 표결에 그대로 들어간다(swingOf). 약속으로 얻은 표는 장부에 남고, 못 지키면 돌아선다.
 */
import { chapterEndDay, sessionClosed } from './chapters';
import type {
  Bill, BillCategoryKey, GameState, MemberApproach, MemberConfig, MemberStance, MemberState, MemberTie, PartyRole, PromiseEntry, PromiseKind, Scenario, Side,
} from './types';
import { playerParty, playerRole } from './roles';
import regionData from '../data/regions.json';

/** 권역 이름 (시간 모드가 아니어서 clock.regions가 없을 때) */
const REGION_NAMES: Record<string, string> = Object.fromEntries(regionData.regions.map((r) => [r.id, r.name]));
import { Rng } from './rng';
import { applyEffects, otherSide } from './paths';
import { billById, log as logOn } from './actions';

/** 의원 접촉은 막후 일 — 기록엔 남지만 저녁 뉴스 머리기사는 아니다 */
function log(s: GameState, text: string, side?: Side, tone?: 'good' | 'bad' | 'neutral') {
  logOn(s, `👥 ${text}`, side, tone);
  s.log[s.log.length - 1].offRecord = true;
}
import { clamp } from './rules';
export { memberSwing } from './rules';
import { canSpend, hhmm, placeOf, REGION, spend, travelTime, type TimeCost } from './clock';

export const membersOn = (sc: Scenario) => !!sc.members?.length && !!sc.memberRules;

export const memberById = (sc: Scenario, id: string): MemberConfig | undefined => sc.members?.find((m) => m.id === id);

/** 이 진영의 「우리 편」 의원인가 (여당 쪽은 협력정당 포함) */
export const isOurs = (side: Side, party: PartyRole) => (side === 'ruling' ? party === 'ruling' || party === 'ally' : party === 'opposition');

/** 여당 진영(여당·협력정당)은 당론이 찬성, 나머지는 반대 쪽 */
const rulingBloc = (party: PartyRole) => party === 'ruling' || party === 'ally';

/** 이 진영이 이 의원에게 바라는 입장 — 우리 편이면 당론대로, 아니면 우리 쪽으로 */
export const wantedStance = (side: Side, party: PartyRole): MemberStance => (isOurs(side, party) ? 'line' : side === 'ruling' ? 'yes' : 'no');

// ── 설득 거리: 법안, 그리고 탄핵 정국의 소추안 표결(CASE) ──

/** 탄핵소추안 표결 — 의원 입장의 키 */
export const CASE = 'case';

const caseLive = (s: GameState) => !!s.impeachCase && (s.impeachCase.stage === 'draft' || s.impeachCase.stage === 'filed');

/** 지금 설득할 거리 (법안 id 또는 CASE) */
export function askTargets(sc: Scenario, s: GameState): { id: string; title: string }[] {
  const out = sc.bills.filter((b) => liveBill(s, b.id)).map((b) => ({ id: b.id, title: b.title }));
  if (sc.impeachCase && caseLive(s)) out.unshift({ id: CASE, title: `${sc.impeachCase.office} 탄핵소추안` });
  return out;
}

export const targetTitle = (sc: Scenario, id: string) => (id === CASE ? `${sc.impeachCase?.office ?? ''} 탄핵소추안` : billById(sc, id)?.title ?? id);

/** 이 거리에서 이 의원이 「우리 편」인가 — 소추안은 당이 같을 때만 */
export const oursOn = (side: Side, party: PartyRole, id: string) => (id === CASE ? party === side : isOurs(side, party));

/** 이 진영이 이 의원에게 바라는 입장 — 소추안은 소추 쪽이 찬성, 방어 쪽이 반대 */
export function wantOn(sc: Scenario, side: Side, party: PartyRole, id: string): MemberStance {
  if (id !== CASE) return wantedStance(side, party);
  if (party === side) return 'line';
  return side === sc.impeachCase!.prosecutor ? 'yes' : 'no';
}

/** 이 진영 쪽으로 기우는 정도 (+면 설득이 쉽다) */
function leanFor(sc: Scenario, m: MemberConfig, id: string, side: Side): number {
  if (id === CASE) return (side === sc.impeachCase!.prosecutor ? 1 : -1) * (m.caseLean ?? 0);
  const bill = billById(sc, id);
  return bill ? (side === 'ruling' ? 1 : -1) * leanOn(m, bill) : 0;
}

/** 소추안 처음 입장 — 소추 쪽 의원은 성향이 −면 고민, 방어 쪽은 +면 고민, 협력정당·무소속은 성향대로 */
function initialCaseStance(sc: Scenario, m: MemberConfig): MemberStance {
  const P = sc.impeachCase!.prosecutor;
  const l = m.caseLean ?? 0;
  if (m.party === P) return l <= -1 ? 'undecided' : 'line';
  if (m.party === 'ruling' || m.party === 'opposition') return l >= 1 ? 'undecided' : 'line';
  return l >= 1 ? 'yes' : l <= -1 ? 'no' : 'undecided';
}

/** 표로 셈 — 소추 쪽 의원이 반대로 돌면 −1, 방어 쪽이 찬성으로 돌면 +1(고민 중은 아직 당론대로), 협력정당·무소속은 찬성 +1·반대 −1 */
function caseVoteOf(sc: Scenario, party: PartyRole, st: MemberStance): number {
  const P = sc.impeachCase!.prosecutor;
  if (party === P) return st === 'no' ? -1 : 0;
  if (party === 'ruling' || party === 'opposition') return st === 'yes' ? 1 : 0;
  return st === 'yes' ? 1 : st === 'no' ? -1 : 0;
}

/** 의원 명부가 소추안 예상 찬성을 움직인 만큼 — 처음 입장에서 바뀐 것만 센다 */
export function caseMemberSwing(sc: Scenario, s: GameState): number {
  if (!sc.impeachCase || !s.members || !sc.members) return 0;
  let n = 0;
  for (const m of sc.members) {
    const now = s.members[m.id]?.stance[CASE] ?? initialCaseStance(sc, m);
    n += caseVoteOf(sc, m.party, now) - caseVoteOf(sc, m.party, initialCaseStance(sc, m));
  }
  return n;
}

/** 법안 분야 키 */
const catOf = (bill: Bill): BillCategoryKey => bill.category as BillCategoryKey;

/** 이 의원이 여당 쪽 법안에 기우는 정도 (−2~+2) */
export const leanOn = (m: MemberConfig, bill: Bill): number => m.lean[catOf(bill)] ?? 0;

/** 처음 입장 — 당과 성향이 크게 어긋나면 「고민 중」 */
function initialStance(m: MemberConfig, bill: Bill): MemberStance {
  const l = leanOn(m, bill);
  if (rulingBloc(m.party) ? l <= -2 : l >= 2) return 'undecided';
  return 'line';
}

export function initMembers(sc: Scenario, s: GameState) {
  if (!membersOn(sc)) return;
  s.members = {};
  for (const m of sc.members!) {
    const base = (side: Side) => m.rel?.[side] ?? (isOurs(side, m.party) ? 60 : 40);
    s.members[m.id] = {
      party: m.party,
      rel: { ruling: base('ruling'), opposition: base('opposition') },
      stance: {
        ...Object.fromEntries(sc.bills.map((b) => [b.id, initialStance(m, b)])),
        ...(sc.impeachCase ? { [CASE]: initialCaseStance(sc, m) } : {}),
      },
      metToday: [],
      visits: { ruling: 0, opposition: 0 },
    };
  }
  s.promises = [];
}

/** 이 법안에서 흔들리는 의원 — 고민 중이거나 당론과 다른 입장 */
export function wavering(sc: Scenario, s: GameState, billId: string): { m: MemberConfig; stance: MemberStance }[] {
  if (!s.members) return [];
  return sc.members!
    .map((m) => ({ m, stance: s.members![m.id].stance[billId] ?? 'line' }))
    .filter((x) => x.stance !== 'line');
}

// ── 이름 대신 부르는 말 ──

export function regionName(sc: Scenario, id: string): string {
  return sc.clock?.regions?.find((r) => r.id === id)?.name ?? REGION_NAMES[id] ?? id;
}

export const seniorityLabel = (n: number) => (n <= 1 ? '초선' : `${n}선`);

/** 「한결당 재선 · 충청 · 법사위」 */
export function memberLabel(sc: Scenario, m: MemberConfig): string {
  const party = sc.parties.find((p) => p.role === m.party)?.name ?? '';
  return `${party} ${seniorityLabel(m.seniority)} · ${regionName(sc, m.region)} · ${m.committee}`;
}

// ── 어디 있나 ──

/** 시드·날·의원으로 정해지는 수 (rng를 쓰지 않는다 — 들여다봐도 판이 바뀌지 않게) */
function hash(...xs: (number | string)[]): number {
  let h = 2166136261;
  for (const x of xs) {
    const str = String(x);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= 0x7c;
  }
  return h >>> 0;
}

/** 오늘 이 의원의 일정 (하루 변형 중 하나) */
export function memberDay(sc: Scenario, s: GameState, m: MemberConfig) {
  const variants = sc.memberRules!.schedules[m.schedule] ?? [[]];
  return variants[hash(s.seed ?? 0, s.day, m.id) % variants.length];
}

/** 이 시각 이 의원이 있는 곳 — 'transit'은 이동 중 */
export function memberPlace(sc: Scenario, s: GameState, m: MemberConfig, at: number): string {
  const b = memberDay(sc, s, m).find((x) => at >= x.from && at < x.to);
  const p = b?.place ?? 'annex';
  return p === 'region' ? REGION + m.region : p;
}

/** 이 시각 이 의원의 일정 한 칸 — 장소와 그 칸이 끝나는 시각 (일정 사이 빈 시간은 의원회관) */
export function memberBlock(sc: Scenario, s: GameState, m: MemberConfig, at: number): { place: string; until: number } {
  const day = memberDay(sc, s, m);
  const b = day.find((x) => at >= x.from && at < x.to);
  const raw = b ? b.place : 'annex';
  const until = b ? b.to : Math.min(...day.filter((x) => x.from > at).map((x) => x.from), 24 * 60 + 120);
  return { place: raw === 'region' ? REGION + m.region : raw, until };
}

// ── 의원회관과 보좌진 ──

export const annexOn = (sc: Scenario) => !!sc.clock && !!sc.memberRules?.annex;

/** 플레이어가 지금 이 의원이 어디 있는지 아는가 — 같은 곳에 있거나, 보좌진에게 물어 그 일정이 아직 안 끝났거나 */
export function whereKnown(sc: Scenario, s: GameState, m: MemberConfig): boolean {
  if (!annexOn(sc)) return true;
  if (!s.clock || !s.members) return false;
  const now = s.clock.now;
  if (memberPlace(sc, s, m, now) === s.clock.place) return true;
  const seen = s.members[m.id]?.seen;
  return !!seen && seen.day === s.day && now < seen.until;
}

/** 층별 방 — 지금 불이 켜져 있나(의원이 방에 있나)는 의원회관에 있을 때만 보인다 */
export function annexFloors(sc: Scenario, s: GameState): { floor: number; rooms: { m: MemberConfig; lit?: boolean }[] }[] {
  const a = sc.memberRules?.annex;
  if (!a || !sc.members) return [];
  const inside = s.clock?.place === a.place;
  const now = s.clock?.now ?? 0;
  return a.floors.map((floor) => ({
    floor,
    rooms: sc.members!
      .filter((m) => roomFloor(m) === floor)
      .sort((x, y) => (x.room ?? '').localeCompare(y.room ?? ''))
      .map((m) => ({ m, lit: inside ? memberPlace(sc, s, m, now) === a.place : undefined })),
  }));
}

/** 방 번호의 층 — 「512」 → 5, 「1003」 → 10 */
export const roomFloor = (m: MemberConfig) => (m.room ? Math.floor(Number(m.room) / 100) : 0);

export function canAskAide(sc: Scenario, s: GameState, memberId: string): boolean {
  const a = sc.memberRules?.annex;
  const m = memberById(sc, memberId);
  if (!a || !m || s.phase !== 'strategy' || !s.clock || !playerVisits(sc, s)) return false;
  if (whereKnown(sc, s, m)) return false;
  return canSpend(sc, s, { work: a.askMinutes, travel: 0, total: a.askMinutes });
}

/** 보좌진에게 묻기 — 전화 몇 통. 지금 있는 곳과 그 일정이 끝나는 시각을 안다(이동 중이면 다음 행선지까지) */
export function askAide(sc: Scenario, s: GameState, memberId: string): boolean {
  if (!canAskAide(sc, s, memberId)) return false;
  const a = sc.memberRules!.annex!;
  const m = memberById(sc, memberId)!;
  const from = s.log.length;
  const now = s.clock!.now + a.askMinutes;
  const b = memberBlock(sc, s, m, now);
  const next = b.place === 'transit' ? memberBlock(sc, s, m, b.until) : undefined;
  s.members![m.id].seen = { day: s.day, until: next ? next.until : b.until };
  const where = b.place === 'transit' ? `이동 중 — ${hhmm(b.until)}쯤 ${placeOf(sc, s, next!.place).name} 도착` : `${placeOf(sc, s, b.place).name} (${hhmm(b.until)}까지)`;
  log(s, `보좌진: ${memberLabel(sc, m)} 의원은 지금 ${where}`, s.playerSide);
  spend(sc, s, { work: a.askMinutes, travel: 0, total: a.askMinutes }, from);
  return true;
}

/** 지금 찾아가면 닿는가 — 도착했을 때도 같은 자리에 있어야 */
export function reachMember(sc: Scenario, s: GameState, m: MemberConfig, assumeKnown = false): { place: string; travel: number; ok: boolean; why?: string } {
  if (!sc.clock) return { place: '', travel: 0, ok: true }; // AP 모드: 어디 있든 닿는다
  const now = s.clock?.now ?? 0;
  const here = memberPlace(sc, s, m, now);
  if (!s.clock) return { place: here, travel: 0, ok: false, why: '시간 모드 아님' };
  if (!assumeKnown && !whereKnown(sc, s, m)) return { place: here, travel: 0, ok: false, why: '어디 계신지 모름 — 보좌진에게 물어보거나 의원회관에 가 보기' };
  if (here === 'transit') return { place: here, travel: 0, ok: false, why: '이동 중 — 연락이 닿지 않음' };
  const travel = travelTime(sc.clock!, s.clock.place, here);
  const later = memberPlace(sc, s, m, now + travel);
  if (later !== here) return { place: here, travel, ok: false, why: `도착 전(${hhmm(now + travel)})에 자리를 뜸` };
  return { place: here, travel, ok: true };
}

// ── 찾아가기 ──

export const approachById = (sc: Scenario, id: string): MemberApproach | undefined => sc.memberRules?.approaches.find((a) => a.id === id);

export const promiseKindsFor = (sc: Scenario, side: Side): PromiseKind[] => sc.memberRules?.promiseKinds[side] ?? [];

/** 약속하는 쪽(그 진영의 당 — 플레이어면 역할의 당)에서 본 의원과의 관계 */
export function tieOf(sc: Scenario, s: GameState, side: Side, m: MemberConfig): MemberTie {
  const party = side === s.playerSide ? playerParty(sc, s) : side;
  return m.party === party ? 'own' : m.party === 'independent' ? 'independent' : 'other';
}

/** 이 진영(플레이어면 그 역할)이 건넬 수 있는 약속 */
export function promiseKindsBy(sc: Scenario, s: GameState, side: Side): PromiseKind[] {
  const role = side === s.playerSide ? s.playerRole : undefined;
  return promiseKindsFor(sc, side).filter(
    (k) => (!k.roles || (!!role && k.roles.includes(role))) && !(role && k.excludeRoles?.includes(role)) && promiseDueDay(sc, s, k) !== undefined,
  );
}

/**
 * 지금 이 약속을 하면 며칠째까지 지켜야 하나. 건넬 수 없는 약속이면 undefined
 * (예산으로 지키는 약속인데 예산 정국이 없거나 표결이 끝났을 때).
 */
export function promiseDueDay(sc: Scenario, s: GameState, k: PromiseKind): number | undefined {
  if (k.keptBy === 'budget') {
    if (!sc.budget || !s.budget || s.budget.result || s.day > sc.budget.voteDay) return undefined;
    return sc.budget.voteDay;
  }
  if (k.dueChapters !== undefined) {
    if (!sc.chapters?.length || !s.chapter) return sc.days;
    const i = Math.min(s.chapter.index + k.dueChapters, sc.chapters.length - 1);
    return Math.max(s.day, chapterEndDay(sc, i));
  }
  return s.day + k.due;
}

/** 기한을 부르는 말 — 「3일째까지」, 「2장 끝(7일째)까지」, 「예산안 표결(15일째)까지」 */
export function dueLabel(sc: Scenario, k: PromiseKind | undefined, dueDay: number): string {
  if (k?.keptBy === 'budget') return `예산안 표결(${dueDay}일째)까지`;
  if (k?.dueChapters !== undefined && sc.chapters?.length) {
    const i = sc.chapters.findIndex((_, j) => chapterEndDay(sc, j) === dueDay);
    if (i >= 0) return `${i + 1}장 끝(${dueDay}일째)까지`;
  }
  return `${dueDay}일째까지`;
}

/** 기한이 이번 장을 넘어가는 약속인가 */
export const crossesChapter = (sc: Scenario, s: GameState, p: PromiseEntry) =>
  !!s.chapter && !!sc.chapters?.length && p.dueDay > chapterEndDay(sc, s.chapter.index);

/** 이 의원에게 건넬 수 있는 약속 — 다른 당 의원에게 우리 당 지도부 선거 지지를 약속할 수는 없다 */
export const promiseKindsOn = (sc: Scenario, s: GameState, side: Side, m: MemberConfig): PromiseKind[] => {
  const tie = tieOf(sc, s, side, m);
  return promiseKindsBy(sc, s, side).filter((k) => !k.to || k.to.includes(tie));
};

export function visitCost(sc: Scenario, s: GameState, m: MemberConfig, a: MemberApproach, assumeKnown = false): TimeCost {
  if (a.remote) return { work: a.minutes, travel: 0, total: a.minutes }; // 전화: 제자리에서
  const r = reachMember(sc, s, m, assumeKnown);
  return { work: a.minutes, travel: r.travel, total: a.minutes + r.travel, to: r.place };
}

/** 이 법안이 지금 설득할 거리가 되나 (보고된, 아직 처리 안 된 법안) */
export const liveBill = (s: GameState, billId: string) => {
  if (billId === CASE) return caseLive(s);
  const st = s.bills[billId];
  return !!st && !sessionClosed(s) && st.known !== false && (st.status === 'pending' || st.status === 'scheduled' || st.status === 'filibuster');
};

/** 이 의원에게 이 법안으로 할 말이 있나 — 이미 원하는 입장이면 없다 */
export const canAsk = (s: GameState, side: Side, memberId: string, billId: string) => {
  const ms = s.members?.[memberId];
  return !!ms && liveBill(s, billId) && (ms.stance[billId] ?? 'line') !== wantedStance(side, ms.party);
};

/** 이 의원에게 이 거리(법안·소추안)로 할 말이 있나 */
export const canAskOn = (sc: Scenario, s: GameState, side: Side, memberId: string, id: string) => {
  const ms = s.members?.[memberId];
  return !!ms && liveBill(s, id) && (ms.stance[id] ?? 'line') !== wantOn(sc, side, ms.party, id);
};

/** AP 모드: 플레이어가 직접 찾아가는가 (역할이 그 무대를 맡았을 때) */
export function playerVisits(sc: Scenario, s: GameState): boolean {
  if (sc.clock) return true;
  const role = playerRole(sc, s);
  return !role || role.controls.includes(sc.memberRules?.venue ?? 'assembly');
}

/** 설득·부탁의 성공 확률 */
export function visitChance(sc: Scenario, s: GameState, side: Side, m: MemberConfig, a: MemberApproach, billId?: string, promiseKind?: string): number {
  if (a.kind === 'chat') return 1;
  const ms = s.members![m.id];
  let p = a.base ?? 0.5;
  if (billId) {
    // 여당은 성향이 +일수록, 야당은 −일수록 쉽다 (소추안은 소추 쪽이 +일수록)
    p += 0.1 * leanFor(sc, m, billId, side);
    if ((ms.stance[billId] ?? 'line') === 'undecided') p += 0.1;
    if (oursOn(side, m.party, billId)) p += 0.15; // 우리 편을 당론으로 돌려세우는 건 더 쉽다
  }
  p += (ms.rel[side] - 50) / 200;
  p -= 0.06 * ms.visits[side];
  if (ms.metToday.includes(otherSide(side))) p -= 0.15;
  if (a.kind === 'promise') {
    const k = promiseKindsFor(sc, side).find((x) => x.id === promiseKind);
    p += k && k.want === m.wants ? 0.15 : -0.1;
  }
  return clamp(p, 0.05, 0.95);
}

/** 플레이어가 지금 이렇게 찾아갈 수 있나 */
/** 오늘 남은 전화 수 (제한이 없으면 Infinity) */
export function callsLeft(sc: Scenario, s: GameState, side: Side = s.playerSide): number {
  const per = sc.memberRules?.phone?.perDay;
  if (per === undefined) return Infinity;
  const used = Object.values(s.members ?? {}).filter((ms) => ms.calledToday?.includes(side)).length;
  return Math.max(0, per - used);
}

export function canVisit(sc: Scenario, s: GameState, memberId: string, approachId: string, billId?: string, promiseKind?: string, assumeKnown = false): boolean {
  if (s.phase !== 'strategy' || !membersOn(sc) || (sc.clock && !s.clock) || !playerVisits(sc, s)) return false;
  const m = memberById(sc, memberId);
  const a = approachById(sc, approachId);
  if (!m || !a) return false;
  const ms = s.members![m.id];
  if (ms.metToday.includes(s.playerSide)) return false;
  if (a.remote) {
    if (!sc.memberRules!.phone || a.kind === 'promise' || a.kind === 'bribe' || ms.calledToday?.includes(s.playerSide) || callsLeft(sc, s) <= 0) return false;
  } else if (!reachMember(sc, s, m, assumeKnown).ok) return false;
  if (a.kind !== 'chat') {
    if (!billId || !canAskOn(sc, s, s.playerSide, m.id, billId)) return false;
    if (a.kind === 'promise' && !promiseKindsOn(sc, s, s.playerSide, m).some((k) => k.id === promiseKind)) return false;
  }
  if (!sc.clock) return (a.ap ?? 1) <= s.ap;
  const c = visitCost(sc, s, m, a, assumeKnown);
  // 모른 채로 본다면(시뮬) 묻는 시간까지
  const ask = assumeKnown && !a.remote && !whereKnown(sc, s, m) ? sc.memberRules!.annex!.askMinutes : 0;
  return canSpend(sc, s, { ...c, total: c.total + ask });
}

/** 만나서 일어나는 일 (플레이어·AI 공통). 성공 여부를 돌려준다 */
function meet(sc: Scenario, s: GameState, side: Side, m: MemberConfig, a: MemberApproach, rng: Rng, billId?: string, promiseKind?: string): boolean {
  const ms = s.members![m.id];
  const who = memberLabel(sc, m);
  // 엇갈린 방문: 오늘 상대 진영이 먼저 다녀갔다
  const torn = !!sc.memberRules?.contested && ms.metToday.includes(otherSide(side));
  ms.metToday.push(side);
  if (a.effects?.length) applyEffects(s, a.effects, side);
  if (a.outOfProcedure) s.flags[`crossedLine_${side}`] = true;
  if (a.kind === 'chat') {
    ms.rel[side] = clamp(ms.rel[side] + (a.rel ?? 8));
    log(s, `${who} 의원과 ${a.label} — 관계 +${a.rel ?? 8}`, side);
    return true;
  }
  const id = billId!;
  const title = targetTitle(sc, id);
  const ok = rng.chance(visitChance(sc, s, side, m, a, billId, promiseKind));
  ms.visits[side] += 1;
  if (ok && torn) {
    // 먼저 만난 쪽 말도 들었다 — 마음은 흔들렸지만 확답은 없다. 약속도 아직 성립하지 않는다
    ms.stance[id] = 'undecided';
    ms.rel[side] = clamp(ms.rel[side] + (a.rel ?? 0));
    log(s, `${a.outOfProcedure ? '⚠ ' : ''}${who} ${a.remote ? '의원에게 📞' : '의원 찾아가'} ${a.label} — 「${title}」 "오늘 양쪽 말을 다 들었으니 좀 더 생각해 보겠습니다" (고민 중)`, side, 'neutral');
    return false;
  }
  if (ok) {
    const to = wantOn(sc, side, m.party, id);
    ms.stance[id] = to;
    ms.rel[side] = clamp(ms.rel[side] + (a.rel ?? 0));
    const turn = to === 'line' ? '당론으로 돌아섬' : to === 'yes' ? '찬성으로 돌아섬' : '반대로 돌아섬';
    log(s, `${a.outOfProcedure ? '⚠ ' : ''}${who} ${a.remote ? '의원에게 📞' : '의원 찾아가'} ${a.label} — 「${title}」 ${turn}`, side, 'good'); // 기록 어조는 찾아간 진영 기준 — 화면(toneFor)이 플레이어 기준으로 뒤집는다
    if (a.kind === 'promise') {
      const k = promiseKindsFor(sc, side).find((x) => x.id === promiseKind)!;
      const entry: PromiseEntry = {
        id: `p${s.day}-${m.id}-${side}`, side, memberId: m.id, kind: k.id, madeDay: s.day, dueDay: promiseDueDay(sc, s, k) ?? s.day + k.due, billId: id, state: 'open',
      };
      s.promises!.push(entry);
      if (side === s.playerSide) log(s, `약속 장부: 「${k.label}」 — ${dueLabel(sc, k, entry.dueDay)} 지켜야 함${k.keptBy === 'budget' ? ' (그 권역 사업이 예산에 반영되면 저절로 지킴)' : ''}`, side);
    }
  } else {
    ms.rel[side] = clamp(ms.rel[side] - 3);
    log(s, `${who} ${a.remote ? '의원에게 📞' : '의원 찾아가'} ${a.label} — 「${title}」 ${a.remote ? '확답 없이 통화를 끊음' : '확답 없이 돌아옴'}`, side, 'bad');
  }
  return ok;
}

/**
 * 전화를 직접 받나 — 관계가 기준 아래면 보좌진이 받고, 회의·방송·비공개 회동 중이면 못 받는다.
 * 플레이어는 받을지 미리 알 수 없다(위치를 모르면 회의 중인지도 모른다). rng를 쓰지 않는다.
 */
export function phoneAnswer(sc: Scenario, s: GameState, side: Side, m: MemberConfig): { ok: boolean; why?: 'rel' | 'busy' } {
  const ph = sc.memberRules?.phone;
  if (!ph) return { ok: false };
  if (s.members![m.id].rel[side] < ph.minRel) return { ok: false, why: 'rel' };
  const now = s.clock?.now ?? 0;
  if (sc.clock && ph.busyPlaces.includes(memberPlace(sc, s, m, now))) return { ok: false, why: 'busy' };
  return { ok: true };
}

/** 전화를 받지 않았다 — 보좌진이 메모를 받는다. 오늘 다시 걸 수 없고, 직접 찾아가는 건 된다 */
function memo(sc: Scenario, s: GameState, side: Side, m: MemberConfig, why: 'rel' | 'busy') {
  const ph = sc.memberRules!.phone!;
  const ms = s.members![m.id];
  ms.rel[side] = clamp(ms.rel[side] + ph.memoRel);
  const reason = why === 'busy' ? '자리에 안 계십니다(회의·일정 중)' : '지금 통화가 어렵다고 하십니다';
  log(s, `📞 ${memberLabel(sc, m)} 의원실 — 보좌진: "${reason}. 메모 남겨 드리겠습니다." (관계 +${ph.memoRel})`, side, 'neutral');
}

/** 플레이어의 찾아가기 — 이동·대화 시간을 쓴다 (전화면 제자리에서) */
export function visit(sc: Scenario, s: GameState, memberId: string, approachId: string, rng: Rng, billId?: string, promiseKind?: string): boolean {
  if (!canVisit(sc, s, memberId, approachId, billId, promiseKind)) return false;
  const m = memberById(sc, memberId)!;
  const a = approachById(sc, approachId)!;
  if (a.remote) {
    const ms = s.members![m.id];
    (ms.calledToday ??= []).push(s.playerSide);
    const cost = visitCost(sc, s, m, a);
    const from = s.log.length;
    const ans = phoneAnswer(sc, s, s.playerSide, m);
    if (ans.ok) meet(sc, s, s.playerSide, m, a, rng, billId, promiseKind);
    else memo(sc, s, s.playerSide, m, ans.why!);
    if (sc.clock) spend(sc, s, cost, from);
    else s.ap -= a.ap ?? 1;
    return true;
  }
  if (!sc.clock) {
    s.ap -= a.ap ?? 1;
    meet(sc, s, s.playerSide, m, a, rng, billId, promiseKind);
    return true;
  }
  const cost = visitCost(sc, s, m, a);
  const from = s.log.length;
  meet(sc, s, s.playerSide, m, a, rng, billId, promiseKind);
  spend(sc, s, cost, from);
  return true;
}

// ── 약속 장부 ──

export const openPromises = (s: GameState, side: Side) => (s.promises ?? []).filter((p) => p.side === side && p.state === 'open');

export function keepCost(sc: Scenario, s: GameState, k: PromiseKind): TimeCost {
  const travel = s.clock ? travelTime(sc.clock!, s.clock.place, k.keepPlace) : 0;
  return { work: k.keepMinutes, travel, total: k.keepMinutes + travel, to: k.keepPlace };
}

const kindOf = (sc: Scenario, p: PromiseEntry) => promiseKindsFor(sc, p.side).find((k) => k.id === p.kind)!;

export function canKeep(sc: Scenario, s: GameState, promiseId: string): boolean {
  const p = s.promises?.find((x) => x.id === promiseId);
  if (s.phase !== 'strategy' || !p || p.side !== s.playerSide || p.state !== 'open') return false;
  if (!sc.clock) return s.ap >= 1;
  return !!s.clock && canSpend(sc, s, keepCost(sc, s, kindOf(sc, p)));
}

export function keepPromise(sc: Scenario, s: GameState, promiseId: string): boolean {
  if (!canKeep(sc, s, promiseId)) return false;
  const p = s.promises!.find((x) => x.id === promiseId)!;
  if (!sc.clock) {
    s.ap -= 1;
    fulfil(sc, s, p);
    return true;
  }
  const cost = keepCost(sc, s, kindOf(sc, p));
  const from = s.log.length;
  fulfil(sc, s, p);
  spend(sc, s, cost, from);
  return true;
}

/** 약속을 지킨 것으로 — 효과·관계·기록 (시간은 호출 측) */
export function fulfil(sc: Scenario, s: GameState, p: NonNullable<GameState['promises']>[number]) {
  const k = kindOf(sc, p);
  p.state = 'kept';
  applyEffects(s, k.keepEffects, p.side);
  const ms = s.members![p.memberId];
  ms.rel[p.side] = clamp(ms.rel[p.side] + 5);
  log(s, `약속 지킴: ${memberLabel(sc, memberById(sc, p.memberId)!)} 의원에게 「${k.label}」`, p.side, 'good');
}

/** 이 진영이 이 권역에 예산을 챙겼나 — 처리된 예산안에 이 진영 요구 항목이 있거나, 쪽지를 넣었거나 */
export function budgetCovers(sc: Scenario, s: GameState, side: Side, region: string): boolean {
  const b = s.budget;
  if (!b || !sc.budget) return false;
  const onTable = b.table.some((id) => {
    const a = sc.budget!.asks.find((x) => x.id === id);
    return a?.owner === side && a.region === region;
  });
  return onTable || b.notes[side].includes(region);
}

/** 예산안 표결 밤 — 예산으로 지키는 약속을 정리한다. 부결(준예산)이면 아무것도 지켜지지 않는다 */
export function budgetPromises(sc: Scenario, s: GameState) {
  const b = s.budget;
  if (!b?.result || !sc.budget || s.day !== sc.budget.voteDay) return;
  for (const p of s.promises ?? []) {
    if (p.state !== 'open' || p.side !== s.playerSide) continue;
    const k = kindOf(sc, p);
    if (k.keptBy !== 'budget') continue;
    const m = memberById(sc, p.memberId)!;
    if (b.result === 'failed' || !budgetCovers(sc, s, p.side, m.region)) continue;
    p.state = 'kept';
    const ms = s.members![m.id];
    ms.rel[p.side] = clamp(ms.rel[p.side] + 5);
    log(s, `약속 지킴: ${memberLabel(sc, m)} 의원 — 예산안에 ${regionName(sc, m.region)} 사업이 반영됨 「${k.label}」`, p.side, 'good');
  }
}

/** 기한이 지난 약속은 깨진 것 — 관계가 무너지고 표가 돌아선다. AI 쪽 약속은 늘 지킨 것으로 친다 */
export function expirePromises(sc: Scenario, s: GameState, upToDay: number) {
  for (const p of s.promises ?? []) {
    if (p.state !== 'open' || p.dueDay > upToDay) continue;
    if (p.side !== s.playerSide) {
      p.state = 'kept';
      continue;
    }
    p.state = 'broken';
    const k = kindOf(sc, p);
    const m = memberById(sc, p.memberId)!;
    const ms = s.members![m.id];
    ms.rel[p.side] = clamp(ms.rel[p.side] - 25);
    const want = p.billId ? wantOn(sc, p.side, m.party, p.billId) : undefined;
    if (p.billId && ms.stance[p.billId] === want && !oursOn(p.side, m.party, p.billId)) {
      ms.stance[p.billId] = want === 'yes' ? 'no' : 'yes';
    }
    applyEffects(s, k.brokenEffects, p.side);
    s.flags[`brokenPromises_${p.side}`] = ((s.flags[`brokenPromises_${p.side}`] as number) ?? 0) + 1;
    log(s, `약속 깨짐: ${memberLabel(sc, m)} 의원 — "「${k.label}」은 어디 갔습니까" 등 돌림`, p.side, 'bad');
  }
}

/** 전략 회의 시작 — 어제 만남을 지우고, 상대 진영이 아침 일찍 의원 몇을 찾아간다 */
export function startMembersDay(sc: Scenario, s: GameState, rng: Rng) {
  if (!s.members) return;
  for (const ms of Object.values(s.members)) {
    ms.metToday = [];
    ms.calledToday = [];
  }
  aiVisits(sc, s, otherSide(s.playerSide), rng);
  // AP 모드에서 플레이어가 그 무대를 맡지 않으면 동료가 찾아간다
  if (!playerVisits(sc, s)) {
    const from = s.log.length;
    aiVisits(sc, s, s.playerSide, rng);
    // 결과 창에서 「나」가 아니라 「우리 편 동료」가 한 일로 보이게
    for (const l of s.log.slice(from)) l.byTeammate = true;
  }
}

/** 상대 AI의 찾아가기 — 자기에게 중요한 법안에서, 가장 넘어올 것 같은 의원부터 */
export function aiVisits(sc: Scenario, s: GameState, side: Side, rng: Rng) {
  const n = sc.memberRules!.aiVisits;
  const a = sc.memberRules!.approaches.find((x) => x.kind === 'persuade' && !x.remote);
  if (!n || !a) return;
  // 무게 2 이상 법안, 그리고 소추안(무게 3)
  const targets = [
    ...sc.bills.filter((b) => liveBill(s, b.id) && b.weight[side] >= 2).map((b) => ({ id: b.id, w: b.weight[side] })),
    ...(sc.impeachCase && caseLive(s) ? [{ id: CASE, w: 3 }] : []),
  ];
  for (let i = 0; i < n; i++) {
    let best: { m: MemberConfig; id: string; p: number } | undefined;
    for (const m of sc.members!) {
      const met = s.members![m.id].metToday;
      if (met.includes(side)) continue;
      // 엇갈린 방문이면 넘어와도 고민 중에 그친다 — 다른 의원부터
      if (sc.memberRules!.contested && met.includes(otherSide(side))) continue;
      for (const t of targets) {
        if (!canAskOn(sc, s, side, m.id, t.id)) continue;
        const p = visitChance(sc, s, side, m, a, t.id) * t.w;
        if (!best || p > best.p) best = { m, id: t.id, p };
      }
    }
    if (!best) return;
    meet(sc, s, side, best.m, a, rng, best.id);
  }
}
