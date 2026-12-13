/**
 * 의원 명부 — 표를 숫자가 아니라 「사람」으로.
 * 의원마다 성향·원하는 것·하루 일정이 있다. 찾아가서(시간·이동) 설득하면 그 법안에 대한 입장이 바뀌고,
 * 바뀐 입장은 표결에 그대로 들어간다(swingOf). 약속으로 얻은 표는 장부에 남고, 못 지키면 돌아선다.
 */
import type {
  Bill, BillCategoryKey, GameState, MemberApproach, MemberConfig, MemberStance, MemberState, PartyRole, PromiseEntry, PromiseKind, Scenario, Side,
} from './types';
import { Rng } from './rng';
import { applyEffects, otherSide } from './paths';
import { billById, log as logOn } from './actions';

/** 의원 접촉은 막후 일 — 기록엔 남지만 저녁 뉴스 머리기사는 아니다 */
function log(s: GameState, text: string, side?: Side, tone?: 'good' | 'bad' | 'neutral') {
  logOn(s, `👥 ${text}`, side, tone);
  s.log[s.log.length - 1].offRecord = true;
}
import { clamp } from './rules';
import { scaleEffects } from './media';
export { memberSwing } from './rules';
import { canSpend, hhmm, REGION, spend, travelTime, type TimeCost } from './clock';

export const membersOn = (sc: Scenario) => !!sc.members?.length && !!sc.memberRules;

export const memberById = (sc: Scenario, id: string): MemberConfig | undefined => sc.members?.find((m) => m.id === id);

/** 이 진영의 「우리 편」 의원인가 (여당 쪽은 협력정당 포함) */
export const isOurs = (side: Side, party: PartyRole) => (side === 'ruling' ? party === 'ruling' || party === 'ally' : party === 'opposition');

/** 여당 진영(여당·협력정당)은 당론이 찬성, 나머지는 반대 쪽 */
const rulingBloc = (party: PartyRole) => party === 'ruling' || party === 'ally';

/** 이 진영이 이 의원에게 바라는 입장 — 우리 편이면 당론대로, 아니면 우리 쪽으로 */
export const wantedStance = (side: Side, party: PartyRole): MemberStance => (isOurs(side, party) ? 'line' : side === 'ruling' ? 'yes' : 'no');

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
      stance: Object.fromEntries(sc.bills.map((b) => [b.id, initialStance(m, b)])),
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
  return sc.clock?.regions?.find((r) => r.id === id)?.name ?? id;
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

/** 지금 찾아가면 닿는가 — 도착했을 때도 같은 자리에 있어야 */
export function reachMember(sc: Scenario, s: GameState, m: MemberConfig): { place: string; travel: number; ok: boolean; why?: string } {
  const now = s.clock?.now ?? 0;
  const here = memberPlace(sc, s, m, now);
  if (!s.clock) return { place: here, travel: 0, ok: false, why: '시간 모드 아님' };
  if (here === 'transit') return { place: here, travel: 0, ok: false, why: '이동 중 — 연락이 닿지 않음' };
  const travel = travelTime(sc.clock!, s.clock.place, here);
  const later = memberPlace(sc, s, m, now + travel);
  if (later !== here) return { place: here, travel, ok: false, why: `도착 전(${hhmm(now + travel)})에 자리를 뜸` };
  return { place: here, travel, ok: true };
}

// ── 찾아가기 ──

export const approachById = (sc: Scenario, id: string): MemberApproach | undefined => sc.memberRules?.approaches.find((a) => a.id === id);

export const promiseKindsFor = (sc: Scenario, side: Side): PromiseKind[] => sc.memberRules?.promiseKinds[side] ?? [];

export function visitCost(sc: Scenario, s: GameState, m: MemberConfig, a: MemberApproach): TimeCost {
  const r = reachMember(sc, s, m);
  return { work: a.minutes, travel: r.travel, total: a.minutes + r.travel, to: r.place };
}

/** 이 법안이 지금 설득할 거리가 되나 (보고된, 아직 처리 안 된 법안) */
export const liveBill = (s: GameState, billId: string) => {
  const st = s.bills[billId];
  return !!st && st.known !== false && (st.status === 'pending' || st.status === 'scheduled' || st.status === 'filibuster');
};

/** 이 의원에게 이 법안으로 할 말이 있나 — 이미 원하는 입장이면 없다 */
export const canAsk = (s: GameState, side: Side, memberId: string, billId: string) => {
  const ms = s.members?.[memberId];
  return !!ms && liveBill(s, billId) && (ms.stance[billId] ?? 'line') !== wantedStance(side, ms.party);
};

/** 설득·부탁의 성공 확률 */
export function visitChance(sc: Scenario, s: GameState, side: Side, m: MemberConfig, a: MemberApproach, billId?: string, promiseKind?: string): number {
  if (a.kind === 'chat') return 1;
  const ms = s.members![m.id];
  const bill = billId ? billById(sc, billId) : undefined;
  let p = a.base ?? 0.5;
  if (bill) {
    // 여당은 성향이 +일수록, 야당은 −일수록 쉽다
    const toward = (side === 'ruling' ? 1 : -1) * leanOn(m, bill);
    p += 0.1 * toward;
    if ((ms.stance[bill.id] ?? 'line') === 'undecided') p += 0.1;
    if (isOurs(side, m.party)) p += 0.15; // 우리 편을 당론으로 돌려세우는 건 더 쉽다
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
export function canVisit(sc: Scenario, s: GameState, memberId: string, approachId: string, billId?: string, promiseKind?: string): boolean {
  if (s.phase !== 'strategy' || !membersOn(sc) || !s.clock) return false;
  const m = memberById(sc, memberId);
  const a = approachById(sc, approachId);
  if (!m || !a) return false;
  const ms = s.members![m.id];
  if (ms.metToday.includes(s.playerSide)) return false;
  if (!reachMember(sc, s, m).ok) return false;
  if (a.kind !== 'chat') {
    if (!billId || !canAsk(s, s.playerSide, m.id, billId)) return false;
    if (a.kind === 'promise' && !promiseKindsFor(sc, s.playerSide).some((k) => k.id === promiseKind)) return false;
  }
  return canSpend(sc, s, visitCost(sc, s, m, a));
}

/** 만나서 일어나는 일 (플레이어·AI 공통). 성공 여부를 돌려준다 */
function meet(sc: Scenario, s: GameState, side: Side, m: MemberConfig, a: MemberApproach, rng: Rng, billId?: string, promiseKind?: string): boolean {
  const ms = s.members![m.id];
  const who = memberLabel(sc, m);
  ms.metToday.push(side);
  if (a.effects?.length) applyEffects(s, a.effects, side);
  if (a.outOfProcedure) s.flags[`crossedLine_${side}`] = true;
  if (a.kind === 'chat') {
    ms.rel[side] = clamp(ms.rel[side] + (a.rel ?? 8));
    log(s, `${who} 의원과 ${a.label} — 관계 +${a.rel ?? 8}`, side);
    return true;
  }
  const bill = billById(sc, billId!);
  const ok = rng.chance(visitChance(sc, s, side, m, a, billId, promiseKind));
  ms.visits[side] += 1;
  if (ok) {
    const to = wantedStance(side, m.party);
    ms.stance[bill.id] = to;
    ms.rel[side] = clamp(ms.rel[side] + (a.rel ?? 0));
    const turn = to === 'line' ? '당론으로 돌아섬' : to === 'yes' ? '찬성으로 돌아섬' : '반대로 돌아섬';
    log(s, `${a.outOfProcedure ? '⚠ ' : ''}${who} 의원 찾아가 ${a.label} — 「${bill.title}」 ${turn}`, side, side === s.playerSide ? 'good' : 'bad');
    if (a.kind === 'promise') {
      const k = promiseKindsFor(sc, side).find((x) => x.id === promiseKind)!;
      const entry: PromiseEntry = {
        id: `p${s.day}-${m.id}-${side}`, side, memberId: m.id, kind: k.id, madeDay: s.day, dueDay: s.day + k.due, billId: bill.id, state: 'open',
      };
      s.promises!.push(entry);
      if (side === s.playerSide) log(s, `약속 장부: 「${k.label}」 — ${entry.dueDay}일째까지 지켜야 함`, side);
    }
  } else {
    ms.rel[side] = clamp(ms.rel[side] - 3);
    log(s, `${who} 의원 찾아가 ${a.label} — 「${bill.title}」 확답 없이 돌아옴`, side, side === s.playerSide ? 'bad' : 'neutral');
  }
  return ok;
}

/** 플레이어의 찾아가기 — 이동·대화 시간을 쓴다 */
export function visit(sc: Scenario, s: GameState, memberId: string, approachId: string, rng: Rng, billId?: string, promiseKind?: string): boolean {
  if (!canVisit(sc, s, memberId, approachId, billId, promiseKind)) return false;
  const m = memberById(sc, memberId)!;
  const a = approachById(sc, approachId)!;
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
  if (s.phase !== 'strategy' || !p || p.side !== s.playerSide || p.state !== 'open' || !s.clock) return false;
  return canSpend(sc, s, keepCost(sc, s, kindOf(sc, p)));
}

export function keepPromise(sc: Scenario, s: GameState, promiseId: string): boolean {
  if (!canKeep(sc, s, promiseId)) return false;
  const p = s.promises!.find((x) => x.id === promiseId)!;
  const cost = keepCost(sc, s, kindOf(sc, p));
  const from = s.log.length;
  fulfil(sc, s, p);
  spend(sc, s, cost, from);
  return true;
}

/** 약속을 지킨 것으로 — 효과·관계·기록 (시간은 호출 측) */
export function fulfil(sc: Scenario, s: GameState, p: NonNullable<GameState['promises']>[number], by?: string) {
  const k = kindOf(sc, p);
  p.state = 'kept';
  // 보좌진이 대신 지키면 약속은 지켜지지만 생색은 덜 난다 — 효과 절반, 관계 +2 (직접이면 +5)
  applyEffects(s, by ? scaleEffects(k.keepEffects, 0.5) : k.keepEffects, p.side);
  const ms = s.members![p.memberId];
  ms.rel[p.side] = clamp(ms.rel[p.side] + (by ? 2 : 5));
  log(s, `약속 지킴${by ? `(${by})` : ''}: ${memberLabel(sc, memberById(sc, p.memberId)!)} 의원에게 「${k.label}」`, p.side, 'good');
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
    if (p.billId && ms.stance[p.billId] === wantedStance(p.side, m.party) && !isOurs(p.side, m.party)) {
      ms.stance[p.billId] = p.side === 'ruling' ? 'no' : 'yes';
    }
    applyEffects(s, k.brokenEffects, p.side);
    s.flags[`brokenPromises_${p.side}`] = ((s.flags[`brokenPromises_${p.side}`] as number) ?? 0) + 1;
    log(s, `약속 깨짐: ${memberLabel(sc, m)} 의원 — "「${k.label}」은 어디 갔습니까" 등 돌림`, p.side, 'bad');
  }
}

/** 전략 회의 시작 — 어제 만남을 지우고, 상대 진영이 아침 일찍 의원 몇을 찾아간다 */
export function startMembersDay(sc: Scenario, s: GameState, rng: Rng) {
  if (!s.members) return;
  for (const ms of Object.values(s.members)) ms.metToday = [];
  aiVisits(sc, s, otherSide(s.playerSide), rng);
}

/** 상대 AI의 찾아가기 — 자기에게 중요한 법안에서, 가장 넘어올 것 같은 의원부터 */
export function aiVisits(sc: Scenario, s: GameState, side: Side, rng: Rng) {
  const n = sc.memberRules!.aiVisits;
  const a = sc.memberRules!.approaches.find((x) => x.kind === 'persuade');
  if (!n || !a) return;
  const bills = sc.bills.filter((b) => liveBill(s, b.id) && b.weight[side] >= 2);
  for (let i = 0; i < n; i++) {
    let best: { m: MemberConfig; bill: Bill; p: number } | undefined;
    for (const m of sc.members!) {
      if (s.members![m.id].metToday.includes(side)) continue;
      for (const bill of bills) {
        if (!canAsk(s, side, m.id, bill.id)) continue;
        const p = visitChance(sc, s, side, m, a, bill.id) * bill.weight[side];
        if (!best || p > best.p) best = { m, bill, p };
      }
    }
    if (!best) return;
    meet(sc, s, side, best.m, a, rng, best.bill.id);
  }
}
