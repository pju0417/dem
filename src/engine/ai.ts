import type { Action, GameState, Scenario, Side } from './types';
import { Rng } from './rng';
import { canUse, performAction } from './actions';
import { getAt } from './paths';
import { canRespond, issueById, respondIssue } from './media';

/** 일반 행동 점수: 낮은 게이지를 올려주는 행동일수록 높음 */
function scoreGeneric(s: GameState, a: Action, side: Side): number {
  let score = 0;
  for (const e of a.effects) {
    if (e.delta === undefined) continue;
    const cur = getAt(s, e.path, side);
    if (typeof cur !== 'number') continue;
    const need = Math.max(0, 70 - cur) / 20; // 70 미만일 때만, 낮을수록 가중
    const sign = e.path.startsWith('other') || e.path.endsWith('.other') ? -1 : 1;
    const isOppSide = side === 'opposition' && e.path === 'world.allyRelation' ? -1 : 1;
    score += e.delta * need * sign * isOppSide;
  }
  return score;
}

function bestGeneric(sc: Scenario, s: GameState, side: Side): Action | undefined {
  const cands = sc.actions.filter((a) => a.kind === 'generic' && !a.outOfProcedure && !a.covert && canUse(sc, s, a, side));
  let best: Action | undefined;
  let bestScore = 4;
  for (const a of cands) {
    const sc2 = scoreGeneric(s, a, side);
    if (sc2 > bestScore) { best = a; bestScore = sc2; }
  }
  return best;
}

const findKind = (sc: Scenario, side: Side, kind: Action['kind']) =>
  sc.actions.find((a) => a.side === side && a.kind === kind);

/** 미디어 AI: 나를 겨냥한 이슈는 진화, 상대 이슈는 키우기. 가끔 비공개 행동도 쓴다 */
export function mediaAiTurn(sc: Scenario, s: GameState, side: Side, rng: Rng) {
  if (!sc.media) return;
  for (const live of [...s.issues]) {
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
  const covert = sc.actions.filter(
    (a) => a.side === side && a.covert && !a.effects.some((e) => e.path === 'ap') && canUse(sc, s, a, side),
  );
  if (covert.length && rng.chance(0.1)) {
    const a = covert[Math.floor(rng.next() * covert.length)];
    performAction(sc, s, a, side, undefined, rng);
  }
}

/** 여당 AI — 전략 단계 시작 시 먼저 움직임 */
export function rulingAiTurn(sc: Scenario, s: GameState, rng: Rng) {
  const side: Side = 'ruling';
  mediaAiTurn(sc, s, side, rng);
  const g = bestGeneric(sc, s, side);
  if (g) performAction(sc, s, g, side, undefined, rng);

  const schedule = findKind(sc, side, 'schedule');
  if (!schedule) return;
  const carried = Object.values(s.bills).filter((b) => b.status === 'filibuster').length;
  const slots = Math.max(0, sc.floorSlotsPerDay - carried);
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
export function oppositionAiTurn(sc: Scenario, s: GameState, rng: Rng) {
  const side: Side = 'opposition';
  mediaAiTurn(sc, s, side, rng);
  const fil = findKind(sc, side, 'filibuster');
  if (fil) {
    for (const id of s.agenda) {
      const bill = sc.bills.find((b) => b.id === id)!;
      if (bill.weight.opposition >= 2 && canUse(sc, s, fil, side, id) && rng.chance(0.85)) {
        performAction(sc, s, fil, side, id, rng);
        break;
      }
    }
  }
  const persuade = findKind(sc, side, 'persuadeAlly');
  if (persuade && s.world.allyRelation >= 45 && canUse(sc, s, persuade, side) && rng.chance(0.35)) {
    performAction(sc, s, persuade, side, undefined, rng);
  }
  const g = bestGeneric(sc, s, side);
  if (g) performAction(sc, s, g, side, undefined, rng);

  const challenge = findKind(sc, side, 'challenge');
  if (challenge && s.day >= sc.days - 1) {
    const target = sc.bills
      .filter((b) => canUse(sc, s, challenge, side, b.id))
      .sort((a, b) => b.constitutionalRisk - a.constitutionalRisk)[0];
    if (target && target.constitutionalRisk >= 0.1) performAction(sc, s, challenge, side, target.id, rng);
  }
}

/** 이벤트 선택지 AI: 자기 쪽 이득 − 상대 이득이 큰 것 */
export function aiPickChoice(choices: { effects: { path: string; delta?: number }[] }[]): number {
  let best = 0;
  let bestScore = -Infinity;
  choices.forEach((c, i) => {
    const score = c.effects.reduce((sum, e) => sum + (e.delta ?? 0) * (e.path.startsWith('other') ? -1 : 1), 0);
    if (score > bestScore) { best = i; bestScore = score; }
  });
  return best;
}
