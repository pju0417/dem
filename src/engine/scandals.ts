/**
 * 스캔들 아크 — 한 번 터지고 끝나는 뉴스가 아니라 며칠에 걸쳐 넘어가는 의혹.
 * 제보(단서) → 보도(열기) → 확산 → 결말. 진실은 시드로 정해져 숨겨져 있고, 「사실 확인」을 한 진영만 미리 안다.
 * 대응의 손익은 결말 때 진실에 따라 갈린다 — 확인 없이 해명하는 건 도박.
 * ⚠ 은폐는 열기를 끄지만 밤마다 드러날 수 있고, 드러나면 다른 ⚠ 행동과 같은 강도로 처벌.
 */
import type { GameState, Scenario, ScandalArc, ScandalOption, ScandalState, Side } from './types';
import { Rng } from './rng';
import { applyEffects, checkAll, otherSide } from './paths';
import { log } from './actions';
import { clamp } from './rules';
import { canSpend, spend } from './clock';
import { memberById, memberLabel } from './members';

const SIDES: Side[] = ['ruling', 'opposition'];

export const scandalsOn = (sc: Scenario) => !!sc.scandalRules && !!sc.scandals?.length;

export const arcById = (sc: Scenario, id: string): ScandalArc | undefined => sc.scandals?.find((a) => a.id === id);

export const STAGE_LABEL: Record<ScandalState['stage'], string> = { tip: '제보', report: '보도', spread: '확산', done: '결말' };

/** 의혹의 주인공 — 「한결당 재선 · 충청 · 법사위 의원」 (명부가 없으면 당 이름) */
export function arcWho(sc: Scenario, s: GameState, a: ScandalArc): string {
  const m = a.member ? memberById(sc, a.member) : undefined;
  return m ? `${memberLabel(sc, m)} 의원` : `${s.parties[a.target].name} 의원`;
}

export function initScandals(sc: Scenario, s: GameState) {
  if (scandalsOn(sc)) s.scandals = [];
}

export const activeScandals = (s: GameState) => (s.scandals ?? []).filter((x) => x.stage !== 'done');

/** 내가 이 의혹에서 맡는 자리 */
export const roleIn = (x: ScandalState, side: Side): 'defend' | 'attack' => (x.target === side ? 'defend' : 'attack');

export const optionsFor = (sc: Scenario, x: ScandalState, side: Side): ScandalOption[] =>
  roleIn(x, side) === 'defend' ? sc.scandalRules!.defend : sc.scandalRules!.attack;

/** 플레이어 역할에 맞춘 선택지 글 */
export const optionText = (o: ScandalOption, role?: string): ScandalOption => {
  const rt = role ? o.roleText?.[role] : undefined;
  return rt ? { ...o, ...rt } : o;
};

export const optionById = (sc: Scenario, x: ScandalState, side: Side, id: string) => optionsFor(sc, x, side).find((o) => o.id === id);

/** 새 의혹 제보 — 받은 의혹이 적은 진영부터 (양 진영 같은 식) */
function startArc(sc: Scenario, s: GameState, rng: Rng) {
  const r = sc.scandalRules!;
  if (activeScandals(s).length >= r.maxActive || !rng.chance(r.perDay)) return;
  const started = (side: Side) => s.scandals!.filter((x) => x.target === side).length;
  const fresh = (side: Side) =>
    sc.scandals!.filter(
      (a) => a.target === side && !s.scandals!.some((x) => x.id === a.id) && (!a.dayRange || (s.day >= a.dayRange[0] && s.day <= a.dayRange[1])),
    );
  const [a, b] = SIDES.map(started);
  const target: Side = a === b ? (rng.chance(0.5) ? 'ruling' : 'opposition') : a < b ? 'ruling' : 'opposition';
  const pool = fresh(target).length ? fresh(target) : fresh(otherSide(target));
  const arc = rng.pickWeighted(pool, (x) => (x.weight ?? 1) * (x.boostWhen && checkAll(s, x.boostWhen, x.target) ? 3 : 1));
  if (!arc) return;
  s.scandals!.push({ id: arc.id, target: arc.target, stage: 'tip', startDay: s.day, truth: rng.chance(arc.truthChance), heat: 0, checked: [], picks: {} });
  log(s, `[제보] ${arc.glyph} ${arc.title} — ${arcWho(sc, s, arc)} 관련 제보가 돌기 시작`, arc.target, 'neutral');
}

/** 아침 — 단계를 넘기고, 끝날 의혹은 결말, 새 제보 */
export function advanceScandals(sc: Scenario, s: GameState, rng: Rng) {
  if (!s.scandals) return;
  const r = sc.scandalRules!;
  for (const x of activeScandals(s)) {
    if (x.covered) continue;
    const arc = arcById(sc, x.id)!;
    if (x.stage === 'tip') {
      x.stage = 'report';
      x.heat = clamp(x.heat + r.heat.report);
      log(s, `[속보] ${arc.glyph} ${arc.title} — 보도로 번짐`, x.target, 'bad');
    } else if (x.stage === 'report') {
      x.stage = 'spread';
      x.heat = clamp(x.heat + r.heat.spread);
      log(s, `[의혹 확산] ${arc.title} — 후속 보도가 잇따름 (열기 ${x.heat})`, x.target, 'bad');
    } else if (x.stage === 'spread') {
      conclude(sc, s, x);
    }
  }
  startArc(sc, s, rng);
}

/** 결말 — 진실이 드러나고, 양쪽이 고른 대응이 그 진실에 따라 값을 치른다 */
function conclude(sc: Scenario, s: GameState, x: ScandalState) {
  const arc = arcById(sc, x.id)!;
  x.stage = 'done';
  log(s, `[의혹 결말] ${arc.title} — ${x.truth ? '사실로 드러남' : '사실무근으로 결론'}`, x.target, x.truth ? 'bad' : 'good');
  for (const side of SIDES) {
    const id = x.picks[side];
    const o = id ? optionById(sc, x, side, id) : undefined;
    if (o) applyEffects(s, x.truth ? o.ifTrue : o.ifFalse, side);
    else if (side === x.target) applyEffects(s, x.truth ? sc.scandalRules!.silence.ifTrue : sc.scandalRules!.silence.ifFalse, side);
  }
}

/** 저녁 — 살아 있는 의혹은 받는 쪽 중도 신뢰를 깎고, 덮어 둔 의혹은 드러날 수 있다 */
export function eveningScandals(sc: Scenario, s: GameState, rng: Rng) {
  if (!s.scandals) return;
  const r = sc.scandalRules!;
  for (const x of s.scandals) {
    const arc = arcById(sc, x.id)!;
    if (x.covered) {
      const o = optionById(sc, x, x.target, x.picks[x.target]!)!;
      if (rng.chance(o.cover!.risk)) exposeCover(s, x, arc, o);
      continue;
    }
    if ((x.stage === 'report' || x.stage === 'spread') && x.heat > 0) {
      const hit = Math.round(x.heat / r.heat.hitDivisor);
      if (hit) applyEffects(s, [{ path: 'self.gauges.centrist', delta: -hit }], x.target);
    }
  }
}

function exposeCover(s: GameState, x: ScandalState, arc: ScandalArc, o: ScandalOption) {
  x.covered = false;
  x.exposed = true;
  x.stage = 'done';
  applyEffects(s, o.cover!.exposed, x.target);
  s.flags[`scandal_${x.target}`] = Number(s.flags[`scandal_${x.target}`] ?? 0) + 1;
  log(s, `[속보] ⚠ 「${arc.title}」 은폐 시도 드러나 — "은폐가 본 사건보다 크다"`, x.target, 'bad');
}

/** 회기가 끝난 뒤 — 덮어 둔 의혹은 한 번 더 드러날 수 있다 (수사는 회기를 기다리지 않는다) */
export function finalScandals(sc: Scenario, s: GameState, rng: Rng) {
  for (const x of s.scandals ?? []) {
    if (!x.covered) continue;
    const arc = arcById(sc, x.id)!;
    const o = optionById(sc, x, x.target, x.picks[x.target]!)!;
    if (rng.chance(o.cover!.risk)) exposeCover(s, x, arc, o);
  }
}

// ── 대응 ──

export const CHECK = 'check';

export function scandalCost(sc: Scenario, minutes: number) {
  return { work: sc.clock ? minutes : 0, travel: 0, total: sc.clock ? minutes : 0 };
}

/** 이 진영이 지금 이 대응을 할 수 있나 */
export function canScandal(sc: Scenario, s: GameState, side: Side, arcId: string, option: string): boolean {
  if (s.phase !== 'strategy' || !scandalsOn(sc)) return false;
  const x = s.scandals?.find((y) => y.id === arcId);
  if (!x || x.stage === 'done' || x.covered) return false;
  const r = sc.scandalRules!;
  if (option === CHECK) {
    if (x.checked.includes(side)) return false;
    return side !== s.playerSide || !s.clock || canSpend(sc, s, scandalCost(sc, r.check.minutes));
  }
  if (x.picks[side] || x.stage === 'tip' && roleIn(x, side) === 'attack') return false; // 다루는 쪽은 보도 뒤부터
  const o = optionById(sc, x, side, option);
  if (!o) return false;
  return side !== s.playerSide || !s.clock || canSpend(sc, s, scandalCost(sc, o.minutes));
}

/** 대응을 적용한다 (플레이어·AI 공통) */
function doScandal(sc: Scenario, s: GameState, side: Side, x: ScandalState, option: string) {
  const arc = arcById(sc, x.id)!;
  if (option === CHECK) {
    x.checked.push(side);
    if (side === s.playerSide) log(s, `[사실 확인] ${arc.title} — 자체 조사 결과: ${x.truth ? '사실로 보인다' : '사실이 아닌 것으로 보인다'}`, side);
    return;
  }
  const o = optionById(sc, x, side, option)!;
  x.picks[side] = o.id;
  applyEffects(s, o.now, side);
  if (o.heat) x.heat = clamp(x.heat + o.heat);
  if (o.stoke) {
    const theirs = activeScandals(s).find((y) => y.target === otherSide(side) && !y.covered);
    if (theirs) theirs.heat = clamp(theirs.heat + o.stoke);
  }
  if (o.cover) {
    x.covered = true;
    x.heat = 0;
  }
  log(s, `[🕵 ${arc.title}] ${s.parties[side].name}: ${optionText(o, side === s.playerSide ? s.playerRole : undefined).label}`, side, o.outOfProcedure ? 'bad' : 'neutral');
}

/** 플레이어의 대응 — 시간을 쓴다 */
export function playerScandal(sc: Scenario, s: GameState, arcId: string, option: string): boolean {
  if (!canScandal(sc, s, s.playerSide, arcId, option)) return false;
  const x = s.scandals!.find((y) => y.id === arcId)!;
  const minutes = option === CHECK ? sc.scandalRules!.check.minutes : optionById(sc, x, s.playerSide, option)!.minutes;
  const from = s.log.length;
  doScandal(sc, s, s.playerSide, x, option);
  if (sc.clock && s.clock) spend(sc, s, scandalCost(sc, minutes), from);
  return true;
}

/**
 * 상대 AI의 대응 — 공정하게: 진실은 사실 확인을 해야 안다(반반 확률로 확인).
 * 받는 쪽: 사실이면 사과·선 긋기, 아니면 해명. 모르면 해명 쪽으로 기운다. ⚠ 은폐는 쓰지 않는다.
 * 다루는 쪽: 사실을 확인했으면 공세, 아니면 신중.
 */
export function aiScandals(sc: Scenario, s: GameState, side: Side, rng: Rng) {
  for (const x of activeScandals(s)) {
    if (x.covered || x.picks[side]) continue;
    if (!x.checked.includes(side) && rng.chance(0.5)) doScandal(sc, s, side, x, CHECK);
    const knows = x.checked.includes(side);
    const role = roleIn(x, side);
    if (role === 'attack' && x.stage === 'tip') continue;
    let pick: string;
    if (role === 'defend') {
      if (x.stage === 'tip' && !rng.chance(0.4)) continue; // 제보 단계에선 대개 지켜본다
      pick = knows ? (x.truth ? (rng.chance(0.5) ? 'apologize' : 'distance') : 'rebut') : rng.chance(0.6) ? 'rebut' : 'apologize';
    } else {
      pick = knows && x.truth ? 'press' : knows ? 'restrain' : rng.chance(0.5) ? 'press' : 'restrain';
    }
    if (optionById(sc, x, side, pick)) doScandal(sc, s, side, x, pick);
  }
}
