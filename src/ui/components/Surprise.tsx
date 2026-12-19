/** 돌발 이벤트 — 하루 중간에 끼어드는 속보. 마감까지 입장을 내지 않으면 기본값(침묵) */
import { answerCost, answerEffects, canAnswer, playerParty, duration, eventBody, eventChoices, hhmm, liveSurprise, type GameState, type Scenario } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { effectChips, moodLine, toneChip } from '../feedback';
import { Modal } from './common';
import { CostTag, TimeWarnings } from './Clock';
import { EffectChips } from './Guide';

const deadlineText = (s: GameState) => {
  const live = s.director?.live;
  if (!live || !s.clock) return '';
  const left = live.deadline - s.clock.now;
  return `${hhmm(live.deadline)}까지 입장${left > 0 ? ` (남은 ${duration(left)})` : ''}`;
};

/** 일정 열 위의 띠 — 접어 둔 돌발을 다시 연다 */
export function SurpriseBanner({ sc, s }: { sc: Scenario; s: GameState }) {
  const hide = useGame((x) => x.hideSurprise);
  const c = liveSurprise(sc, s);
  if (!c || s.phase !== 'strategy') return null;
  return (
    <button
      onClick={() => hide(undefined)}
      data-testid="surprise-banner"
      className="flex min-h-12 w-full items-center gap-2 rounded-xl border border-bad/60 bg-bad/15 px-3 text-left text-sm font-black text-paper transition hover:bg-bad/25"
    >
      <span className="text-lg">{c.glyph}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-bad">{c.request ? '📨 요청' : '⚡ 돌발'} · {c.kind}</span>
        <span className="block truncate">{c.title}</span>
      </span>
      <span className="shrink-0 text-xs font-bold text-[#f2a7b2]">{deadlineText(s) || '입장 내기'} ▶</span>
    </button>
  );
}

export function SurpriseModal({ sc, s }: { sc: Scenario; s: GameState }) {
  const hidden = useGame((x) => x.surpriseHidden);
  const hide = useGame((x) => x.hideSurprise);
  const dispatch = useGame((x) => x.dispatch);
  const busy = useGame((x) => !!x.result || !!x.talkOpen || !!x.memberOpen || x.chapterCard !== undefined);
  const c = liveSurprise(sc, s);
  const me = s.playerSide;
  const open = !!c && s.phase === 'strategy' && hidden !== c.id && !busy && !s.meeting;
  return (
    <Modal open={open} flush>
      {c && (
        <div data-testid="surprise-modal">
          <Art id={`${sc.id}/surprise-${c.id}`} tint="#7a2533" glyph={c.glyph} size="1200×675" className="aspect-video w-full">
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-4 pt-10">
              <div className="mb-1 flex items-center gap-2 text-xs font-black">
                <span className="rounded bg-bad px-1.5 py-0.5 text-white">{c.request ? '📨 요청' : '⚡ 돌발'}</span>
                <span className="text-[#f2a7b2]">{c.kind}</span>
                {s.director?.live && s.clock && <span className="text-paper">{hhmm(s.director.live.at)}</span>}
              </div>
              <h2 className="text-xl font-black leading-snug text-paper sm:text-2xl">{c.title}</h2>
            </div>
          </Art>
          <div className="p-5 sm:p-6">
            <p className="text-sm leading-relaxed text-ink-300">{eventBody(c, me, s.playerRole)}</p>
            {c.suspendFloor && <p className="mt-2 rounded-lg bg-bad/15 px-3 py-2 text-xs font-bold text-[#f2a7b2]">🏛 오늘 본회의 표결은 열리지 않는다 — 상정한 법안은 다시 대기로.</p>}
            {c.request && moodLine(sc, s, me, playerParty(sc, s)) && (
              <p className="mt-2 rounded-lg bg-lamp/10 px-3 py-2 text-xs font-bold text-lamp" data-testid="mood-line">🧭 {moodLine(sc, s, me, playerParty(sc, s))}</p>
            )}
            <p className="mt-3 text-xs font-black text-lamp">⏱ {deadlineText(s) || '오늘 안에 입장'} — 넘기면 기본 대응으로 처리된다</p>
            <div className="mt-3 space-y-2">
              {eventChoices(c, me, s.playerRole).map((ch, i) => {
                const ok = canAnswer(sc, s, i);
                const cost = sc.clock ? answerCost(ch) : undefined;
                return (
                  <button
                    key={i}
                    disabled={!ok}
                    data-testid={`surprise-${i}`}
                    onClick={() => dispatch({ type: 'answerSurprise', index: i })}
                    className="flex min-h-12 w-full items-center gap-2 rounded-xl border border-white/15 bg-black/40 p-3 text-left transition enabled:hover:border-lamp/60 disabled:opacity-40"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-black text-paper">
                        {ch.label}
                        {c.silence[me] === i && <span className="ml-1.5 text-[11px] font-bold text-ink-400">(답하지 않으면 이것)</span>}
                      </span>
                      <EffectChips chips={[...[toneChip(sc, s, me, ch.tone, playerParty(sc, s))].filter((x) => !!x), ...effectChips(answerEffects(sc, s, c, ch), me, me, sc)]} className="mt-1" />
                      {cost && cost.total > 0 && <TimeWarnings sc={sc} s={s} cost={cost} />}
                    </span>
                    {cost && cost.total > 0 && <CostTag sc={sc} s={s} apCost={0} cost={cost} color="#E8B04A" />}
                  </button>
                );
              })}
            </div>
            {sc.clock && (
              <button onClick={() => hide(c.id)} className="mt-3 min-h-11 w-full rounded-xl text-sm font-black text-ink-300 hover:text-paper">
                나중에 정하기 — 일정으로 돌아가기
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
