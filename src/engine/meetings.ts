/**
 * 회의 장면 — 고정 일정(아침 회의·본회의 개의·의원총회)에 직접 참석하면 그 자리의 짧은 장면이 열린다.
 * 장면마다 선택지 2~3개: 그 자리에서 정하는 일(효과)이거나, 언론 대응을 참모진(대변인실)에게 맡기는 일(delegate).
 * 맡기면 시간을 쓰지 않고 그 자리에서 처리된다 — 대신 그 장면의 다른 선택(효과)을 포기한다.
 * 참모진이 대신할 수 있는 건 논평·브리핑 같은 언론 대응뿐: 의원과의 약속·상임위 수·사과·인터뷰·토론은 본인이 해야 한다.
 * 장면이 없으면 참석은 예전처럼 기록 한 줄.
 */
import type { DelegateKind, DelegationRules, FixedSlot, GameState, Scenario, SceneChoice, SlotScene } from './types';
import { Rng } from './rng';
import { applyEffects, checkAll } from './paths';
import { log } from './actions';
import { canRespond, issueById, respondIssue } from './media';
import { hhmm } from './clock';

export const sceneById = (sc: Scenario, id: string): SlotScene | undefined => sc.clock?.scenes?.find((x) => x.id === id);

/** 이 일정에서 열릴 수 있는 장면 */
export function scenesFor(sc: Scenario, s: GameState, slotId: string): SlotScene[] {
  return (sc.clock?.scenes ?? []).filter(
    (x) =>
      x.slots.includes(slotId) &&
      (!x.side || x.side === s.playerSide) &&
      (!x.dayRange || (s.day >= x.dayRange[0] && s.day <= x.dayRange[1])) &&
      checkAll(s, x.trigger, s.playerSide),
  );
}

/** 이 장면이 지금 다 쓸모 있나 — 맡기는 선택지가 있으면 맡길 일도, 챙길 일을 알리는 장면이면 챙길 일도 있어야 */
const useful = (sc: Scenario, s: GameState, x: SlotScene) =>
  x.choices.every((c) => !c.delegate || sceneChoiceOpen(sc, s, c)) && (x.remind !== 'promises' || promisesDue(s).length > 0);

/** 이 일정의 장면 하나 — 지금 쓸모 있고 아직 안 본 것부터, 시드로 */
export function pickScene(sc: Scenario, s: GameState, slotId: string, rng: Rng): SlotScene | undefined {
  const all = scenesFor(sc, s, slotId);
  if (!all.length) return undefined;
  const seen = (x: SlotScene) => !!s.seenScenes?.includes(x.id);
  const tiers = [all.filter((x) => useful(sc, s, x) && !seen(x)), all.filter((x) => useful(sc, s, x)), all.filter((x) => !seen(x)), all];
  const pool = tiers.find((t) => t.length)!;
  return pool[Math.floor(rng.next() * pool.length)];
}

/** 맡길 일이 지금 몇 건 있나 (0이면 그 선택지는 닫힌다) */
export function delegateCount(sc: Scenario, s: GameState, kind: DelegateKind): number {
  return kind === 'issues' ? Math.min(delegationOf(sc).issues, issuesToHandle(sc, s).length) : 0;
}

export function sceneChoiceOpen(sc: Scenario, s: GameState, c: SceneChoice): boolean {
  if (!checkAll(s, c.requires, s.playerSide)) return false;
  return !c.delegate || c.delegate.some((k) => delegateCount(sc, s, k) > 0);
}

/** 참석하면서 장면을 연다 (장면이 없으면 아무것도 안 함) */
export function openMeeting(sc: Scenario, s: GameState, f: FixedSlot, rng: Rng) {
  const x = pickScene(sc, s, f.id, rng);
  if (!x || !x.choices.some((c) => sceneChoiceOpen(sc, s, c))) return;
  s.meeting = { slotId: f.id, sceneId: x.id, at: f.at };
  s.seenScenes = [...(s.seenScenes ?? []), x.id];
}

const DEFAULT_RULES: DelegationRules = { scale: 0.5, issues: 2 };
export const delegationOf = (sc: Scenario): DelegationRules => sc.clock?.delegation ?? DEFAULT_RULES;

const LABEL: Record<DelegateKind, string> = { issues: '언론 대응' };
/** 받침에 따라 은/는 */
const eunNeun = (w: string) => {
  const code = w.charCodeAt(w.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? '은' : '는';
};

/** 맡길 뉴스 이슈 — 대변인실이 할 수 있는 정리 대응(사과처럼 본인이 해야 하는 것 빼고)이 있는 것, 열기 높은 것부터 */
function issuesToHandle(sc: Scenario, s: GameState) {
  const me = s.playerSide;
  return s.issues
    .map((live) => {
      const card = issueById(sc, live.id);
      const idx = card && card.against === me ? card.responses[me].findIndex((r) => r.resolve && !r.inPerson) : -1;
      return { live, idx };
    })
    .filter(({ live, idx }) => idx >= 0 && canRespond(sc, s, live.id, idx, me))
    .sort((a, b) => b.live.heat - a.live.heat);
}

/** 오늘·내일 기한 약속 — 대신 갈 수 없으니 알려 주기만 한다 */
const promisesDue = (s: GameState) =>
  (s.promises ?? []).filter((p) => p.side === s.playerSide && p.state === 'open' && p.dueDay <= s.day + 1).sort((a, b) => a.dueDay - b.dueDay);

/** 맡긴 일을 처리한다 — 시간은 쓰지 않지만 직접 하는 것보다 약하고(효과 배율), 한 번에 맡길 양에 한계가 있다 */
function delegate(sc: Scenario, s: GameState, kinds: DelegateKind[]) {
  const me = s.playerSide;
  const r = delegationOf(sc);
  for (const k of kinds) {
    if (k === 'issues') for (const { live, idx } of issuesToHandle(sc, s).slice(0, r.issues)) respondIssue(sc, s, live.id, idx, me, r.scale, '대변인실');
  }
}

/** 장면에서 고른다. index가 없으면 자동 참석의 기본 선택 */
export function chooseMeeting(sc: Scenario, s: GameState, index: number | undefined, _rng?: Rng): boolean {
  const m = s.meeting;
  if (!m) return false;
  const x = sceneById(sc, m.sceneId)!;
  let i = index ?? x.autoChoice ?? 0;
  if (index === undefined && !sceneChoiceOpen(sc, s, x.choices[i])) i = x.choices.findIndex((c) => sceneChoiceOpen(sc, s, c));
  const c = x.choices[i];
  if (!c || !sceneChoiceOpen(sc, s, c)) return false;
  s.meeting = undefined;
  const from = s.log.length;
  applyEffects(s, c.effects, s.playerSide);
  log(s, `${hhmm(m.at)} [${x.speaker}] ${c.log ?? c.label}${c.delegate ? ` — ${c.delegate.map((k) => LABEL[k]).join('·')}${eunNeun(LABEL[c.delegate[c.delegate.length - 1]])} 참모진이 처리` : ''}`, s.playerSide, 'neutral');
  if (c.delegate) delegate(sc, s, c.delegate);
  for (const l of s.log.slice(from)) l.at ??= m.at;
  return true;
}
