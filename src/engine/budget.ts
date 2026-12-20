/**
 * 예산 정국 — 증액 칸이 모자라는 협상 테이블. 양 진영이 항목을 넣고 빼며 하나의 합의안을 만든다.
 * 각 진영은 자기 요구가 절반 이상(비용 기준) 반영되면 합의한다 — 둘 다 합의하면 합의안.
 * 법정 기한(deadlineDay) 밤까지 합의가 없으면 정부 원안이 자동 부의된다(상대 진영 항목이 빠진다).
 * 표결(voteDay) 밤: 합의 처리 / 여당 단독 처리 / 과반 미달이면 부결(준예산).
 * 쪽지 예산은 회색 지대 — 권역 판세와 그 권역 의원 관계가 오르지만 표결 밤에 드러날 수 있다.
 * 대칭: 테이블은 양 진영 같은 규칙, 같은 수의 요구, 같은 시간 비용. AI는 하루 한 수.
 */
import type { BudgetAsk, GameState, PartyRole, Scenario, Side } from './types';
import type { Rng } from './rng';
import { applyEffects, otherSide } from './paths';
import { log } from './actions';
import { canSpend, spend, travelTime, type TimeCost } from './clock';
import { josa } from './josa';

const SIDES: Side[] = ['ruling', 'opposition'];
const clamp = (n: number) => Math.max(0, Math.min(100, n));

export const budgetOn = (sc: Scenario, s: GameState) => !!sc.budget && !!s.budget;
/** 협상 기간인가 (표결 전) */
export const budgetOpen = (sc: Scenario, s: GameState) =>
  budgetOn(sc, s) && !s.budget!.result && s.day >= sc.budget!.fromDay && s.day <= sc.budget!.voteDay;

export function initBudget(sc: Scenario, s: GameState) {
  if (!sc.budget) return;
  s.budget = { table: sc.budget.asks.filter((a) => a.original).map((a) => a.id), notes: { ruling: [], opposition: [] }, moves: { ruling: 0, opposition: 0 } };
}

export const askById = (sc: Scenario, id: string) => sc.budget?.asks.find((a) => a.id === id);
const owned = (sc: Scenario, side: PartyRole) => sc.budget!.asks.filter((a) => a.owner === side);

/** 테이블에 올라간 칸 수 */
export const used = (sc: Scenario, s: GameState) => s.budget!.table.reduce((n, id) => n + (askById(sc, id)?.cost ?? 0), 0);

/** 이 진영 요구가 반영된 비용 / 전체 */
export function share(sc: Scenario, s: GameState, side: Side): { got: number; total: number } {
  const mine = owned(sc, side);
  return { got: mine.filter((a) => s.budget!.table.includes(a.id)).reduce((n, a) => n + a.cost, 0), total: mine.reduce((n, a) => n + a.cost, 0) };
}

/** 이 진영이 지금 안에 합의하나 — 자기 요구 절반 이상(비용) */
export function satisfied(sc: Scenario, s: GameState, side: Side): boolean {
  const { got, total } = share(sc, s, side);
  return got >= total * agreeShareOf(sc, s, side) - 1e-9;
}

/** 이 진영의 합의 문턱 — 기한 전 상대 AI는 버틴다(aiHoldout) */
export function agreeShareOf(sc: Scenario, s: GameState, side: PartyRole): number {
  const cfg = sc.budget!;
  const b = s.budget!;
  const holdout = cfg.aiHoldout && side !== s.playerSide && side !== 'ally' && !b.late && !b.onTime && !b.result ? cfg.aiHoldout : 0;
  return Math.min(1, cfg.agreeShare + holdout);
}

/** 테이블이 닫혔나 — 기한 안 합의로 확정, 또는 기한을 넘겨 원안 부의(lateTalks가 아니면) */
const closed = (sc: Scenario, s: GameState) => !!s.budget!.onTime || (!!s.budget!.late && !sc.budget!.lateTalks);

/** 이 항목을 빼도 주인이 여전히 합의하나 */
function safeToDrop(sc: Scenario, s: GameState, a: BudgetAsk): boolean {
  if (a.owner === 'ally') return true;
  const { got, total } = share(sc, s, a.owner);
  return got - a.cost >= total * agreeShareOf(sc, s, a.owner) - 1e-9;
}

export const agreed = (sc: Scenario, s: GameState) => SIDES.every((x) => satisfied(sc, s, x));

/** 협상 테이블 자리 (국회 본관) */
export function budgetCost(sc: Scenario, s: GameState, minutes: number): TimeCost {
  const to = sc.clock!.venuePlace.assembly;
  const travel = s.clock && to ? travelTime(sc.clock!, s.clock.place, to) : 0;
  return { work: minutes, travel, total: minutes + travel, to };
}

/** 넣거나 뺄 수 있나 (규칙만 — 시간은 따로) */
export function canPut(sc: Scenario, s: GameState, askId: string, put: boolean): boolean {
  const a = askById(sc, askId);
  if (!a || !budgetOpen(sc, s) || closed(sc, s)) return false;
  const on = s.budget!.table.includes(askId);
  if (put) return !on && used(sc, s) + a.cost <= sc.budget!.pool;
  return on;
}

export function canMoveBudget(sc: Scenario, s: GameState, askId: string, put: boolean): boolean {
  if (s.phase !== 'strategy' || !s.clock || !canPut(sc, s, askId, put)) return false;
  return canSpend(sc, s, budgetCost(sc, s, sc.budget!.moveMinutes));
}

function move(sc: Scenario, s: GameState, side: Side, askId: string, put: boolean, who: string) {
  const a = askById(sc, askId)!;
  const b = s.budget!;
  b.table = put ? [...b.table, askId] : b.table.filter((x) => x !== askId);
  b.moves[side] += 1;
  log(s, `${s.parties[side].name} ${who}, 예산 「${a.label}」 ${put ? '반영 요구' : '삭감 요구'} — 합의안 ${used(sc, s)}/${sc.budget!.pool}칸`, side);
}

export function moveBudget(sc: Scenario, s: GameState, askId: string, put: boolean): boolean {
  if (!canMoveBudget(sc, s, askId, put)) return false;
  const cost = budgetCost(sc, s, sc.budget!.moveMinutes);
  const from = s.log.length;
  move(sc, s, s.playerSide, askId, put, '협상단');
  spend(sc, s, cost, from);
  return true;
}

// ── 쪽지 예산 ──

export function canNote(sc: Scenario, s: GameState, region: string): boolean {
  const n = sc.budget?.note;
  if (!n || s.phase !== 'strategy' || !s.clock || !budgetOpen(sc, s)) return false;
  const mine = s.budget!.notes[s.playerSide];
  if (mine.length >= n.max || mine.includes(region)) return false;
  if (!sc.clock?.regions?.some((r) => r.id === region)) return false;
  return canSpend(sc, s, { work: n.minutes, travel: 0, total: n.minutes });
}

function slip(sc: Scenario, s: GameState, side: Side, region: string) {
  const n = sc.budget!.note!;
  s.budget!.notes[side].push(region);
  const lean = (s.regionLean ??= {});
  lean[region] = (lean[region] ?? 0) + (side === 'ruling' ? 1 : -1) * n.lean;
  for (const m of sc.members ?? []) {
    if (m.region !== region || !s.members?.[m.id]) continue;
    s.members[m.id].rel[side] = clamp(s.members[m.id].rel[side] + n.rel);
  }
}

export function note(sc: Scenario, s: GameState, region: string): boolean {
  if (!canNote(sc, s, region)) return false;
  const from = s.log.length;
  slip(sc, s, s.playerSide, region);
  log(s, `(비공개) 예결위 소소위에 지역 사업 쪽지 — 권역 판세·그 권역 의원 관계가 오른다`, s.playerSide);
  spend(sc, s, { work: sc.budget!.note!.minutes, travel: 0, total: sc.budget!.note!.minutes }, from);
  return true;
}

// ── AI ──

/**
 * 협상 한 수 고르기 (AI·시뮬 공용): 자기 요구를 넣고, 칸이 모자라면 협력정당 → 상대 항목(무게 낮은 것부터)을 뺀다.
 * 이미 만족하면 상대가 합의할 수 있게 상대 요구를 하나 받아 준다(칸이 있으면). 할 게 없으면 undefined.
 */
export function budgetChoice(sc: Scenario, s: GameState, side: Side): { askId: string; put: boolean } | undefined {
  if (!budgetOpen(sc, s) || closed(sc, s)) return undefined;
  const b = s.budget!;
  const free = sc.budget!.pool - used(sc, s);
  const other = otherSide(side);
  const outside = (owner: PartyRole) => owned(sc, owner).filter((a) => !b.table.includes(a.id)).sort((x, y) => y.weight - x.weight);
  const fits = (owner: PartyRole) => outside(owner).find((a) => a.cost <= free);
  if (!satisfied(sc, s, side)) {
    const want = fits(side);
    if (want) return { askId: want.id, put: true };
    if (!outside(side).length) return undefined;
    // 칸이 없으면: 협력정당 → 빼도 상대가 합의하는 상대 항목 → 상대 항목 중 가벼운 것
    const others = b.table.map((id) => askById(sc, id)!).filter((a) => a.owner !== side);
    const drop =
      others.find((a) => a.owner === 'ally') ??
      others.filter((a) => safeToDrop(sc, s, a)).sort((x, y) => x.weight - y.weight)[0] ??
      others.sort((x, y) => x.weight - y.weight)[0];
    return drop ? { askId: drop.id, put: false } : undefined;
  }
  if (!satisfied(sc, s, other)) {
    const give = fits(other);
    if (give) return { askId: give.id, put: true };
    // 칸이 없으면 빼도 우리가 합의하는 우리 항목(가벼운 것부터)을 내준다
    const spare = owned(sc, side).filter((a) => b.table.includes(a.id) && safeToDrop(sc, s, a)).sort((x, y) => x.weight - y.weight)[0];
    if (spare) return { askId: spare.id, put: false };
    return undefined;
  }
  // 둘 다 합의 — 남는 칸이 있으면 우리 항목을 하나 더
  const more = fits(side);
  return more ? { askId: more.id, put: true } : undefined;
}

export function aiBudgetMove(sc: Scenario, s: GameState, side: Side) {
  const c = budgetChoice(sc, s, side);
  if (c) move(sc, s, side, c.askId, c.put, '협상단');
}

// ── 기한·표결 ──

/** 법정 기한 밤: 합의가 없으면 정부 원안 자동 부의 — 원안에 없던 항목은 빠진다 */
export function budgetDeadline(sc: Scenario, s: GameState) {
  if (!budgetOn(sc, s) || s.budget!.result || s.day !== sc.budget!.deadlineDay) return;
  const b = s.budget!;
  if (agreed(sc, s)) {
    b.onTime = true;
    s.flags.budgetOnTime = true;
    log(s, `예산안 여야 합의 — 법정 처리 기한 안에 합의안 마련`, undefined, 'good');
    return;
  }
  b.late = true;
  applyEffects(s, sc.budget!.lateEffects, 'ruling');
  applyEffects(s, sc.budget!.lateEffects, 'opposition');
  if (sc.budget!.lateTalks) {
    log(s, `법정 처리 기한을 넘겼다 — 정부 원안이 자동 부의됐지만 여야는 정기국회 마지막 날까지 협상을 이어간다`, undefined, 'bad');
    return;
  }
  b.table = sc.budget!.asks.filter((a) => a.original).map((a) => a.id);
  log(s, `법정 처리 기한을 넘겼다 — 정부 예산안 원안이 본회의에 자동 부의`, undefined, 'bad');
}

/** 표결 밤 */
export function budgetVote(sc: Scenario, s: GameState, rng: Rng) {
  if (!budgetOn(sc, s) || s.budget!.result || s.day !== sc.budget!.voteDay) return;
  const cfg = sc.budget!;
  const b = s.budget!;
  log(s, `🔔 예산안 본회의 표결`);
  // 쪽지 예산이 드러나는가
  for (const side of SIDES) {
    if (b.notes[side].length && rng.chance(cfg.note!.exposeChance)) {
      applyEffects(s, cfg.note!.exposed, side);
      s.flags[`noteExposed_${side}`] = true;
      log(s, `[단독] ${s.parties[side].name} 지도부, 예산 막판 「쪽지」로 지역 사업 끼워 넣어 — 「밀실 예산」 비판`, side, 'bad');
    }
  }
  const together = agreed(sc, s) && (b.onTime || !b.late || !!cfg.lateTalks);
  const yes = s.parties.ruling.seats + (s.world.allyRelation >= 50 ? s.parties.ally.seats : Math.floor(s.parties.ally.seats / 2));
  let result: 'agreed' | 'solo' | 'failed';
  if (together) {
    result = 'agreed';
    const lateDeal = b.late && !b.onTime;
    for (const side of SIDES) applyEffects(s, lateDeal ? cfg.lateAgreedEffects ?? cfg.agreedEffects : cfg.agreedEffects, side);
    log(s, b.onTime ? '예산안 여야 합의 처리 — 법정 기한 안에' : lateDeal ? '예산안 여야 합의 처리 — 법정 기한은 넘겼지만 정기국회 안에' : '예산안 여야 합의 처리', undefined, 'good');
  } else if (yes >= Math.floor(sc.totalSeats / 2) + 1) {
    result = 'solo';
    applyEffects(s, cfg.soloEffects, 'ruling');
    log(s, `예산안 ${s.parties.ruling.name} 주도 처리 — 찬성 ${yes}, ${s.parties.opposition.name} 반대 속 가결`, 'ruling');
  } else {
    result = 'failed';
    for (const side of SIDES) applyEffects(s, cfg.failedEffects, side);
    log(s, `예산안 부결 — ${josa(`찬성 ${yes}`, '로')} 과반 미달, 준예산 편성`, undefined, 'bad');
  }
  // 반영된 항목: 주인 진영 효과 + 권역 판세
  const lean = (s.regionLean ??= {});
  for (const id of b.table) {
    const a = askById(sc, id)!;
    if (a.owner === 'ally') {
      s.world.allyRelation = clamp(s.world.allyRelation + (a.ally ?? 0));
      continue;
    }
    applyEffects(s, a.effects, a.owner as Side);
    lean[a.region] = (lean[a.region] ?? 0) + (a.owner === 'ruling' ? 1 : -1) * (a.lean ?? 1);
  }
  b.result = result;
  // 표결 장면용 — 합의 처리면 세 정당이 함께 찬성, 아니면 협력정당 나머지와 상대 진영이 반대(무소속은 기권)
  const allyYes = yes - s.parties.ruling.seats;
  b.vote =
    result === 'agreed'
      ? { day: s.day, yes: s.parties.ruling.seats + s.parties.opposition.seats + s.parties.ally.seats, no: 0 }
      : { day: s.day, yes, no: s.parties.opposition.seats + s.parties.ally.seats - allyYes };
  s.flags.budgetAgreed = result === 'agreed';
  for (const side of SIDES) if (satisfied(sc, s, side)) s.flags[`budgetMet_${side}`] = true;
  s.headlines.push(result === 'agreed' ? (b.onTime ? '예산안 법정 기한 안 여야 합의 처리' : '예산안 여야 합의 처리 — 기한은 넘겨') : result === 'solo' ? '예산안 여당 주도 처리 — 야당 "날치기"' : '예산안 부결 — 준예산 사태');
}

/** 하루 끝: 상대 진영 AI 한 수 (플레이어 진영은 직접) */
export function aiBudgetDay(sc: Scenario, s: GameState) {
  if (!budgetOpen(sc, s)) return;
  aiBudgetMove(sc, s, otherSide(s.playerSide));
}

export type { BudgetAsk };
