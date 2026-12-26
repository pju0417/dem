import { create } from 'zustand';
import { createGame, fillScene, menuDay, reduce, sceneFacts, sceneMenu, sceneNow, type SceneLine, type Command, type GameMode, type GameState, type Side } from '../engine';
import { getScenario, scenarioModes, scenarioOf } from '../data/scenarios';
import { diffRows, metrics, noteChoice, withNote, type Change, type Metrics } from '../ui/feedback';
import { askPersist, CHECKPOINTS, clearCheckpoints, writeChapterStart, clearSlot, pushCheckpoint, readSlot, writeSlot, type SaveFile, type SlotId } from './saves';

type Screen = 'title' | 'side' | 'role' | 'game' | 'ending';
const TUTORIAL_KEY = 'jeongjoksu-tutorial-seen';
const EFFECTS_KEY = 'jeongjoksu-show-effects';

/** 방금 한 결정의 결과 — 결정마다 가운데 창으로 보여 준다 */
export interface DecisionResult {
  id: number;
  /** 행동 / 이슈 대응 (아침 사건은 창 없이 하루 결산으로) */
  kind: 'act' | 'issue';
  title: string;
  lines: { text: string; tone?: 'good' | 'bad' | 'neutral'; byTeammate?: boolean; side?: Side }[];
  rows: Change[];
  /** 결과가 저녁에 나오는 행동이면 그 안내 */
  later?: string;
  /** 장면 안에서 보여 주는 결과 — 창을 띄우지 않는다 */
  inline?: boolean;
  /** 고른 뒤 이어지는 반응 (장면 진행) */
  reply?: SceneLine[];
}

/** 방금 끝난 면담의 결과 — 대화 창 안에서 보여 준다 */
export interface TalkResult {
  id: number;
  talkId: string;
  lines: DecisionResult['lines'];
  rows: Change[];
}

let resultSeq = 0;

function showEffectsSaved(): boolean {
  try { return localStorage.getItem(EFFECTS_KEY) === '1'; } catch { return false; }
}

/** 주소의 ?mode=student|standard|adult — 수업에서 링크로 모드를 정해 줄 때 */
function urlMode(): GameMode | undefined {
  try {
    const m = new URLSearchParams(location.search).get('mode');
    return m === 'student' || m === 'standard' || m === 'adult' ? m : undefined;
  } catch { return undefined; }
}

function seenTutorial(): boolean {
  try { return localStorage.getItem(TUTORIAL_KEY) === '1'; } catch { return true; }
}

interface Store {
  screen: Screen;
  scenarioId: string;
  /** 난이도 모드 — 학생용 / 기본 / 심화 */
  mode: GameMode;
  setMode: (m: GameMode) => void;
  game?: GameState;
  goTitle: () => void;
  pickScenario: (id: string) => void;
  /** 역할이 있는 시나리오: 진영을 고르면 인물 선택으로 */
  pendingSide?: Side;
  pickSide: (side: Side) => void;
  /** 시계 모드: 진영 대신 역할을 바로 고른다 */
  pendingRole?: string;
  pickRole: (roleId: string) => void;
  start: (side: Side, role?: string, name?: string) => void;
  dispatch: (cmd: Command) => void;
  resume: () => boolean;
  hasSave: () => boolean;
  /** 방금 한 결정의 결과 */
  result?: DecisionResult;
  dismissResult: () => void;
  talkResult?: TalkResult;
  dismissTalk: () => void;
  /** 자세히 보고 있는 법안 */
  billInfo?: string;
  openBill: (id?: string) => void;
  /** 진행 중인 면담 창 */
  talkOpen?: string;
  openTalk: (id?: string) => void;
  /** 「나중에」로 접어 둔 돌발 */
  surpriseHidden?: string;
  hideSurprise: (id?: string) => void;
  /** 찾아가는 중인 의원 */
  memberOpen?: string;
  openMember: (id?: string) => void;
  /** 오늘 아침 시점의 수치 — 저녁 「오늘의 결산」 비교 기준 */
  dayBaseline?: Metrics;
  /** 처음 하는 사람용 안내 */
  tutorialOpen: boolean;
  /** 장 시작 카드를 띄울 장 번호 — 아침 사건보다 먼저 */
  chapterCard?: number;
  closeChapterCard: () => void;
  openTutorial: () => void;
  /** 용어 풀이 창 (학생용) */
  glossaryOpen: boolean;
  openGlossary: (open: boolean) => void;
  /** 선택지에 효과 수치를 미리 보여 줄까 (기본: 숨김 — 고른 뒤 결과 창에서 확인) */
  showEffects: boolean;
  toggleEffects: () => void;
  closeTutorial: () => void;
  /** 저장·불러오기 창 */
  savesOpen: boolean;
  openSaves: (open: boolean) => void;
  /** 지금 판을 수동 칸에 저장 */
  saveTo: (slot: SlotId) => boolean;
  /** 저장 칸·파일에서 판을 연다 */
  loadSave: (f: SaveFile) => void;
}

function save(g: GameState | undefined) {
  if (g && g.phase !== 'ended') writeSlot('auto', g);
  else clearSlot('auto');
}

/** 이 판의 오늘 아침 체크포인트 — 이어하기로 불러온 날도 결산이 「오늘 아침과 비교」를 할 수 있게 */
function dayStartOf(g: GameState): GameState | undefined {
  for (const c of CHECKPOINTS) {
    const cp = readSlot(c)?.game;
    if (cp && cp.scenarioId === g.scenarioId && cp.mode === g.mode && cp.seed === g.seed && cp.playerSide === g.playerSide && cp.day === g.day && cp.phase !== 'ended') return cp;
  }
  return undefined;
}

export const useGame = create<Store>((set, get) => ({
  screen: 'title',
  scenarioId: 's01-majority',
  mode: urlMode() ?? 'standard',
  setMode: (mode) => set({ mode }),
  tutorialOpen: false,
  showEffects: showEffectsSaved(),
  toggleEffects: () => {
    const v = !get().showEffects;
    try { localStorage.setItem(EFFECTS_KEY, v ? '1' : '0'); } catch { /* 무시 */ }
    set({ showEffects: v });
  },
  goTitle: () => set({ screen: 'title', chapterCard: undefined, game: undefined, result: undefined, talkResult: undefined, billInfo: undefined }),
  // 그 시나리오에 없는 모드면 기본으로
  pickScenario: (id) => set({ scenarioId: id, screen: 'side', mode: scenarioModes(id).includes(get().mode) ? get().mode : 'standard' }),
  pickSide: (side) => {
    const sc = getScenario(get().scenarioId, get().mode);
    if (sc.roles?.some((r) => r.side === side)) set({ pendingSide: side, pendingRole: undefined, screen: 'role' });
    else get().start(side);
  },
  pickRole: (roleId) => {
    const r = getScenario(get().scenarioId, get().mode).roles?.find((x) => x.id === roleId);
    if (r) set({ pendingSide: r.side, pendingRole: r.id, screen: 'role' });
  },
  start: (side, role, name) => {
    const sc = getScenario(get().scenarioId, get().mode);
    const seed = (Date.now() ^ Math.floor(performance.now() * 1000)) | 0;
    const game = createGame(sc, side, seed, { role, name });
    save(game);
    clearCheckpoints();
    pushCheckpoint(game);
    writeChapterStart(game);
    askPersist();
    set({ game, screen: 'game', chapterCard: game.chapter ? 0 : undefined, dayBaseline: sc.night ? undefined : metrics(sc, game), result: undefined, tutorialOpen: !!sc.tutorial || (!sc.night && !seenTutorial()) });
  },
  dispatch: (cmd) => {
    const { game } = get();
    if (!game) return;
    const sc = scenarioOf(game);
    // 나의 선택 기록 — 결산·결말에서 「내 선택이 무엇을 가져왔나」로 보여 준다
    const raw = reduce(sc, game, cmd);
    const next = sc.night ? raw : withNote(raw, noteChoice(sc, game, raw, cmd));
    save(next);
    const patch: Partial<Store> = { game: next, screen: next.phase === 'ended' ? 'ending' : 'game' };
    if (next.phase === 'ended') patch.result = undefined;
    if (sc.night) { set(patch); return; }
    if (cmd.type === 'nextDay' && next.phase !== 'interlude') {
      patch.dayBaseline = metrics(sc, next);
      if (next.phase !== 'ended') pushCheckpoint(next);
    }
    if (cmd.type === 'chooseTransition' && next !== game) {
      patch.dayBaseline = metrics(sc, next);
      pushCheckpoint(next);
      writeChapterStart(next);
      patch.chapterCard = next.chapter?.index;
    }
    if (cmd.type === 'talk' && next !== game) {
      patch.talkResult = {
        id: ++resultSeq,
        talkId: cmd.talkId,
        lines: next.log.slice(game.log.length).map((l) => ({ text: l.text, tone: l.tone, byTeammate: l.byTeammate, side: l.side })),
        rows: diffRows(metrics(sc, game), metrics(sc, next)),
      };
    }
    // 장면의 선택지 — 고른 직후 무엇이 바뀌었는지 바로 보여 준다
    if (cmd.type === 'scene' && next !== game) {
      const inline = menuDay(sc, game);
      const picked = (inline ? sceneMenu(sc, game).find((m) => m.scene.id === cmd.sceneId) : sceneNow(sc, game))?.options.find((o) => o.index === cmd.index)?.option;
      const facts = sceneFacts(sc, game);
      const after = sceneFacts(sc, next);
      const moved = typeof facts.yes === 'number' && typeof after.yes === 'number' && facts.yes !== after.yes;
      patch.result = {
        id: ++resultSeq,
        kind: 'act',
        title: fillScene(picked?.label ?? '선택', facts),
        inline,
        reply: picked?.reply?.map((l) => ({ ...l, text: fillScene(l.text, facts) })),
        lines: next.log.slice(game.log.length).map((l) => ({ text: l.text, tone: l.tone, byTeammate: l.byTeammate, side: l.side })),
        rows: diffRows(metrics(sc, game), metrics(sc, next)),
        later: next.impeachCase?.callTonight && !game.impeachCase?.callTonight ? '표결은 오늘 밤 — 결과는 내일 아침에 나옵니다.'
          : moved ? `예상 찬성 ${facts.yes}표 → ${after.yes}표 (가결선 ${after.needed}표)` : undefined,
      };
    }
    // 아침 사건은 결과 창을 띄우지 않는다 — 바로 다음 보고로 이어지고, 무엇이 바뀌었는지는 하루 결산의 「오늘 나의 선택」에
    if (cmd.type === 'act' || cmd.type === 'respondIssue') {
      const title =
        cmd.type === 'act' ? sc.actions.find((a) => a.id === cmd.actionId)?.label.replace('⚠ ', '') ?? '행동'
          : sc.issues?.find((i) => i.id === cmd.issueId)?.responses[game.playerSide][cmd.index]?.label ?? '이슈 대응';
      const lines: DecisionResult['lines'] = next.log.slice(game.log.length).map((l) => ({ text: l.text, tone: l.tone, byTeammate: l.byTeammate, side: l.side }));
      const kind = cmd.type === 'act' ? sc.actions.find((a) => a.id === cmd.actionId)?.kind : undefined;
      const later =
        kind === 'challenge' ? '헌재 판단은 회기가 끝난 뒤 나옵니다.'
          : kind === 'schedule' || kind === 'filibuster' ? '표결 결과는 오늘 저녁 본회의에서 나옵니다.'
          : undefined;
      const rows = diffRows(metrics(sc, game), metrics(sc, next));
      patch.result = { id: ++resultSeq, kind: cmd.type === 'act' ? 'act' : 'issue', title, lines, rows, later };
    }
    set(patch);
  },
  dismissResult: () => set({ result: undefined }),
  closeChapterCard: () => set({ chapterCard: undefined }),
  dismissTalk: () => set({ talkResult: undefined }),
  openBill: (id) => set({ billInfo: id }),
  // 면담 창을 열면 법안 설명 창은 닫는다 (창이 겹치지 않게)
  openTalk: (id) => set(id ? { talkOpen: id, billInfo: undefined } : { talkOpen: undefined, talkResult: undefined }),
  hideSurprise: (id) => set({ surpriseHidden: id }),
  openMember: (id) => set(id ? { memberOpen: id, billInfo: undefined } : { memberOpen: undefined }),
  openTutorial: () => set({ tutorialOpen: true }),
  glossaryOpen: false,
  // 안내 창에서 열면 안내 창은 닫는다 (창이 겹치지 않게)
  openGlossary: (open) => set(open ? { glossaryOpen: true, tutorialOpen: false } : { glossaryOpen: false }),
  closeTutorial: () => {
    try { localStorage.setItem(TUTORIAL_KEY, '1'); } catch { /* 무시 */ }
    set({ tutorialOpen: false });
  },
  resume: () => {
    const f = readSlot('auto');
    if (!f) return false;
    get().loadSave(f);
    return true;
  },
  savesOpen: false,
  // 도움말 창에서 열면 도움말 창은 닫는다
  openSaves: (open) => set(open ? { savesOpen: true, tutorialOpen: false, glossaryOpen: false } : { savesOpen: false }),
  saveTo: (slot) => {
    const g = get().game;
    return !!g && g.phase !== 'ended' && writeSlot(slot, g);
  },
  loadSave: (f) => {
    const g = f.game;
    const sc = scenarioOf(g);
    save(g);
    set({
      game: g, scenarioId: g.scenarioId, mode: g.mode ?? 'standard', screen: 'game', savesOpen: false,
      dayBaseline: sc.night ? undefined : metrics(sc, dayStartOf(g) ?? g),
      result: undefined, talkResult: undefined, talkOpen: undefined, memberOpen: undefined, billInfo: undefined, tutorialOpen: false, chapterCard: undefined,
    });
  },
  hasSave: () => !!readSlot('auto'),
}));

/** 선택지 효과 수치를 보여 줄까 — 모드가 정하면 그대로(학생용은 늘 보임, 심화는 늘 숨김), 아니면 설정대로 */
export const useShowEffects = () => useGame((x) => {
  const sc = x.game && scenarioOf(x.game);
  if (sc?.difficulty?.lockEffects) return false;
  return x.showEffects || !!sc?.forceEffects;
});
