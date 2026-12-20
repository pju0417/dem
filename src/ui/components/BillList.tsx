import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import type { GameState, Scenario } from '../../engine';
import { Art } from '../art/Art';
import { Stamp } from './common';
import { Forecast } from './BillInfo';
import { useGame } from '../../store/gameStore';
import { stageLine, StageTrack } from './Committee';

export const STANCE = ['중도층 매우 부정적', '중도층 부정적', '중도층 중립', '중도층 긍정적', '중도층 매우 긍정적'];
export const STANCE_COLOR = ['#E0576B', '#e88a7a', '#a3aab7', '#7fd0a8', '#4fbf8f'];
export const CATEGORY: Record<string, { label: string; glyph: string; tint: string }> = {
  judicial: { label: '사법', glyph: '⚖', tint: '#5b6a8a' },
  procedural: { label: '국회 절차', glyph: '🔨', tint: '#6a5b8a' },
  economic: { label: '경제', glyph: '📈', tint: '#5b8a72' },
  welfare: { label: '복지', glyph: '🏠', tint: '#8a7a5b' },
};

export function BillList({ sc, s }: { sc: Scenario; s: GameState }) {
  const [open, setOpen] = useState<string | null>(null);
  const openBill = useGame((x) => x.openBill);
  const side = s.playerSide;
  const myColor = s.parties[side].color;
  const known = sc.bills.filter((b) => s.bills[b.id].known !== false);
  const unknown = sc.bills.length - known.length;
  // 보고 때 정한 방침 — 이름은 그 선택지에서
  const stanceLabel = (id: string) => {
    const st = s.bills[id].stance;
    return st ? sc.briefing?.[side].choices.find((c) => c.stance === st)?.label : undefined;
  };
  return (
    <div className="space-y-1.5" data-testid="bill-list">
      {known.map((b) => {
        const st = s.bills[b.id];
        const stance = stanceLabel(b.id);
        const cat = CATEGORY[b.category] ?? CATEGORY.procedural;
        const isOpen = open === b.id;
        const live = st.status === 'scheduled' || st.status === 'filibuster';
        return (
          <div
            key={b.id}
            className={`panel overflow-hidden transition ${st.status === 'passed' ? 'ring-1 ring-good/50' : ''} ${st.status === 'withheld' ? 'opacity-60' : ''}`}
            style={live ? { boxShadow: `0 0 0 1px ${myColor}, 0 0 22px -6px ${myColor}` } : undefined}
          >
            {/* 접힌 상태: 이름만 한 줄 */}
            <button
              className="flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left"
              onClick={() => setOpen(isOpen ? null : b.id)}
              aria-expanded={isOpen}
              data-bill={b.id}
            >
              <span className="w-5 shrink-0 text-center text-sm" title={cat.label} aria-hidden>{cat.glyph}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-black text-paper">
                  {s.priorities?.[side]?.includes(b.id) && <span className="mr-1 text-lamp" title="우선 과제">★</span>}
                  {b.title}
                </span>
                {stageLine(sc, s, st) && <span className="block text-[12px] font-bold leading-snug text-ink-400" data-stage={st.stage}>🏛 {stageLine(sc, s, st)}</span>}
                {stance && st.status === 'pending' && (
                  <span className="block truncate text-[12px] font-bold" style={{ color: st.stance === 'hold' || st.stance === 'watch' ? undefined : myColor }} data-stance={st.stance}>
                    {st.stance === 'hold' || st.stance === 'watch' ? <span className="text-ink-400">◇ {stance}</span> : <>◆ {stance}</>}
                  </span>
                )}
              </span>
              <Stamp status={st.status} struck={st.struck} />
              <span className={`shrink-0 text-xs text-ink-400 transition ${isOpen ? 'rotate-180' : ''}`} aria-hidden>▾</span>
            </button>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div className="space-y-2.5 border-t border-white/5 bg-black/20 p-3 text-xs">
                    <div className="flex gap-3">
                      <Art id={`bill-${b.category}`} tint={cat.tint} glyph={cat.glyph} size="256²" className="h-12 w-12 shrink-0 rounded-lg ring-1 ring-white/10" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[12px] font-bold tracking-widest text-lamp-dim">{cat.label}</div>
                        <p className="leading-snug text-ink-300">{b.summary}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-400">
                          <span className="inline-flex items-center gap-1" title="내 진영에게 중요한 정도">
                            {[0, 1, 2].map((i) => (
                              <span key={i} style={{ color: i < b.weight[side] ? '#f2dfa7' : 'rgb(255 255 255 / 0.15)' }}>★</span>
                            ))}
                          </span>
                          <span style={{ color: STANCE_COLOR[b.centristStance + 2] }}>● {STANCE[b.centristStance + 2]}</span>
                          {st.amended && <span className="rounded bg-violet-500/20 px-1.5 font-bold text-violet-200">수정 합의</span>}
                          {st.challenged && <span className="rounded bg-bad/20 px-1.5 font-bold text-bad">헌재 청구</span>}
                        </div>
                      </div>
                    </div>
                    {st.status === 'pending' && <StageTrack sc={sc} s={s} st={st} />}
                    <Forecast sc={sc} s={s} bill={b} compact />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <div className="mb-1 font-black text-good">찬성 논거</div>
                        <ul className="space-y-1 text-ink-300">{b.argumentsFor.map((t) => <li key={t}>· {t}</li>)}</ul>
                      </div>
                      <div>
                        <div className="mb-1 font-black text-bad">반대 논거</div>
                        <ul className="space-y-1 text-ink-300">{b.argumentsAgainst.map((t) => <li key={t}>· {t}</li>)}</ul>
                      </div>
                    </div>
                    {b.amendment && (
                      <div className="rounded-lg border border-violet-400/20 bg-violet-500/10 p-2 text-violet-100">
                        <b>수정안 — {b.amendment.title}</b>: {b.amendment.summary}
                      </div>
                    )}
                    <button
                      onClick={() => openBill(b.id)}
                      data-bill-info={b.id}
                      className="min-h-11 w-full rounded-lg border border-lamp/30 text-xs font-black text-lamp transition hover:bg-lamp/10"
                    >
                      📖 정책 설명 · 판세 · 예상 표 자세히
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
      {unknown > 0 && (
        <div className="flex min-h-11 items-center gap-2.5 rounded-xl border border-dashed border-white/15 px-3 py-2 text-sm text-ink-400" data-testid="bill-unknown">
          <span className="w-5 text-center font-black">?</span>
          <span className="flex-1">아직 보고되지 않은 법안 {unknown}건 — 아침마다 보고가 들어옵니다</span>
        </div>
      )}
    </div>
  );
}
