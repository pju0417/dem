/** 새 버전 알림 · 앱으로 설치 안내 */
import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { applyUpdate, install, isIos, usePwa } from '../../pwa';

export function UpdateToast() {
  const waiting = usePwa((x) => x.waiting);
  const [later, setLater] = useState(false);
  return (
    <AnimatePresence>
      {waiting && !later && (
        <motion.div
          role="status"
          className="fixed inset-x-3 bottom-3 z-[60] mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-lamp/50 bg-ink-900/95 p-3 shadow-[0_12px_40px_-8px_rgb(0_0_0/0.8)]"
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 40, opacity: 0 }}
          data-testid="update-toast"
        >
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-black text-lamp">새 버전이 나왔어요</div>
            <div className="text-xs text-ink-300">진행은 자동 저장돼 있어요. 새로고침해도 이어할 수 있어요.</div>
          </div>
          <button className="btn-ghost min-h-11 px-3 text-xs" onClick={() => setLater(true)}>나중에</button>
          <button className="btn-game min-h-11 px-3 text-xs" onClick={applyUpdate} data-testid="update-apply">새로고침</button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** 처음 화면 — 앱으로 설치하면 저장이 안전하고 오프라인에서도 열린다 */
export function InstallHint() {
  const { installEvent, installed } = usePwa();
  if (installed) return null;
  if (installEvent) {
    return (
      <button className="btn-ghost min-h-11 w-full text-sm font-black" onClick={() => void install()} data-testid="install">
        📲 앱으로 설치 <span className="font-normal text-ink-400">— 오프라인에서도, 저장도 안전하게</span>
      </button>
    );
  }
  if (isIos()) {
    return (
      <p className="rounded-xl border border-white/10 bg-black/40 p-3 text-center text-xs leading-relaxed text-ink-300" data-testid="install-ios">
        📲 <b className="text-paper">앱처럼 쓰기</b> — 사파리 <b className="text-paper">공유 버튼(□↑) → 홈 화면에 추가</b>.
        <br />홈 화면에서 열면 오프라인에서도 되고, 저장한 판이 지워지지 않아요.
      </p>
    );
  }
  return null;
}
