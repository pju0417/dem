import { create } from 'zustand';
import { createGame, reduce, type Command, type GameState, type Side } from '../engine';
import { getScenario } from '../data/scenarios';
import { diffChips, metrics, type Chip, type Metrics } from '../ui/feedback';

type Screen = 'title' | 'side' | 'game' | 'ending';
const SAVE_KEY = 'jeongjoksu-save-v2';
const TUTORIAL_KEY = 'jeongjoksu-tutorial-seen';

/** 방금 한 선택의 결과 — 화면 위에 잠깐 떠 있는 카드 */
export interface Toast {
  id: number;
  title: string;
  lines: { text: string; tone?: 'good' | 'bad' | 'neutral' }[];
  chips: Chip[];
}

let toastSeq = 0;

function seenTutorial(): boolean {
  try { return localStorage.getItem(TUTORIAL_KEY) === '1'; } catch { return true; }
}

interface Store {
  screen: Screen;
  scenarioId: string;
  game?: GameState;
  goTitle: () => void;
  pickScenario: (id: string) => void;
  start: (side: Side) => void;
  dispatch: (cmd: Command) => void;
  resume: () => boolean;
  hasSave: () => boolean;
  /** 결과 카드 */
  toasts: Toast[];
  dismissToast: (id: number) => void;
  /** 오늘 아침 시점의 수치 — 저녁 「오늘의 결산」 비교 기준 */
  dayBaseline?: Metrics;
  /** 처음 하는 사람용 안내 */
  tutorialOpen: boolean;
  openTutorial: () => void;
  closeTutorial: () => void;
}

function save(g: GameState | undefined) {
  try {
    if (g && g.phase !== 'ended') localStorage.setItem(SAVE_KEY, JSON.stringify(g));
    else localStorage.removeItem(SAVE_KEY);
  } catch { /* 저장소를 쓸 수 없는 환경 */ }
}

function load(): GameState | undefined {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? (JSON.parse(raw) as GameState) : undefined;
  } catch {
    return undefined;
  }
}

export const useGame = create<Store>((set, get) => ({
  screen: 'title',
  scenarioId: 's01-majority',
  toasts: [],
  tutorialOpen: false,
  goTitle: () => set({ screen: 'title', game: undefined, toasts: [] }),
  pickScenario: (id) => set({ scenarioId: id, screen: 'side' }),
  start: (side) => {
    const sc = getScenario(get().scenarioId);
    const seed = (Date.now() ^ Math.floor(performance.now() * 1000)) | 0;
    const game = createGame(sc, side, seed);
    save(game);
    set({ game, screen: 'game', dayBaseline: metrics(sc, game), toasts: [], tutorialOpen: !seenTutorial() });
  },
  dispatch: (cmd) => {
    const { game, scenarioId } = get();
    if (!game) return;
    const sc = getScenario(scenarioId);
    const next = reduce(sc, game, cmd);
    save(next);
    const patch: Partial<Store> = { game: next, screen: next.phase === 'ended' ? 'ending' : 'game' };
    if (next.phase === 'ended') patch.toasts = [];
    if (cmd.type === 'nextDay') patch.dayBaseline = metrics(sc, next);
    if (cmd.type === 'act' || cmd.type === 'respondIssue' || cmd.type === 'chooseEvent') {
      const title =
        cmd.type === 'act' ? sc.actions.find((a) => a.id === cmd.actionId)?.label.replace('⚠ ', '') ?? '행동'
          : cmd.type === 'respondIssue' ? sc.issues?.find((i) => i.id === cmd.issueId)?.responses[game.playerSide][cmd.index]?.label ?? '이슈 대응'
          : (sc.events.find((e) => e.id === game.currentEventId)?.choices[game.playerSide] ?? [])[cmd.index]?.label ?? '선택';
      const lines: Toast['lines'] = next.log.slice(game.log.length).map((l) => ({ text: l.text, tone: l.tone }));
      const kind = cmd.type === 'act' ? sc.actions.find((a) => a.id === cmd.actionId)?.kind : undefined;
      if (kind === 'schedule' || kind === 'filibuster' || kind === 'challenge') {
        lines.push({ text: kind === 'challenge' ? '→ 헌재 판단은 회기가 끝난 뒤 나옵니다' : '→ 결과는 오늘 저녁 본회의에서 나옵니다', tone: 'neutral' });
      }
      const chips = diffChips(metrics(sc, game), metrics(sc, next));
      const toast: Toast = { id: ++toastSeq, title, lines, chips };
      patch.toasts = [...get().toasts, toast].slice(-3);
    }
    set(patch);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  openTutorial: () => set({ tutorialOpen: true }),
  closeTutorial: () => {
    try { localStorage.setItem(TUTORIAL_KEY, '1'); } catch { /* 무시 */ }
    set({ tutorialOpen: false });
  },
  resume: () => {
    const g = load();
    if (!g) return false;
    set({ game: g, scenarioId: g.scenarioId, screen: 'game', dayBaseline: metrics(getScenario(g.scenarioId), g), toasts: [] });
    return true;
  },
  hasSave: () => !!load(),
}));
