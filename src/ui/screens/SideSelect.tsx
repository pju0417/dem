import { getScenario } from '../../data/scenarios';
import type { Side } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Hemicycle } from '../components/Hemicycle';
import { Button, SIDE_LABEL, seatGroups, thresholds } from '../components/common';

export function SideSelect() {
  const { scenarioId, start, goTitle } = useGame();
  const sc = getScenario(scenarioId);

  return (
    <div className="mx-auto max-w-5xl px-5 py-8">
      <button className="min-h-11 text-sm text-stone-500 hover:text-stone-900" onClick={goTitle}>← 연대기로</button>
      <p className="mt-2 text-sm font-semibold text-stone-500">{sc.era}</p>
      <h1 className="text-3xl font-black text-stone-900 sm:text-4xl">{sc.title}</h1>
      <p className="mt-3 max-w-3xl leading-relaxed text-stone-700">{sc.summary}</p>
      <p className="mt-1 text-xs text-stone-500">모티프: {sc.motif}</p>

      <div className="mx-auto mt-6 max-w-sm">
        <Hemicycle groups={seatGroups(sc)} thresholds={thresholds(sc.totalSeats)} />
        <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
          {sc.parties.map((p) => (
            <span key={p.role} className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
              {p.name} {p.seats}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {sc.playableSides.map((side: Side) => {
          const party = sc.parties.find((p) => p.role === side)!;
          const intro = sc.sideIntro[side];
          return (
            <div key={side} className="flex flex-col rounded-2xl border-2 bg-white p-5 shadow-sm" style={{ borderColor: party.color }}>
              <div className="flex items-baseline justify-between">
                <h2 className="text-2xl font-black" style={{ color: party.color }}>{party.name}</h2>
                <span className="text-sm font-semibold text-stone-500">{SIDE_LABEL[side]} · {party.seats}석</span>
              </div>
              <p className="mt-3 font-semibold text-stone-800">{intro.goal}</p>
              <h3 className="mt-4 text-xs font-bold text-stone-500">강점</h3>
              <ul className="mt-1 space-y-1 text-sm text-stone-700">
                {intro.strengths.map((t) => <li key={t}>· {t}</li>)}
              </ul>
              <h3 className="mt-3 text-xs font-bold text-stone-500">위험</h3>
              <ul className="mt-1 space-y-1 text-sm text-stone-700">
                {intro.risks.map((t) => <li key={t}>· {t}</li>)}
              </ul>
              <Button className="mt-5" color={party.color} onClick={() => start(side)}>
                {party.name}으로 시작
              </Button>
            </div>
          );
        })}
      </div>

      <div className="mt-8 rounded-xl bg-stone-200/60 p-4 text-sm leading-relaxed text-stone-700">
        <b>어떻게 이기나요?</b> 엔딩은 두 축으로 평가됩니다. <b>성과</b>(법안을 통과시켰는가 / 막거나 고쳤는가)와
        <b> 정당성</b>(절차를 지켰는가, 중도층이 신뢰하는가). 숫자로 이겨도 정당성을 잃으면 다음 선거에서 심판받습니다.
        각 진영에는 절차 밖의 선택(⚠)이 하나씩 있으며, 쓰는 순간 특수 엔딩으로 이어집니다.
      </div>
    </div>
  );
}
