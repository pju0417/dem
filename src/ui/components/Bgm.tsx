/**
 * 배경음악 — 시나리오마다 한 곡을 되풀이해 튼다.
 * - 파일: `src/assets/bgm/<시나리오 id>.mp3`(m4a·ogg도 됨). 없으면 소리도, 소리 버튼도 없다.
 * - 브라우저 자동재생 제한: 첫 터치·키 입력 때 오디오를 깨워 두고, 그 뒤부터 튼다.
 * - 소리 끔·크기는 localStorage(`jeongjoksu-bgm`)에 남는다. 화면이 가려지면 멈춘다.
 * - 첫 화면(타이틀)에서는 틀지 않는다. 시나리오를 고른 뒤부터.
 * - 단일 HTML 빌드에는 넣지 않는다(파일이 커서).
 */
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { useGame } from '../../store/gameStore';

const files: Record<string, () => Promise<unknown>> =
  import.meta.env.MODE === 'single' ? {} : import.meta.glob('../../assets/bgm/*.{mp3,m4a,ogg}', { query: '?url', import: 'default' });
const loaders = new Map(Object.entries(files).map(([p, f]) => [p.replace('../../assets/bgm/', '').replace(/\.[^.]+$/, ''), f]));
export const hasBgm = (scenarioId: string) => loaders.has(scenarioId);

const KEY = 'jeongjoksu-bgm';
interface Prefs {
  muted: boolean;
  /** 0–1 */
  volume: number;
}
const DEFAULT: Prefs = { muted: false, volume: 0.35 };
function readPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    return { muted: !!p.muted, volume: typeof p.volume === 'number' ? Math.min(1, Math.max(0, p.volume)) : DEFAULT.volume };
  } catch {
    return DEFAULT;
  }
}
/** 소리 설정 — 재생기(App)와 조절 버튼(도움말 창·밤 화면 머리줄)이 함께 본다 */
export const useBgm = create<Prefs & { save: (p: Partial<Prefs>) => void }>((set, get) => ({
  ...readPrefs(),
  save: (p) => {
    set(p);
    const { muted, volume } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ muted, volume }));
    } catch {
      /* 저장 못 해도 이번 판에는 그대로 */
    }
  },
}));

let audio: HTMLAudioElement | undefined;
const el = () => {
  if (!audio) {
    audio = new Audio();
    audio.loop = true;
    audio.preload = 'auto';
  }
  return audio;
};

/** 재생기 — App에 하나. 화면에는 아무것도 그리지 않는다 */
export function Bgm() {
  const scenarioId = useGame((s) => s.scenarioId);
  const screen = useGame((s) => s.screen);
  const muted = useBgm((x) => x.muted);
  const volume = useBgm((x) => x.volume);
  const [unlocked, setUnlocked] = useState(false);
  const [ready, setReady] = useState<string>();
  const active = hasBgm(scenarioId) && screen !== 'title';
  const play = active && unlocked && !muted;
  const playRef = useRef(play);
  playRef.current = play;

  // 곡 불러오기 — 지금 시나리오의 곡을 미리 걸어 둔다(첫 터치 때 바로 깨울 수 있게)
  useEffect(() => {
    const load = loaders.get(scenarioId);
    if (!load) return;
    let gone = false;
    load().then((url) => {
      if (gone || typeof url !== 'string') return;
      const a = el();
      if (a.dataset.id !== scenarioId) {
        a.pause();
        a.src = url;
        a.dataset.id = scenarioId;
      }
      setReady(scenarioId);
    });
    return () => {
      gone = true;
    };
  }, [scenarioId]);

  // 자동재생 제한 — 첫 입력 때 그 손짓 안에서 한 번 틀어 깨워 둔다(소리는 꺼 둔 채)
  useEffect(() => {
    if (unlocked) return;
    const wake = () => {
      setUnlocked(true);
      const a = audio;
      if (!a?.src) return;
      a.muted = true;
      a.play()
        .then(() => {
          if (!playRef.current) a.pause();
          a.muted = false;
        })
        .catch(() => {
          a.muted = false;
        });
    };
    window.addEventListener('pointerdown', wake, { once: true, capture: true });
    window.addEventListener('keydown', wake, { once: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', wake, { capture: true });
      window.removeEventListener('keydown', wake, { capture: true });
    };
  }, [unlocked]);

  // 틀기·멈추기·크기
  useEffect(() => {
    const a = audio;
    if (!a || ready !== scenarioId) return;
    a.volume = volume;
    if (play && !document.hidden) a.play().catch(() => {});
    else a.pause();
  }, [play, volume, ready, scenarioId]);

  // 다른 탭·앱으로 가면 멈추고, 돌아오면 다시
  useEffect(() => {
    const vis = () => {
      const a = audio;
      if (!a) return;
      if (document.hidden) a.pause();
      else if (playRef.current) a.play().catch(() => {});
    };
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, []);

  return null;
}

/** 소리 끄기·크기 한 줄 — 도움말 창과 밤 화면 소리 버튼 안 */
export function BgmControls({ className = '' }: { className?: string }) {
  const { muted, volume, save } = useBgm();
  return (
    <div className={`flex min-h-11 items-center gap-3 rounded-xl border border-white/10 bg-black/30 px-3 text-xs text-ink-300 ${className}`} data-testid="bgm-controls">
      <b className="shrink-0 text-paper">배경음악</b>
      <button className="btn-ghost min-h-11 shrink-0 px-3 text-sm" onClick={() => save({ muted: !muted })} aria-pressed={muted} data-testid="bgm-mute">
        {muted ? '🔇 켜기' : '🔊 끄기'}
      </button>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={Math.round(volume * 100)}
        onChange={(e) => save({ muted: false, volume: Number(e.target.value) / 100 })}
        className="h-11 min-w-0 flex-1 accent-[var(--color-lamp)]"
        aria-label="배경음악 크기"
        data-testid="bgm-volume"
      />
    </div>
  );
}

/** 머리줄 소리 버튼 — 누르면 아래로 조절 줄이 펼쳐진다. 곡이 없는 시나리오에서는 그리지 않는다 */
export function BgmButton({ scenarioId, className = '', tab }: { scenarioId: string; className?: string; /** 폰 탭 줄 모양 */ tab?: boolean }) {
  const muted = useBgm((x) => x.muted);
  const volume = useBgm((x) => x.volume);
  const [open, setOpen] = useState(false);
  if (!hasBgm(scenarioId)) return null;
  const silent = muted || volume === 0;
  return (
    <div className={`relative ${className}`}>
      <button
        className={
          tab
            ? 'flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-sm text-ink-400 hover:text-lamp'
            : 'flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/40 text-lg hover:border-lamp/60'
        }
        aria-label={silent ? '배경음악 — 꺼짐' : '배경음악 — 켜짐'}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        data-testid="bgm-button"
      >
        {silent ? '🔇' : '🔊'}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            className="absolute right-0 top-12 z-40 w-72 max-w-[calc(100vw-1.5rem)]"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            data-testid="bgm-panel"
          >
            {/* .panel은 position: relative라 바깥 상자로 띄운다 */}
            <div className="panel p-2">
              <BgmControls />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
