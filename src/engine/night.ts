/**
 * 시계 모드 — 턴 대신 게임 안 시계가 흐른다 (시나리오 night 블록으로 켬).
 * 행동마다 분이 들고, 그동안 흐름(flows)이 트랙을 움직이고, 정해진 시각·조건에 장면(beats)이 터진다.
 * 표결 조건이 채워지면 그 분에 바로 표결, 실패 트랙이 가득 차거나 마감이 되면 끝.
 */
import type { Condition, Effect, EndingResult, GameState, NightAction, NightActionOption, NightBeat, NightConfig, NightPick, NightState, Scenario, Side } from './types';
import { Rng } from './rng';
import { applyEffects, checkAll } from './paths';
import { quadrantOf, selectEnding } from './endings';

/** "HH:MM" → 시작부터 흐른 분 (시작보다 이른 시각은 자정을 넘긴 것으로 본다) */
export function minuteOf(cfg: NightConfig, hhmm: string): number {
  const toAbs = (x: string) => {
    const [h, m] = x.split(':').map(Number);
    return h * 60 + m;
  };
  const start = toAbs(cfg.start);
  let t = toAbs(hhmm);
  if (t < start) t += 24 * 60;
  return t - start;
}

/** 흐른 분 → "HH:MM" */
export function clockLabel(cfg: NightConfig, clock: number): string {
  const [h, m] = cfg.start.split(':').map(Number);
  const t = (h * 60 + m + Math.floor(clock)) % (24 * 60);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

function nlog(s: GameState, text: string, side?: Side, tone: 'good' | 'bad' | 'neutral' = 'neutral') {
  s.log.push({ day: s.day, at: s.night!.clock, side, text, tone });
}

/** 0–max로 자르고, before가 있으면 softCap 위로 늘어난 몫을 줄인다 */
function clampTracks(cfg: NightConfig, n: NightState, before?: Record<string, number>) {
  for (const t of cfg.tracks) {
    let v = n.tracks[t.id] ?? 0;
    const b = before?.[t.id];
    if (t.softCap && b !== undefined && v > b && v > t.softCap.from) {
      const gain = v - b;
      const free = Math.min(gain, Math.max(0, t.softCap.from - b));
      v = b + free + (gain - free) * t.softCap.scale;
    }
    n.tracks[t.id] = Math.max(0, Math.min(t.max, v));
  }
}

/** 국민 반응을 볼 트랙 값들 — 말하기 전에 찍어 두고, 말한 뒤 차이를 기록한다 */
function snapReaction(cfg: NightConfig, n: NightState): Record<string, number> | undefined {
  const r = cfg.reaction;
  if (!r || !cfg.tracks.some((t) => t.id === r.track)) return undefined;
  const out: Record<string, number> = {};
  for (const id of [r.track, ...(r.also ?? [])]) out[id] = n.tracks[id] ?? 0;
  return out;
}

/** 여론이 움직였으면 「국민 반응 — …」 한 줄. 여론이 그대로면 아무것도 남기지 않는다 */
export function reactionLine(cfg: NightConfig, before: Record<string, number>, n: NightState, fog = false): { text: string; good: boolean } | undefined {
  const r = cfg.reaction!;
  const d = (id: string) => Math.round((n.tracks[id] ?? 0) - before[id]);
  const main = d(r.track);
  const nameOf = (id: string) => { const t = cfg.tracks.find((x) => x.id === id); return t?.short ?? t?.label ?? id; };
  if (!main) return undefined;
  const parts = [r.track, ...(r.also ?? [])]
    .filter((id) => d(id))
    .map((id) =>
      !fog ? `${nameOf(id)} ${d(id) > 0 ? '+' : '−'}${Math.abs(d(id))}`
      : id === r.track ? (d(id) > 0 ? '여론이 반겼다' : '여론이 꺼렸다')
      : `${nameOf(id)} ${d(id) > 0 ? '늘어남' : '줄어듦'}`);
  return { text: `국민 반응 — ${parts.join(' · ')}`, good: main > 0 };
}

function logReaction(sc: Scenario, s: GameState, before: Record<string, number> | undefined) {
  if (!before) return;
  const cfg = sc.night!;
  const line = reactionLine(cfg, before, s.night!, !!sc.difficulty?.nightFog);
  if (line) nlog(s, line.text, s.playerSide, line.good ? 'good' : 'bad');
}

/** 고른 것 하나를 기록 — 선택 자체가 움직인 몫(was → 지금)만 */
function recordPick(n: NightState, was: Record<string, number>, label: string, ok: boolean, line?: boolean) {
  const deltas: Record<string, number> = {};
  for (const [id, v] of Object.entries(n.tracks)) {
    const d = Math.round((v - (was[id] ?? 0)) * 10) / 10;
    if (d) deltas[id] = d;
  }
  (n.picks ??= []).push({ at: n.clock, label, deltas, ok, ...(line ? { line: true } : {}) });
}

const sideOk = (sides: Side[] | undefined, side: Side) => !sides || sides.includes(side);
/** 진영·역할 필터를 함께 본다 */
const whoOk = (x: { sides?: Side[]; roles?: string[] }, s: GameState) =>
  sideOk(x.sides, s.playerSide) && (!x.roles || (!!s.playerRole && x.roles.includes(s.playerRole)));
/** 역할 id → 진영 순으로 찾는다 */
const byWho = <T>(rec: Partial<Record<string, T>> | undefined, side: Side, role?: string): T | undefined =>
  rec ? (role !== undefined ? rec[role] : undefined) ?? rec[side] : undefined;

export function createNight(cfg: NightConfig, side: Side, role?: string): NightState {
  return {
    clock: 0,
    place: byWho(cfg.startPlace, side, role) ?? cfg.places[0].id,
    tracks: Object.fromEntries(cfg.tracks.map((t) => [t.id, t.start])),
    beatsSeen: [],
    pending: [],
    used: {},
    lastAt: {},
  };
}

/** 지금 터질 장면 — 시각이 지났거나 조건이 채워진 것, 시각 순 */
function dueBeats(cfg: NightConfig, s: GameState): NightBeat[] {
  const n = s.night!;
  return cfg.beats
    .filter((b) => !n.beatsSeen.includes(b.id) && whoOk(b, s))
    .filter((b) => (b.at === undefined || minuteOf(cfg, b.at) <= n.clock) && (b.at !== undefined || !!b.when) && checkAll(s, b.when, s.playerSide))
    .sort((a, b) => (a.at ? minuteOf(cfg, a.at) : n.clock) - (b.at ? minuteOf(cfg, b.at) : n.clock));
}

export function beatBody(b: NightBeat, side: Side, role?: string): string {
  return byWho(b.body, side, role) ?? b.body.both ?? '';
}

/** 이 플레이어에게 묻는 선택지 */
export function beatChoices(b: NightBeat, s: GameState) {
  return byWho(b.choices, s.playerSide, s.playerRole) ?? [];
}

/** 장면을 터뜨린다. 플레이어에게 묻는 장면이면 pending에 올리고 true */
function fireBeat(sc: Scenario, s: GameState, b: NightBeat): boolean {
  const n = s.night!;
  n.beatsSeen.push(b.id);
  s.flags[`seen_${b.id}`] = true;
  const before = { ...n.tracks };
  applyEffects(s, b.effects, s.playerSide);
  clampTracks(sc.night!, n, before);
  nlog(s, `${b.breaking ? '[속보] ' : ''}${b.title}`, undefined, b.breaking ? 'bad' : 'neutral');
  if (beatChoices(b, s).length) {
    n.pending.push(b.id);
    return true;
  }
  return false;
}

/** 한 분 동안의 흐름 */
function flowMinute(cfg: NightConfig, s: GameState) {
  const n = s.night!;
  const delta: Record<string, number> = {};
  const before = { ...n.tracks };
  for (const f of cfg.flows) {
    if (!whoOk(f, s)) continue;
    if (f.from && n.clock < minuteOf(cfg, f.from)) continue;
    if (f.until && n.clock >= minuteOf(cfg, f.until)) continue;
    if (!checkAll(s, f.when, s.playerSide)) continue;
    const raw = f.perMinute + (f.mods ?? []).reduce((sum, m) => sum + m.coef * (n.tracks[m.track] ?? 0), 0);
    // 늘어나는 흐름은 0 아래로, 줄어드는 흐름은 0 위로 넘어가지 않는다
    const rate = f.perMinute >= 0 ? Math.max(0, raw) : Math.min(0, raw);
    delta[f.track] = (delta[f.track] ?? 0) + rate;
  }
  for (const [k, v] of Object.entries(delta)) n.tracks[k] = (n.tracks[k] ?? 0) + v;
  clampTracks(cfg, n, before);
}

export const presentOf = (cfg: NightConfig, n: NightState) => cfg.vote.present.reduce((sum, id) => sum + Math.floor(n.tracks[id] ?? 0), 0);

/** 가결 뒤에도 이어지는 역할의 설정 */
export function extendOf(cfg: NightConfig, s: GameState) {
  return s.playerRole ? cfg.extend?.find((e) => e.roles.includes(s.playerRole!)) : undefined;
}

/** 이 플레이어의 마감 시각 */
export function nightEnd(cfg: NightConfig, s: GameState): string {
  return extendOf(cfg, s)?.end ?? cfg.end;
}

/** 표결·실패·마감 판정. 끝났으면 true */
function checkEnd(sc: Scenario, s: GameState): boolean {
  const cfg = sc.night!;
  const n = s.night!;
  const ext = extendOf(cfg, s);
  if (n.result) return true;
  if (!n.vote && (n.tracks[cfg.fail.track] ?? 0) >= cfg.fail.at) {
    n.result = 'sealed';
    nlog(s, cfg.fail.text, undefined, 'bad');
    return true;
  }
  const present = presentOf(cfg, n);
  if (!n.vote && present >= cfg.vote.needed && checkAll(s, cfg.vote.requires, s.playerSide)) {
    n.votedAt = n.clock;
    n.vote = { yes: present, needed: cfg.vote.needed };
    s.flags.votePassed = true;
    if (n.place === cfg.vote.place && !s.flags.abstain) s.flags.inVote = true;
    nlog(s, `${cfg.vote.title} — 재석 ${present}, 찬성 ${present} (기준 ${cfg.vote.needed})`, undefined, 'good');
    if (s.flags.inVote) nlog(s, cfg.vote.playerText ?? '찬성 버튼을 눌렀다.', s.playerSide, 'good');
    if (!ext) {
      n.result = 'passed';
      return true;
    }
  }
  if (ext && n.vote && checkAll(s, ext.goal.when, s.playerSide)) {
    n.result = ext.goal.result;
    nlog(s, ext.goal.text, undefined, 'good');
    return true;
  }
  if (n.clock >= minuteOf(cfg, nightEnd(cfg, s))) {
    n.result = 'timeout';
    nlog(s, ext?.timeoutText ?? cfg.timeoutText, undefined, 'bad');
    return true;
  }
  return false;
}

/**
 * 시계를 minutes만큼 흘린다. 묻는 장면이 터지면 그 자리에서 멈춘다(남은 시간은 장면에 빼앗긴다).
 */
export function advance(sc: Scenario, s: GameState, minutes: number) {
  const cfg = sc.night!;
  const n = s.night!;
  // 0분: 지금 시각에 걸린 장면부터
  for (const b of dueBeats(cfg, s)) if (fireBeat(sc, s, b)) return;
  if (checkEnd(sc, s)) return;
  for (let i = 0; i < minutes; i++) {
    n.clock += 1;
    flowMinute(cfg, s);
    let asked = false;
    for (const b of dueBeats(cfg, s)) if (fireBeat(sc, s, b)) asked = true;
    if (checkEnd(sc, s)) return;
    if (asked) return;
  }
}

export function nightActionById(sc: Scenario, id: string): NightAction | undefined {
  return sc.night?.actions.find((a) => a.id === id);
}

/** 지금 이 행동을 할 수 있는가 */
export function nightCanAct(sc: Scenario, s: GameState, a: NightAction): boolean {
  const n = s.night;
  if (!n || n.result || n.pending.length || s.phase === 'ended') return false;
  if (!whoOk(a, s) || !a.places.includes(n.place)) return false;
  if (a.limit !== undefined && (n.used[a.id] ?? 0) >= a.limit) return false;
  if (readyAt(a, n) > n.clock) return false;
  if (a.options && !openOptions(a, s).length) return false;
  return checkAll(s, a.requires, s.playerSide);
}

/** 이 행동을 다시 쓸 수 있는 시각(분). cooldown이 없거나 아직 안 썼으면 0 */
export function readyAt(a: NightAction, n: NightState): number {
  const last = n.lastAt?.[a.id];
  return a.cooldown && last !== undefined ? last + a.cooldown : 0;
}

/** 다시 쓰기까지 기다려야 하는 행동 — 화면에 흐리게 「HH:MM부터 다시」로 보인다 */
export function nightCooling(sc: Scenario, s: GameState): { action: NightAction; at: number }[] {
  const n = s.night;
  if (!n || n.result) return [];
  return (sc.night?.actions ?? [])
    .filter((a) => readyAt(a, n) > n.clock && whoOk(a, s) && a.places.includes(n.place))
    .filter((a) => a.limit === undefined || (n.used[a.id] ?? 0) < a.limit)
    .filter((a) => checkAll(s, a.requires, s.playerSide))
    .map((a) => ({ action: a, at: readyAt(a, n) }));
}

/** 이 역할(진영)이 자기 행동·선택으로 움직일 수 있는 트랙 — 화면에서 「내 손에 달린 흐름」과 「지켜볼 흐름」을 나눌 때 쓴다 */
export function nightLevers(sc: Scenario, s: GameState): Set<string> {
  const out = new Set<string>();
  const cfg = sc.night;
  if (!cfg) return out;
  const take = (effects?: Effect[]) => {
    for (const e of effects ?? []) {
      const m = /^night\.tracks\.(.+)$/.exec(e.path);
      if (m) out.add(m[1]);
    }
  };
  for (const a of cfg.actions) if (whoOk(a, s)) { take(a.effects); take(a.failEffects); for (const o of a.options ?? []) { take(o.effects); take(o.failEffects); } }
  for (const b of cfg.beats) if (whoOk(b, s)) for (const c of beatChoices(b, s)) take(c.effects);
  return out;
}

/** 지금 이 장소에서 「지켜본다」의 말 */
export function waitLabel(cfg: NightConfig, n: NightState): string {
  return cfg.places.find((p) => p.id === n.place)?.waitLabel ?? '상황을 지켜본다';
}

/** 지금 이 장소에서 할 수 있는 행동 */
export function nightActions(sc: Scenario, s: GameState): NightAction[] {
  return (sc.night?.actions ?? []).filter((a) => nightCanAct(sc, s, a));
}

export function nightOdds(a: NightAction | NightActionOption, n: NightState): number {
  if (a.odds === undefined) return 1;
  const p = a.odds + (a.oddsMods ?? []).reduce((sum, m) => sum + m.coef * (n.tracks[m.track] ?? 0), 0);
  return Math.max(0.05, Math.min(0.95, p));
}

/** 이 고를 거리를 지금 고를 수 있나 (when) */
export function optionOpen(a: NightAction, i: number, s: GameState): boolean {
  const o = a.options?.[i];
  return !!o && checkAll(s, o.when, s.playerSide);
}

/** 지금 고를 수 있는 고를 거리의 번호들 */
export function openOptions(a: NightAction, s: GameState): number[] {
  return (a.options ?? []).map((_, i) => i).filter((i) => optionOpen(a, i, s));
}

/** 고를 거리를 몇 번 골랐나 (fade 계산용) */
const optionKey = (a: NightAction, i: number) => `${a.id}#${i}`;
export function optionUses(a: NightAction, i: number, n: NightState): number {
  return n.used[optionKey(a, i)] ?? 0;
}

/** 지금 이 고를 거리의 반응 배율 — 같은 것을 되풀이할수록 줄어든다 */
export function optionScale(a: NightAction, i: number, n: NightState): number {
  return a.fade === undefined ? 1 : Math.pow(a.fade, optionUses(a, i, n));
}

const scaled = (effects: Effect[] | undefined, k: number): Effect[] | undefined =>
  k === 1 || !effects ? effects : effects.map((e) => (typeof e.delta === 'number' ? { ...e, delta: Math.round(e.delta * k) } : e));

function finishIfOver(sc: Scenario, s: GameState) {
  const n = s.night!;
  if (!n.result) return;
  s.phase = 'ended';
  s.ending = finalizeNight(sc, s);
}

export function nightAct(sc: Scenario, s: GameState, a: NightAction, rng: Rng, option?: number) {
  const n = s.night!;
  // 고를 거리를 안 고르면 지금 고를 수 있는 첫 번째 (AI·테스트용 기본값)
  if (a.options && option === undefined) option = openOptions(a, s)[0];
  const opt = a.options && option !== undefined && optionOpen(a, option, s) ? a.options[option] : undefined;
  if (a.options && !opt) return false;
  const k = opt ? optionScale(a, option!, n) : 1;
  n.used[a.id] = (n.used[a.id] ?? 0) + 1;
  if (opt) n.used[optionKey(a, option!)] = (n.used[optionKey(a, option!)] ?? 0) + 1;
  (n.lastAt ??= {})[a.id] = n.clock;
  const src = opt ?? a;
  const before = snapReaction(sc.night!, n);
  const was = { ...n.tracks };
  const ok = rng.chance(nightOdds(src, n));
  const head = opt ? `${opt.label} — ` : '';
  if (ok) {
    s.flags[`did_${a.id}`] = true;
    applyEffects(s, scaled(src.effects, k), s.playerSide);
    const faded = k < 1 ? ' (또 같은 말이라 반응이 덜하다)' : '';
    nlog(s, opt ? `${head}${opt.text ?? a.text ?? a.label}${faded}` : (a.text ?? a.label), s.playerSide, a.outOfProcedure ? 'bad' : 'neutral');
  } else {
    applyEffects(s, src.failEffects, s.playerSide);
    nlog(s, `${head}${src.failText ?? `${opt?.label ?? a.label} — 뜻대로 되지 않았다`}`, s.playerSide, 'bad');
  }
  if (a.outOfProcedure) s.flags.crossedLine = true;
  clampTracks(sc.night!, n, was);
  recordPick(n, was, opt ? `${a.label} — ${opt.label}` : a.label, ok, a.outOfProcedure);
  logReaction(sc, s, before);
  advance(sc, s, a.minutes);
  finishIfOver(sc, s);
  return true;
}

/** 「지켜본다」 한 번에 흐르는 시간 — 가결 뒤 이어지는 밤(extend)에 따로 정했으면 그것 */
export function nightWaitMinutes(sc: Scenario, s: GameState): number {
  const ext = extendOf(sc.night!, s);
  return ext?.waitMinutes && s.flags.votePassed ? ext.waitMinutes : sc.night!.waitMinutes;
}

export function nightWait(sc: Scenario, s: GameState) {
  nlog(s, waitLabel(sc.night!, s.night!), s.playerSide);
  advance(sc, s, nightWaitMinutes(sc, s));
  finishIfOver(sc, s);
}

export function nightChoose(sc: Scenario, s: GameState, index: number): boolean {
  const n = s.night!;
  const b = sc.night!.beats.find((x) => x.id === n.pending[0]);
  const c = b ? beatChoices(b, s)[index] : undefined;
  if (!b || !c) return false;
  n.pending.shift();
  s.flags[`beat_${b.id}`] = index;
  const before = snapReaction(sc.night!, n);
  const was = { ...n.tracks };
  applyEffects(s, c.effects, s.playerSide);
  if (c.outOfProcedure) s.flags.crossedLine = true;
  clampTracks(sc.night!, n, was);
  recordPick(n, was, `[${b.title}] ${c.label}`, true, c.outOfProcedure);
  nlog(s, `[${b.title}] ${c.label}${c.reply ? ` — ${c.reply}` : ''}`, s.playerSide, c.outOfProcedure ? 'bad' : 'neutral');
  logReaction(sc, s, before);
  if (!n.pending.length) advance(sc, s, c.minutes ?? 0);
  finishIfOver(sc, s);
  return true;
}

/** 게임 시작 — 첫 장면까지 */
export function startNight(sc: Scenario, s: GameState) {
  s.night = createNight(sc.night!, s.playerSide, s.playerRole);
  s.phase = 'strategy';
  advance(sc, s, 0);
}

/** 결과 × 나의 밤 */
export function finalizeNight(sc: Scenario, s: GameState): EndingResult {
  const n = s.night!;
  const performance = n.result && n.result !== 'sealed' && n.result !== 'timeout' ? 100 : 0;
  const legitimacy = Math.round(n.tracks.conduct ?? 50);
  const quadrant = quadrantOf(performance, legitimacy);
  const ending = selectEnding(sc, s, s.playerSide, quadrant);
  const seat = (role: string) => sc.parties.find((p) => p.role === role)?.seats ?? 0;
  return {
    endingId: ending.id,
    performance,
    legitimacy,
    quadrant,
    projectedSeats: { ruling: seat('ruling'), opposition: seat('opposition'), others: sc.totalSeats - seat('ruling') - seat('opposition') },
  };
}

/** 고른 것이 움직인 트랙을 보여 줄 말로 — 재석 트랙(vote.present)은 「재석 n명」 하나로 묶는다.
 *  역할에게 안 보이는 트랙은 빼고, 숨긴 트랙(hidden)은 reveal일 때만(엔딩) */
export interface NightChip { id: string; label: string; delta: number; unit?: string; good: boolean }
export function nightPickChips(cfg: NightConfig, s: GameState, deltas: Record<string, number>, reveal = false): NightChip[] {
  const out: NightChip[] = [];
  const present = cfg.vote.present.reduce((a, id) => a + (deltas[id] ?? 0), 0);
  const seats = Math.round(present);
  if (seats) out.push({ id: 'present', label: '재석', delta: seats, unit: '명', good: seats > 0 });
  for (const t of cfg.tracks) {
    const d = Math.round(deltas[t.id] ?? 0);
    if (!d || cfg.vote.present.includes(t.id)) continue;
    if (t.roles && !(s.playerRole && t.roles.includes(s.playerRole))) continue;
    if (t.hidden && !reveal) continue;
    out.push({ id: t.id, label: t.short ?? t.label.replace(/^본회의장 — /, ''), delta: d, unit: t.unit, good: (d > 0) !== !!t.bad });
  }
  return out;
}

/** 엔딩 — 내 선택이 모두 합쳐 움직인 몫과, 가장 크게 움직인 선택들 */
export function nightImpact(sc: Scenario, s: GameState, top = 3) {
  const cfg = sc.night!;
  const picks = s.night?.picks ?? [];
  const sum: Record<string, number> = {};
  for (const p of picks) for (const [id, d] of Object.entries(p.deltas)) sum[id] = (sum[id] ?? 0) + d;
  const totals = nightPickChips(cfg, s, sum, true);
  const weight = (c: NightChip) => Math.abs(c.delta) * (c.id === 'present' ? 2 : 1);
  const rows = picks.map((p) => ({ pick: p, chips: nightPickChips(cfg, s, p.deltas, true) }));
  const ranked = rows
    .map((r, i) => ({ ...r, i, impact: r.chips.reduce((a, c) => a + weight(c), 0) + (r.pick.line ? 1000 : 0) }))
    .filter((r) => r.impact > 0)
    .sort((a, b) => b.impact - a.impact || a.i - b.i)
    .slice(0, top)
    .sort((a, b) => a.i - b.i);
  return { totals, key: ranked, all: rows };
}

/** 엔딩 — 목표에 무엇이 얼마나 모자랐는지 (표결 전이면 재석·요건 트랙, 가결 뒤 이어지는 역할이면 그 목표 트랙).
 *  모자란 것이 없으면 빈 배열 */
export function nightShortfall(sc: Scenario, s: GameState): { label: string; value: number; target: number; unit?: string }[] {
  const cfg = sc.night!;
  const n = s.night!;
  const out: { label: string; value: number; target: number; unit?: string }[] = [];
  const trackGap = (conds: Condition[] | undefined) => {
    for (const c of conds ?? []) {
      const m = /^night\.tracks\.(\w+)$/.exec(c.path);
      const t = m && cfg.tracks.find((x) => x.id === m[1]);
      if (!t || typeof c.value !== 'number' || c.op !== '>=') continue;
      const v = Math.floor(n.tracks[t.id] ?? 0);
      if (v < c.value) out.push({ label: t.short ?? t.label.replace(/^본회의장 — /, ''), value: v, target: c.value, unit: t.unit });
    }
  };
  if (!n.vote) {
    const present = presentOf(cfg, n);
    if (present < cfg.vote.needed) out.push({ label: '재석', value: present, target: cfg.vote.needed, unit: '명' });
    trackGap(cfg.vote.requires);
  } else {
    const ext = extendOf(cfg, s);
    if (ext && n.result !== ext.goal.result) trackGap(ext.goal.when);
  }
  return out;
}

/** 조건 헬퍼 — 테스트·UI */
export const nightCondition = (path: string, op: Condition['op'], value: Condition['value']): Condition => ({ path, op, value });
