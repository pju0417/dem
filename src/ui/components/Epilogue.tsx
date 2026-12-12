import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { buildEpilogue, epilogueOutcome, startSeats } from '../../engine';
import type { GameState, Scenario } from '../../engine/types';
import { Art } from '../art/Art';
import { getScenario } from '../../data/scenarios';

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
export function SeatReveal({ s, total, animate }: { s: GameState; total: number; animate: boolean }) {
  const seats = s.ending!.projectedSeats;
  const r = useCountUp(seats.ruling, animate);
  const o = useCountUp(seats.opposition, animate);
  const pr = s.parties.ruling;
  const po = s.parties.opposition;
  const pct = (n: number) => `${(n / total) * 100}%`;
  const now = startSeats(getScenario(s.scenarioId));
  const change = (side: 'ruling' | 'opposition') => {
    const d = seats[side] - now[side];
    return (
      <div className={`text-xs font-bold tabular-nums ${d > 0 ? 'text-good' : d < 0 ? 'text-bad' : 'text-ink-400'}`} data-seat-change={side}>
        지금 {now[side]} → {d > 0 ? `▲${d}` : d < 0 ? `▼${-d}` : '변동 없음'}
      </div>
    );
  };
  return (
    <div className="w-full max-w-xl rounded-xl border border-white/10 bg-ink-950/80 p-3 shadow-2xl sm:p-4" data-epilogue-reveal>
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="text-xs font-black sm:text-sm" style={{ color: pr.color }}>{pr.name}</div>
          <div className="text-3xl font-black tabular-nums text-paper sm:text-5xl">{r}<span className="ml-0.5 text-base text-ink-400 sm:text-lg">석</span></div>
          {!animate || r === seats.ruling ? change('ruling') : <div className="text-xs">&nbsp;</div>}
        </div>
        <div className="pb-1 text-[12px] font-bold tracking-widest text-ink-400 sm:text-xs">예상 의석 · 재적 {total}</div>
        <div className="text-right">
          <div className="text-xs font-black sm:text-sm" style={{ color: po.color }}>{po.name}</div>
          <div className="text-3xl font-black tabular-nums text-paper sm:text-5xl">{o}<span className="ml-0.5 text-base text-ink-400 sm:text-lg">석</span></div>
          {!animate || o === seats.opposition ? change('opposition') : <div className="text-xs">&nbsp;</div>}
        </div>
      </div>
      <div className="relative mt-3 h-4 overflow-hidden rounded-full bg-white/10 sm:h-5">
        <div className="absolute inset-y-0 left-0" style={{ width: pct(r), background: pr.color }} />
        <div className="absolute inset-y-0 right-0" style={{ width: pct(o), background: po.color }} />
        <div className="absolute inset-y-[-2px] w-0.5 bg-paper" style={{ left: pct(Math.floor(total / 2) + 1) }} />
      </div>
      <div className="mt-1 flex justify-between text-[12px] text-ink-400 sm:text-xs">
        <span>← {pr.name}</span>
        <span className="font-bold text-paper/80">과반 {Math.floor(total / 2) + 1}</span>
        <span>기타 {seats.others} · {po.name} →</span>
      </div>
    </div>
  );
}

/** 자막 한 줄 — 문장마다 줄을 나누고, 한 문장 안에서는 줄 길이를 고르게 */
function Subtitle({ text }: { text: string }) {
  const parts = text.split(/(?<=[.?!])\s+/);
  return (
    <>
      {parts.map((p, i) => (
        <span key={i} className="block" style={{ textWrap: 'balance' }}>
          {/* 따옴표로 묶인 짧은 말은 한 줄에 */}
          {p.split(/('[^']+'[^\s]*)/).map((seg, j) => (j % 2 && seg.length <= 12 ? <span key={j} className="whitespace-nowrap">{seg}</span> : seg))}
        </span>
      ))}
    </>
  );
}

/**
 * 엔딩 에필로그 — 화면 전체를 덮는 영화식 장면. 끝나거나 건너뛰면 onDone.
 * 컷마다 그림 + 레터박스 + 자막, 개표 컷에서 의석 공개.
 */
export function EpilogueFilm({ sc, s, onDone }: { sc: Scenario; s: GameState; onDone: () => void }) {
  const cuts = useMemo(() => buildEpilogue(sc, s), [sc, s]);
  const [cut, setCut] = useState(0);
  const [line, setLine] = useState(0);
  const [paused, setPaused] = useState(false);
  const [ending, setEnding] = useState(false);
  const revealAt = cuts.findIndex((c) => c.reveal);
  const seats = s.ending!.projectedSeats;
  const out = epilogueOutcome(seats, sc.totalSeats);
  const tint = s.parties[out.winner].color;

  const current = cuts[cut];
  // 의석은 개표 컷의 마지막 자막에서 공개 — 그 전까지는 숫자를 보이지 않는다
  const revealNow = !!current?.reveal && line === current.lines.length - 1;
  const lastCut = cut === cuts.length - 1;
  const lastLine = current ? line === current.lines.length - 1 : true;

  const finish = () => { setEnding(true); setTimeout(onDone, 900); };
  const advance = () => {
    if (!current || ending) return;
    if (!lastLine) setLine(line + 1);
    else if (!lastCut) { setCut(cut + 1); setLine(0); }
    else finish();
  };

  useEffect(() => {
    if (paused || !current || ending) return;
    const extra = revealNow ? REVEAL_MS : 0;
    const t = setTimeout(advance, lineMs(current.lines[line]) + extra);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, cut, line, ending]);

  // 장면 동안 뒤 화면 스크롤 막기 + 키보드 조작
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
      else if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); advance(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => { if (!current) onDone(); }, [current, onDone]);
  if (!current) return null;

  return (
    <motion.div
      className="fixed inset-0 z-[80] cursor-pointer select-none overflow-hidden bg-black"
      initial={{ opacity: 0 }}
      animate={{ opacity: ending ? 0 : 1 }}
      transition={{ duration: ending ? 0.9 : 0.8 }}
      onClick={advance}
      role="dialog"
      aria-modal="true"
      aria-label="에필로그 — 다음 총선. 화면을 누르면 다음 자막"
      data-epilogue
    >
      {/* 컷: 느린 줌 + 교차 페이드 */}
      <AnimatePresence initial={false}>
        <motion.div key={current.id} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.2 }}>
          <motion.div className="absolute inset-0" initial={{ scale: 1.02 }} animate={{ scale: 1.1 }} transition={{ duration: 16, ease: 'linear' }}>
            <Art id={current.art} tint={current.id === 'close' ? '#4a5160' : tint} size="1920×1080" className="h-full w-full" />
          </motion.div>
        </motion.div>
      </AnimatePresence>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/85" />

      {/* 레터박스 */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[9vh] items-center justify-between bg-black px-4 sm:px-6">
        <span className="text-[12px] font-black tracking-[0.35em] text-lamp/80 sm:text-xs">EPILOGUE · 다음 총선</span>
        {import.meta.env.DEV && <span className="hidden truncate font-mono text-[12px] text-white/35 sm:block">🖼 {current.art} · 1920×1080</span>}
        <div className="flex items-center gap-1.5" aria-hidden>
          {cuts.map((c, i) => (
            <span key={c.id} className={`h-1.5 rounded-full transition-all ${i === cut ? 'w-6 bg-lamp' : i < cut ? 'w-1.5 bg-lamp/60' : 'w-1.5 bg-white/20'}`} />
          ))}
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[9vh] bg-black" />

      {/* 공개 이후 남는 의석 칩 */}
      <AnimatePresence>
        {revealAt >= 0 && cut > revealAt && (
          <motion.div
            initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="absolute left-4 top-[calc(9vh+0.75rem)] rounded-md bg-black/70 px-2.5 py-1 text-xs font-black tabular-nums sm:left-6 sm:text-sm"
          >
            <span style={{ color: s.parties.ruling.color }}>{s.parties.ruling.name} {seats.ruling}</span>
            <span className="text-ink-400"> · 기타 {seats.others} · </span>
            <span style={{ color: s.parties.opposition.color }}>{s.parties.opposition.name} {seats.opposition}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 개표 컷: 의석 공개 */}
      <AnimatePresence>
        {revealNow && (
          <motion.div
            key="reveal"
            className="absolute inset-x-0 top-[16vh] flex justify-center px-4 sm:top-[20vh]"
            initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ delay: 0.2, duration: 0.6 }}
          >
            <SeatReveal s={s} total={sc.totalSeats} animate />
          </motion.div>
        )}
      </AnimatePresence>

      {/* 자막 */}
      <div className="pointer-events-none absolute inset-x-0 bottom-[calc(9vh+1.25rem)] flex min-h-[5rem] items-end justify-center px-6 sm:bottom-[calc(9vh+2rem)] sm:px-16">
        <AnimatePresence mode="wait">
          <motion.p
            key={`${cut}-${line}`}
            initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
            className="max-w-4xl text-center text-lg font-bold leading-relaxed text-white sm:text-3xl sm:leading-snug"
            style={{ textShadow: '0 2px 6px rgb(0 0 0 / 0.95), 0 0 24px rgb(0 0 0 / 0.8)' }}
            data-epilogue-line
          >
            <Subtitle text={current.lines[line]} />
          </motion.p>
        </AnimatePresence>
      </div>

      {/* 조작 */}
      <div className="absolute bottom-0 right-0 flex h-[9vh] min-h-11 items-center gap-1 pr-2 sm:pr-4" onClick={(e) => e.stopPropagation()}>
        <button className="min-h-11 min-w-11 rounded-md px-2 text-sm font-bold text-ink-400 hover:text-paper" onClick={() => setPaused(!paused)} aria-label={paused ? '재생' : '일시정지'}>
          {paused ? '▶' : '❚❚'}
        </button>
        <button className="min-h-11 rounded-md px-3 text-sm font-bold text-ink-400 hover:text-paper" onClick={finish} data-epilogue-skip>
          건너뛰기 ⏭
        </button>
      </div>
      <div className="pointer-events-none absolute bottom-0 left-4 flex h-[9vh] items-center text-[12px] text-ink-400 sm:left-6 sm:text-xs">
        화면을 누르면 다음 자막
      </div>
    </motion.div>
  );
}
