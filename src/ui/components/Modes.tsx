/** 난이도 모드 고르기 · 용어 풀이 · 생각해 볼 질문 */
import type { ReactNode } from 'react';
import { getScenario, scenarioModes } from '../../data/scenarios';
import type { GameMode, Scenario } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Button, Modal, Panel, SectionTitle } from './common';

export const MODE_LABEL: Record<GameMode, { label: string; glyph: string; tag: string }> = {
  student: { label: '학생용', glyph: '🎒', tag: '쉬운 말 · 용어 풀이 · 효과 숫자 표시' },
  standard: { label: '기본', glyph: '⚖️', tag: '처음 만든 그대로' },
  adult: { label: '심화', glyph: '🎓', tag: '더 길고, 더 복잡하게' },
};

/** 진영 고르기 화면 위 — 이 시나리오에 모드가 둘 이상일 때만 보인다 */
export function ModePicker({ scenarioId }: { scenarioId: string }) {
  const mode = useGame((x) => x.mode);
  const setMode = useGame((x) => x.setMode);
  const modes = scenarioModes(scenarioId);
  if (modes.length < 2) return null;
  return (
    <div className="mt-6" data-testid="mode-picker">
      <SectionTitle className="mb-2">난이도</SectionTitle>
      <div role="radiogroup" className={`grid gap-2 ${modes.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        {modes.map((m) => {
          const sc = getScenario(scenarioId, m);
          const on = m === mode;
          return (
            <button
              key={m}
              role="radio"
              aria-checked={on}
              data-testid={`mode-${m}`}
              onClick={() => setMode(m)}
              className={`min-h-11 rounded-xl border px-4 py-3 text-left transition ${on ? 'border-lamp bg-lamp/10 shadow-[0_0_24px_-8px_rgb(242_223_167/0.6)]' : 'border-white/10 bg-black/40 hover:border-white/30'}`}
            >
              <div className={`text-base font-black ${on ? 'text-lamp' : 'text-paper'}`}>{MODE_LABEL[m].glyph} {MODE_LABEL[m].label}</div>
              <div className="mt-0.5 text-xs text-ink-300">{MODE_LABEL[m].tag}</div>
              <div className="mt-1 text-[12px] text-ink-400">
                {sc.night
                  ? `인물 ${sc.roles?.length ?? 0}명 · 장면 ${sc.night.beats.length}개 · 행동 카드 ${sc.night.actions.length}장`
                  : `${sc.chapters ? `${sc.chapters.length}장 · ` : ''}${sc.days}일 · ${sc.impeachCase ? `탄핵소추 사유 ${sc.impeachCase.grounds.length}개` : `법안 ${sc.bills.length}개`} · ${sc.clock ? `하루 ${Math.round((sc.clock.end - sc.clock.start) / 60)}시간 시간제` : `하루 행동 ${sc.apPerDay}번`}${sc.members?.length ? ` · 의원 ${sc.members.length}명` : ''}${sc.roles?.length ? ' · 인물 선택' : ''}`}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** **굵게** 표시만 아는 간단한 글 */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return <>{parts.map((p, i) => (i % 2 ? <b key={i} className="text-paper">{p}</b> : p))}</>;
}

/** 「📖 용어」 버튼 — 용어 풀이가 있는 시나리오에서만. 창은 GlossaryModal 하나가 띄운다 */
export function GlossaryButton({ sc, className = '' }: { sc: Scenario; className?: string }) {
  const open = useGame((x) => x.openGlossary);
  if (!sc.glossary?.length) return null;
  return (
    <button
      onClick={() => open(true)}
      aria-label="용어 풀이"
      data-testid="glossary"
      className={`h-11 shrink-0 items-center justify-center gap-1 rounded-full border border-white/15 bg-black/40 px-3 text-sm font-black text-lamp transition hover:border-lamp/60 ${className}`}
    >
      📖<span>용어</span>
    </button>
  );
}

export function GlossaryModal({ sc }: { sc: Scenario }) {
  const isOpen = useGame((x) => x.glossaryOpen);
  const open = useGame((x) => x.openGlossary);
  if (!sc.glossary?.length) return null;
  return (
    <Modal open={isOpen}>
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-black">📖 용어 풀이</h2>
        <button className="min-h-11 px-2 text-sm text-ink-400 hover:text-paper" onClick={() => open(false)}>닫기 ✕</button>
      </div>
      <dl className="mt-3 space-y-3">
        {sc.glossary.map((g) => (
          <div key={g.term} className="rounded-xl border border-white/10 bg-black/30 p-3">
            <dt className="font-black text-lamp">{g.term}</dt>
            <dd className="mt-1 text-sm leading-relaxed text-ink-300">{g.meaning}</dd>
          </div>
        ))}
      </dl>
      <Button className="mt-4 w-full" onClick={() => open(false)}>알겠어요</Button>
    </Modal>
  );
}

/** 엔딩 — 생각해 볼 질문 */
export function Questions({ sc, children }: { sc: Scenario; children?: ReactNode }) {
  if (!sc.questions?.length) return null;
  return (
    <section className="mt-10" data-testid="questions">
      <SectionTitle>💬 생각해 볼 질문</SectionTitle>
      <p className="mt-2 text-sm text-ink-400">정답은 없어요. 친구들과 이야기 나눠 보세요.</p>
      <ol className="mt-4 grid gap-3 sm:grid-cols-2">
        {sc.questions.map((q, i) => (
          <Panel key={i} className="p-4 text-sm leading-relaxed text-ink-300">
            <span className="mr-1 font-black text-lamp">Q{i + 1}.</span>{q}
          </Panel>
        ))}
      </ol>
      {children}
    </section>
  );
}
