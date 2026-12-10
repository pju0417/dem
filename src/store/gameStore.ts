import { create } from 'zustand';
import { createGame, reduce, type Command, type GameState, type Side } from '../engine';
import { getScenario } from '../data/scenarios';

type Screen = 'title' | 'side' | 'game' | 'ending';
const SAVE_KEY = 'jeongjoksu-save-v1';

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
  goTitle: () => set({ screen: 'title', game: undefined }),
  pickScenario: (id) => set({ scenarioId: id, screen: 'side' }),
  start: (side) => {
    const sc = getScenario(get().scenarioId);
    const seed = (Date.now() ^ Math.floor(performance.now() * 1000)) | 0;
    const game = createGame(sc, side, seed);
    save(game);
    set({ game, screen: 'game' });
  },
  dispatch: (cmd) => {
    const { game, scenarioId } = get();
    if (!game) return;
    const next = reduce(getScenario(scenarioId), game, cmd);
    save(next);
    set({ game: next, screen: next.phase === 'ended' ? 'ending' : 'game' });
  },
  resume: () => {
    const g = load();
    if (!g) return false;
    set({ game: g, scenarioId: g.scenarioId, screen: 'game' });
    return true;
  },
  hasSave: () => !!load(),
}));
