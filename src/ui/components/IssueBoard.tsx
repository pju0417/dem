import { AnimatePresence, motion } from 'framer-motion';
import { issueById, playerCanRespond, type GameState, type Outlet, type Scenario, issueCost } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { CostTag } from './Clock';
import { EffectChips } from './Guide';
import { effectChips } from '../feedback';

export const OUTLET: Record<Outlet, { label: string; glyph: string; tint: string }> = {
  broadcast: { label: '방송', glyph: '📺', tint: '#4a5a7a' },
  paper: { label: '신문', glyph: '📰', tint: '#7a6a4a' },
  online: { label: '인터넷 매체', glyph: '🌐', tint: '#4a7a6a' },
  sns: { label: 'SNS', glyph: '📱', tint: '#7a4a6a' },
};

/** 이슈 보드 — 국회 밖에서 터진 뉴스와 대응 */
export function IssueBoard({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const side = s.playerSide;
  const color = s.parties[side].color;
  const lifetime = sc.media?.lifetime ?? 2;

  if (s.issues.length === 0) {
    return <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-sm text-ink-400">오늘은 큰 이슈가 없습니다. 언론 행동으로 주도권을 쌓아 두세요.</p>;
  }

  return (
    <div className="space-y-2.5">
      <AnimatePresence initial={false}>
        {s.issues.map((live) => {
          const card = issueById(sc, live.id);
          if (!card) return null;
          const out = OUTLET[card.outlet];
          const mine = card.against === side;
          const scandal = live.id.startsWith('S_');
          return (
            <motion.div
              key={live.id}
              layout
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20, height: 0 }}
              className="panel overflow-hidden"
              style={{ borderColor: mine ? 'rgb(224 87 107 / 0.5)' : 'rgb(79 191 143 / 0.35)' }}
              data-issue={live.id}
            >
              <div className="flex gap-3 p-3">
                <Art id={[`${sc.id}/issue-${live.id}`, `outlet-${card.outlet}`]} tint={out.tint} glyph={out.glyph} size="480×270" className="h-16 w-24 shrink-0 rounded-lg ring-1 ring-white/10">
                  <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[12px] font-black text-white">{out.label}</span>
                </Art>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-black">
                    <span className={`rounded px-1.5 py-0.5 ${mine ? 'bg-bad/20 text-bad' : 'bg-good/15 text-good'}`}>
                      {mine ? '우리를 겨냥' : `${s.parties[card.against].name} 겨냥`}
                    </span>
                    {scandal && <span className="rounded bg-bad px-1.5 py-0.5 text-white">스캔들</span>}
                    <span className="text-xs tracking-tighter" title={`열기 ${live.heat}`} aria-label={`열기 ${live.heat}`}>
                      {'🔥'.repeat(live.heat)}<span className="opacity-25">{'🔥'.repeat(Math.max(0, 3 - live.heat))}</span>
                    </span>
                    <span className="ml-auto text-ink-400">사이클 {lifetime - live.age}일 남음</span>
                  </div>
                  <div className="mt-1 font-black leading-snug text-paper">{card.title}</div>
                  <div className="mt-0.5 text-xs leading-snug text-ink-300">{card.summary}</div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 border-t border-white/5 bg-black/25 p-2.5">
                {card.responses[side].map((r, i) => {
                  const ok = playerCanRespond(sc, s, live.id, i);
                  return (
                    <button
                      key={i}
                      disabled={!ok}
                      data-respond={`${live.id}:${i}`}
                      onClick={() => dispatch({ type: 'respondIssue', issueId: live.id, index: i })}
                      className="btn-ghost flex min-h-11 flex-col items-start justify-center gap-1 px-3 py-1.5 text-left text-xs"
                    >
                      <span className="flex items-center gap-2">
                        <CostTag sc={sc} s={s} apCost={r.apCost} cost={sc.clock && s.clock ? issueCost(sc, s, r) : undefined} color={color} size={8} />
                        {r.label}
                      </span>
                      <EffectChips
                        chips={[
                          ...(r.resolve ? [{ label: '이슈 정리', good: mine }] : r.heat ? [{ label: r.heat > 0 ? '이슈 키우기' : '이슈 식히기', delta: r.heat, good: (r.heat < 0) === mine }] : []),
                          ...effectChips(r.effects, side, side),
                        ]}
                      />
                    </button>
                  );
                })}
                <span className="flex basis-full flex-wrap items-center gap-1 text-[12px] text-ink-400">
                  {mine ? '방치하면 저녁마다' : '상대가 방치하면 저녁마다'}
                  <EffectChips chips={effectChips(card.unanswered.map((e) => (e.delta !== undefined ? { ...e, delta: e.delta * live.heat } : e)), card.against, side)} always />
                </span>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

/** 언론 주도권 줄다리기 */
export function MediaMeter({ s }: { s: GameState }) {
  const m = s.world.media;
  if (!m) return null;
  const r = s.parties.ruling;
  const o = s.parties.opposition;
  const gap = m.ruling - m.opposition; // + 여당 우세
  const pos = Math.max(4, Math.min(96, 50 - gap / 2)); // 왼쪽 = 여당
  return (
    <div>
      <div className="flex items-center justify-between text-xs font-bold">
        <span style={{ color: r.color }}>{r.name} {m.ruling}</span>
        <span className="text-ink-400">📡 언론 주도권</span>
        <span style={{ color: o.color }}>{m.opposition} {o.name}</span>
      </div>
      <div className="relative mt-1 h-3 overflow-hidden rounded-full bg-white/5">
        <motion.div className="absolute inset-y-0 left-0" style={{ background: `linear-gradient(90deg, ${r.color}, color-mix(in srgb, ${r.color} 40%, transparent))` }} animate={{ width: `${100 - pos}%` }} transition={{ type: 'spring', stiffness: 80, damping: 16 }} />
        <motion.div className="absolute inset-y-0 right-0" style={{ background: `linear-gradient(270deg, ${o.color}, color-mix(in srgb, ${o.color} 40%, transparent))` }} animate={{ width: `${pos}%` }} transition={{ type: 'spring', stiffness: 80, damping: 16 }} />
        <motion.div className="absolute inset-y-0 w-1 -translate-x-1/2 bg-lamp shadow-[0_0_8px_#f2dfa7]" animate={{ left: `${100 - pos}%` }} transition={{ type: 'spring', stiffness: 80, damping: 16 }} />
      </div>
      <p className="mt-1 text-center text-[12px] text-ink-400">우세한 쪽의 프레임이 저녁 뉴스를 장악 — 차이만큼 중도 신뢰가 이동</p>
    </div>
  );
}
