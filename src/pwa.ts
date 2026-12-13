/**
 * 설치형 웹앱 — 서비스 워커 등록, 새 버전 알림, 설치 버튼.
 * 배포 빌드(/dem/)에서만 켠다. 개발 서버·단일 HTML에서는 아무것도 하지 않는다.
 */
import { create } from 'zustand';

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface Pwa {
  /** 새 버전이 받아져 기다리는 중 */
  waiting?: ServiceWorker;
  /** 크롬·엣지·삼성 인터넷의 설치 창 */
  installEvent?: InstallPrompt;
  installed: boolean;
}

export const usePwa = create<Pwa>(() => ({ installed: standalone() }));

export function standalone(): boolean {
  try {
    return matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

/** 아이폰·아이패드 사파리 — 설치 창이 없어 「공유 → 홈 화면에 추가」로 안내한다 */
export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

export async function install() {
  const e = usePwa.getState().installEvent;
  if (!e) return;
  await e.prompt();
  const { outcome } = await e.userChoice;
  usePwa.setState({ installEvent: undefined, installed: outcome === 'accepted' });
}

/** 새 버전으로 바꾼다 — 진행은 저장소에 있으니 새로고침해도 이어할 수 있다 */
export function applyUpdate() {
  const w = usePwa.getState().waiting;
  if (!w) return location.reload();
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  w.postMessage('skip-waiting');
}

export function registerPwa() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    usePwa.setState({ installEvent: e as InstallPrompt });
  });
  window.addEventListener('appinstalled', () => usePwa.setState({ installed: true, installEvent: undefined }));

  if (!import.meta.env.PROD || import.meta.env.BASE_URL === './' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).then((reg) => {
      const track = (w: ServiceWorker | null) => {
        if (!w) return;
        const check = () => {
          // 이미 다른 버전이 이 페이지를 맡고 있을 때만 「새 버전」 (첫 설치는 조용히)
          if (w.state === 'installed' && navigator.serviceWorker.controller) usePwa.setState({ waiting: w });
        };
        check();
        w.addEventListener('statechange', check);
      };
      track(reg.waiting);
      reg.addEventListener('updatefound', () => track(reg.installing));
      // 오래 켜 두는 게임이라 30분마다 새 버전을 확인
      setInterval(() => void reg.update().catch(() => {}), 30 * 60 * 1000);
    }).catch(() => { /* 등록 실패 — 그냥 웹으로 */ });
  });
}
