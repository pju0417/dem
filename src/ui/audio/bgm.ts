import { create } from 'zustand';

/**
 * 배경음악 슬롯. `src/assets/audio/<id>.<ext>` 가 있으면 그 곡을, 없으면 아무것도 틀지 않는다.
 * 시나리오 JSON의 `bgm`이 슬롯 id. 켜기/끄기·음량은 기기에 기억한다.
 */
const files = import.meta.glob('../../assets/audio/**/*.{mp3,m4a,ogg}', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>;

const urls = new Map<string, string>();
for (const [path, url] of Object.entries(files)) {
  urls.set(path.replace('../../assets/audio/', '').replace(/\.[^.]+$/, ''), url);
}
export const audioUrl = (id?: string) => (id ? urls.get(id) : undefined);

const ON_KEY = 'jeongjoksu-music';
const VOL_KEY = 'jeongjoksu-music-volume';
const DEFAULT_VOLUME = 0.35;

function saved<T>(key: string, parse: (v: string) => T, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : parse(v);
  } catch { return fallback; }
}
function save(key: string, v: string) {
  try { localStorage.setItem(key, v); } catch { /* 무시 */ }
}

interface MusicStore {
  on: boolean;
  volume: number;
  toggle: () => void;
  setVolume: (v: number) => void;
}

export const useMusic = create<MusicStore>((set, get) => ({
  on: saved(ON_KEY, (v) => v === '1', true),
  volume: saved(VOL_KEY, (v) => Math.min(1, Math.max(0, Number(v) || 0)), DEFAULT_VOLUME),
  toggle: () => {
    const on = !get().on;
    save(ON_KEY, on ? '1' : '0');
    set({ on });
  },
  setVolume: (volume) => {
    save(VOL_KEY, String(volume));
    set({ volume });
  },
}));

/**
 * 재생기 — 화면 하나에 하나. 곡을 통째로 받아(서비스 워커가 저장해 오프라인에서도) 반복한다.
 * 음량·페이드는 Web Audio로 — 아이폰·아이패드 사파리는 audio.volume을 무시한다.
 */
class Player {
  private el?: HTMLAudioElement;
  private gain?: GainNode;
  private ctx?: AudioContext;
  private track?: string;
  private loading?: string;
  private wanted = false;
  private volume = DEFAULT_VOLUME;
  private stopTimer?: number;

  constructor() {
    if (typeof window === 'undefined') return;
    // 브라우저는 사용자가 한 번 누르기 전에는 소리를 막는다 — 터치·클릭·키에서 다시 시도
    const unlock = () => this.resume();
    for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) window.addEventListener(ev, unlock, { passive: true });
    // 다른 탭·앱으로 가면 멈추고, 돌아오면 이어서
    document.addEventListener('visibilitychange', () => (document.hidden ? this.el?.pause() : this.resume()));
  }

  /** 틀 곡(슬롯 id)과 재생 여부, 음량 */
  set(id: string | undefined, play: boolean, volume: number) {
    this.volume = volume;
    this.wanted = play && !!audioUrl(id);
    if (id !== this.track) this.load(id);
    if (this.wanted) this.resume();
    else this.ramp(0, 0.6, () => this.el?.pause());
  }

  private load(id: string | undefined) {
    this.track = id;
    this.el?.pause();
    this.el = undefined;
    this.gain?.disconnect();
    this.gain = undefined;
    const url = audioUrl(id);
    if (!url || this.loading === id) return;
    this.loading = id;
    fetch(url)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => {
        this.loading = undefined;
        if (this.track !== id) return;
        const el = new Audio(URL.createObjectURL(blob));
        el.loop = true;
        el.preload = 'auto';
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctx) {
          try {
            this.ctx ??= new Ctx();
            const g = this.ctx.createGain();
            g.gain.value = 0;
            this.ctx.createMediaElementSource(el).connect(g).connect(this.ctx.destination);
            this.gain = g;
          } catch { this.gain = undefined; }
        }
        if (!this.gain) el.volume = 0;
        this.el = el;
        this.resume();
      })
      .catch(() => { this.loading = undefined; });
  }

  private resume() {
    const el = this.el;
    if (!el || !this.wanted || document.hidden) return;
    window.clearTimeout(this.stopTimer);
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => { /* 다음 터치에서 */ });
    if (el.paused) el.play().then(() => this.ramp(this.volume, 1.5), () => { /* 아직 막힘 — 다음 터치에서 */ });
    else this.ramp(this.volume, 0.3);
  }

  /** 음량을 seconds 동안 target으로 */
  private ramp(target: number, seconds: number, done?: () => void) {
    window.clearTimeout(this.stopTimer);
    const g = this.gain;
    if (g && this.ctx) {
      const now = this.ctx.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.linearRampToValueAtTime(target, now + seconds);
    } else if (this.el) {
      this.el.volume = target;
    }
    if (done) this.stopTimer = window.setTimeout(done, seconds * 1000);
  }
}

let player: Player | undefined;
export const bgmPlayer = () => (player ??= new Player());
