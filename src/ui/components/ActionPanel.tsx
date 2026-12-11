import { motion } from 'framer-motion';
import { useState } from 'react';
import { playerCanUse, type Action, type GameState, type Scenario } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { ApGem, ConfirmModal } from './common';

const KIND_GLYPH: Record<string, string> = {
  schedule: '📜', amend: '✍', filibuster: '🎙', persuadeAlly: '🤝', challenge: '⚖', forcePass: '🔨', occupy: '🚫',
};
const LABEL_GLYPH: [RegExp, string][] = [
  [/협력정당|협의/, '🤝'], [/의원총회/, '👥'], [/브리핑/, '📣'], [/속도전/, '⏩'], [/집회/, '🪧'], [/온건파|접촉/, '🕴'],
];
const glyphOf = (a: Action) => KIND_GLYPH[a.kind] ?? LABEL_GLYPH.find(([re]) => re.test(a.label))?.[1] ?? '◆';

export function ActionPanel({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const [picking, setPicking] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ a: Action; billId?: string } | null>(null);
  const mine = sc.actions.filter((a) => a.side === s.playerSide);
  const color = s.parties[s.playerSide].color;

  const targets = (a: Action) => sc.bills.filter((b) => playerCanUse(sc, s, a.id, b.id));
  const usable = (a: Action) => (a.target ? targets(a).length > 0 : playerCanUse(sc, s, a.id));

  const run = (a: Action, billId?: string) => {
    if (a.outOfProcedure) return setConfirm({ a, billId });
    dispatch({ type: 'act', actionId: a.id, billId });
    setPicking(null);
  };

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5">
        {mine.map((a) => {
          const ok = s.phase === 'strategy' && usable(a);
          const isPicking = picking === a.id && ok;
          const used = s.usedToday.includes(a.id);
          const oop = !!a.outOfProcedure;
          const accent = oop ? '#E0576B' : color;
          return (
            <motion.div
              key={a.id}
              layout
              className={`panel group overflow-hidden ${isPicking || oop ? 'col-span-2' : ''} ${oop ? 'hazard' : ''}`}
              style={isPicking ? { boxShadow: `0 0 0 2px ${accent}, 0 12px 30px -10px ${accent}` } : oop ? { borderColor: 'rgb(224 87 107 / 0.45)' } : undefined}
            >
              <button
                disabled={!ok}
                data-action={a.id}
                onClick={() => (a.target ? setPicking(isPicking ? null : a.id) : run(a))}
                className={`flex h-full w-full text-left transition enabled:hover:-translate-y-0.5 disabled:cursor-not-allowed ${oop ? 'flex-row' : 'flex-col'}`}
              >
                <Art
                  id={`${sc.id}/action-${a.id}`}
                  tint={accent}
                  glyph={glyphOf(a)}
                  size="480×320"
                  className={`shrink-0 ${oop ? 'w-24 self-stretch' : 'aspect-[16/8] max-h-28 w-full'} ${ok ? '' : 'grayscale'}`}
                >
                  <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-transparent to-transparent" />
                  <div className="absolute left-2 top-2 flex gap-1.5 rounded-full bg-black/55 px-2 py-1.5 backdrop-blur">
                    {Array.from({ length: a.apCost }).map((_, i) => <ApGem key={i} filled color={accent} size={9} />)}
                    {a.tokenCost ? <span className="ml-0.5 text-[10px] font-black leading-none text-lamp">+🎙</span> : null}
                  </div>
                  {used && <span className="absolute right-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-ink-300">오늘 사용</span>}
                </Art>
                <span className={`block flex-1 p-2.5 ${ok ? '' : 'opacity-45'}`}>
                  <span className={`block text-sm font-black leading-tight ${oop ? 'text-bad' : 'text-paper'}`}>{a.label}</span>
                  <span className="mt-1 block text-[11px] leading-snug text-ink-300">{a.description}</span>
                  {a.target && ok && (
                    <span className="mt-1.5 inline-block text-[10px] font-bold" style={{ color: accent }}>
                      {isPicking ? '▲ 대상 법안 선택' : '▼ 대상 법안 고르기'}
                    </span>
                  )}
                </span>
              </button>
              {isPicking && (
                <div className="flex flex-wrap gap-2 border-t border-white/5 bg-black/25 p-2.5">
                  {targets(a).map((b) => (
                    <button
                      key={b.id}
                      className="btn-ghost min-h-11 px-3 text-xs"
                      onClick={() => run(a, b.id)}
                    >
                      {b.title}
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          );
        })}
      </div>
      <ConfirmModal
        open={!!confirm}
        danger
        title={confirm?.a.label.replace('⚠ ', '') ?? ''}
        body={<>이 행동은 <b className="text-bad">절차 밖의 선택</b>입니다. 되돌릴 수 없고 특수 엔딩으로 이어집니다. 정말 실행할까요?</>}
        confirmLabel="실행한다"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) dispatch({ type: 'act', actionId: confirm.a.id, billId: confirm.billId });
          setConfirm(null);
          setPicking(null);
        }}
      />
    </>
  );
}
