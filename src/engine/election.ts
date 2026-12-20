/**
 * 장 중간 총선 — 시나리오 election.day 밤에 의석을 다시 짠다(재적도 바뀔 수 있다).
 * 득표율 = 기본 득표율 + k.legit×(정당성 축 − 50) + k.approval×(지지율 − 시작 지지율) — 여야 두 당만 움직이고 나머지는 기본값.
 * 의석 = 득표율^gamma 비례(최대 잔여) — 소선거구의 승자 쏠림을 흉내 낸다.
 * caseSwing이 있으면 소추 결과(가결·부결·폐기)가 소추 측 득표율을 방어 측으로 옮긴다 — 탄핵 역풍.
 */
import type { GameState, PartyRole, Scenario, Side } from './types';
import { legitimacyOf } from './endings';
import { log } from './actions';
import { checkAll, otherSide } from './paths';
import { seatTotal } from './rules';

const ROLES: PartyRole[] = ['ruling', 'opposition', 'ally', 'independent'];


export const electionOn = (sc: Scenario) => !!sc.election;
const STAGE_WIND: Record<string, string> = { passed: '가결', failed: '부결', lapsed: '폐기', dropped: '무산' };

/** 소추 결과가 남긴 바람 — amount는 방어 측으로 옮기는 득표율(음수면 소추 측으로), notes는 크기를 바꾼 까닭 */
export function caseSwingOf(sc: Scenario, s: GameState): { amount: number; notes: string[] } {
  const cs = sc.election?.caseSwing;
  const stage = s.impeachCase?.stage;
  if (!cs || !sc.impeachCase || !stage || stage === 'draft' || stage === 'filed') return { amount: 0, notes: [] };
  const base = cs[stage] ?? 0;
  if (!base) return { amount: 0, notes: [] };
  const P = sc.impeachCase.prosecutor;
  const notes: string[] = [];
  let scale = 1;
  for (const r of cs.relief ?? []) {
    if (!checkAll(s, r.when, P)) continue;
    scale -= r.by;
    notes.push(r.label);
  }
  scale = Math.min(cs.cap ?? Infinity, Math.max(cs.floor ?? 0, scale));
  return { amount: base * scale, notes };
}

/** 지금 판세로 본 득표율 (합 1) */
export const electionShares = (sc: Scenario, s: GameState): Record<PartyRole, number> => electionOutlook(sc, s).share;

/** 득표율과, 그 안에 실제로 든 소추 바람(maxLead로 줄어든 뒤) */
export function electionOutlook(sc: Scenario, s: GameState): { share: Record<PartyRole, number>; swing: { amount: number; notes: string[] } } {
  const e = sc.election!;
  const raw = {} as Record<PartyRole, number>;
  for (const r of ROLES) {
    let v = e.share[r] ?? 0;
    if (r === 'ruling' || r === 'opposition') {
      const side = r as Side;
      const start = sc.parties.find((p) => p.role === side)?.gauges?.approval ?? s.parties[side].gauges.approval;
      v += e.k.legit * (legitimacyOf(s, side) - 50) + e.k.approval * (s.parties[side].gauges.approval - start);
    }
    else {
      // 협력정당·무소속은 시나리오가 게이지를 준 정당만 움직인다(그 정당을 이끄는 역할이 있을 때)
      const def = sc.parties.find((p) => p.role === r)?.gauges;
      if (def) {
        const g = s.parties[r].gauges;
        v += e.k.legit * (g.centrist - def.centrist) + e.k.approval * (g.approval - def.approval);
      }
    }
    raw[r] = v;
  }
  const wind = caseSwingOf(sc, s);
  let swing = wind.amount;
  if (swing && sc.impeachCase) {
    const P = sc.impeachCase.prosecutor;
    const D = otherSide(P);
    const maxLead = sc.election!.caseSwing!.maxLead;
    if (maxLead !== undefined) {
      // 바람을 받는 쪽이 이미 앞서 있으면 그만큼 덜 분다(옮긴 x만큼 격차는 2x 벌어진다)
      const lead = swing > 0 ? raw[D] - raw[P] : raw[P] - raw[D];
      const room = Math.max(0, (maxLead - lead) / 2);
      swing = Math.sign(swing) * Math.min(Math.abs(swing), room);
    }
    raw[P] -= swing;
    raw[D] += swing;
  }
  for (const r of ROLES) raw[r] = Math.max(0.02, raw[r]);
  const sum = ROLES.reduce((n, r) => n + raw[r], 0);
  for (const r of ROLES) raw[r] /= sum;
  return { share: raw, swing: { amount: swing, notes: wind.notes } };
}

/** 득표율 → 의석 (득표율^gamma 비례, 최대 잔여) */
export function electionSeats(sc: Scenario, shares: Record<PartyRole, number>): Record<PartyRole, number> {
  const e = sc.election!;
  const w = ROLES.map((r) => shares[r] ** e.gamma);
  const sum = w.reduce((a, b) => a + b, 0);
  const exact = w.map((x) => (x / sum) * e.totalSeats);
  const seats = exact.map(Math.floor);
  let left = e.totalSeats - seats.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r);
  for (const o of order) {
    if (left <= 0) break;
    seats[o.i] += 1;
    left -= 1;
  }
  return Object.fromEntries(ROLES.map((r, i) => [r, seats[i]])) as Record<PartyRole, number>;
}

/** 총선 밤 — 의석을 바꾸고 기록한다 */
export function electionNight(sc: Scenario, s: GameState) {
  const e = sc.election;
  if (!e || s.election || s.day !== e.day) return;
  const before = Object.fromEntries(ROLES.map((r) => [r, s.parties[r].seats])) as Record<PartyRole, number>;
  const { share, swing } = electionOutlook(sc, s);
  const after = electionSeats(sc, share);
  s.election = { before, after, share, totalBefore: seatTotal(sc, s), ...(swing.amount ? { swing } : {}) };
  for (const r of ROLES) s.parties[r].seats = after[r];
  s.totalSeats = e.totalSeats;
  const first: Side = after.ruling >= after.opposition ? 'ruling' : 'opposition';
  const line = ROLES.filter((r) => after[r] > 0).map((r) => `${s.parties[r].name} ${after[r]}`).join(' · ');
  log(s, `🗳 총선 개표 — ${line} (재적 ${e.totalSeats})`, first, first === s.playerSide ? 'good' : 'bad');
  if (swing.amount && sc.impeachCase) {
    const gainer: Side = swing.amount > 0 ? otherSide(sc.impeachCase.prosecutor) : sc.impeachCase.prosecutor;
    const why = swing.notes.length ? ` (${swing.notes.join(' · ')})` : '';
    log(s, `🌬 탄핵 ${STAGE_WIND[s.impeachCase!.stage] ?? '결과'}의 바람 — ${s.parties[gainer].name} 득표율 약 ${Math.round(Math.abs(swing.amount) * 1000) / 10}%p${why}`, gainer, gainer === s.playerSide ? 'good' : 'bad');
  }
  const maj = Math.floor(e.totalSeats / 2) + 1;
  s.headlines.push(after[first] >= maj ? `총선, ${s.parties[first].name} 단독 과반 ${after[first]}석` : `총선, ${s.parties[first].name} 제1당 ${after[first]}석 — 과반 없음`);
}
