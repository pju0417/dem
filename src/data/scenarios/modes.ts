import type { GameMode, ModeCollection, ModeOverlay, NightCollection, NightConfig, Scenario } from '../../engine/types';

export const MODES: GameMode[] = ['student', 'standard', 'adult'];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * 깊은 병합. 객체는 키별로, 객체 배열은 같은 자리끼리 병합(패치가 길면 뒤에 붙임),
 * 그 밖의 값(문자열·숫자 배열 포함)은 통째로 바꾼다. 원본은 건드리지 않는다.
 */
export function deepMerge<T>(base: T, patch: unknown): T {
  if (isObj(base) && isObj(patch)) {
    const out: Record<string, unknown> = { ...base };
    for (const [k, v] of Object.entries(patch)) out[k] = k in base ? deepMerge(base[k], v) : v;
    return out as T;
  }
  if (Array.isArray(base) && Array.isArray(patch) && patch.every(isObj) && base.every(isObj)) {
    return patch.map((p, i) => (i < base.length ? deepMerge(base[i], p) : p)).concat(base.slice(patch.length)) as T;
  }
  return patch as T;
}

const COLLECTIONS: ModeCollection[] = ['bills', 'actions', 'events', 'endings', 'issues', 'talks', 'roles', 'epilogue'];
const NIGHT_COLLECTIONS: NightCollection[] = ['places', 'tracks', 'flows', 'beats', 'actions'];

/** 비면 아예 없는 것으로 치는 묶음 — 예: 역할이 없으면 진영 전체를 직접 지휘 */
const OPTIONAL: string[] = ['roles', 'talks', 'issues', 'epilogue'];

type Bag = Record<string, { id?: string }[] | undefined>;

/** 묶음마다 include → patch → add. 없는 id를 고르거나 고치면 바로 오류 */
function applyCollections(
  where: string,
  bag: Bag,
  names: string[],
  o: { include?: Partial<Record<string, string[]>>; patch?: Partial<Record<string, Record<string, Record<string, unknown>>>>; add?: Partial<Record<string, { id: string }[]>> },
) {
  for (const c of names) {
    let list = bag[c];
    const keep = o.include?.[c];
    if (keep) {
      const byId = new Map((list ?? []).filter((x) => x.id).map((x) => [x.id!, x]));
      const missing = keep.filter((id) => !byId.has(id));
      if (missing.length) throw new Error(`${where}: include.${c}에 없는 id ${missing.join(', ')}`);
      // id 없는 항목(시계 모드의 흐름 등)은 고르지 않아도 남는다
      list = [...keep.map((id) => byId.get(id)!), ...(list ?? []).filter((x) => !x.id)];
    }
    const patch = o.patch?.[c];
    if (patch && list) {
      const missing = Object.keys(patch).filter((id) => !list!.some((x) => x.id === id));
      if (missing.length) throw new Error(`${where}: patch.${c}에 없는 id ${missing.join(', ')}`);
      list = list.map((x) => (x.id && patch[x.id] ? deepMerge(x, patch[x.id]) : x));
    }
    if (o.add?.[c]) list = [...(list ?? []), ...o.add[c]!];
    if (list && list.length === 0 && OPTIONAL.includes(c)) delete bag[c];
    else if (list) bag[c] = list;
  }
}

/** 기본 시나리오에 모드 오버레이를 입힌다 — set → include → patch → add (시계 모드 판은 night 안에서 같은 순서) */
export function applyMode(base: Scenario, o: ModeOverlay): Scenario {
  let sc = (o.set ? deepMerge(base, o.set) : { ...base }) as Scenario;
  applyCollections(`${base.id}/${o.mode}`, sc as unknown as Bag, COLLECTIONS, o);
  if (o.night) {
    if (!sc.night) throw new Error(`${base.id}/${o.mode}: night 블록이 없는 시나리오`);
    const night = (o.night.set ? deepMerge(sc.night, o.night.set) : { ...sc.night }) as NightConfig;
    applyCollections(`${base.id}/${o.mode}/night`, night as unknown as Bag, NIGHT_COLLECTIONS, o.night);
    sc = { ...sc, night };
  }
  sc = { ...sc, mode: o.mode };
  if (o.glossary) sc.glossary = o.glossary;
  if (o.questions) sc.questions = o.questions;
  if (o.forceEffects !== undefined) sc.forceEffects = o.forceEffects;
  if (o.tutorial) sc.tutorial = o.tutorial;
  return sc;
}
