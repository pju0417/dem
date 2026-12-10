import { useState } from 'react';
import type { GameState, Scenario } from '../../engine';
import { STATUS_LABEL } from './common';

const STANCE = ['중도층 매우 부정적', '중도층 부정적', '중도층 중립', '중도층 긍정적', '중도층 매우 긍정적'];

export function BillList({ sc, s }: { sc: Scenario; s: GameState }) {
  const [open, setOpen] = useState<string | null>(null);
  const side = s.playerSide;
  return (
    <div className="space-y-2">
      {sc.bills.map((b) => {
        const st = s.bills[b.id];
        const status = STATUS_LABEL[st.status];
        const isOpen = open === b.id;
        return (
          <div key={b.id} className={`rounded-xl border bg-white ${st.status === 'passed' ? 'border-emerald-300' : 'border-stone-200'}`}>
            <button className="w-full p-3 text-left" onClick={() => setOpen(isOpen ? null : b.id)}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-stone-900">
                    {b.title}
                    {st.amended && <span className="ml-1 text-xs font-semibold text-violet-700">(수정 합의)</span>}
                    {st.challenged && <span className="ml-1 text-xs font-semibold text-rose-700">(헌재 청구)</span>}
                  </div>
                  <div className="mt-0.5 text-xs text-stone-500">{b.summary}</div>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${status.cls}`}>{status.text}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-stone-500">
                <span>우리 진영 중요도 {'★'.repeat(b.weight[side])}{'☆'.repeat(3 - b.weight[side])}</span>
                <span>{STANCE[b.centristStance + 2]}</span>
                {b.amendment && <span>수정안 있음</span>}
              </div>
            </button>
            {isOpen && (
              <div className="grid gap-3 border-t border-stone-100 p-3 text-xs sm:grid-cols-2">
                <div>
                  <div className="mb-1 font-bold text-emerald-800">찬성 논거</div>
                  <ul className="space-y-1 text-stone-700">{b.argumentsFor.map((t) => <li key={t}>· {t}</li>)}</ul>
                </div>
                <div>
                  <div className="mb-1 font-bold text-rose-800">반대 논거</div>
                  <ul className="space-y-1 text-stone-700">{b.argumentsAgainst.map((t) => <li key={t}>· {t}</li>)}</ul>
                </div>
                {b.amendment && (
                  <div className="sm:col-span-2 rounded-lg bg-violet-50 p-2 text-violet-900">
                    <b>수정안 — {b.amendment.title}</b>: {b.amendment.summary}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
