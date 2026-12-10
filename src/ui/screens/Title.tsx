import { scenarios, upcoming } from '../../data/scenarios';
import { useGame } from '../../store/gameStore';
import { Hemicycle } from '../components/Hemicycle';
import { Button, seatGroups, thresholds } from '../components/common';

export function Title() {
  const { pickScenario, resume, hasSave } = useGame();
  const sc = scenarios[0];
  const timeline = [
    ...upcoming.filter((u) => u.year < '2026').map((u) => ({ ...u, id: undefined as string | undefined })),
    ...scenarios.map((s) => ({ year: s.era.slice(0, 4), title: s.title, id: s.id })),
  ].sort((a, b) => a.year.localeCompare(b.year));

  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-5 py-10">
      <header className="text-center">
        <p className="text-xs font-semibold tracking-[0.3em] text-stone-500">KOREAN POLITICS SIMULATION</p>
        <h1 className="mt-2 text-6xl font-black tracking-tight text-stone-900 sm:text-7xl">정족수</h1>
        <p className="mt-3 text-stone-600">숫자와 민심 사이, 당신의 한 표가 역사를 바꾼다</p>
      </header>

      <div className="mx-auto mt-6 w-full max-w-md">
        <Hemicycle groups={seatGroups(sc)} thresholds={thresholds(sc.totalSeats)} />
      </div>

      {hasSave() && (
        <div className="mt-4 text-center">
          <Button variant="ghost" onClick={() => resume()}>이어하기</Button>
        </div>
      )}

      <section className="mt-10">
        <h2 className="mb-3 text-sm font-bold text-stone-500">시나리오 연대기</h2>
        <div className="flex gap-3 overflow-x-auto pb-3">
          {timeline.map((t) => (
            <button
              key={t.year + t.title}
              disabled={!t.id}
              onClick={() => t.id && pickScenario(t.id)}
              className={`min-w-44 shrink-0 rounded-xl border p-4 text-left transition ${
                t.id
                  ? 'border-stone-900 bg-white shadow-md hover:-translate-y-0.5 hover:shadow-lg'
                  : 'border-dashed border-stone-300 bg-stone-50 text-stone-400'
              }`}
            >
              <div className="text-2xl font-black tabular-nums">{t.year}</div>
              <div className="mt-1 text-sm font-semibold leading-snug">{t.title}</div>
              <div className="mt-2 text-xs">{t.id ? '플레이 가능 →' : '준비 중'}</div>
            </button>
          ))}
        </div>
      </section>

      <footer className="mt-auto pt-10 text-center text-xs leading-relaxed text-stone-500">
        이 게임의 정당과 인물은 가상입니다. 사건의 구조는 실제를 바탕으로 했으며,
        실제 기록은 각 시나리오 엔딩의 「실제 기록」 카드에 출처와 함께 담았습니다.
      </footer>
    </div>
  );
}
