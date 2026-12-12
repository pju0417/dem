import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView } from 'framer-motion';
import { buildEpilogue, epilogueOutcome } from '../../engine';
import type { GameState, Scenario } from '../../engine/types';
import { Art } from '../art/Art';

/** 자막 한 줄이 머무는 시간(ms) — 글자 수에 비례 */
const lineMs = (t: string) => Math.max(3000, 1600 + t.length * 70);
const REVEAL_MS = 2600;

function useCountUp(target: number, run: boolean, ms = REVEAL_MS) {
  const [v, setV] = useState(run ? 0 : target);
  useEffect(() => {
    if (!run) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      setV(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, run, ms]);
  return v;
}

/** 개표 방송식 의석 공개 막대 — 여당(왼쪽) · 기타 · 야당(오른쪽), 과반선 표시 */
function SeatReveal({ s, total, animate }: { s: GameState; total: number; animate: boolean }) {
  const seats = s.ending!.projectedSeats;
  const r = useCountUp(seats.ruling, animate);
  const o = useCountUp(seats.opposition, animate);
  const pr = s.parties.ruling;
  const po = s.parties.opposition;
  const pct = (n: number) => `${(n / total) * 100}%`;
  return (
    <div className="w-full max-w-xl rounded-xl border border-white/10 bg-ink-950/80 p-3 shadow-2xl sm:p-4" data-epilogue-reveal>
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="text-xs font-black sm:text-sm" style={{ color: pr.color }}>{pr.name}</div>
          <div className="text-3xl font-black tabular-nums text-paper sm:text-5xl">{r}<span className="ml-0.5 text-base text-ink-400 sm:text-lg">석</span></div>
        </div>
        <div className="pb-1 text-[10px] font-bold tracking-widest text-ink-400 sm:text-xs">예상 의석 · 재적 {total}</div>
        <div className="text-right">
          <div className="text-xs font-black sm:text-sm" style={{ color: po.color }}>{po.name}</div>
          <div className="text-3xl font-black tabular-nums text-paper sm:text-5xl">{o}<span className="ml-0.5 text-base text-ink-400 sm:text-lg">석</span></div>
        </div>
      </div>
      <div className="relative mt-3 h-4 overflow-hidden rounded-full bg-white/10 sm:h-5">
        <div className="absolute inset-y-0 left-0" style={{ width: pct(r), background: pr.color }} />
        <div className="absolute inset-y-0 right-0" style={{ width: pct(o), background: po.color }} />
        <div className="absolute inset-y-[-2px] w-0.5 bg-paper" style={{ left: pct(Math.floor(total / 2) + 1) }} />
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-ink-400 sm:text-[11px]">
        <span>← {pr.name}</span>
        <span className="font-bold text-paper/80">과반 {Math.floor(total / 2) + 1}</span>
        <span>기타 {seats.others} · {po.name} →</span>
      </div>
    </div>
  );
}

export function EpilogueScene({ sc, s }: { sc: Scenario; s: GameState }) {
  const cuts = useMemo(() => buildEpilogue(sc, s), [sc, s]);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.55 });
  const [cut, setCut] = useState(0);
  const [line, setLine] = useState(0);
  const [done, setDone] = useState(false);
  const [paused, setPaused] = useState(false);
  const revealAt = cuts.findIndex((c) => c.reveal);
  const revealed = revealAt >= 0 && cut >= revealAt;
  const seats = s.ending!.projectedSeats;
  const out = epilogueOutcome(seats, sc.totalSeats);
  const tint = s.parties[out.winner].color;

  const current = cuts[cut];
  const lastCut = cut === cuts.length - 1;
  const lastLine = current ? line === current.lines.length - 1 : true;

  const advance = () => {
    if (!current) return;
    if (!lastLine) setLine(line + 1);
    else if (!lastCut) { setCut(cut + 1); setLine(0); }
    else setDone(true);
  };
  const skip = () => { setCut(cuts.length - 1); setLine(cuts[cuts.length - 1].lines.length - 1); setDone(true); };
  const replay = () => { setCut(0); setLine(0); setDone(false); setPaused(false); };

  useEffect(() => {
    if (!inView || done || paused || !current) return;
    const extra = current.reveal && line === 0 ? REVEAL_MS : 0;
    const t = setTimeout(advance, lineMs(current.lines[line]) + extra);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, done, paused, cut, line]);

  if (!current) return null;
  const started = inView;

  return (
    <section className="mt-8" data-epilogue>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-xs font-black tracking-[0.3em] text-lamp">EPILOGUE · 다음 총선</h2>
        <div className="flex items-center gap-1.5" aria-hidden>
          {cuts.map((c, i) => (
            <span key={c.id} className={`h-1.5 rounded-full transition-all ${i === cut ? 'w-6 bg-lamp' : i < cut ? 'w-1.5 bg-lamp/60' : 'w-1.5 bg-white/20'}`} />
          ))}
        </div>
      </div>

      <div
        ref={ref}
        role="button"
        tabIndex={0}
        aria-label="에필로그 장면 — 눌러서 다음 자막"
        onClick={() => (done ? null : advance())}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!done) advance(); } }}
        className="relative aspect-square w-full cursor-pointer select-none overflow-hidden rounded-xl bg-black ring-1 ring-white/10 sm:aspect-video"
      >
        {/* 컷: 느린 줌 + 교차 페이드 */}
        <AnimatePresence initial={false}>
          <motion.div
            key={current.id}
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: started ? 1 : 0.35 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.2 }}
          >
            <motion.div
              className="absolute inset-0"
              initial={{ scale: 1.02 }}
              animate={{ scale: started ? 1.1 : 1.02 }}
              transition={{ duration: 14, ease: 'linear' }}
            >
              <Art id={current.art} tint={current.id === 'close' ? '#4a5160' : tint} size="1920×1080" className="h-full w-full" />
            </motion.div>
          </motion.div>
        </AnimatePresence>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/80" />

        {/* 레터박스 */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[8%] items-center bg-black px-3">
          {import.meta.env.DEV && <span className="truncate font-mono text-[10px] text-white/40">🖼 {current.art} · 1920×1080</span>}
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[8%] bg-black" />

        {/* 공개 이후 상단 고정 의석 칩 */}
        <AnimatePresence>
          {revealed && cut > revealAt && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="absolute left-3 top-[10%] rounded-md bg-black/70 px-2.5 py-1 text-xs font-black tabular-nums sm:text-sm"
            >
              <span style={{ color: s.parties.ruling.color }}>{s.parties.ruling.name} {seats.ruling}</span>
              <span className="text-ink-400"> · 기타 {seats.others} · </span>
              <span style={{ color: s.parties.opposition.color }}>{s.parties.opposition.name} {seats.opposition}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 개표 컷: 의석 공개 */}
        <AnimatePresence>
          {current.reveal && started && (
            <motion.div
              key="reveal"
              className="absolute inset-x-0 top-[14%] flex justify-center px-3 sm:top-[18%]"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ delay: 0.4, duration: 0.6 }}
            >
              <SeatReveal s={s} total={sc.totalSeats} animate />
            </motion.div>
          )}
        </AnimatePresence>

        {/* 자막 */}
        <div className="pointer-events-none absolute inset-x-0 bottom-[10%] flex min-h-[4.5rem] items-end justify-center px-5 sm:px-12">
          <AnimatePresence mode="wait">
            {started && (
              <motion.p
                key={`${cut}-${line}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.5 }}
                className="max-w-3xl text-center text-base font-bold leading-relaxed text-white sm:text-2xl"
                style={{ textShadow: '0 2px 6px rgb(0 0 0 / 0.95), 0 0 24px rgb(0 0 0 / 0.8)' }}
                data-epilogue-line
              >
                {current.lines[line]}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {/* 조작 */}
        <div className="absolute bottom-0 right-0 flex h-[8%] min-h-11 items-center gap-1 pr-1.5" onClick={(e) => e.stopPropagation()}>
          {done ? (
            <button className="min-h-11 rounded-md px-3 text-xs font-bold text-ink-300 hover:text-paper" onClick={replay}>↻ 다시 보기</button>
          ) : (
            <>
              <button className="min-h-11 min-w-11 rounded-md px-2 text-xs font-bold text-ink-400 hover:text-paper" onClick={() => setPaused(!paused)} aria-label={paused ? '재생' : '일시정지'}>
                {paused ? '▶' : '❚❚'}
              </button>
              <button className="min-h-11 rounded-md px-3 text-xs font-bold text-ink-400 hover:text-paper" onClick={skip}>건너뛰기 ⏭</button>
            </>
          )}
        </div>
      </div>

      {/* 장면이 끝나면 결과 요약 */}
      <AnimatePresence>
        {done && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-3 flex justify-center">
            <SeatReveal s={s} total={sc.totalSeats} animate={false} />
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
