import { useCallback, useState } from 'react';
import { motion } from 'framer-motion';
import { getScenario } from '../../data/scenarios';
import { otherSide, projectRegions, STAGE_WORD, type GameState, type Scenario } from '../../engine';
import { ElectionBox } from '../components/ImpeachCase';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { identity } from '../identity';
import { toneFor } from '../feedback';
import { Hemicycle } from '../components/Hemicycle';
import { EpilogueFilm, SeatReveal } from '../components/Epilogue';
import { Button, Panel, SectionTitle, thresholds } from '../components/common';
import { JournalList, journalWeight } from '../components/Guide';
import { Questions } from '../components/Modes';
import { NightEnding } from './NightEnding';
import { RegionMap, REGIONS } from '../components/RegionMap';

function QuadrantChart({ perf, legit, color }: { perf: number; legit: number; color: string }) {
  const x = 20 + (perf / 100) * 260;
  const y = 280 - (legit / 100) * 260;
  const q = [
    { x: 150, y: 20, label: '성과↑ 정당성↑', fill: 'rgb(79 191 143 / 0.14)' },
    { x: 20, y: 20, label: '성과↓ 정당성↑', fill: 'rgb(255 255 255 / 0.04)' },
    { x: 20, y: 150, label: '성과↓ 정당성↓', fill: 'rgb(224 87 107 / 0.12)' },
    { x: 150, y: 150, label: '성과↑ 정당성↓', fill: 'rgb(255 255 255 / 0.04)' },
  ];
  return (
    <svg viewBox="0 0 300 300" className="w-full max-w-xs">
      {q.map((r, i) => (
        <g key={i}>
          <rect x={r.x} y={r.y} width={130} height={130} fill={r.fill} stroke="rgb(255 255 255 / 0.12)" />
          <text x={r.x + 65} y={r.y + 16} fontSize="10" textAnchor="middle" fill="#7c8494">{r.label}</text>
        </g>
      ))}
      <text x="150" y="296" fontSize="10" textAnchor="middle" fill="#a3aab7">성과 →</text>
      <text x="10" y="150" fontSize="10" textAnchor="middle" fill="#a3aab7" transform="rotate(-90 10 150)">정당성 →</text>
      <motion.circle cx={x} cy={y} r="18" fill={color} initial={{ opacity: 0 }} animate={{ opacity: [0.15, 0.35, 0.15] }} transition={{ repeat: Infinity, duration: 2 }} />
      <motion.circle
        cx={x} cy={y} r="7" fill={color} stroke="white" strokeWidth="2"
        initial={{ cx: 150, cy: 150, opacity: 0 }} animate={{ cx: x, cy: y, opacity: 1 }} transition={{ delay: 0.6, type: 'spring', stiffness: 60 }}
      />
    </svg>
  );
}

const GRADE: Record<string, { label: string; color: string }> = {
  HH: { label: '명예로운 결말', color: '#4fbf8f' },
  HL: { label: '상처뿐인 승리', color: '#f0a35e' },
  LH: { label: '명분의 결말', color: '#a3aab7' },
  LL: { label: '최악의 결말', color: '#E0576B' },
};

export function Ending() {
  const { game: s, scenarioId, mode, pickSide, goTitle } = useGame();
  const sc = getScenario(scenarioId, mode);
  const hasFilm = !!sc.epilogue?.length;
  // 에필로그 장면을 먼저 전체 화면으로 보여 주고, 끝나면 결과 화면
  const [film, setFilm] = useState(hasFilm);
  const closeFilm = useCallback(() => { setFilm(false); window.scrollTo(0, 0); }, []);
  if (sc.night) return <NightEnding />;
  if (!s?.ending) return null;
  if (film) return <EpilogueFilm sc={sc} s={s} onDone={closeFilm} />;
  const e = s.ending;
  const ending = sc.endings.find((x) => x.id === e.endingId)!;
  const me = s.parties[s.playerSide];
  const who = identity(sc, s);
  const other = otherSide(s.playerSide);
  const seats = e.projectedSeats;
  const timeline = s.log.filter((l) => l.side === s.playerSide || /가결|부결|종결|무산|폐기|헌법재판소|헌재|총선|발각|수사/.test(l.text));
  // 판을 크게 움직인 내 결정 다섯 — 일어난 순서대로
  const journal = s.journal ?? [];
  const key = journal.map((j, i) => ({ j, i, w: journalWeight(j) })).filter((x) => x.w > 0).sort((a, b) => b.w - a.w).slice(0, 5).sort((a, b) => a.i - b.i).map((x) => x.j);
  // 엔딩의 두 축(성과·정당성)을 가장 올린 선택과 가장 깎은 선택
  const axes = ([['perf', '성과', e.performance], ['legit', '정당성', e.legitimacy]] as const).map(([k, label, value]) => {
    const by = (j: (typeof journal)[number]) => j.deltas.find((d) => d.key === k)?.delta ?? 0;
    const up = journal.reduce<(typeof journal)[number] | undefined>((m, j) => (by(j) > (m ? by(m) : 0) ? j : m), undefined);
    const down = journal.reduce<(typeof journal)[number] | undefined>((m, j) => (by(j) < (m ? by(m) : 0) ? j : m), undefined);
    return { label, value, up, down, upBy: up ? by(up) : 0, downBy: down ? by(down) : 0 };
  }).filter((a) => a.up || a.down);
  // 회기의 고비 — 표결·선거·헌재 같은 큰 결과만
  const turns = s.log.filter((l) => {
    const body = l.text.replace(/^\[[^\]]*\]\s*/, '');
    return /가결|부결|무산|폐기|선고|개표|발각|목표 달성|목표 미달/.test(body) && !/「|유세|요청/.test(body) && !l.text.startsWith('[속보]');
  }).slice(-8);
  const special = !!ending.when;
  const grade = special ? { label: '특수 엔딩', color: '#E0576B' } : GRADE[e.quadrant] ?? GRADE.LH;

  return (
    <div className="relative min-h-screen">
      <Art id={`${sc.id}/ending-${ending.id}`} tint={special ? '#8a2f3d' : me.color} size="1600×900" className="h-[62vh] min-h-96 w-full">
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/20 via-ink-950/50 to-ink-950" />
        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-4xl px-5 pb-6">
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-xs font-black tracking-[0.25em] text-lamp">
            {sc.title} · {who.title}{who.name ? ` ${who.name}` : ''}의 회기
          </motion.p>
          <motion.span
            className="stamp mt-3 text-sm"
            style={{ color: grade.color }}
            initial={{ scale: 2.4, opacity: 0, rotate: -18 }}
            animate={{ scale: 1, opacity: 1, rotate: -4 }}
            transition={{ delay: 0.9, type: 'spring', stiffness: 260, damping: 14 }}
          >
            {grade.label}
          </motion.span>
          <motion.h1
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.2, duration: 0.6 }}
            className="mt-2 text-4xl font-black sm:text-6xl"
            style={{ color: special ? '#F08090' : '#ece6d8', textShadow: '0 4px 20px rgb(0 0 0 / 0.8)' }}
          >
            {ending.title}
          </motion.h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="mt-3 max-w-2xl text-lg leading-relaxed text-ink-300">
            {ending.body}
          </motion.p>
        </div>
      </Art>

      <div className="mx-auto max-w-4xl px-5 pb-12">
        <div className="mt-6 grid items-center gap-4 md:grid-cols-2">
          <Panel ornate className="flex flex-col items-center p-4">
            <QuadrantChart perf={e.performance} legit={e.legitimacy} color={me.color} />
            <div className="mt-2 flex gap-8 text-center">
              <div><div className="text-xs font-bold tracking-widest text-ink-400">성과</div><div className="text-3xl font-black tabular-nums text-paper">{e.performance}</div></div>
              <div><div className="text-xs font-bold tracking-widest text-ink-400">정당성</div><div className="text-3xl font-black tabular-nums text-paper">{e.legitimacy}</div></div>
            </div>
          </Panel>
          {sc.impeachCase && s.impeachCase ? <CaseResult sc={sc} s={s} /> : <Panel ornate className="p-4">
            <SectionTitle>에필로그 — 다음 총선 의석 예측</SectionTitle>
            {hasFilm ? (
              <div className="mt-3 flex flex-col items-center gap-3">
                <SeatReveal s={s} total={sc.totalSeats} animate={false} />
                <Button variant="ghost" onClick={() => setFilm(true)} data-testid="replay-epilogue">▶ 에필로그 장면 다시 보기</Button>
              </div>
            ) : (
              <>
                <Hemicycle
                  groups={[
                    { key: 'r', color: s.parties.ruling.color, seats: seats.ruling },
                    { key: 'x', color: '#5d6472', seats: seats.others },
                    { key: 'o', color: s.parties.opposition.color, seats: seats.opposition },
                  ]}
                  thresholds={thresholds(300)}
                />
                <p className="text-center text-sm text-ink-300">
                  <b style={{ color: s.parties.ruling.color }}>{s.parties.ruling.name} {seats.ruling}</b> ·{' '}
                  <b style={{ color: s.parties.opposition.color }}>{s.parties.opposition.name} {seats.opposition}</b> · 기타 {seats.others}
                </p>
              </>
            )}
          </Panel>}
        </div>
        {(sc.byElection || sc.budget) && <RegionForecast sc={sc} s={s} />}

        <section className="mt-10" data-testid="my-choices">
          <SectionTitle>내 선택이 만든 결과</SectionTitle>
          {key.length > 0 && (
            <>
              <p className="mt-2 text-sm text-ink-400">판을 가장 크게 움직인 내 결정 {key.length}개 — 고른 직후 바뀐 수치입니다.</p>
              <div className="mt-3"><JournalList entries={key} showDay /></div>
            </>
          )}
          {axes.length > 0 && (
            <div className="mt-4 grid gap-2 sm:grid-cols-2" data-testid="axis-choices">
              {axes.map((a) => (
                <div key={a.label} className="rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-sm">
                  <div className="text-xs font-black tracking-widest text-ink-400">{a.label} {a.value}</div>
                  {a.up && <p className="mt-1 text-good">▲ D{a.up.day} {a.up.title} <b className="tabular-nums">+{a.upBy}</b></p>}
                  {a.down && <p className="mt-0.5 text-bad">▼ D{a.down.day} {a.down.title} <b className="tabular-nums">{a.downBy}</b></p>}
                </div>
              ))}
            </div>
          )}
          {turns.length > 0 && (
            <>
              <h3 className="mt-5 text-[12px] font-black tracking-[0.14em] text-lamp-dim">그래서 회기는 이렇게 흘렀다</h3>
              <ol className="mt-2 space-y-1.5 border-l-2 border-lamp/30 pl-4 text-sm">
                {turns.map((l, i) => (
                  <li key={i} className={`relative ${toneFor(s, l) === 'bad' ? 'text-bad' : toneFor(s, l) === 'good' ? 'text-good' : 'text-ink-300'}`}>
                    <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-lamp/70" />
                    <span className="mr-2 text-xs font-black text-lamp-dim">D{l.day}</span>{l.text}
                  </li>
                ))}
              </ol>
            </>
          )}
          <details className="mt-4 rounded-xl bg-black/20 px-3 py-2">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-ink-300">모든 기록 보기 ({timeline.length})</summary>
            <ol className="mt-2 space-y-1.5 border-l-2 border-lamp/30 pl-4 text-sm">
              {timeline.map((l, i) => (
                <li key={i} className={`relative ${toneFor(s, l) === 'bad' ? 'text-bad' : toneFor(s, l) === 'good' ? 'text-good' : 'text-ink-300'}`}>
                  <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-lamp/70" />
                  <span className="mr-2 text-xs font-black text-lamp-dim">D{l.day}</span>{l.text}
                </li>
              ))}
            </ol>
          </details>
        </section>

        <Questions sc={sc} />

        <section className="mt-10">
          <SectionTitle>실제 역사에서는…</SectionTitle>
          <p className="mt-2 text-sm text-ink-400">게임 속 정당·인물은 가상입니다. 아래는 이 시나리오의 바탕이 된 실제 기록입니다.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {sc.realityCards.map((r) => (
              <Panel key={r.title} className="p-4">
                <div className="text-[12px] font-black tracking-[0.25em] text-lamp-dim">📁 실제 기록</div>
                <h3 className="mt-1 font-black text-paper">{r.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-300">{r.body}</p>
                <p className="mt-3 text-xs text-ink-400">출처: {r.source} · {r.date}{r.asOf ? ` · ${r.asOf}` : ''}</p>
              </Panel>
            ))}
          </div>
        </section>

        <div className="mt-10 grid gap-3 sm:grid-cols-2">
          <Button shine color={s.parties[other].color} className="text-base" onClick={() => pickSide(other)}>
            반대 진영({s.parties[other].name})으로 다시 하기
          </Button>
          {who.role && (
            <Button color={me.color} onClick={() => pickSide(s.playerSide)}>
              {me.name}의 다른 인물로 다시 하기
            </Button>
          )}
          <Button variant="ghost" onClick={goTitle}>연대기로 돌아가기</Button>
        </div>
      </div>
    </div>
  );
}

/** 다음 총선 권역별 판세 — 판 동안 쌓인 권역 판세(예산·쪽지·재보궐)로 전국 예측을 권역에 나눈 것 */
function RegionForecast({ sc, s }: { sc: Scenario; s: GameState }) {
  const [pick, setPick] = useState<string>();
  const seats = s.ending!.projectedSeats;
  const byRegion = projectRegions(s, seats, REGIONS, sc.totalSeats);
  const lean = s.regionLean ?? {};
  const shown = REGIONS.filter((r) => !pick || r.id === pick);
  const why = (id: string) => {
    const v = lean[id] ?? 0;
    if (!v) return '판 동안 움직임 없음';
    const side = v > 0 ? s.parties.ruling : s.parties.opposition;
    return `예산·재보궐로 ${side.name} 쪽으로 ${Math.abs(v) >= 4 ? '크게' : Math.abs(v) >= 2 ? '뚜렷이' : '조금'} 기울었다`;
  };
  return (
    <section data-testid="region-forecast"><Panel ornate className="mt-4 p-4">
      <SectionTitle>다음 총선 권역별 판세 — 지역구 {REGIONS.reduce((n, r) => n + r.districtSeats, 0)}석</SectionTitle>
      <p className="mt-1 text-xs leading-relaxed text-ink-300">전국 예측을 권역에 나눈 것입니다. 이번 판에서 반영한 지역 예산·쪽지 예산·재보궐 결과가 그 권역의 판세를 움직였습니다. 권역을 누르면 자세히 봅니다.</p>
      <div className="mt-3 grid items-start gap-4 md:grid-cols-[minmax(0,320px)_1fr]">
        <RegionMap parties={Object.values(s.parties)} results={byRegion} selected={pick} onSelect={(id) => setPick(pick === id ? undefined : id)} label="다음 총선 권역별 판세" />
        <ul className="space-y-1.5 text-sm">
          {shown.map((r) => {
            const x = byRegion[r.id];
            return (
              <li key={r.id} className="rounded-lg bg-black/40 px-3 py-2" data-region={r.id}>
                <div className="flex items-center justify-between gap-2 font-black">
                  <span className="text-paper">{r.name}</span>
                  <span className="tabular-nums text-xs">
                    <b style={{ color: s.parties.ruling.color }}>{x.ruling}</b> : <b style={{ color: s.parties.opposition.color }}>{x.opposition}</b>
                    {x.independent > 0 && <span className="text-ink-400"> : {x.independent}</span>} / {r.districtSeats}
                  </span>
                </div>
                <div className="text-[11px] text-ink-400">{why(r.id)}</div>
              </li>
            );
          })}
        </ul>
      </div>
    </Panel></section>
  );
}

/** 탄핵 정국의 결과 — 표결·헌재·총선 */
function CaseResult({ sc, s }: { sc: Scenario; s: GameState }) {
  const cfg = sc.impeachCase!;
  const st = s.impeachCase!;
  const rows = [
    { k: '소추', v: st.stage === 'dropped' ? '발의하지 않음' : st.filedDay ? `${st.filedDay}일째 발의` : STAGE_WORD[st.stage] },
    { k: '표결', v: st.yes !== undefined ? `찬성 ${st.yes} / ${cfg.passSeats} → ${st.stage === 'failed' ? '부결' : '가결'}` : st.stage === 'lapsed' ? '기한을 넘겨 폐기' : '표결 없음' },
    { k: '헌재', v: st.court ? `${st.court === 'upheld' ? '인용 — 파면 (게임 속 가정)' : '기각'} · 파면 의견 ${st.courtVotes}/${cfg.court.judges}` : '심판 없음' },
  ];
  return (
    <Panel ornate className="p-4" data-testid="case-result">
      <SectionTitle>소추와 총선</SectionTitle>
      <dl className="mt-3 space-y-1.5 text-sm">
        {rows.map((r) => (
          <div key={r.k} className="flex gap-3 rounded-lg bg-black/40 px-3 py-2">
            <dt className="w-10 shrink-0 font-black text-lamp-dim">{r.k}</dt>
            <dd className="font-bold text-paper">{r.v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3"><ElectionBox sc={sc} s={s} /></div>
    </Panel>
  );
}
