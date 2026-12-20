import { create } from 'zustand';
import { createGame, reduce, type Command, type GameMode, type GameState, type Side } from '../engine';
import { getScenario, scenarioModes, scenarioOf } from '../data/scenarios';
import { diffRows, metrics, type Change, type Metrics } from '../ui/feedback';
import { askPersist, clearCheckpoints, writeChapterStart, clearSlot, pushCheckpoint, readSlot, writeSlot, type SaveFile, type SlotId } from './saves';

type Screen = 'title' | 'side' | 'role' | 'game' | 'ending';
const TUTORIAL_KEY = 'jeongjoksu-tutorial-seen';
const EFFECTS_KEY = 'jeongjoksu-show-effects';

/** 방금 한 결정의 결과 — 결정마다 가운데 창으로 보여 준다 */
export interface DecisionResult {
  id: number;
  /** 아침 사건 선택 / 행동 / 이슈 대응 */
  kind: 'event' | 'act' | 'issue';
  title: string;
  lines: { text: string; tone?: 'good' | 'bad' | 'neutral'; byTeammate?: boolean; side?: Side }[];
  rows: Change[];
  /** 결과가 저녁에 나오는 행동이면 그 안내 */
  later?: string;
}

/** 방금 끝난 면담의 결과 — 대화 창 안에서 보여 준다 */
export interface TalkResult {
  id: number;
  talkId: string;
  lines: DecisionResult['lines'];
  rows: Change[];
}

let resultSeq = 0;

/** 결정으로 치지 않는 명령 — 날 넘기기·장 넘기기·도움 받기 */
const NOT_DECISIONS = new Set<Command['type']>(['endStrategy', 'nextDay', 'chooseTransition', 'prologue', 'askAide']);

/** 결정의 이름 — 카드·선택지 이름이 있으면 그것, 없으면 그 결정이 남긴 첫 기록 */
function decisionTitle(sc: ReturnType<typeof scenarioOf>, game: GameState, cmd: Command, added: GameState['log']): string {
  const side = game.playerSide;
  const name =
    cmd.type === 'act' ? sc.actions.find((a) => a.id === cmd.actionId)?.label.replace('⚠ ', '')
      : cmd.type === 'respondIssue' ? sc.issues?.find((i) => i.id === cmd.issueId)?.responses[side][cmd.index]?.label
      : cmd.type === 'chooseEvent' ? (sc.events.find((e) => e.id === game.currentEventId)?.choices[side] ?? [])[cmd.index]?.label
      : cmd.type === 'talk' ? (() => { const t = sc.talks?.find((x) => x.id === cmd.talkId); return t ? `${t.who.title} 면담` : undefined; })()
      : undefined;
  if (name) return name;
  const line = added.find((l) => l.side === side) ?? added[0];
  if (!line) return '';
  const text = line.text.replace(/^[^\p{L}\p{N}「]+/u, '');
  return text.length > 44 ? `${text.slice(0, 43)}…` : text;
}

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
    let next = reduce(sc, game, cmd);
    // 결정 기록 — 결산·엔딩에서 「내 선택 → 결과」로 보여 준다
    if (!sc.night && next !== game && !NOT_DECISIONS.has(cmd.type)) {
      const added = next.log.slice(game.log.length);
      const title = decisionTitle(sc, game, cmd, added);
      const deltas = diffRows(metrics(sc, game), metrics(sc, next)).map((r) => ({ key: r.key, label: r.label, delta: r.to - r.from, good: r.good, big: r.big }));
      if (title && (deltas.length > 0 || added.length > 0)) next = { ...next, journal: [...(next.journal ?? []), { day: game.day, title, deltas }] };
    }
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
    if (cmd.type === 'act' || cmd.type === 'respondIssue' || cmd.type === 'chooseEvent') {
      const title =
        cmd.type === 'act' ? sc.actions.find((a) => a.id === cmd.actionId)?.label.replace('⚠ ', '') ?? '행동'
          : cmd.type === 'respondIssue' ? sc.issues?.find((i) => i.id === cmd.issueId)?.responses[game.playerSide][cmd.index]?.label ?? '이슈 대응'
          : (sc.events.find((e) => e.id === game.currentEventId)?.choices[game.playerSide] ?? [])[cmd.index]?.label ?? '선택';
      const lines: DecisionResult['lines'] = next.log.slice(game.log.length).map((l) => ({ text: l.text, tone: l.tone, byTeammate: l.byTeammate, side: l.side }));
      const kind = cmd.type === 'act' ? sc.actions.find((a) => a.id === cmd.actionId)?.kind : undefined;
      const later =
        kind === 'challenge' ? '헌재 판단은 회기가 끝난 뒤 나옵니다.'
          : kind === 'schedule' || kind === 'filibuster' ? '표결 결과는 오늘 저녁 본회의에서 나옵니다.'
          : undefined;
      const rows = diffRows(metrics(sc, game), metrics(sc, next));
      // 아침 사건 선택은 결과 창 없이 넘어간다 — 효과는 선택지에 보였고, 결과는 하루 결산에 모인다
      if (cmd.type !== 'chooseEvent') patch.result = { id: ++resultSeq, kind: cmd.type === 'act' ? 'act' : cmd.type === 'respondIssue' ? 'issue' : 'event', title, lines, rows, later };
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
      dayBaseline: sc.night ? undefined : metrics(sc, g),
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
