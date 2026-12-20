import { floorSlots, sessionEndDay } from './chapters';
import type { Action, BillStance, GameState, Scenario, Side } from './types';
import { Rng } from './rng';
import { canUse, log, performAction } from './actions';
import { hasOptions, optionUses, pickOption } from './posts';

const ORDER_SAY: Partial<Record<Action['kind'], string>> = {
  schedule: '오늘 본회의에 올립니다',
  filibuster: '무제한 토론으로 막겠습니다',
  amend: '수정안을 만들겠습니다',
};
import { getAt } from './paths';
import { canRespond, issueById, respondIssue } from './media';
import { strikeChance } from './rules';

/** 일반 행동 점수: 낮은 게이지를 올려주는 행동일수록 높음 */
export function scoreGeneric(sc: Scenario, s: GameState, a: Action, side: Side): number {
  let score = 0;
  // 고를 거리가 있으면 기본으로 고를 내용(덜 쓴 것)까지 — 피로도 그 내용 기준
  const opt = hasOptions(a) ? pickOption(sc, s, a, side) : undefined;
  for (const e of opt ? [...a.effects, ...opt.effects] : a.effects) {
    if (e.delta === undefined) continue;
    const cur = getAt(s, e.path, side);
    if (typeof cur !== 'number') continue;
    const need = Math.max(0, 70 - cur) / 20; // 70 미만일 때만, 낮을수록 가중
    const sign = e.path.startsWith('other') || e.path.endsWith('.other') ? -1 : 1;
    const isOppSide = side === 'opposition' && e.path === 'world.allyRelation' ? -1 : 1;
    score += e.delta * need * sign * isOppSide;
  }
  // 되풀이할수록 약해지고, 역풍 위험만큼 깎아서 본다
  score *= 1 / (1 + 0.5 * (opt ? optionUses(s, a, opt) : s.usedCount?.[a.id] ?? 0));
  if (a.backfire) score -= a.backfire.chance * a.backfire.effects.reduce((sum, e) => sum + Math.abs(e.delta ?? 0), 0) * 0.5;
  return score;
}

/** AI가 쓸 수 있는 행동 범위. 상대 진영 AI는 역할 전용 행동을 쓰지 않는다 */
export type Allow = (a: Action) => boolean;
const notRoleOnly: Allow = (a) => !a.roles;

export interface AiOptions {
  allow?: Allow;
  /** 언론 이슈에 대응하는가 */
  respond?: boolean;
  /** 비공개 행동을 쓰는가 */
  covert?: boolean;
  /** 하루에 상정할 법안 수 상한 (동료는 지휘하는 플레이어 몫으로 자리를 남긴다) */
  maxSchedule?: number;
  /** 하루 상임위 수(밀기·묶기) 상한 */
  maxCommittee?: number;
}

/** 행동이 자기 진영 정당성·중도에 남기는 손해 (상임위 수 고를 때 깎아 봄) */
export function selfCost(a: Action): number {
  return a.effects.reduce((n, e) => n + (/^self\.(gauges\.centrist|legitimacy)|^world\.legitimacy\.self/.test(e.path) && (e.delta ?? 0) < 0 ? -(e.delta ?? 0) : 0), 0);
}

/** 상임위 수 점수 — 밀 쪽은 무거운 법안·부의에 가까운 법안부터, 묶을 쪽도 같다 */
export function committeeScore(sc: Scenario, s: GameState, a: Action, side: Side, billId: string): number {
  const b = sc.bills.find((x) => x.id === billId)!;
  const st = s.bills[billId];
  const w = b.weight[side] * (s.priorities?.[side]?.includes(billId) ? 2 : 1);
  if (w <= 0) return 0;
  const cost = selfCost(a);
  let score = w * 2 + (st.stage ?? 0) - cost * 1.2;
  if (a.committee?.fastTrack) score += (st.stage ?? 0) === 0 ? 2 : -2;
  if (side === 'ruling' && b.centristStance < 0 && s.parties.ruling.gauges.centrist < 35) score -= 3;
  if (side === 'opposition' && b.centristStance > 0) score -= 4;
  return score;
}

/** 상임위 수 — 쓸 수 있는 (행동, 법안) 짝 가운데 점수 높은 것부터 max개 */
export function committeeMoves(sc: Scenario, s: GameState, side: Side, allow: Allow, rng: Rng, max: number) {
  for (let n = 0; n < max; n++) {
    let best: { a: Action; id: string; score: number } | undefined;
    for (const a of sc.actions) {
      if (a.side !== side || (a.kind !== 'advance' && a.kind !== 'hold') || a.outOfProcedure || a.aiSkip || !allow(a)) continue;
      for (const b of sc.bills) {
        if (!canUse(sc, s, a, side, b.id)) continue;
        const score = committeeScore(sc, s, a, side, b.id) + rng.next() * 0.5;
        if (score > 3 && (!best || score > best.score)) best = { a, id: b.id, score };
      }
    }
    if (!best) return;
    performAction(sc, s, best.a, side, best.id, rng);
  }
}

function bestGeneric(sc: Scenario, s: GameState, side: Side, allow: Allow): Action | undefined {
  const cands = sc.actions.filter((a) => a.kind === 'generic' && !a.outOfProcedure && !a.covert && !a.aiSkip && allow(a) && canUse(sc, s, a, side));
  let best: Action | undefined;
  let bestScore = 4;
  for (const a of cands) {
    const sc2 = scoreGeneric(sc, s, a, side);
    if (sc2 > bestScore) { best = a; bestScore = sc2; }
  }
  return best;
}

/** 상대 AI의 일반 행동 — 기본 한 번, 심화 모드는 aiExtraMoves만큼 더 */
function genericMoves(sc: Scenario, s: GameState, side: Side, allow: Allow, rng: Rng) {
  for (let i = 0; i <= (sc.difficulty?.aiExtraMoves ?? 0); i++) {
    const g = bestGeneric(sc, s, side, allow);
    if (!g) break;
    performAction(sc, s, g, side, undefined, rng);
  }
}

const findKind = (sc: Scenario, side: Side, kind: Action['kind'], allow: Allow) =>
  sc.actions.find((a) => a.side === side && a.kind === kind && allow(a));

/** 미디어 AI: 나를 겨냥한 이슈는 진화, 상대 이슈는 키우기. 가끔 비공개 행동도 쓴다 */
export function mediaAiTurn(sc: Scenario, s: GameState, side: Side, rng: Rng, opts: AiOptions = {}) {
  if (!sc.media) return;
  const allow = opts.allow ?? notRoleOnly;
  for (const live of opts.respond === false ? [] : [...s.issues]) {
    const card = issueById(sc, live.id);
    if (!card) continue;
    const mine = card.against === side;
    if (!rng.chance(mine ? 0.65 : 0.3)) continue;
    const opts = card.responses[side] ?? [];
    const idx = mine
      ? Math.max(0, opts.findIndex((r) => r.resolve))
      : opts.findIndex((r) => (r.heat ?? 0) > 0);
    if (idx >= 0 && canRespond(sc, s, live.id, idx, side)) respondIssue(sc, s, live.id, idx, side);
  }
  // 비공개 행동: 상대 AP(플레이어 AP)를 건드리는 행동은 제외
  const covert = opts.covert === false ? [] : sc.actions.filter(
    (a) => a.side === side && a.covert && !a.aiSkip && allow(a) && !a.effects.some((e) => e.path === 'ap') && canUse(sc, s, a, side),
  );
  if (covert.length && rng.chance(0.1)) {
    const a = covert[Math.floor(rng.next() * covert.length)];
    performAction(sc, s, a, side, undefined, rng);
  }
}

/** 여당 AI — 전략 단계 시작 시 먼저 움직임 */
export function rulingAiTurn(sc: Scenario, s: GameState, rng: Rng, opts: AiOptions = {}) {
  const side: Side = 'ruling';
  const allow = opts.allow ?? notRoleOnly;
  mediaAiTurn(sc, s, side, rng, opts);
  genericMoves(sc, s, side, allow, rng);
  committeeMoves(sc, s, side, allow, rng, opts.maxCommittee ?? 2);

  const schedule = findKind(sc, side, 'schedule', allow);
  if (!schedule) return;
  const carried = Object.values(s.bills).filter((b) => b.status === 'filibuster').length;
  const slots = Math.min(opts.maxSchedule ?? Infinity, Math.max(0, floorSlots(sc, s) - carried));
  const pending = sc.bills
    .filter((b) => s.bills[b.id].status === 'pending')
    .sort((a, b) => b.weight.ruling - a.weight.ruling || a.centristStance - b.centristStance);
  let scheduled = 0;
  for (const b of pending) {
    if (scheduled >= slots) break;
    const hesitant = s.parties.ruling.gauges.centrist < 30 && b.centristStance < 0 && rng.chance(0.4);
    if (hesitant) continue;
    if (canUse(sc, s, schedule, side, b.id)) {
      performAction(sc, s, schedule, side, b.id, rng);
      scheduled++;
    }
  }
}

/** 야당 AI — 여당 상정을 보고 대응 */
export function oppositionAiTurn(sc: Scenario, s: GameState, rng: Rng, opts: AiOptions = {}) {
  const side: Side = 'opposition';
  const allow = opts.allow ?? notRoleOnly;
  mediaAiTurn(sc, s, side, rng, opts);
  committeeMoves(sc, s, side, allow, rng, opts.maxCommittee ?? 2);
  const fil = findKind(sc, side, 'filibuster', allow);
  if (fil) {
    for (const id of s.agenda) {
      const bill = sc.bills.find((b) => b.id === id)!;
      if (bill.weight.opposition >= 2 && canUse(sc, s, fil, side, id) && rng.chance(0.85)) {
        performAction(sc, s, fil, side, id, rng);
        break;
      }
    }
  }
  const persuade = findKind(sc, side, 'persuadeAlly', allow);
  if (persuade && s.world.allyRelation >= 45 && canUse(sc, s, persuade, side) && rng.chance(0.35)) {
    performAction(sc, s, persuade, side, undefined, rng);
  }
  genericMoves(sc, s, side, allow, rng);

  const challenge = findKind(sc, side, 'challenge', allow);
  if (challenge && s.day >= sessionEndDay(sc) - 1) {
    const target = sc.bills
      .filter((b) => canUse(sc, s, challenge, side, b.id))
      .sort((a, b) => strikeChance(b, s.bills[b.id].amended) - strikeChance(a, s.bills[a.id].amended))[0];
    if (target && strikeChance(target, s.bills[target.id].amended) >= 0.25) performAction(sc, s, challenge, side, target.id, rng);
  }
}

/** 이벤트 선택지 AI: 자기 쪽 이득 − 상대 이득이 큰 것 */
/** bonus: 선택지마다 더할 값 — 예: 오늘 여론이 그 말을 반기는지(양 진영 AI 같은 규칙) */
export function aiPickChoice(choices: { effects: { path: string; delta?: number }[] }[], bonus?: (i: number) => number): number {
  let best = 0;
  let bestScore = -Infinity;
  choices.forEach((c, i) => {
    const score = c.effects.reduce((sum, e) => sum + (e.delta ?? 0) * (e.path.startsWith('other') ? -1 : 1), 0) + (bonus?.(i) ?? 0);
    if (score > bestScore) { best = i; bestScore = score; }
  });
  return best;
}

export interface TeammateOptions {
  allow: Allow;
  /** 동료가 하루에 쓰는 행동력 */
  ap: number;
  /** 언론 이슈에 대응하는가 (플레이어가 언론을 맡지 않았을 때) */
  respond: boolean;
  /** 하루 상정 상한 — 지휘하는 플레이어 몫으로 자리를 남긴다 */
  maxSchedule: number;
  /** 하루 필리버스터 상한 — 상대 진영 야당 AI와 같은 손(하루 한 건) */
  maxFilibuster?: number;
  /** 동료 직함 — 방침을 받든 행동을 보고할 때 */
  who?: string;
}

/**
 * 플레이어가 법안 보고 때 정한 방침(stance)이 동료 AI의 손을 묶는다.
 * 방침이 없으면(보고 단계가 없는 시나리오) 예전처럼 동료가 알아서 판단한다.
 */
export function stanceAllows(stance: BillStance | undefined, kind: Action['kind'], side: Side, amended?: boolean, amendRejected?: boolean): boolean {
  if (!stance) return true;
  // 수정안이 거부되면 「수정」 방침은 정면 대응으로 넘어간다 — 여당은 원안 상정, 야당은 저지
  if (stance === 'amend' && !amended && amendRejected) stance = side === 'ruling' ? 'push' : 'block';
  if (stance === 'hold' || stance === 'watch' || stance === 'support') return false;
  if (side === 'ruling') {
    if (kind === 'schedule') return stance === 'push' || (stance === 'amend' && !!amended);
    if (kind === 'amend') return stance === 'amend';
    return stance === 'push';
  }
  if (kind === 'filibuster') return stance === 'block';
  if (kind === 'amend') return stance === 'amend';
  return stance === 'block';
}

/**
 * 같은 편 동료 AI — 상대 AI와 달리 플레이어 진영의 이익(성과와 정당성 둘 다)을 보고 움직인다.
 * 행동력 예산 안에서 가장 점수가 높은 수를 하나씩 고른다.
 */
export function teammateTurn(sc: Scenario, s: GameState, rng: Rng, o: TeammateOptions) {
  const side = s.playerSide;
  const g = s.parties[side].gauges;
  let ap = o.ap;
  let scheduled = 0;
  let filibustered = 0;
  const amendAction = sc.actions.find((a) => a.side === side && a.kind === 'amend' && o.allow(a));
  const canAmend = !!amendAction && amendAction.apCost <= o.ap;
  const billScore = (a: Action, b: Scenario['bills'][number]): number => {
    const st = s.bills[b.id];
    const w = b.weight[side];
    // 수정안이 거부됐거나, 동료 손으로는 수정안을 낼 여력이 없으면(행동력 부족) 「수정」 방침은 정면 대응으로
    const amendOut = st.amendTried?.includes(side) || !canAmend;
    if (!stanceAllows(st.stance, a.kind, side, st.amended, amendOut)) return 0;
    switch (a.kind) {
      case 'schedule':
        if (scheduled >= o.maxSchedule) return 0;
        if (st.stance) return 7 + w + b.centristStance * 0.5; // 플레이어가 정한 방침은 지시로 받든다
        return 4 + w + b.centristStance * 1.5 - (b.centristStance < 0 && g.centrist < 45 ? 3 : 0);
      case 'filibuster':
        if (filibustered >= (o.maxFilibuster ?? Infinity)) return 0;
        if (st.stance) return 10 + w; // 「결사 저지」 지시는 무엇보다 먼저 — 민생 법안이어도 막는다
        return b.centristStance > 0 ? 0 : 4 + w - b.centristStance;
      case 'amend':
        if (st.stance) return st.status === 'pending' && side === 'opposition' ? 0 : 5 + w;
        if (side === 'ruling') return b.centristStance < 0 ? 3 + w : 0;
        return st.status === 'pending' ? 0 : 3 + w;
      case 'challenge':
        return s.day >= sessionEndDay(sc) - 1 && strikeChance(b, st.amended) >= 0.25 ? 3 + strikeChance(b, st.amended) * 4 : 0;
      default:
        return 0;
    }
  };
  for (let guard = 0; guard < 12 && ap > 0; guard++) {
    const cands: { score: number; cost: number; run: () => void }[] = [];
    if (o.respond && sc.media) {
      for (const live of s.issues) {
        const card = issueById(sc, live.id);
        if (!card || card.against !== side) continue;
        const idx = card.responses[side].findIndex((r) => r.resolve);
        const r = card.responses[side][idx];
        if (r && r.apCost <= ap && canRespond(sc, s, live.id, idx, side)) {
          cands.push({ score: 3 + live.heat * 1.5, cost: r.apCost, run: () => respondIssue(sc, s, live.id, idx, side) });
        }
      }
    }
    for (const a of sc.actions) {
      if (a.side !== side || !o.allow(a) || a.apCost > ap) continue;
      if (a.target) {
        for (const b of sc.bills) {
          if (!canUse(sc, s, a, side, b.id)) continue;
          const score = billScore(a, b);
          if (score > 0) cands.push({ score, cost: a.apCost, run: () => {
            if (s.bills[b.id].stance && o.who) log(s, `${o.who}: 지시하신 「${b.title}」 — ${ORDER_SAY[a.kind] ?? '오늘 움직입니다'}`, side);
            performAction(sc, s, a, side, b.id, rng);
            if (a.kind === 'schedule') scheduled++;
            if (a.kind === 'filibuster') filibustered++;
          } });
        }
      } else if (canUse(sc, s, a, side)) {
        const score = a.kind === 'generic' ? scoreGeneric(sc, s, a, side) : a.kind === 'persuadeAlly' && s.world.allyRelation >= 45 ? 6 : 0;
        if (score > 0) cands.push({ score, cost: a.apCost, run: () => {
          if (a.kind === 'generic') log(s, `${s.parties[side].name}, ${a.label}`, side);
          performAction(sc, s, a, side, undefined, rng);
        } });
      }
    }
    const best = cands.filter((c) => c.score > 2).sort((x, y) => y.score - x.score + (rng.next() - 0.5) * 0.5)[0];
    if (!best) break;
    best.run();
    ap -= best.cost;
  }
}
