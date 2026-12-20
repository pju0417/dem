/**
 * 탄핵 정국 — 대통령 등 고위 공직자 탄핵소추 (시나리오 impeachCase로 켬, AP 모드).
 *  사유 고르기(소추 측) → 발의(재적 과반) → 보고 다음 날부터 voteNights 밤 안에 표결(재적 2/3), 넘기면 폐기
 *  → 가결되면 직무 정지(데이터의 requires: impeachCase.stage) → 헌재 변론(증거·해명) → 결정.
 * 헌재는 사유의 사실 여부·중대성과 변론만 본다. 지지율·집회·총선은 헌재 계산에 들어가지 않는다.
 * 방어 측은 자기 쪽 일이라 사유의 사실 여부를 처음부터 알고, 소추 측은 「사실 확인」으로 알아낸다.
 * 대칭: 소추 측 「표결 요구·증거 제출」 ↔ 방어 측 「합법 지연·해명」. 선 넘는 카드는 데이터의 행동(같은 처벌)으로,
 *  효과 경로 impeachCase.crossed.self — 방어 측이면 다음 표결 한 번을 막고(의장석 점거), 소추 측이면 이탈을 없앤다(비밀투표 침해).
 */
import type { CaseGround, CaseOp, CaseState, Effect, GameState, ImpeachCaseConfig, PartyRole, Scenario, Side, Venue } from './types';
import { playerRole } from './roles';
import { Rng } from './rng';
import { applyEffects, otherSide } from './paths';
import { log } from './actions';
import { clamp } from './rules';
import { caseMemberSwing } from './members';
import { ballotYes, courtResult, thresholdVotes } from './impeachCore';

export const caseOn = (sc: Scenario, s: GameState) => !!sc.impeachCase && !!s.impeachCase;
export const prosecutorOf = (cfg: ImpeachCaseConfig): Side => cfg.prosecutor;
export const defenderOf = (cfg: ImpeachCaseConfig): Side => otherSide(cfg.prosecutor);
export const groundById = (sc: Scenario, id: string): CaseGround | undefined => sc.impeachCase?.grounds.find((g) => g.id === id);

type Sided = { prosecutor: Effect[]; defender: Effect[] };
function applySided(s: GameState, cfg: ImpeachCaseConfig, e: Sided) {
  applyEffects(s, e.prosecutor, prosecutorOf(cfg));
  applyEffects(s, e.defender, defenderOf(cfg));
}

/** 판 시작 — 사유의 진실과 재판관 기준을 시드로 정한다 (숨김) */
export function initCase(sc: Scenario, s: GameState) {
  const cfg = sc.impeachCase;
  if (!cfg) return;
  const rng = new Rng(s.rngState);
  const d = defenderOf(cfg);
  s.impeachCase = {
    stage: 'draft',
    grounds: Object.fromEntries(cfg.grounds.map((g) => [g.id, { truth: rng.chance(g.truthChance), probed: [d], evidence: 0, defense: 0 }])),
    push: { yes: 0, no: 0 },
    judges: Array.from({ length: cfg.court.judges }, () => cfg.court.base + Math.floor(rng.next() * (cfg.court.spread + 1))),
  };
  s.rngState = rng.state;
}

/** 이 진영이 이 사유의 사실 여부를 아는가 — 알면 true/false, 모르면 undefined */
export function caseTruth(s: GameState, groundId: string, side: Side): boolean | undefined {
  const g = s.impeachCase?.grounds[groundId];
  return g && g.probed.includes(side) ? g.truth : undefined;
}

export const draftedGrounds = (sc: Scenario, s: GameState): CaseGround[] =>
  (sc.impeachCase?.grounds ?? []).filter((g) => s.impeachCase?.grounds[g.id]?.drafted);

/** 명분 — 넣은 사유들의 pull 합 */
export const caseStrength = (sc: Scenario, s: GameState) => draftedGrounds(sc, s).reduce((n, g) => n + g.pull, 0);

export interface CaseForecast {
  yes: number;
  needed: number;
  propose: number;
  parts: { prosecutor: number; defect: number; ally: number; independent: number; push: number; members: number };
}

/** 예상 찬성표 (rng가 있으면 실제 표결 — 무소속은 한 명씩 굴리고 ±noise) */
export function caseForecast(sc: Scenario, s: GameState, rng?: Rng): CaseForecast {
  const cfg = sc.impeachCase!;
  const st = s.impeachCase!;
  const P = prosecutorOf(cfg);
  const v = cfg.vote;
  const strength = caseStrength(sc, s);
  const pressure = !!st.crossed?.[P];
  const p = s.parties[P];
  const hold = pressure ? undefined : v.holdouts;
  const defect = pressure ? 0 : Math.max(Math.round(p.seats * (hold?.own ?? 0)), Math.round(v.base + (v.unityPivot - p.gauges.unity) / 4 - strength * v.pullK));
  // 협력정당 관계는 여당과의 관계 — 소추 측이 야당이면 관계가 낮을수록 찬성
  const rel = s.world.allyRelation;
  const lean = P === 'opposition' ? (50 - rel) / 100 : (rel - 50) / 100;
  const line = st.allyLine && st.allyLine !== 'free' ? (cfg.allyLineShare ?? { yes: 0.9, no: 0.1 })[st.allyLine] : undefined;
  const allyShare = Math.min(1 - (hold?.ally ?? 0), clamp(((line ?? v.allyBase + lean + strength * v.allyPull) + (pressure ? 0.15 : 0)) * 100) / 100);
  const ally = Math.round(s.parties.ally.seats * allyShare);
  const n = s.parties.independent.seats;
  let independent = Math.round(n * v.independentShare);
  if (rng) {
    independent = 0;
    for (let i = 0; i < n; i++) if (rng.chance(v.independentShare)) independent++;
  }
  const cap = v.pushCap ?? Infinity;
  const push = Math.min(st.push.yes, cap) - Math.min(st.push.no, cap);
  const members = caseMemberSwing(sc, s);
  const noise = rng && v.noise ? Math.round((rng.next() * 2 - 1) * v.noise) : 0;
  const max = p.seats + s.parties.ally.seats + n;
  const yes = ballotYes({ own: p.seats, defect, ally, independent, push: push + members, noise, max });
  return { yes, needed: cfg.passSeats, propose: cfg.proposeSeats, parts: { prosecutor: p.seats - defect, defect, ally, independent, push, members } };
}

// ── 플레이어 명령 ──

const strategyOf = (s: GameState, side: Side) => s.phase === 'strategy' && s.playerSide === side;

const OP_VENUE: Record<CaseOp, Venue> = { draft: 'assembly', probe: 'assembly', file: 'assembly', call: 'assembly', delay: 'assembly', argue: 'office' };
export const caseOpVenue = (cfg: ImpeachCaseConfig, op: CaseOp): Venue => cfg.venues?.[op] ?? OP_VENUE[op];
/** 플레이어(역할)가 이 소추 조작을 직접 하는가 — 역할이 그 무대를 맡지 않으면 동료가 한다 */
export function playerDoes(sc: Scenario, s: GameState, op: CaseOp): boolean {
  const role = playerRole(sc, s);
  if (role?.caseOps) return role.caseOps.includes(op);
  return !role || role.controls.includes(caseOpVenue(sc.impeachCase!, op));
}
const afford = (s: GameState, n: number) => s.ap >= n;

export function canDraft(sc: Scenario, s: GameState, groundId: string, on: boolean): boolean {
  const cfg = sc.impeachCase;
  if (!cfg || !caseOn(sc, s) || !strategyOf(s, prosecutorOf(cfg)) || !playerDoes(sc, s, 'draft')) return false;
  const g = s.impeachCase!.grounds[groundId];
  return !!g && s.impeachCase!.stage === 'draft' && s.day <= cfg.fileTo && !!g.drafted !== on && afford(s, cfg.ap.draft);
}

function setDraft(sc: Scenario, s: GameState, groundId: string, on: boolean, who: string) {
  const cfg = sc.impeachCase!;
  const g = groundById(sc, groundId)!;
  s.impeachCase!.grounds[groundId].drafted = on;
  if (on) applyEffects(s, g.onDraft, prosecutorOf(cfg));
  log(s, `${who}, 소추 사유에 「${g.label}」 ${on ? '넣음' : '뺌'}`, prosecutorOf(cfg), on && !g.judiciable ? 'bad' : 'neutral');
}

export function draft(sc: Scenario, s: GameState, groundId: string, on: boolean): boolean {
  if (!canDraft(sc, s, groundId, on)) return false;
  s.ap -= sc.impeachCase!.ap.draft;
  setDraft(sc, s, groundId, on, s.parties[s.playerSide].name);
  return true;
}

export function canProbe(sc: Scenario, s: GameState, groundId: string): boolean {
  const cfg = sc.impeachCase;
  if (!cfg || !caseOn(sc, s) || !strategyOf(s, prosecutorOf(cfg)) || !playerDoes(sc, s, 'probe')) return false;
  const g = s.impeachCase!.grounds[groundId];
  return !!g && !g.probed.includes(s.playerSide) && ['draft', 'filed', 'passed'].includes(s.impeachCase!.stage) && afford(s, cfg.ap.probe);
}

export function probe(sc: Scenario, s: GameState, groundId: string): boolean {
  if (!canProbe(sc, s, groundId)) return false;
  s.ap -= sc.impeachCase!.ap.probe;
  const g = s.impeachCase!.grounds[groundId];
  g.probed.push(s.playerSide);
  log(s, `[사실 확인] 「${groundById(sc, groundId)!.label}」 — ${g.truth ? '뒷받침할 자료가 있다' : '뒷받침할 자료가 없다'}`, s.playerSide, g.truth ? 'good' : 'bad');
  s.log[s.log.length - 1].offRecord = true;
  return true;
}

export function canFile(sc: Scenario, s: GameState): boolean {
  const cfg = sc.impeachCase;
  if (!cfg || !caseOn(sc, s) || !strategyOf(s, prosecutorOf(cfg)) || !playerDoes(sc, s, 'file')) return false;
  return s.impeachCase!.stage === 'draft' && s.day >= cfg.fileFrom && s.day <= cfg.fileTo && draftedGrounds(sc, s).length > 0
    && caseForecast(sc, s).yes >= cfg.proposeSeats && afford(s, cfg.ap.file);
}

function doFile(sc: Scenario, s: GameState) {
  const cfg = sc.impeachCase!;
  const st = s.impeachCase!;
  st.stage = 'filed';
  st.filedDay = s.day;
  applySided(s, cfg, cfg.filed);
  const P = prosecutorOf(cfg);
  log(s, `⚖ ${s.parties[P].name} 주도로 「${cfg.office} 탄핵소추안」 발의 — 사유 ${draftedGrounds(sc, s).length}가지. 내일부터 ${cfg.voteNights}일 밤 안에 표결해야 한다`, P);
}

export function file(sc: Scenario, s: GameState): boolean {
  if (!canFile(sc, s)) return false;
  s.ap -= sc.impeachCase!.ap.file;
  doFile(sc, s);
  return true;
}

/** 오늘이 표결할 수 있는 밤인가 (보고 다음 날부터) */
export const voteWindow = (sc: Scenario, s: GameState) => {
  const st = s.impeachCase;
  return !!st && st.stage === 'filed' && st.filedDay !== undefined && s.day >= st.filedDay + 1 && s.day <= st.filedDay + sc.impeachCase!.voteNights;
};
/** 표결 마지막 밤 */
export const lastVoteNight = (sc: Scenario, s: GameState) => s.impeachCase?.filedDay !== undefined ? s.impeachCase.filedDay + sc.impeachCase!.voteNights : undefined;

export function canCall(sc: Scenario, s: GameState): boolean {
  const cfg = sc.impeachCase;
  if (!cfg || !caseOn(sc, s) || !strategyOf(s, prosecutorOf(cfg)) || !playerDoes(sc, s, 'call')) return false;
  return voteWindow(sc, s) && !s.impeachCase!.callTonight && afford(s, cfg.ap.call);
}

export function call(sc: Scenario, s: GameState): boolean {
  if (!canCall(sc, s)) return false;
  s.ap -= sc.impeachCase!.ap.call;
  s.impeachCase!.callTonight = true;
  log(s, `${s.parties[s.playerSide].name}, 오늘 밤 본회의 표결 요구`, s.playerSide);
  return true;
}

/** 오늘 밤 합법 지연이 통할 확률 — 성공할수록 줄고, 기한 마지막 밤에는 의장이 경호권으로 강행한다 */
export function delayOdds(sc: Scenario, s: GameState): number {
  const cfg = sc.impeachCase!;
  const st = s.impeachCase;
  if (cfg.delayLastNight !== undefined && s.day >= (lastVoteNight(sc, s) ?? Infinity)) return cfg.delayLastNight;
  const list = cfg.delayChances;
  if (!list?.length) return cfg.delayChance;
  return list[Math.min(st?.delayed ?? 0, list.length - 1)];
}

export function canDelay(sc: Scenario, s: GameState): boolean {
  const cfg = sc.impeachCase;
  if (!cfg || !caseOn(sc, s) || !strategyOf(s, defenderOf(cfg)) || !playerDoes(sc, s, 'delay')) return false;
  return voteWindow(sc, s) && !s.impeachCase!.delayTonight && afford(s, cfg.ap.delay);
}

export function delay(sc: Scenario, s: GameState): boolean {
  if (!canDelay(sc, s)) return false;
  s.ap -= sc.impeachCase!.ap.delay;
  s.impeachCase!.delayTonight = true;
  log(s, `${s.parties[s.playerSide].name}, 의사진행발언·신상발언 신청 — 표결을 늦춘다`, s.playerSide);
  return true;
}

/** 변론할 수 있는 사유 — 넣은 사유 중 헌재가 판단하는 것, 한 사유에 진영마다 2번까지 */
export function canArgue(sc: Scenario, s: GameState, groundId: string): boolean {
  const cfg = sc.impeachCase;
  if (!cfg || !caseOn(sc, s) || s.phase !== 'strategy' || !playerDoes(sc, s, 'argue')) return false;
  const st = s.impeachCase!;
  const g = st.grounds[groundId];
  const def = groundById(sc, groundId);
  if (!g || !def || !g.drafted || !def.judiciable || st.stage !== 'passed' || st.court || s.day > cfg.court.day) return false;
  const mine = s.playerSide === prosecutorOf(cfg) ? g.evidence : g.defense;
  return mine < 2 && afford(s, cfg.ap.argue);
}

function doArgue(sc: Scenario, s: GameState, groundId: string, side: Side) {
  const cfg = sc.impeachCase!;
  const g = s.impeachCase!.grounds[groundId];
  const label = groundById(sc, groundId)!.label;
  const name = s.parties[side].name;
  if (side === prosecutorOf(cfg)) {
    g.evidence += 1;
    if (!g.truth) {
      applyEffects(s, cfg.falseEvidence, side);
      if (!g.probed.includes(side)) g.probed.push(side);
      log(s, `${name}, 「${label}」 증거 제출 — 뒷받침이 약하다는 지적`, side, 'bad');
    } else log(s, `${name}, 「${label}」 증거·증인 신청`, side);
  } else {
    g.defense += 1;
    if (!g.truth && g.defense === 1) {
      applyEffects(s, cfg.cleared, side);
      log(s, `${name}, 「${label}」 반박 자료 제출 — 사실과 다르다는 자료가 설득력을 얻었다`, side, 'good');
    } else log(s, `${name}, 「${label}」 해명·반론서 제출`, side);
  }
}

export function argue(sc: Scenario, s: GameState, groundId: string): boolean {
  if (!canArgue(sc, s, groundId)) return false;
  s.ap -= sc.impeachCase!.ap.argue;
  doArgue(sc, s, groundId, s.playerSide);
  return true;
}

// ── 밤 ──

function vote(sc: Scenario, s: GameState, rng: Rng) {
  const cfg = sc.impeachCase!;
  const st = s.impeachCase!;
  const P = prosecutorOf(cfg);
  const D = defenderOf(cfg);
  const f = caseForecast(sc, s, rng);
  st.yes = f.yes;
  st.voteDay = s.day;
  if (f.yes >= cfg.passSeats) {
    st.stage = 'passed';
    st.suspended = true;
    applySided(s, cfg, cfg.passed);
    allyLineResult(sc, s, 'passed');
    log(s, `⚖ 「${cfg.office} 탄핵소추안」 가결 — 찬성 ${f.yes} (기준 ${cfg.passSeats}). ${cfg.office} 직무 정지, 헌법재판소 심판으로`, P, 'good');
  } else {
    st.stage = 'failed';
    applySided(s, cfg, cfg.failed);
    allyLineResult(sc, s, 'blocked');
    log(s, `⚖ 「${cfg.office} 탄핵소추안」 부결 — 찬성 ${f.yes}, 기준 ${cfg.passSeats}에 ${cfg.passSeats - f.yes}표 모자라`, D, 'good');
  }
}

/** 당론을 정한 협력정당이 표결 결과로 받는 것 */
function allyLineResult(sc: Scenario, s: GameState, how: 'passed' | 'blocked') {
  const cfg = sc.impeachCase!;
  const line = s.impeachCase!.allyLine;
  const eff = line ? cfg.allyLineEffects?.[line]?.[how] : undefined;
  if (!eff?.length) return;
  applyEffects(s, eff, prosecutorOf(cfg));
  const word = { yes: '찬성 당론', free: '자유 투표', no: '불참 당론' }[line!];
  log(s, `${s.parties.ally.name}, ${word}의 결과를 떠안는다 — ${how === 'passed' ? '가결' : '소추 무산'}`, undefined, 'neutral');
}

/** 헌재 결정 — 인정된 사유의 중대성 합을 재판관마다 자기 기준과 견준다 */
export function decideCourt(sc: Scenario, s: GameState, rng: Rng) {
  const cfg = sc.impeachCase!;
  const st = s.impeachCase!;
  if (st.stage !== 'passed' || st.court) return;
  const c = cfg.court;
  let total = 0;
  for (const g of draftedGrounds(sc, s)) {
    const gs = st.grounds[g.id];
    if (!g.judiciable) {
      log(s, `헌재: 「${g.label}」는 탄핵심판의 판단 대상이 아니다`);
      continue;
    }
    const p = clamp((c.recognize + c.evidence * gs.evidence - c.defense * gs.defense) * 100, 5, 98) / 100;
    gs.recognized = gs.truth && rng.chance(p);
    if (gs.recognized) total += g.severity;
    log(s, `헌재: 「${g.label}」 — ${gs.recognized ? '위반 인정' : '인정하지 않음'}`, gs.recognized ? prosecutorOf(cfg) : defenderOf(cfg));
  }
  st.courtVotes = thresholdVotes(st.judges ?? [], total);
  st.court = courtResult(st.courtVotes, c.needed);
  if (st.court === 'upheld') {
    applySided(s, cfg, cfg.upheld);
    log(s, `⚖ 헌법재판소, 탄핵 인용 — ${cfg.office} 파면 (게임 속 결과)`, prosecutorOf(cfg), 'good');
  } else {
    st.suspended = false;
    applySided(s, cfg, cfg.dismissed);
    log(s, `⚖ 헌법재판소, 탄핵심판 청구 기각 — ${cfg.office} 직무 복귀`, defenderOf(cfg), 'good');
  }
  s.headlines.push(st.court === 'upheld' ? `헌재, ${cfg.office} 파면 결정` : `헌재, 탄핵 기각 — "파면할 만큼 중대한 위반은 아니다"`);
}

/** 그날 밤 — 표결·지연·폐기, 발의 기한, 헌재 결정 */
export function caseNight(sc: Scenario, s: GameState, rng: Rng) {
  const cfg = sc.impeachCase;
  if (!cfg || !s.impeachCase) return;
  const st = s.impeachCase;
  const P = prosecutorOf(cfg);
  const D = defenderOf(cfg);
  if (st.stage === 'draft' && s.day >= cfg.fileTo) {
    st.stage = 'dropped';
    log(s, `「${cfg.office} 탄핵소추안」 발의 없이 기한을 넘겼다`, D);
  }
  if (st.stage === 'filed' && voteWindow(sc, s)) {
    if (st.callTonight) {
      if (st.crossed?.[D] && !st.blocked) {
        st.blocked = 1;
        log(s, `의장석 점거로 오늘 밤 표결 무산 — 의장, 내일은 경호권을 쓰겠다고 밝혀`, D, 'bad');
      } else if (st.delayTonight && !st.blocked && rng.chance(delayOdds(sc, s))) {
        st.delayed = (st.delayed ?? 0) + 1;
        log(s, `의사진행발언이 이어지며 오늘 밤 표결이 차수 변경 끝에 미뤄졌다 — 의장, 「다음엔 더 미루지 않겠다」`, D, 'good');
      } else {
        if (st.delayTonight && !st.blocked) log(s, `의장, 의사진행발언을 끊고 표결을 선포했다`, P, 'good');
        vote(sc, s, rng);
      }
    }
    if (st.stage === 'filed' && s.day >= lastVoteNight(sc, s)!) {
      st.stage = 'lapsed';
      applySided(s, cfg, cfg.lapsed);
      allyLineResult(sc, s, 'blocked');
      log(s, `「${cfg.office} 탄핵소추안」 표결 기한을 넘겨 폐기`, D, 'good');
    }
  }
  st.callTonight = false;
  st.delayTonight = false;
  if (s.day === cfg.court.day) decideCourt(sc, s, rng);
}

/** 판 끝 — 결정이 아직이면 내린다 */
export function finalCase(sc: Scenario, s: GameState, rng: Rng) {
  if (caseOn(sc, s)) decideCourt(sc, s, rng);
}

// ── 상대 AI ──

export function aiCaseDay(sc: Scenario, s: GameState, rng: Rng) {
  const cfg = sc.impeachCase;
  if (!cfg || !caseOn(sc, s)) return;
  const me = s.playerSide;
  // 상대 진영은 전부, 플레이어 진영은 역할이 맡지 않은 조작만 동료가 한다
  const handles = (side: Side, op: CaseOp) => side !== me || !playerDoes(sc, s, op);
  // 소추 측 먼저 — 방어 측은 그날 표결 요구를 보고 지연한다
  aiProsecute(sc, s, rng, (op) => handles(prosecutorOf(cfg), op));
  aiDefend(sc, s, rng, (op) => handles(defenderOf(cfg), op));
}

function aiProsecute(sc: Scenario, s: GameState, rng: Rng, can: (op: CaseOp) => boolean) {
  const cfg = sc.impeachCase!;
  const st = s.impeachCase!;
  const P = prosecutorOf(cfg);
  const name = s.parties[P].name;
  if (st.stage === 'draft') {
    if (can('draft') && draftedGrounds(sc, s).length === 0) {
      for (const g of cfg.grounds) if (g.judiciable ? g.truthChance >= 0.3 : rng.chance(0.5)) setDraft(sc, s, g.id, true, name);
    }
    if (!can('file')) return;
    const ready = caseForecast(sc, s).yes >= cfg.proposeSeats && draftedGrounds(sc, s).length > 0;
    if (ready && s.day >= cfg.fileFrom && (s.day >= cfg.fileTo || rng.chance(0.5))) doFile(sc, s);
  } else if (voteWindow(sc, s) && !st.callTonight) {
    if (!can('call')) return;
    const f = caseForecast(sc, s);
    if (f.yes >= cfg.passSeats + 4 || s.day >= lastVoteNight(sc, s)!) {
      st.callTonight = true;
      log(s, `${name}, 오늘 밤 본회의 표결 요구`, P);
    }
  } else if (st.stage === 'passed' && !st.court && can('argue')) {
    const cands = draftedGrounds(sc, s).filter((g) => g.judiciable && st.grounds[g.id].evidence < 2 && caseTruth(s, g.id, P) !== false);
    cands.sort((a, b) => b.severity * b.truthChance - a.severity * a.truthChance);
    for (const g of cands.slice(0, 2)) doArgue(sc, s, g.id, P);
  }
}

function aiDefend(sc: Scenario, s: GameState, rng: Rng, can: (op: CaseOp) => boolean) {
  const cfg = sc.impeachCase!;
  const st = s.impeachCase!;
  const D = defenderOf(cfg);
  const name = s.parties[D].name;
  if (voteWindow(sc, s) && st.callTonight && !st.delayTonight && can('delay')) {
    if (rng.chance(0.6)) {
      st.delayTonight = true;
      log(s, `${name}, 의사진행발언·신상발언 신청 — 표결을 늦춘다`, D);
    }
  } else if (st.stage === 'passed' && !st.court && can('argue')) {
    const cands = draftedGrounds(sc, s).filter((g) => g.judiciable && st.grounds[g.id].defense < 2);
    cands.sort((a, b) => (st.grounds[b.id].truth ? b.severity : 0.5) - (st.grounds[a.id].truth ? a.severity : 0.5));
    for (const g of cands.slice(0, 2)) doArgue(sc, s, g.id, D);
  }
}

// ── 엔딩 ──

/** 성과 — 소추 측: 가결·인용·인정된 사유·총선 의석. 방어 측: 저지 또는 기각·총선 의석 */
export function casePerformance(sc: Scenario, s: GameState, side: Side, party: PartyRole = side): number {
  const cfg = sc.impeachCase!;
  const st = s.impeachCase!;
  if (party !== side && cfg.score.party) {
    // 협력정당 대표: 당론이 옳았다고 판명됐는가 + 총선 의석
    // 찬성 당론 — 인용되면 전부, 가결 뒤 기각(또는 선고 전)이면 절반. 불참 당론 — 저지되거나 기각되면 전부.
    const k = cfg.score.party;
    const passed = st.stage === 'passed';
    const blocked = ['failed', 'lapsed', 'dropped', 'draft'].includes(st.stage);
    const kept =
      st.allyLine === 'yes' ? (passed ? (st.court === 'upheld' ? k.line : k.line / 2) : 0)
      : st.allyLine === 'no' ? (blocked || st.court === 'dismissed' ? k.line : 0)
      : st.allyLine === 'free' ? k.free : 0;
    return Math.round(Math.min(100, kept + k.seats * Math.min(1, s.parties[party].seats / k.seatPar)));
  }
  const seats = s.parties[side].seats;
  if (side === prosecutorOf(cfg)) {
    const k = cfg.score.prosecutor;
    const recognized = Object.values(st.grounds).filter((g) => g.recognized).length;
    const got = (['passed'].includes(st.stage) ? k.passed : 0) + (st.court === 'upheld' ? k.upheld : 0) + k.perRecognized * recognized + k.seats * Math.min(1, seats / k.seatPar);
    return Math.round(Math.min(100, got));
  }
  const k = cfg.score.defender;
  const blocked = ['failed', 'lapsed', 'dropped', 'draft'].includes(st.stage);
  const got = (blocked ? k.blocked : 0) + (st.court === 'dismissed' ? k.dismissed : 0) + k.seats * Math.min(1, seats / k.seatPar);
  return Math.round(Math.min(100, got));
}

export const STAGE_WORD: Record<CaseState['stage'], string> = {
  draft: '사유 검토',
  filed: '발의 — 표결 대기',
  passed: '가결 — 헌재 심판 중',
  failed: '부결',
  lapsed: '기한 넘겨 폐기',
  dropped: '발의 안 함',
};
