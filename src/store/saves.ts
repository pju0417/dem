/**
 * 저장 칸 — 자동 저장 1칸, 수동 3칸, 하루 시작 체크포인트 3칸, 그리고 파일 내보내기·불러오기.
 * 브라우저 저장소(localStorage)에 칸마다 따로 둔다. 저장소는 주입할 수 있다(테스트용).
 */
import { clockLabel, type GameState } from '../engine';
import { scenarioOf, scenarios } from '../data/scenarios';

export const SAVE_FORMAT = 'jeongjoksu-save';
export const SAVE_VERSION = 1;
/** 예전 자동 저장 칸 (한 칸짜리 시절) — 처음 읽을 때 새 자동 칸으로 옮긴다 */
export const LEGACY_KEY = 'jeongjoksu-save-v3';
const PREFIX = 'jeongjoksu-slot-';

export type SlotId = 'auto' | 'm1' | 'm2' | 'm3' | 'c1' | 'c2' | 'c3' | 'k1' | 'k2' | 'k3' | 'k4' | 'k5';
export const MANUAL: SlotId[] = ['m1', 'm2', 'm3'];
export const CHECKPOINTS: SlotId[] = ['c1', 'c2', 'c3'];
/** 장 시작 칸 — 장 구조가 있는 판에서 각 장의 첫날 아침 */
export const CHAPTER_SLOTS: SlotId[] = ['k1', 'k2', 'k3', 'k4', 'k5'];
export const ALL_SLOTS: SlotId[] = ['auto', ...MANUAL, ...CHECKPOINTS, ...CHAPTER_SLOTS];

export interface SaveMeta {
  savedAt: number;
  scenarioId: string;
  scenarioTitle: string;
  mode?: string;
  side: GameState['playerSide'];
  /** 역할·진영 이름 */
  who: string;
  /** 어디쯤인지 — 「3일째 · 오전」, 「23:41」 */
  where: string;
}

export interface SaveFile {
  format: typeof SAVE_FORMAT;
  version: number;
  meta: SaveMeta;
  game: GameState;
}

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

const PHASE: Record<GameState['phase'], string> = { prologue: '서장', morning: '아침', strategy: '낮', evening: '저녁', interlude: '장 결산', ended: '끝' };

function defaultKV(): KV | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function describe(game: GameState, now: number): SaveMeta {
  const sc = scenarioOf(game);
  const role = sc.roles?.find((r) => r.id === game.playerRole);
  const party = sc.parties.find((p) => p.role === game.playerSide);
  const who = role ? (role.nonpartisan ? role.title : `${party?.name ?? ''} ${role.title}`.trim()) : party?.name ?? game.playerSide;
  const ch = game.chapter ? `${game.chapter.index + 1}장 · ` : '';
  const where = sc.night && game.night ? clockLabel(sc.night, game.night.clock) : `${ch}${game.day}일째 · ${PHASE[game.phase]}`;
  return { savedAt: now, scenarioId: game.scenarioId, scenarioTitle: sc.title, mode: game.mode, side: game.playerSide, who, where };
}

export function makeSave(game: GameState, now = Date.now()): SaveFile {
  return { format: SAVE_FORMAT, version: SAVE_VERSION, meta: describe(game, now), game };
}

/** 저장 글을 읽어 검사한다. 문제가 있으면 사람이 읽을 이유를 돌려준다. */
export function parseSave(text: string): SaveFile | { error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { error: '저장 파일을 읽을 수 없어요 (JSON 형식이 아니에요).' };
  }
  const f = raw as Partial<SaveFile>;
  if (!f || f.format !== SAVE_FORMAT || !f.game) return { error: '정족수 저장 파일이 아니에요.' };
  if ((f.version ?? 0) > SAVE_VERSION) return { error: '더 새 버전에서 만든 저장 파일이에요. 게임을 새로고침해 주세요.' };
  const g = f.game;
  if (!scenarios.some((s) => s.id === g.scenarioId)) return { error: `없는 시나리오예요 (${g.scenarioId}).` };
  if (g.playerSide !== 'ruling' && g.playerSide !== 'opposition') return { error: '저장 파일이 망가졌어요 (진영).' };
  if (g.phase === 'ended') return { error: '이미 끝난 판이에요.' };
  try {
    const sc = scenarioOf(g);
    if (g.playerRole && !sc.roles?.some((r) => r.id === g.playerRole)) return { error: '이 판의 인물이 지금 게임에 없어요.' };
    if (!!sc.night !== !!g.night) return { error: '저장 파일이 망가졌어요 (모드).' };
    return { format: SAVE_FORMAT, version: SAVE_VERSION, meta: f.meta ?? describe(g, 0), game: g };
  } catch (e) {
    return { error: `저장 파일을 열 수 없어요 (${(e as Error).message}).` };
  }
}

export function readSlot(slot: SlotId, kv = defaultKV()): SaveFile | undefined {
  if (!kv) return undefined;
  try {
    if (slot === 'auto') migrateLegacy(kv);
    const raw = kv.getItem(PREFIX + slot);
    if (!raw) return undefined;
    const f = parseSave(raw);
    return 'error' in f ? undefined : f;
  } catch {
    return undefined;
  }
}

export function writeSlot(slot: SlotId, game: GameState, kv = defaultKV(), now = Date.now()): boolean {
  if (!kv) return false;
  try {
    kv.setItem(PREFIX + slot, JSON.stringify(makeSave(game, now)));
    return true;
  } catch {
    return false; // 저장소가 꽉 찼거나 쓸 수 없는 환경
  }
}

export function clearSlot(slot: SlotId, kv = defaultKV()) {
  try {
    kv?.removeItem(PREFIX + slot);
    if (slot === 'auto') kv?.removeItem(LEGACY_KEY);
  } catch { /* 무시 */ }
}

export function listSlots(kv = defaultKV()): { slot: SlotId; save?: SaveFile }[] {
  return ALL_SLOTS.map((slot) => ({ slot, save: readSlot(slot, kv) }));
}

/** 하루가 시작될 때 — 체크포인트를 한 칸씩 밀고 맨 앞에 넣는다 (가장 최근 3일) */
export function pushCheckpoint(game: GameState, kv = defaultKV(), now = Date.now()) {
  if (!kv) return;
  try {
    for (let i = CHECKPOINTS.length - 1; i > 0; i--) {
      const prev = kv.getItem(PREFIX + CHECKPOINTS[i - 1]);
      if (prev) kv.setItem(PREFIX + CHECKPOINTS[i], prev);
    }
    writeSlot(CHECKPOINTS[0], game, kv, now);
  } catch { /* 무시 */ }
}

/** 새 판을 시작하면 지난 판의 체크포인트·장 시작 칸은 지운다 (다른 판과 섞이지 않게) */
export function clearCheckpoints(kv = defaultKV()) {
  for (const c of [...CHECKPOINTS, ...CHAPTER_SLOTS]) clearSlot(c, kv);
}

/** 장이 시작되는 아침 — 그 장의 칸에 넣는다 (장 구조가 없거나 칸이 모자라면 아무것도 안 함) */
export function writeChapterStart(game: GameState, kv = defaultKV(), now = Date.now()) {
  const slot = game.chapter ? CHAPTER_SLOTS[game.chapter.index] : undefined;
  if (slot) writeSlot(slot, game, kv, now);
}

/** 이 판의 장 시작 칸 (결산 화면에서 장 처음과 비교할 때) */
export function chapterStart(game: GameState, index: number, kv = defaultKV()): GameState | undefined {
  const slot = CHAPTER_SLOTS[index];
  const f = slot ? readSlot(slot, kv) : undefined;
  // 다른 판의 칸이면 쓰지 않는다 — 같은 시드에서 출발한 판인지로 가늠
  return f && f.game.seed === game.seed && f.game.scenarioId === game.scenarioId && f.game.chapter?.index === index ? f.game : undefined;
}

function migrateLegacy(kv: KV) {
  const old = kv.getItem(LEGACY_KEY);
  if (!old) return;
  if (!kv.getItem(PREFIX + 'auto')) {
    try {
      const g = JSON.parse(old) as GameState;
      if (g && g.phase !== 'ended') kv.setItem(PREFIX + 'auto', JSON.stringify(makeSave(g, Date.now())));
    } catch { /* 망가진 옛 저장은 버린다 */ }
  }
  kv.removeItem(LEGACY_KEY);
}

/** 파일 이름 — jeongjoksu-s01-majority-day3-20261213-1405.json (영문만: 일부 브라우저는 한글 이름을 버린다) */
export function fileName(f: SaveFile): string {
  const d = new Date(f.meta.savedAt || Date.now());
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const at = f.game.night ? `t${f.meta.where.replace(/\D/g, '')}` : `day${f.game.day}`;
  const mode = f.game.mode && f.game.mode !== 'standard' ? `-${f.game.mode}` : '';
  return `jeongjoksu-${f.game.scenarioId}${mode}-${at}-${stamp}.json`.replace(/[^\w.-]/g, '');
}

/** 브라우저에게 「이 사이트 저장소는 지우지 말아 달라」고 부탁한다 (설치형·자주 쓰는 사이트면 대개 허락) */
export function askPersist() {
  try {
    void navigator.storage?.persist?.();
  } catch { /* 무시 */ }
}
