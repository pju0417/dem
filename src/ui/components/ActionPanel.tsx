import { useState } from 'react';
import { playerCanUse, type Action, type GameState, type Scenario } from '../../engine';
import { useGame } from '../../store/gameStore';

export function ActionPanel({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const [picking, setPicking] = useState<string | null>(null);
  const mine = sc.actions.filter((a) => a.side === s.playerSide);
  const color = s.parties[s.playerSide].color;

  const targets = (a: Action) => sc.bills.filter((b) => playerCanUse(sc, s, a.id, b.id));
  const usable = (a: Action) => (a.target ? targets(a).length > 0 : playerCanUse(sc, s, a.id));

  const confirmOop = (a: Action) =>
    !a.outOfProcedure || window.confirm(`「${a.label.replace('⚠ ', '')}」은 절차 밖의 선택입니다. 되돌릴 수 없고 특수 엔딩으로 이어집니다. 정말 실행할까요?`);

  return (
    <div className="space-y-2">
      {mine.map((a) => {
        const ok = s.phase === 'strategy' && usable(a);
        const isPicking = picking === a.id;
        return (
          <div key={a.id} className={`rounded-xl border bg-white ${a.outOfProcedure ? 'border-rose-300' : 'border-stone-200'}`}>
            <button
              disabled={!ok}
              onClick={() => {
                if (a.target) setPicking(isPicking ? null : a.id);
                else if (confirmOop(a)) dispatch({ type: 'act', actionId: a.id });
              }}
              className="flex min-h-11 w-full items-start gap-3 p-3 text-left disabled:opacity-40"
            >
              <span className="mt-0.5 flex shrink-0 gap-0.5">
                {Array.from({ length: a.apCost }).map((_, i) => (
                  <span key={i} className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: a.outOfProcedure ? '#BE123C' : color }} />
                ))}
                {a.tokenCost ? <span className="ml-1 text-[10px] font-bold text-amber-700">+토큰</span> : null}
              </span>
              <span>
                <span className={`block text-sm font-bold ${a.outOfProcedure ? 'text-rose-800' : 'text-stone-900'}`}>{a.label}</span>
                <span className="block text-xs leading-snug text-stone-500">{a.description}</span>
              </span>
            </button>
            {isPicking && ok && (
              <div className="flex flex-wrap gap-2 border-t border-stone-100 p-2">
                {targets(a).map((b) => (
                  <button
                    key={b.id}
                    className="min-h-11 rounded-lg border border-stone-300 bg-stone-50 px-3 text-xs font-semibold hover:bg-stone-100"
                    onClick={() => {
                      if (!confirmOop(a)) return;
                      dispatch({ type: 'act', actionId: a.id, billId: b.id });
                      setPicking(null);
                    }}
                  >
                    {b.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
