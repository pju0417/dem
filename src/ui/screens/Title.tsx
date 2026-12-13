import { motion } from 'framer-motion';
import { scenarios as all, showUpcoming, unreleased, upcoming } from '../../data/scenarios';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { InstallHint } from '../components/Pwa';
import { Hemicycle } from '../components/Hemicycle';
import { Button, SectionTitle, seatGroups, thresholds } from '../components/common';

const preview = import.meta.env.DEV || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('preview'));
const scenarios = all.filter((s) => preview || !unreleased.includes(s.id));

export function Title() {
  const { pickScenario, resume, hasSave, openSaves } = useGame();
  const sc = scenarios[0];
  const timeline = [
    ...upcoming.filter((u) => showUpcoming && u.year < '2026' && !scenarios.some((s) => s.title === u.title)).map((u) => ({ ...u, key: u.year, id: undefined as string | undefined })),
    ...scenarios.map((s) => ({ year: s.era.slice(0, 4), title: s.title, key: s.id, id: s.id })),
  ].sort((a, b) => a.year.localeCompare(b.year));
  const saved = hasSave();

  return (
    <div className="relative min-h-screen overflow-hidden">
      {/* 배경 일러스트 */}
      <div className="pointer-events-none absolute inset-0">
        <Art id="bg-title" tint="#2f3a4a" size="1920×1080" className="h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/30 via-ink-950/60 to-ink-950" />
        <div className="game-vignette absolute inset-0" />
      </div>

      <div className="relative mx-auto flex min-h-screen max-w-5xl flex-col px-5 py-10">
        <motion.header
          className="text-center"
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.7 }}
        >
          <p className="text-xs font-bold tracking-[0.5em] text-lamp-dim">KOREAN POLITICS SIMULATION</p>
          <h1
            className="mt-3 text-7xl font-black tracking-tight text-paper sm:text-8xl"
            style={{ textShadow: '0 0 40px rgb(242 223 167 / 0.35), 0 4px 0 rgb(0 0 0 / 0.6)' }}
          >
            정족수
          </h1>
          <p className="mt-3 text-ink-300">숫자와 민심 사이, 당신의 한 표가 역사를 바꾼다</p>
        </motion.header>

        <motion.div
          className="mx-auto mt-6 w-full max-w-md"
          initial={{ scale: 0.92, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.2, duration: 0.8 }}
        >
          <Hemicycle groups={seatGroups(sc)} thresholds={thresholds(sc.totalSeats)} />
        </motion.div>

        <motion.div
          className="mx-auto mt-6 flex w-full max-w-xs flex-col gap-3"
          initial={{ y: 16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.45 }}
        >
          <Button shine color="#5A6478" className="text-base" onClick={() => pickScenario(sc.id)} data-testid="new-game">
            새 게임 시작
          </Button>
          {saved && <Button variant="ghost" onClick={() => resume()} data-testid="resume">이어하기</Button>}
          <Button variant="ghost" onClick={() => openSaves(true)} data-testid="title-saves">💾 저장한 판 불러오기</Button>
          <InstallHint />
        </motion.div>

        <section className="mt-12">
          <SectionTitle className="mb-3">{timeline.length > 1 ? '시나리오 연대기' : '시나리오'}</SectionTitle>
          <div className="relative">
            {/* 연대기 선 */}
            {timeline.length > 1 && <div className="absolute inset-x-0 top-[calc(50%)] h-px bg-gradient-to-r from-transparent via-lamp/30 to-transparent" />}
            <div className={`relative flex snap-x gap-3 overflow-x-auto pb-3 ${timeline.length > 3 ? '' : 'justify-center'}`}>
              {timeline.map((t, i) => {
                const playable = !!t.id;
                return (
                  <motion.button
                    key={t.key}
                    disabled={!playable}
                    onClick={() => t.id && pickScenario(t.id)}
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.5 + i * 0.06 }}
                    className={`panel group w-52 shrink-0 snap-start overflow-hidden text-left transition ${
                      playable ? 'ring-1 ring-lamp/60 hover:-translate-y-1 hover:shadow-[0_16px_40px_-12px_rgb(242_223_167/0.45)]' : 'cursor-not-allowed'
                    }`}
                  >
                    <Art id={`cover-${t.key}`} tint={playable ? '#6a7385' : '#3a414e'} size="1200×675" className={`aspect-video w-full ${playable ? '' : 'grayscale'}`}>
                      <div className="absolute inset-0 bg-gradient-to-t from-ink-900 to-transparent" />
                      {!playable && <div className="absolute inset-0 flex items-center justify-center bg-black/45 text-2xl">🔒</div>}
                      <div className={`absolute bottom-1 left-3 text-3xl font-black tabular-nums ${playable ? 'text-lamp' : 'text-ink-400'}`}>{t.year}</div>
                    </Art>
                    <div className="p-3 pt-1.5">
                      <div className={`text-sm font-black leading-snug ${playable ? 'text-paper' : 'text-ink-400'}`}>{t.title}</div>
                      <div className={`mt-1.5 text-xs font-bold ${playable ? 'text-lamp' : 'text-ink-600'}`}>
                        {playable ? '▶ 플레이 가능' : '준비 중'}
                      </div>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </div>
        </section>

        <footer className="mt-auto pt-10 text-center text-xs leading-relaxed text-ink-400">
          이 게임의 정당과 인물은 가상입니다. 사건의 구조는 실제를 바탕으로 했으며,
          실제 기록은 각 시나리오 엔딩의 「실제 기록」 카드에 출처와 함께 담았습니다.
        </footer>
      </div>
    </div>
  );
}
