/**
 * 장 중간 총선 — 시나리오 election.day 밤에 의석을 다시 짠다(재적도 바뀔 수 있다).
 * 득표율 = 기본 득표율 + k.legit×(정당성 축 − 50) + k.approval×(지지율 − 시작 지지율) — 여야 두 당만 움직이고 나머지는 기본값.
 * 의석 = 득표율^gamma 비례(최대 잔여) — 소선거구의 승자 쏠림을 흉내 낸다.
 */
import type { GameState, PartyRole, Scenario, Side } from './types';
import { legitimacyOf } from './endings';
import { log } from './actions';
import { seatTotal } from './rules';

const ROLES: PartyRole[] = ['ruling', 'opposition', 'ally', 'independent'];


export const electionOn = (sc: Scenario) => !!sc.election;

/** 지금 판세로 본 득표율 (합 1) */
export function electionShares(sc: Scenario, s: GameState): Record<PartyRole, number> {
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
    raw[r] = Math.max(0.02, v);
  }
  const sum = ROLES.reduce((n, r) => n + raw[r], 0);
  for (const r of ROLES) raw[r] /= sum;
  return raw;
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
  const share = electionShares(sc, s);
  const after = electionSeats(sc, share);
  s.election = { before, after, share, totalBefore: seatTotal(sc, s) };
  for (const r of ROLES) s.parties[r].seats = after[r];
  s.totalSeats = e.totalSeats;
  const first: Side = after.ruling >= after.opposition ? 'ruling' : 'opposition';
  const line = ROLES.filter((r) => after[r] > 0).map((r) => `${s.parties[r].name} ${after[r]}`).join(' · ');
  log(s, `🗳 총선 개표 — ${line} (재적 ${e.totalSeats})`, first, first === s.playerSide ? 'good' : 'bad');
  const maj = Math.floor(e.totalSeats / 2) + 1;
  s.headlines.push(after[first] >= maj ? `총선, ${s.parties[first].name} 단독 과반 ${after[first]}석` : `총선, ${s.parties[first].name} 제1당 ${after[first]}석 — 과반 없음`);
}
