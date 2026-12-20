import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useGame } from '../../store/gameStore';

/**
 * 배경음악 슬롯. `src/assets/audio/<시나리오 id>.<ext>` 가 있으면 그 시나리오의 판·결말 화면에서 되풀이해 튼다.
 * 없으면 아무것도 하지 않는다(단추도 안 보인다). 브라우저는 손대기 전 자동 재생을 막으므로 첫 터치·클릭·키에 시작한다.
 * 끄기는 기기에 기억한다(`jeongjoksu-bgm-off`).
 */
const files = import.meta.glob('../../assets/audio/*.{mp3,ogg,m4a}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const tracks = new Map<string, string>();
for (const [path, url] of Object.entries(files)) tracks.set(path.replace('../../assets/audio/', '').replace(/\.[^.]+$/, ''), url);

export const bgmUrl = (scenarioId: string) => tracks.get(scenarioId);

const OFF_KEY = 'jeongjoksu-bgm-off';
const VOLUME = 0.32;
const listeners = new Set<() => void>();
let off = (() => { try { return localStorage.getItem(OFF_KEY) === '1'; } catch { return false; } })();
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export function setBgmOff(v: boolean) {
  off = v;
  try { localStorage.setItem(OFF_KEY, v ? '1' : '0'); } catch { /* 무시 */ }
  listeners.forEach((f) => f());
}
export const useBgmOff = () => useSyncExternalStore(subscribe, () => off, () => off);

/** App에 한 번 둔다 — 시나리오 판·결말에서만 소리를 낸다 */
export function Bgm() {
  const scenarioId = useGame((s) => s.scenarioId);
  const screen = useGame((s) => s.screen);
  const muted = useBgmOff();
  const url = bgmUrl(scenarioId);
  const want = !!url && !muted && (screen === 'game' || screen === 'ending');
  const audio = useRef<HTMLAudioElement | null>(null);
  const fade = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!url) return;
    const a = new Audio(url);
    a.loop = true;
    a.preload = 'none';
    a.volume = 0;
    audio.current = a;
    return () => { a.pause(); a.src = ''; audio.current = null; };
  }, [url]);

  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    window.clearInterval(fade.current);
    const ramp = (to: number, done?: () => void) => {
      fade.current = window.setInterval(() => {
        const v = a.volume + (to > a.volume ? 0.04 : -0.04);
        if ((to > a.volume && v >= to) || (to <= a.volume && v <= to)) { a.volume = to; window.clearInterval(fade.current); done?.(); } else a.volume = Math.max(0, Math.min(1, v));
      }, 60);
    };
    if (!want) { ramp(0, () => a.pause()); return; }
    const start = () => { a.play().then(() => ramp(VOLUME)).catch(() => { /* 아직 손대기 전 — 아래에서 기다린다 */ }); };
    start();
    // 자동 재생이 막혔으면 첫 손길에 시작
    const kick = () => { if (a.paused) start(); };
    const evs = ['pointerdown', 'keydown', 'touchend'] as const;
    evs.forEach((e) => window.addEventListener(e, kick, { passive: true }));
    // 다른 앱·탭으로 가면 멈추고, 돌아오면 다시
    const vis = () => { if (document.hidden) a.pause(); else if (want) start(); };
    document.addEventListener('visibilitychange', vis);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, kick));
      document.removeEventListener('visibilitychange', vis);
    };
  }, [want, url]);

  return null;
}

/** 소리 켜기·끄기 단추 — 이 시나리오에 배경음악이 있을 때만 */
export function BgmToggle({ className = '' }: { className?: string }) {
  const scenarioId = useGame((s) => s.scenarioId);
  const muted = useBgmOff();
  if (!bgmUrl(scenarioId)) return null;
  return (
    <button
      onClick={() => setBgmOff(!muted)}
      aria-label={muted ? '배경음악 켜기' : '배경음악 끄기'}
      aria-pressed={!muted}
      data-testid="bgm-toggle"
      className={`items-center justify-center rounded-full border border-white/15 bg-black/40 text-base text-lamp hover:border-lamp/60 ${className}`}
    >
      {muted ? '🔇' : '🔊'}
    </button>
  );
}
