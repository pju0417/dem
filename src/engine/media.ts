/**
 * 미디어 시스템 — 국회 밖의 싸움.
 *  · 언론 주도권(world.media): 두 진영의 줄다리기. 저녁마다 차이만큼 중도 신뢰가 움직이고, 50으로 서서히 돌아간다.
 *  · 이슈 보드(state.issues): 아침마다 뉴스 이슈가 터지고, 대응하지 않으면 저녁마다 해당 진영이 타격을 입는다.
 *  · 비공개 행동(covert): 효과는 즉시, 저녁마다 확률로 발각 → 스캔들 이슈 + 처벌.
 * 시나리오에 media 블록이 없으면 모든 함수가 아무것도 하지 않는다.
 */
import type { Action, Effect, GameState, IssueCard, Scenario, Side } from './types';
import { Rng } from './rng';
import { applyEffects, checkAll, otherSide } from './paths';
import { clamp } from './rules';
import { log } from './actions';

export const issueById = (sc: Scenario, id: string): IssueCard | undefined => sc.issues?.find((i) => i.id === id);

export const mediaOn = (sc: Scenario) => !!sc.media;

/** 이슈를 보드에 올린다. 이미 있으면 열기만 +1 */
export function spawnIssue(sc: Scenario, s: GameState, id: string) {
  const card = issueById(sc, id);
  if (!card) return;
  const live = s.issues.find((i) => i.id === id);
  if (live) {
    live.heat = Math.min(3, live.heat + 1);
    live.age = 0;
    return;
  }
  s.issues.push({ id, heat: card.heat, age: 0 });
  // 출처(가짜뉴스 유포자)는 드러내지 않는다 — 타격받는 진영의 기록으로 남김
  log(s, `[속보] ${card.title}`, card.against, 'bad');
}

/** 아침: 새 이슈 추첨 */
export function drawIssues(sc: Scenario, s: GameState, rng: Rng) {
  if (!sc.media || !sc.issues) return;
  for (let n = 0; n < sc.media.issuesPerDay && s.issues.length < sc.media.maxActive; n++) {
    const pool = sc.issues.filter(
      (i) =>
        !i.spawnOnly &&
        !s.issues.some((a) => a.id === i.id) &&
        !s.seenEvents.includes(`issue:${i.id}`) &&
        (!i.dayRange || (s.day >= i.dayRange[0] && s.day <= i.dayRange[1])) &&
        checkAll(s, i.trigger, i.against),
    );
    const pick = rng.pickWeighted(pool, (i) => i.weight ?? 1);
    if (!pick) return;
    s.seenEvents.push(`issue:${pick.id}`);
    spawnIssue(sc, s, pick.id);
  }
}

const respondedKey = (issueId: string, side: Side) => `issue:${issueId}:${side}`;

/** 이 진영이 오늘 이 이슈에 대응할 수 있는지 (AP 제외) */
export function canRespond(sc: Scenario, s: GameState, issueId: string, index: number, side: Side): boolean {
  if (!s.issues.some((i) => i.id === issueId)) return false;
  if (s.usedToday.includes(respondedKey(issueId, side))) return false;
  return !!issueById(sc, issueId)?.responses[side]?.[index];
}

/** 효과를 줄인다 — 수치 변화는 배율만큼(0이 되지 않게 최소 1), 값 지정은 그대로 */
export function scaleEffects(effects: Effect[], k: number): Effect[] {
  if (k === 1) return effects;
  return effects.map((e) => (e.delta ? { ...e, delta: Math.sign(e.delta) * Math.max(1, Math.floor(Math.abs(e.delta) * k)) } : e));
}

/** 이슈 대응. scale < 1 이면 참모진이 대신한 대응 — 효과가 줄어든다 */
export function respondIssue(sc: Scenario, s: GameState, issueId: string, index: number, side: Side, scale = 1, by?: string) {
  const card = issueById(sc, issueId)!;
  const r = card.responses[side][index];
  s.usedToday.push(respondedKey(issueId, side));
  applyEffects(s, scaleEffects(r.effects, scale), side);
  const live = s.issues.find((i) => i.id === issueId)!;
  const who = s.parties[side].name + (by ? `(${by})` : '');
  if (r.resolve) {
    s.issues = s.issues.filter((i) => i.id !== issueId);
    log(s, `${who}, 「${card.title}」 ${r.label} — 이슈 진화`, side, 'good');
    return;
  }
  if (r.heat) live.heat = Math.max(0, Math.min(3, live.heat + r.heat));
  if (live.heat <= 0) {
    s.issues = s.issues.filter((i) => i.id !== issueId);
    log(s, `${who}, 「${card.title}」 ${r.label} — 이슈 잠잠해져`, side, 'good');
  } else {
    log(s, `${who}, 「${card.title}」 ${r.label}${r.heat && r.heat > 0 ? ' — 논란 확산' : ''}`, side);
  }
}

/** 행동에 딸린 미디어 효과(이슈 띄우기·물타기·비공개 기록) */
export function applyActionMedia(sc: Scenario, s: GameState, action: Action, side: Side) {
  if (action.spawnIssue) spawnIssue(sc, s, action.spawnIssue);
  if (action.smokescreen) {
    for (const live of s.issues) {
      if (issueById(sc, live.id)?.against === side) live.heat -= action.smokescreen;
    }
    const cooled = s.issues.filter((i) => i.heat <= 0).length;
    s.issues = s.issues.filter((i) => i.heat > 0);
    log(s, `${s.parties[side].name} 쪽에서 흘린 다른 뉴스가 지면을 덮어 — 불리한 이슈 ${cooled ? `${cooled}건 묻혀` : '관심 분산'}`, side);
  }
  if (action.covert) s.covertOps.push({ actionId: action.id, side, day: s.day });
}

/** 비공개 행동 발각 판정 */
export function rollExposure(sc: Scenario, s: GameState, rng: Rng, final = false) {
  const remaining = [];
  for (const op of s.covertOps) {
    const action = sc.actions.find((a) => a.id === op.actionId);
    if (!action?.covert) continue;
    if (rng.chance(action.covert.risk)) {
      applyEffects(s, action.covert.exposed, op.side);
      s.flags[`scandal_${op.side}`] = Number(s.flags[`scandal_${op.side}`] ?? 0) + 1;
      log(s, `${final ? '[회기 후 수사] ' : ''}${s.parties[op.side].name}의 「${action.label}」 발각`, op.side, 'bad');
      if (!final) spawnIssue(sc, s, action.covert.scandal);
    } else remaining.push(op);
  }
  s.covertOps = remaining;
}

/** 저녁: 이슈 타격 → 발각 판정 → 주도권에 따른 중도 신뢰 이동 → 주도권 복귀 */
export function eveningMedia(sc: Scenario, s: GameState, rng: Rng) {
  const m = sc.media;
  if (!m) return;
  const keep = [];
  for (const live of s.issues) {
    const card = issueById(sc, live.id);
    if (!card) continue;
    applyEffects(
      s,
      card.unanswered.map((e) => (e.delta !== undefined ? { ...e, delta: e.delta * live.heat } : e)),
      card.against,
    );
    live.age += 1;
    if (live.age >= m.lifetime) log(s, `「${card.title}」 뉴스 사이클에서 밀려나`, card.against);
    else keep.push(live);
  }
  s.issues = keep;

  rollExposure(sc, s, rng);

  const media = s.world.media;
  if (!media) return;
  const gap = media.ruling - media.opposition;
  const drift = Math.max(-m.maxDrift, Math.min(m.maxDrift, Math.round(gap / m.driftDivisor)));
  if (drift !== 0) {
    s.parties.ruling.gauges.centrist = clamp(s.parties.ruling.gauges.centrist + drift);
    s.parties.opposition.gauges.centrist = clamp(s.parties.opposition.gauges.centrist - drift);
    const lead: Side = drift > 0 ? 'ruling' : 'opposition';
    if (Math.abs(drift) >= 2) log(s, `여론전 우위 — ${s.parties[lead].name}의 프레임이 저녁 뉴스를 장악`, lead, 'good');
  }
  for (const side of ['ruling', 'opposition'] as Side[]) {
    media[side] = clamp(Math.round(50 + (media[side] - 50) * (1 - m.decay)));
  }
}
