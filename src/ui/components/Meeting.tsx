/** 회의 장면 — 고정 일정에 참석하면 그 자리의 짧은 장면. 할 일을 참모진에게 맡길 수도 있다 */
import { delegateCount, hhmm, sceneById, sceneChoiceOpen, slotsFor, type DelegateKind, type GameState, type Scenario } from '../../engine';
import { useGame } from '../../store/gameStore';
import { effectChips } from '../feedback';
import { Modal } from './common';
import { EffectChips } from './Guide';

const WHAT: Record<DelegateKind, (n: number) => string> = {
  issues: (n) => `우리를 겨냥한 뉴스 이슈 ${n}건 대응`,
  committee: () => '오늘 상임위 수 (간사단 판단으로 두 수까지)',
  promises: (n) => `오늘·내일 기한 약속 ${n}건 지키기`,
};

export function MeetingModal({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const m = s.meeting;
  const x = m ? sceneById(sc, m.sceneId) : undefined;
  const slot = m ? slotsFor(sc, s).find((f) => f.id === m.slotId) : undefined;
  const me = s.playerSide;
  const color = s.parties[me].color;
  return (
    <Modal open={!!x && s.phase === 'strategy'} flush>
      {x && m && (
        <div data-testid="meeting">
          <div className="border-b border-white/10 p-4" style={{ background: `linear-gradient(90deg, color-mix(in srgb, ${color} 22%, transparent), transparent)` }}>
            <div className="text-[12px] font-black tracking-[0.2em] text-lamp-dim">🗓 {hhmm(m.at)} · {slot?.label ?? '회의'}</div>
            <div className="mt-1 text-sm font-black text-paper">{x.speaker}</div>
          </div>
          <div className="p-5 sm:p-6">
            <p className="rounded-2xl rounded-bl-sm bg-black/40 px-3.5 py-2.5 text-[15px] leading-relaxed text-paper">{x.text}</p>
            <div className="mt-4 space-y-2">
              {x.choices.map((c, i) => {
                const ok = sceneChoiceOpen(sc, s, c);
                return (
                  <button
                    key={i}
                    disabled={!ok}
                    data-testid={`meeting-${i}`}
                    onClick={() => dispatch({ type: 'meeting', index: i })}
                    className="flex min-h-12 w-full flex-col gap-1 rounded-xl border border-white/15 bg-black/40 p-3 text-left transition enabled:hover:border-lamp/60 disabled:opacity-40"
                  >
                    <span className="text-sm font-black text-paper">{c.label}</span>
                    {c.delegate && (
                      <span className="text-xs font-bold text-lamp">
                        🤝 참모진에게 맡김 — {ok ? c.delegate.filter((k) => delegateCount(sc, s, k) > 0).map((k) => WHAT[k](delegateCount(sc, s, k))).join(' · ') : '지금 맡길 일이 없습니다'} · 시간 안 듦
                      </span>
                    )}
                    {c.effects.length > 0 && <EffectChips chips={effectChips(c.effects, me, me, sc)} />}
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-ink-400">「오늘 일 마치기」로 자동 참석한 회의는 무난한 쪽으로 정리되고, 맡기는 일은 하지 않습니다.</p>
          </div>
        </div>
      )}
    </Modal>
  );
}
