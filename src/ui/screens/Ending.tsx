import { getScenario } from '../../data/scenarios';
import { otherSide } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Hemicycle } from '../components/Hemicycle';
import { Button, SIDE_LABEL, thresholds } from '../components/common';

function QuadrantChart({ perf, legit, color }: { perf: number; legit: number; color: string }) {
  const x = 20 + (perf / 100) * 260;
  const y = 280 - (legit / 100) * 260;
  const q = [
    { x: 150, y: 20, w: 130, h: 130, label: '성과↑ 정당성↑' },
    { x: 20, y: 20, w: 130, h: 130, label: '성과↓ 정당성↑' },
    { x: 20, y: 150, w: 130, h: 130, label: '성과↓ 정당성↓' },
    { x: 150, y: 150, w: 130, h: 130, label: '성과↑ 정당성↓' },
  ];
  return (
    <svg viewBox="0 0 300 300" className="w-full max-w-xs">
      {q.map((r, i) => (
        <g key={i}>
          <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={i === 0 ? '#ECFDF5' : i === 2 ? '#FFF1F2' : '#F5F5F4'} stroke="#D6D3D1" />
          <text x={r.x + r.w / 2} y={r.y + 16} fontSize="10" textAnchor="middle" fill="#78716C">{r.label}</text>
        </g>
      ))}
      <text x="150" y="296" fontSize="10" textAnchor="middle" fill="#44403C">성과 →</text>
      <text x="10" y="150" fontSize="10" textAnchor="middle" fill="#44403C" transform="rotate(-90 10 150)">정당성 →</text>
      <circle cx={x} cy={y} r="14" fill={color} opacity="0.2" />
      <circle cx={x} cy={y} r="7" fill={color} stroke="white" strokeWidth="2" />
    </svg>
  );
}

export function Ending() {
  const { game: s, scenarioId, start, goTitle } = useGame();
  if (!s?.ending) return null;
  const sc = getScenario(scenarioId);
  const e = s.ending;
  const ending = sc.endings.find((x) => x.id === e.endingId)!;
  const me = s.parties[s.playerSide];
  const other = otherSide(s.playerSide);
  const seats = e.projectedSeats;
  const timeline = s.log.filter((l) => l.side === s.playerSide || /가결|부결|종결|무산|헌법재판소/.test(l.text));

  return (
    <div className="mx-auto max-w-4xl px-5 py-10">
      <p className="text-xs font-bold tracking-widest text-stone-500">{sc.title} · {me.name}({SIDE_LABEL[s.playerSide]})</p>
      <h1 className="mt-2 text-4xl font-black text-stone-900 sm:text-5xl" style={{ color: ending.when ? '#9F1239' : undefined }}>{ending.title}</h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-stone-700">{ending.body}</p>

      <div className="mt-8 grid items-center gap-6 md:grid-cols-2">
        <div className="flex flex-col items-center">
          <QuadrantChart perf={e.performance} legit={e.legitimacy} color={me.color} />
          <div className="mt-2 flex gap-6 text-center">
            <div><div className="text-xs text-stone-500">성과</div><div className="text-2xl font-black tabular-nums">{e.performance}</div></div>
            <div><div className="text-xs text-stone-500">정당성</div><div className="text-2xl font-black tabular-nums">{e.legitimacy}</div></div>
          </div>
        </div>
        <div>
          <h2 className="text-sm font-bold text-stone-500">에필로그 — 다음 총선 의석 예측</h2>
          <Hemicycle
            groups={[
              { key: 'r', color: s.parties.ruling.color, seats: seats.ruling },
              { key: 'x', color: '#A8A29E', seats: seats.others },
              { key: 'o', color: s.parties.opposition.color, seats: seats.opposition },
            ]}
            thresholds={thresholds(300)}
          />
          <p className="text-center text-sm">
            <b style={{ color: s.parties.ruling.color }}>{s.parties.ruling.name} {seats.ruling}</b> ·{' '}
            <b style={{ color: s.parties.opposition.color }}>{s.parties.opposition.name} {seats.opposition}</b> · 기타 {seats.others}
          </p>
        </div>
      </div>

      <section className="mt-10">
        <h2 className="text-xl font-black">나의 결정과 결과</h2>
        <ol className="mt-3 space-y-1 border-l-2 border-stone-300 pl-4 text-sm">
          {timeline.map((l, i) => (
            <li key={i} className={l.tone === 'bad' ? 'text-rose-800' : 'text-stone-700'}>
              <span className="mr-2 text-xs font-bold text-stone-400">D{l.day}</span>{l.text}
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-black">실제 역사에서는…</h2>
        <p className="mt-1 text-sm text-stone-500">게임 속 정당·인물은 가상입니다. 아래는 이 시나리오의 바탕이 된 실제 기록입니다.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {sc.realityCards.map((r) => (
            <article key={r.title} className="rounded-xl border border-stone-200 bg-white p-4">
              <h3 className="font-bold text-stone-900">{r.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone-700">{r.body}</p>
              <p className="mt-3 text-[11px] text-stone-500">출처: {r.source} · {r.date}{r.asOf ? ` · ${r.asOf}` : ''}</p>
            </article>
          ))}
        </div>
      </section>

      <div className="mt-10 grid gap-3 sm:grid-cols-2">
        <Button color={s.parties[other].color} onClick={() => start(other)}>
          반대 진영({s.parties[other].name})으로 다시 하기
        </Button>
        <Button variant="ghost" onClick={goTitle}>연대기로 돌아가기</Button>
      </div>
    </div>
  );
}
