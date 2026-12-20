/**
 * 행동 안의 고를 거리 — SNS처럼 「무엇을 올리느냐」를 고르는 카드.
 * 고정된 의견(options)과, 플레이어가 최근 사건·돌발·요청에서 고른 것을 알리는 글(recap)이 있다.
 * 같은 카드는 횟수 제한 없이 되풀이해도 되고, 되풀이 피로는 글마다 따로 센다(내용을 바꾸면 새 반응).
 */
import type { Action, ActionOption, Effect, GameState, Scenario, Side } from './types';
import { checkAll, otherSide } from './paths';

export interface ResolvedOption extends ActionOption {
  /** 내 선택을 알리는 글 */
  recap?: boolean;
}

const KEEP = 8;

/** 플레이어가 고른 것을 기억한다 */
export function recordSaid(s: GameState, title: string, label: string, tone?: string) {
  s.said = [...(s.said ?? []), { day: s.day, title, label, tone }].slice(-KEEP);
}

/** 사건 선택에서 「내 쪽」에 해당하는 효과(경로가 self·…self) — SNS 글이 되울리는 것 */
const ownPath = (path: string) => path.startsWith('self.') || /^world\.\w+\.self$/.test(path);
const sum = (es: Effect[], re: RegExp) => es.reduce((n, e) => n + (re.test(e.path) ? e.delta ?? 0 : 0), 0);
/** 피로가 붙은 효과 크기와 같은 반올림(0.5는 0에서 먼 쪽) */
const scaled = (delta: number, k: number) => {
  const x = delta * k;
  return Math.sign(x) * Math.round(Math.abs(x)) || 0;
};

/** 최근 아침 사건으로 만든 글 고를 거리 (posts) — 내 선택을 알리거나 상대의 선택을 꼬집는다 */
function postOptions(s: GameState, a: Action, side: Side): ActionOption[] {
  const r = a.posts;
  if (!r) return [];
  const echo = r.echo ?? 0.6;
  const media: Effect[] = (r.media ?? 2) ? [{ path: 'world.media.self', delta: r.media ?? 2 }] : [];
  const out: ActionOption[] = [];
  for (const ev of (s.eventsMade ?? []).filter((x) => s.day - x.day <= r.days).slice(0, r.max ?? 3)) {
    const mine = ev.picks[side];
    if (mine) {
      const fx = mine.effects.filter((e) => e.delta !== undefined && ownPath(e.path)).map((e) => ({ path: e.path, delta: scaled(e.delta!, echo) })).filter((e) => e.delta);
      const net = fx.reduce((n, e) => n + e.delta, 0);
      out.push({
        id: `ev.${ev.id}.mine`,
        label: `「${ev.title}」 — 내 선택을 알린다`,
        desc: `「${mine.label}」 — 그 선택이 남긴 반응을 한 번 더 키운다.`,
        effects: [...fx, ...media],
        tone: mine.tone,
        text: net > 0 ? '지지 글이 퍼진다' : net < 0 ? '되레 논란을 키웠다' : '반응이 덤덤하다',
      });
    }
    const theirs = ev.picks[otherSide(side)];
    if (theirs && r.jab) {
      // 상대가 그 선택으로 중도·정당성을 잃었으면 꼬집기가 먹히고, 얻었으면 트집으로 보인다
      const score = sum(theirs.effects, /^(self\.gauges\.centrist|world\.legitimacy\.self)$/);
      const [effects, text] = score < 0 ? [r.jab.hit, '상대의 무리수를 짚었다'] : score > 0 ? [r.jab.miss, '트집 잡기로 비쳤다'] : [r.jab.even, '공방으로 끝났다'];
      out.push({ id: `ev.${ev.id}.jab`, label: `「${ev.title}」 — 상대의 선택을 꼬집는다`, desc: `상대는 「${theirs.label}」을 골랐다.`, effects, text, tone: r.jabTone ?? 'attack' });
    }
  }
  return out;
}

/**
 * 지금 고를 수 있는 것 — 최근 선택 알리기(recap)가 먼저, 그다음 의견(options, 조건이 맞는 것), 그다음 최근 사건 글(posts).
 * 한 카드는 보통 recap 또는 posts 중 하나만 쓴다(S04는 recap, S01은 posts).
 */
export function actionOptions(sc: Scenario, s: GameState, a: Action, side: Side = a.side): ResolvedOption[] {
  const out: ResolvedOption[] = [];
  if (a.recap && side === s.playerSide) {
    const seen = new Set<string>();
    for (const x of [...(s.said ?? [])].reverse()) {
      if (s.day - x.day >= a.recap.days) continue;
      const key = `${x.title}|${x.label}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id: `recap:${key}`, label: `「${x.title}」 — 「${x.label}」라고 한 것을 알린다`, effects: a.recap.effects, tone: x.tone, recap: true });
    }
  }
  for (const o of a.options ?? []) if (checkAll(s, o.when, side)) out.push(o);
  out.push(...postOptions(s, a, side));
  return out;
}

export const hasOptions = (a: Action) => !!a.options?.length || !!a.recap || !!a.posts;

/** 내용별 피로를 세는 열쇠 — 카드 id와 고른 것의 id */
export const optionKey = (a: Action, o: ActionOption) => `${a.id}:${o.id}`;
/** 이 내용을 몇 번 썼나 (피로) */
export const optionUses = (s: GameState, a: Action, o: ActionOption) => s.usedCount?.[optionKey(a, o)] ?? 0;

/** 고른 것 — id가 없으면 덜 쓴 것부터(같으면 앞의 것). AI·테스트 기본값 */
export function pickOption(sc: Scenario, s: GameState, a: Action, side: Side, id?: string): ResolvedOption | undefined {
  const list = actionOptions(sc, s, a, side);
  if (id !== undefined) return list.find((o) => o.id === id);
  return list.reduce<ResolvedOption | undefined>((best, o) => (!best || optionUses(s, a, o) < optionUses(s, a, best) ? o : best), undefined);
}
