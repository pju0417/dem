/**
 * 재보궐선거 — 권역마다 빈 한 석. 유세로 권역 판세를 움직이고, 정한 날 밤에 개표한다.
 * 판세 = 권역 기본 판세 + 유세로 쌓인 판세 + 중도 신뢰·지지층 차이 − 의혹 열기 차이.
 * 개표 결과로 의석이 실제로 바뀌어, 뒤 장의 표결과 다음 총선 예측에 이어진다.
 * 대칭: 양 진영 모두 당 조직이 하루 machinePerDay번 유세하고, 플레이어는 직접 더 간다(상대 AI 지도부는 aiPerDay번).
 */
import type { ByElectionSeat, GameState, PartyRole, Scenario, Side } from './types';
import type { Rng } from './rng';
import { applyEffects, otherSide } from './paths';
import { log } from './actions';
import { canSpend, placeOf, REGION, spend, travelTime, type TimeCost } from './clock';

const SIDES: Side[] = ['ruling', 'opposition'];
const sign = (side: Side) => (side === 'ruling' ? 1 : -1);

export const byElectionOn = (sc: Scenario, s: GameState) => !!sc.byElection && !!s.byElection;

/** 유세 기간인가 (개표 전) */
export const campaignOpen = (sc: Scenario, s: GameState) =>
  byElectionOn(sc, s) && !s.byElection!.results && s.day >= sc.byElection!.fromDay && s.day <= sc.byElection!.day;

export function initByElection(sc: Scenario, s: GameState) {
  if (!sc.byElection) return;
  const regions = [...new Set(sc.byElection.seats.map((x) => x.region))];
  s.byElection = {
    swing: Object.fromEntries(regions.map((r) => [r, 0])),
    visits: Object.fromEntries(regions.map((r) => [r, { ruling: 0, opposition: 0 }])),
    today: { ruling: [], opposition: [] },
  };
}

/** 진영의 의혹 열기 합 (보도된 것만) */
const scandalHeat = (s: GameState, side: Side) =>
  (s.scandals ?? []).filter((x) => x.target === side && (x.stage === 'report' || x.stage === 'spread')).reduce((n, x) => n + x.heat, 0);

/** 이 석의 판세 점수 (+면 여당 쪽) */
export function seatScore(sc: Scenario, s: GameState, seat: ByElectionSeat): number {
  const w = sc.byElection!.weights;
  const g = (side: Side) => s.parties[side].gauges;
  return (
    seat.lean +
    (s.regionLean?.[seat.region] ?? 0) +
    (s.byElection!.swing[seat.region] ?? 0) +
    w.centrist * (g('ruling').centrist - g('opposition').centrist) +
    w.base * (g('ruling').base - g('opposition').base) -
    w.scandal * (scandalHeat(s, 'ruling') - scandalHeat(s, 'opposition'))
  );
}

/** 여당 후보가 이길 확률 */
export const rulingWinChance = (sc: Scenario, s: GameState, seat: ByElectionSeat) => 1 / (1 + Math.exp(-seatScore(sc, s, seat) / 5));

/** 화면용 판세 말 — 숫자 대신 여론조사처럼 */
export function seatOutlook(sc: Scenario, s: GameState, seat: ByElectionSeat): { lead?: Side; label: string } {
  const p = rulingWinChance(sc, s, seat);
  if (p >= 0.7) return { lead: 'ruling', label: '우세' };
  if (p >= 0.55) return { lead: 'ruling', label: '경합 우세' };
  if (p > 0.45) return { label: '초접전' };
  if (p > 0.3) return { lead: 'opposition', label: '경합 우세' };
  return { lead: 'opposition', label: '우세' };
}

/** 같은 권역에서 거듭할수록 줄어드는 유세 효과 */
function swingOf(sc: Scenario, s: GameState, side: Side, region: string): number {
  const list = sc.byElection!.campaign.swing;
  const n = s.byElection!.visits[region]?.[side] ?? 0;
  return list[Math.min(n, list.length - 1)];
}

function rally(sc: Scenario, s: GameState, side: Side, region: string, who: string) {
  const b = s.byElection!;
  const d = swingOf(sc, s, side, region);
  b.swing[region] = (b.swing[region] ?? 0) + sign(side) * d;
  b.visits[region][side] += 1;
  b.today[side].push(region);
  log(s, `${s.parties[side].name} ${who}, ${placeOf(sc, s, REGION + region).name.replace(' 지역 사무실', '')} 보궐 유세`, side);
}

export function campaignCost(sc: Scenario, s: GameState, region: string): TimeCost {
  const to = REGION + region;
  const travel = s.clock ? travelTime(sc.clock!, s.clock.place, to) : 0;
  const work = sc.byElection!.campaign.minutes;
  return { work, travel, total: work + travel, to };
}

/** 플레이어 역할이 유세할 수 있나 (대통령은 선거 중립) */
export const roleCanCampaign = (sc: Scenario, s: GameState) => !(s.playerRole && sc.byElection?.noCampaignRoles?.includes(s.playerRole));

export function canCampaign(sc: Scenario, s: GameState, region: string): boolean {
  if (s.phase !== 'strategy' || !campaignOpen(sc, s) || !s.clock || !roleCanCampaign(sc, s)) return false;
  if (!sc.byElection!.seats.some((x) => x.region === region)) return false;
  if (s.byElection!.today[s.playerSide].includes(region)) return false;
  return canSpend(sc, s, campaignCost(sc, s, region));
}

export function campaign(sc: Scenario, s: GameState, region: string): boolean {
  if (!canCampaign(sc, s, region)) return false;
  const cost = campaignCost(sc, s, region);
  const from = s.log.length;
  rally(sc, s, s.playerSide, region, '지도부');
  spend(sc, s, cost, from);
  return true;
}

/** 이 진영이 다음에 갈 권역 — 판세가 가장 팽팽한(뒤집거나 지킬 수 있는) 곳, 오늘 안 간 곳 */
function bestRegion(sc: Scenario, s: GameState, side: Side): string | undefined {
  const b = s.byElection!;
  const open = sc.byElection!.seats.filter((x) => !b.today[side].includes(x.region));
  if (!open.length) return undefined;
  const close = (x: ByElectionSeat) => Math.abs(rulingWinChance(sc, s, x) - 0.5) - swingOf(sc, s, side, x.region) * 0.01;
  return open.sort((a, b2) => close(a) - close(b2))[0].region;
}

/** 하루 끝: 양 진영 당 조직 유세 + 상대 AI 지도부 유세 (플레이어가 유세할 수 없는 역할이면 우리 당 지도부도 AI가) */
export function aiCampaigns(sc: Scenario, s: GameState) {
  if (!campaignOpen(sc, s)) return;
  const cfg = sc.byElection!;
  for (const side of SIDES) {
    const lead = side !== s.playerSide || !roleCanCampaign(sc, s) ? cfg.aiPerDay : 0;
    for (let i = 0; i < cfg.machinePerDay + lead; i++) {
      const r = bestRegion(sc, s, side);
      if (!r) break;
      rally(sc, s, side, r, i < cfg.machinePerDay ? '당 조직' : '지도부');
    }
  }
}

export function newCampaignDay(s: GameState) {
  if (s.byElection) s.byElection.today = { ruling: [], opposition: [] };
}

/** 개표 — 그날 밤. 의석을 옮기고 과반을 얻은 쪽에 효과 */
export function countByElection(sc: Scenario, s: GameState, rng: Rng) {
  if (!byElectionOn(sc, s) || s.byElection!.results || s.day !== sc.byElection!.day) return;
  const cfg = sc.byElection!;
  const results: { seat: string; winner: PartyRole; margin: number }[] = [];
  const wins: Record<Side, number> = { ruling: 0, opposition: 0 };
  log(s, `🗳 재보궐선거 개표 — ${cfg.seats.length}석`);
  for (const seat of cfg.seats) {
    const p = rulingWinChance(sc, s, seat);
    const winner: Side = rng.chance(p) ? 'ruling' : 'opposition';
    wins[winner] += 1;
    const margin = Math.round(Math.abs(p - 0.5) * 20 * 10) / 10;
    results.push({ seat: seat.id, winner, margin });
    s.parties[seat.holder].seats -= 1;
    s.parties[winner].seats += 1;
    const region = placeOf(sc, s, REGION + seat.region).name.replace(' 지역 사무실', '');
    const lean = (s.regionLean ??= {});
    lean[seat.region] = (lean[seat.region] ?? 0) + sign(winner);
    const flip = seat.holder !== winner;
    log(s, `${region}: ${s.parties[winner].name} 당선${flip ? ` — ${s.parties[seat.holder].name} 자리를 가져옴` : ' — 수성'}`, winner, flip ? 'good' : 'neutral');
  }
  s.byElection!.results = results;
  for (const side of SIDES) s.flags[`byWins_${side}`] = wins[side];
  const major = Math.ceil(cfg.seats.length / 2);
  const winner = SIDES.find((x) => wins[x] >= major);
  if (winner) {
    applyEffects(s, cfg.win, winner);
    applyEffects(s, cfg.lose, otherSide(winner));
    log(s, `재보궐 ${wins[winner]}:${wins[otherSide(winner)]} — ${s.parties[winner].name} 승리, ${s.parties[otherSide(winner)].name} 지도부 책임론`, winner, 'good');
  }
  s.headlines.push(`재보궐 ${s.parties.ruling.name} ${wins.ruling}석 · ${s.parties.opposition.name} ${wins.opposition}석 — 의석 ${s.parties.ruling.seats}:${s.parties.opposition.seats}`);
}
