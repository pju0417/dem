/**
 * 장면 진행 — 전략 단계를 「상황 → 선택지 몇 개」의 장면으로 이어 가는 장치.
 * 시나리오 JSON의 `scenes`로 켠다. 선택지는 이미 있는 명령(행동 카드·소추 서류철 등)의 묶음이라 수치 규칙은 그대로다.
 * 순수 함수만 — 명령 실행은 호출 측(reducer)이 넘겨 주는 `run`으로 한다.
 */
import type { Command, Condition, GameState, Scenario, SceneDef, SceneOption } from './types';
import { checkCondition } from './paths';
import { caseForecast, caseOn, canFile, draftedGrounds, lastVoteNight, voteWindow } from './impeachCase';

export type Run = (s: GameState, cmd: Command) => GameState;

/** 이 판에서 장면 진행이 켜져 있나 — 역할과 날짜 범위 */
export function scenesOn(sc: Scenario, s: GameState): boolean {
  const cfg = sc.scenes;
  if (!cfg) return false;
  if (cfg.roles && !cfg.roles.includes(s.playerRole ?? '')) return false;
  return !cfg.days || (s.day >= cfg.days[0] && s.day <= cfg.days[1]);
}

/** 오늘 몇 번째 장면인가 */
export const sceneStep = (s: GameState) => (s.scene?.day === s.day ? s.scene.step : 0);

/** 장면 조건·글에 쓰는 계산값 (`scene.gap` 처럼 조건 경로로, `{gap}` 처럼 글 틀로) */
export function sceneFacts(sc: Scenario, s: GameState): Record<string, number | boolean | string> {
  const f: Record<string, number | boolean | string> = { ap: s.ap, day: s.day, daysLeft: sc.days - s.day };
  if (sc.impeachCase && caseOn(sc, s)) {
    const cfg = sc.impeachCase;
    const fc = caseForecast(sc, s);
    const last = lastVoteNight(sc, s);
    // 내가 사실 확인을 한 사유 — `scene.known_<사유 id>`
    for (const [id, g] of Object.entries(s.impeachCase!.grounds)) f[`known_${id}`] = g.probed.includes(s.playerSide);
    Object.assign(f, {
      yes: fc.yes,
      needed: fc.needed,
      gap: Math.max(0, fc.needed - fc.yes),
      over: Math.max(0, fc.yes - fc.needed),
      grounds: draftedGrounds(sc, s).length,
      canFile: canFile(sc, s),
      window: voteWindow(sc, s),
      nights: last !== undefined ? Math.max(0, last - s.day + 1) : 0,
      lastFileDay: s.day === cfg.fileTo,
      fileFrom: cfg.fileFrom,
      fileTo: cfg.fileTo,
      voteNights: cfg.voteNights,
      noise: cfg.vote.noise ?? 0,
    });
  }
  return f;
}

function ok(sc: Scenario, s: GameState, cs: Condition[] | undefined, facts: Record<string, unknown>): boolean {
  return (cs ?? []).every((c) => {
    if (!c.path.startsWith('scene.')) return checkCondition(s, c, s.playerSide);
    const v = facts[c.path.slice(6)];
    switch (c.op) {
      case '>=': return typeof v === 'number' && v >= (c.value as number);
      case '<=': return typeof v === 'number' && v <= (c.value as number);
      case '==': return (v ?? false) === c.value;
      case '!=': return (v ?? false) !== c.value;
      case 'in': return Array.isArray(c.value) && (c.value as unknown[]).includes(v);
    }
  });
}

/** 오늘은 「고르는 장면」의 날인가 */
export function menuDay(sc: Scenario, s: GameState): boolean {
  const d = sc.scenes?.menuDays;
  return !!d && scenesOn(sc, s) && s.day >= d[0] && s.day <= d[1];
}

/** 선택지의 명령을 차례로 실행한 결과 — 하나라도 통하지 않으면 undefined (고를 수 없는 선택지) */
export function runOption(s: GameState, o: SceneOption, run: Run): GameState | undefined {
  let cur = s;
  for (const cmd of o.do) {
    const next = run(cur, cmd);
    if (next === cur) return undefined;
    cur = next;
  }
  return cur;
}

export interface SceneNow {
  scene: SceneDef;
  /** 지금 고를 수 있는 선택지 — index는 정의 순서(명령에 쓰는 번호) */
  options: { index: number; option: SceneOption }[];
  facts: Record<string, number | boolean | string>;
}

/** 지금 보여 줄 장면 — 조건이 맞는 첫 장면. 고를 것이 「넘어간다」뿐이면 다음 후보로 */
export function sceneNow(sc: Scenario, s: GameState, run: Run): SceneNow | undefined {
  const cfg = sc.scenes;
  if (!cfg || !scenesOn(sc, s) || s.phase !== 'strategy' || menuDay(sc, s)) return undefined;
  const step = sceneStep(s);
  if (step >= cfg.slots) return undefined;
  const facts = sceneFacts(sc, s);
  for (const scene of cfg.list) {
    if (scene.menu || scene.slot !== step) continue;
    if (scene.roles && !scene.roles.includes(s.playerRole ?? '')) continue;
    if (!ok(sc, s, scene.when, facts)) continue;
    const all = scene.options
      .map((option, index) => ({ index, option }))
      .filter(({ option }) => ok(sc, s, option.when, facts) && runOption(s, option, run));
    const real = all.filter((x) => x.option.do.length > 0);
    if (real.length === 0) continue;
    const max = cfg.maxOptions ?? 4;
    // 「넘어간다」(명령 없는 선택지)는 수에 넣지 않고 맨 끝에 둔다
    return { scene, options: [...real.slice(0, max), ...all.filter((x) => x.option.do.length === 0).slice(0, 1)], facts };
  }
  return undefined;
}

export interface MenuScene extends SceneNow {
  /** 이 장면에 드는 행동력 (선택지 중 가장 많이 드는 것) */
  cost: number;
}

/** 오늘 고를 수 있는 장면들 — 조건이 맞고, 오늘 아직 하지 않았고, 지금 행동력으로 고를 선택지가 있는 것 */
export function sceneMenu(sc: Scenario, s: GameState, run: Run): MenuScene[] {
  const cfg = sc.scenes;
  if (!cfg || s.phase !== 'strategy' || !menuDay(sc, s)) return [];
  const facts = sceneFacts(sc, s);
  const done = s.scene?.day === s.day ? s.scene.done ?? [] : [];
  const out: MenuScene[] = [];
  for (const scene of cfg.list) {
    if (!scene.menu || done.includes(scene.id)) continue;
    if (scene.roles && !scene.roles.includes(s.playerRole ?? '')) continue;
    if (!ok(sc, s, scene.when, facts)) continue;
    let cost = 0;
    const options = scene.options
      .map((option, index) => ({ index, option }))
      .filter(({ option }) => {
        if (!ok(sc, s, option.when, facts)) return false;
        const r = runOption(s, option, run);
        if (r) cost = Math.max(cost, s.ap - r.ap);
        return !!r;
      });
    if (options.some((x) => x.option.do.length > 0)) out.push({ scene, options, facts, cost });
  }
  return out;
}

/** 장면에서 고르기 — 통하지 않으면 undefined */
export function chooseScene(sc: Scenario, s: GameState, sceneId: string, index: number, run: Run): GameState | undefined {
  const now = menuDay(sc, s) ? sceneMenu(sc, s, run).find((m) => m.scene.id === sceneId) : sceneNow(sc, s, run);
  const pick = now?.options.find((x) => x.index === index);
  if (!now || now.scene.id !== sceneId || !pick) return undefined;
  const next = structuredClone(runOption(s, pick.option, run)!);
  const done = s.scene?.day === s.day ? s.scene.done ?? [] : [];
  next.scene = { day: s.day, step: sceneStep(s) + 1, done: [...done, sceneId] };
  return next;
}

/** 하루를 여는 지문 */
export function sceneIntro(sc: Scenario, s: GameState): string | undefined {
  const facts = sceneFacts(sc, s);
  const hit = sc.scenes?.intros?.find((x) => ok(sc, s, x.when, facts));
  return hit && fillScene(hit.text, facts);
}

/** 글 틀 채우기 — {gap} {yes} … */
export const fillScene = (text: string, facts: Record<string, number | boolean | string>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in facts ? String(facts[k]) : m));
