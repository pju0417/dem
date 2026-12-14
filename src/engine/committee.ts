/**
 * 상임위 단계 — 법안이 바로 본회의로 가지 않고 소위 → 전체회의 → 법사위를 밟는다.
 * 시나리오 `committee`로 켠다. 밤마다 묶이지 않은 법안은 그 단계 위원장이 autoFor 진영이면 저절로 한 단계 나아가고,
 * 행동(advance·hold)으로 밀거나 묶는다. 단계를 다 밟은 법안만 본회의에 상정할 수 있다.
 */
import { sessionClosed } from './chapters';
import type { Action, BillState, CommitteeStage, GameState, Scenario, Side } from './types';
import { billById, log } from './actions';
import { otherSide } from './paths';

export const committeeOn = (sc: Scenario) => !!sc.committee?.stages.length;

/** 본회의 부의 가능 단계 번호 */
export const floorStage = (sc: Scenario) => sc.committee?.stages.length ?? 0;

export function initCommittee(sc: Scenario, s: GameState) {
  const c = sc.committee;
  if (!c || sessionClosed(s)) return;
  s.committee = { chairs: { ...c.startChairs } };
  for (const b of sc.bills) s.bills[b.id].stage = Math.min(c.stages.length, c.start?.[b.id] ?? 0);
}

/** 본회의에 올릴 수 있는가 (상임위 장치가 없으면 늘 그렇다) */
export const floorReady = (sc: Scenario, st: BillState) => !committeeOn(sc) || (st.stage ?? floorStage(sc)) >= floorStage(sc);

/** 법안이 지금 있는 상임위 단계 (부의됐으면 undefined) */
export function stageOf(sc: Scenario, st: BillState): CommitteeStage | undefined {
  if (!committeeOn(sc) || st.stage === undefined) return undefined;
  return sc.committee!.stages[st.stage];
}

/** 지금 단계 위원장 진영 */
export function chairOf(sc: Scenario, s: GameState, st: BillState): Side | undefined {
  const stage = stageOf(sc, st);
  return stage ? s.committee?.chairs[stage.chair] : undefined;
}

export const chairName = (sc: Scenario, key: string) => sc.committee?.chairs[key] ?? key;

/** 상임위 행동의 대상이 될 수 있는가 */
export function validCommittee(sc: Scenario, s: GameState, action: Action, billId: string): boolean {
  if (!committeeOn(sc)) return false;
  const st = s.bills[billId];
  const stage = stageOf(sc, st);
  if (!stage || st.status !== 'pending' || st.fastTrackDay !== undefined) return false;
  const m = action.committee ?? {};
  if (m.stages && !m.stages.includes(stage.id)) return false;
  const chair = s.committee?.chairs[stage.chair];
  if (m.chair === 'self' && chair !== action.side) return false;
  if (m.chair === 'other' && chair !== otherSide(action.side)) return false;
  for (const [k, who] of Object.entries(m.chairs ?? {})) {
    if (s.committee?.chairs[k] !== (who === 'self' ? action.side : otherSide(action.side))) return false;
  }
  if (m.minWaited && (st.waited ?? 0) < m.minWaited) return false;
  // 숙려: 한 법안은 하루에 한 단계까지 (신속처리 지정·본회의 부의 요구는 단계를 밟는 게 아니라 예외)
  if (action.kind === 'advance' && !m.fastTrack && !m.toEnd && st.movedDay === s.day) return false;
  if (m.once && st.used?.includes(action.id)) return false;
  const held = (st.hold ?? 0) > 0;
  if (m.ifHeldBy && (!held || !m.ifHeldBy.includes(st.holdBy ?? ''))) return false;
  if (action.kind === 'hold') return !held;
  return !held || !!m.ignoreHold;
}

/** 상임위 행동 실행 */
export function performCommittee(sc: Scenario, s: GameState, action: Action, side: Side, billId: string) {
  const st = s.bills[billId];
  const bill = billById(sc, billId);
  const stage = stageOf(sc, st)!;
  const m = action.committee ?? {};
  const who = s.parties[side].name;
  if (m.once) (st.used ??= []).push(action.id);
  if (action.kind === 'hold') {
    st.hold = Math.max(1, m.days ?? 1);
    st.holdBy = action.id;
    log(s, `${who}, 「${bill.title}」 ${action.label} — ${stage.label} 심사 ${st.hold}일 묶임`, side);
    return;
  }
  st.hold = 0;
  st.holdBy = undefined;
  if (m.fastTrack) {
    st.fastTrackDay = s.day + m.fastTrack;
    log(s, `${who}, 「${bill.title}」 ${action.label} — ${m.fastTrack}일 뒤 본회의 자동 부의`, side);
    return;
  }
  st.stage = m.toEnd ? floorStage(sc) : Math.min(floorStage(sc), (st.stage ?? 0) + 1);
  st.waited = 0;
  st.movedDay = s.day;
  log(s, `${who}, 「${bill.title}」 ${action.label} — ${nextLabel(sc, st)}`, side);
}

const nextLabel = (sc: Scenario, st: BillState) => (floorReady(sc, st) ? '본회의 부의' : `${stageOf(sc, st)!.label}로`);

/** 아침: 신속처리 기한·묶임 풀기·지난밤 심사 진행 */
export function morningCommittee(sc: Scenario, s: GameState) {
  const c = sc.committee;
  if (!c) return;
  for (const b of sc.bills) {
    const st = s.bills[b.id];
    if (st.known === false || st.status !== 'pending' || floorReady(sc, st)) continue;
    if (st.fastTrackDay !== undefined) {
      if (s.day >= st.fastTrackDay) {
        st.stage = floorStage(sc);
        st.fastTrackDay = undefined;
        log(s, `「${b.title}」 신속처리 기한 도래 — 본회의 자동 부의`, c.autoFor);
      }
      continue;
    }
    if ((st.hold ?? 0) > 0) {
      st.hold! -= 1;
      if (!st.hold) st.holdBy = undefined;
      continue;
    }
    const stage = stageOf(sc, st)!;
    const need = s.committee?.chairs[stage.chair] === c.autoFor ? 1 : c.slowNights ?? 1;
    st.waited = (st.waited ?? 0) + 1;
    if (st.waited < need) continue;
    st.waited = 0;
    st.stage = (st.stage ?? 0) + 1;
    s.log.push({ day: s.day, side: c.autoFor, text: `「${b.title}」 밤사이 ${stage.label} 마침 — ${nextLabel(sc, st)}`, tone: 'neutral', offRecord: true });
  }
}
