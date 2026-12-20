/**
 * 여론의 결 — 같은 카드라도 「무슨 말을 하느냐」에 따라 국민 반응이 달라진다.
 * 분위기는 그 정당의 게이지로 정해지고(위에서부터 처음 맞는 것), 말의 결(tone)이 분위기가 바라는 것이면 통하고(fit),
 * 거슬리는 것이면 반감(miss). 같은 결의 말을 곧바로 되풀이하면 분위기와 상관없이 식상(stale — miss와 같은 효과).
 * 카드를 되풀이하는 것은 괜찮다 — 말을 바꾸면 된다. 진영 불문 같은 규칙. 시나리오 `publicMood`가 없으면 아무 일도 없다.
 */
import type { Condition, Effect, GameState, MoodRule, PartyRole, Scenario, Side } from './types';
import { applyEffects, checkAll } from './paths';
import { roleById } from './roles';

/** spent: 반기는 말이지만 오늘 반응은 이미 다 받았다(fitsPerDay) */
export type Verdict = 'fit' | 'spent' | 'miss' | 'stale' | 'plain';

/** self.* 경로를 말한 정당(협력정당 대표면 그 당)으로 돌린다 */
export function asParty<T extends { path: string }>(xs: T[] | undefined, party: PartyRole, side: Side): T[] {
  if (!xs) return [];
  if (party === side) return xs;
  return xs.map((x) => (x.path.startsWith('self.') ? { ...x, path: `${party}.${x.path.slice(5)}` } : x));
}

/** 행동을 하는 정당 — 역할 전용 카드면 그 역할의 당(여러 역할 카드면 지금 플레이어 역할), 아니면 진영 */
export function actorParty(sc: Scenario, side: Side, roles?: string[], s?: GameState): PartyRole {
  const id = roles?.length === 1 ? roles[0] : s && side === s.playerSide && s.playerRole && roles?.includes(s.playerRole) ? s.playerRole : undefined;
  return roleById(sc, id)?.party ?? side;
}

export function moodOf(sc: Scenario, s: GameState, side: Side, party: PartyRole = side): MoodRule | undefined {
  return sc.publicMood?.moods.find((m) => checkAll(s, asParty<Condition>(m.when, party, side), side));
}

/** 우리 지지층의 분위기 (publicMood.base) */
export function baseMoodOf(sc: Scenario, s: GameState, side: Side, party: PartyRole = side): MoodRule | undefined {
  return sc.publicMood?.base?.moods.find((m) => checkAll(s, asParty<Condition>(m.when, party, side), side));
}

/** 지지층이 이 말을 꺼리는가 */
export function baseMiss(sc: Scenario, s: GameState, side: Side, tone: string | undefined, party: PartyRole = side): boolean {
  return !!tone && !!baseMoodOf(sc, s, side, party)?.dislikes.includes(tone);
}

/** 방금 같은 결의 말을 했는가 */
export function echoes(sc: Scenario, s: GameState, tone: string, party: PartyRole): boolean {
  const n = sc.publicMood?.echo ?? 0;
  const last = s.lastTone?.[party];
  return n > 0 && !!last && last.tone === tone && s.day - last.day < n;
}

/** amplify: 이미 한 말을 퍼뜨리는 글(SNS 「내 선택 알리기」) — 「식상」 판정을 받지 않는다 */
export function verdictOf(sc: Scenario, s: GameState, side: Side, tone: string | undefined, party: PartyRole = side, amplify = false): Verdict {
  if (!sc.publicMood || !tone) return 'plain';
  if (!amplify && echoes(sc, s, tone, party)) return 'stale';
  const m = moodOf(sc, s, side, party);
  if (!m) return 'plain';
  if (m.wants.includes(tone)) return fitsLeft(sc, s, party) > 0 ? 'fit' : 'spent';
  return m.dislikes.includes(tone) ? 'miss' : 'plain';
}

/** 오늘 이 정당이 더 받을 수 있는 반기는 반응 수 */
export function fitsLeft(sc: Scenario, s: GameState, party: PartyRole): number {
  const cap = sc.publicMood?.fitsPerDay;
  if (cap === undefined) return Infinity;
  const f = s.fitsToday?.[party];
  return cap - (f && f.day === s.day ? f.n : 0);
}

/** 이 말에 붙을 반응 효과 (미리 보기·AI 판단용) */
export function reactionEffects(sc: Scenario, s: GameState, side: Side, tone: string | undefined, party: PartyRole = side, amplify = false): Effect[] {
  if (!sc.publicMood) return [];
  const v = verdictOf(sc, s, side, tone, party, amplify);
  const pub = v === 'plain' || v === 'spent' ? [] : asParty(v === 'fit' ? sc.publicMood.fit : sc.publicMood.miss, party, side);
  const base = baseMiss(sc, s, side, tone, party) ? asParty(sc.publicMood.base!.miss, party, side) : [];
  return [...pub, ...base];
}

export const toneLabel = (sc: Scenario, tone?: string) => (tone ? sc.publicMood?.tones[tone] ?? tone : undefined);

export interface Reaction {
  party: PartyRole;
  tone: string;
  effects: Effect[];
  text?: string;
  good: boolean;
  /** 국민 여론이 반겼다 (하루 반김 횟수를 센다) */
  fit: boolean;
  /** 말의 결을 기억하나 (퍼뜨리는 글은 새 말이 아니다) */
  remember: boolean;
}

/** 말하는 그 순간의 분위기로 반응을 정한다 — 말 자체의 효과보다 먼저 판정(미리 보기와 같게) */
export function planReaction(sc: Scenario, s: GameState, side: Side, tone: string | undefined, party: PartyRole = side, amplify = false): Reaction | undefined {
  if (!sc.publicMood || !tone) return undefined;
  const v = verdictOf(sc, s, side, tone, party, amplify);
  const m = moodOf(sc, s, side, party);
  const name = s.parties[party].name;
  const t = toneLabel(sc, tone);
  const text =
    v === 'stale' ? `국민 반응 — ${name}의 「${t}」 메시지, 또 같은 말이라 식상하다는 반응`
    : v === 'fit' ? `국민 반응 — ${name}의 「${t}」 메시지가 통했다 (${m!.label})`
    : v === 'miss' ? `국민 반응 — ${name}의 「${t}」 메시지가 반감을 샀다 (${m!.label})`
    : undefined;
  const b = baseMiss(sc, s, side, tone, party) ? baseMoodOf(sc, s, side, party) : undefined;
  const baseText = b ? `지지층 반발 — 「${t}」의 말에 실망 (지지층은 ${b.label})` : undefined;
  const all = text && baseText ? `${text} · ${baseText}` : text ?? (baseText ? `${name} ${baseText}` : undefined);
  return { party, tone, effects: reactionEffects(sc, s, side, tone, party, amplify), text: all, good: v === 'fit' && !b, fit: v === 'fit', remember: !amplify };
}

/** 반응을 적용하고 기록을 남긴다. 말의 결은 반응이 없어도 기억한다(다음 되풀이 판정) */
export function applyReaction(s: GameState, side: Side, r: Reaction | undefined) {
  if (!r) return;
  if (r.remember) (s.lastTone ??= {})[r.party] = { tone: r.tone, day: s.day };
  if (!r.text) return;
  if (r.fit) {
    const f = (s.fitsToday ??= {})[r.party];
    s.fitsToday[r.party] = { day: s.day, n: f && f.day === s.day ? f.n + 1 : 1 };
  }
  applyEffects(s, r.effects, side);
  s.log.push({ day: s.day, side, text: r.text, tone: r.good ? 'good' : 'bad' });
}

/** AI 판단용 — 이 말에 붙을 반응의 크기(+ 반김, − 반감) */
export function reactionScore(sc: Scenario, s: GameState, side: Side, tone: string | undefined, party: PartyRole = side): number {
  return reactionEffects(sc, s, side, tone, party).reduce((n, e) => n + (e.delta ?? 0), 0);
}
