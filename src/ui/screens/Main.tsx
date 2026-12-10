import { useState } from 'react';
import { getScenario } from '../../data/scenarios';
import { otherSide, type GameState, type Scenario, type Side } from '../../engine';
import { useGame } from '../../store/gameStore';
import { ActionPanel } from '../components/ActionPanel';
import { BillList } from '../components/BillList';
import { GaugeBar } from '../components/GaugeBar';
import { Hemicycle } from '../components/Hemicycle';
import { Button, Modal, PartyChip, SIDE_LABEL, seatGroups, thresholds } from '../components/common';

const GAUGES = [
  { key: 'approval', label: '지지율', hint: '전체 여론' },
  { key: 'centrist', label: '중도 신뢰', hint: '무당층·중도층의 평가 — 엔딩 정당성 축' },
  { key: 'base', label: '지지층 결집', hint: '핵심 지지층의 열기' },
  { key: 'unity', label: '당내 결속', hint: '60 미만이면 쟁점 법안에서 이탈표 발생' },
] as const;

function PartyGauges({ s, side, dim }: { s: GameState; side: Side; dim?: boolean }) {
  const p = s.parties[side];
  return (
    <div className="rounded-xl bg-white p-3">
      <div className="mb-2 flex items-center justify-between">
        <PartyChip name={p.name} color={p.color} />
        <span className="text-[11px] text-stone-500">{SIDE_LABEL[side]}{side === s.playerSide ? ' · 나' : ''}</span>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2">
        {GAUGES.map((g) => (
          <GaugeBar key={g.key} label={g.label} hint={g.hint} value={p.gauges[g.key]} color={p.color} dim={dim} />
        ))}
      </div>
    </div>
  );
}

function VoteBoard({ sc, s }: { sc: Scenario; s: GameState }) {
  const today = s.votes.filter((v) => v.day === s.day);
  if (today.length === 0) return null;
  return (
    <div className="space-y-1.5">
      {today.map((v, i) => {
        const bill = sc.bills.find((b) => b.id === v.billId)!;
        return (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span className={`w-12 shrink-0 rounded px-1 py-0.5 text-center font-bold ${v.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
              {v.passed ? '통과' : '실패'}
            </span>
            <span className="flex-1 truncate text-stone-700">{v.kind === 'cloture' ? '종결 표결' : '법안 표결'} · {bill.title}</span>
            <span className="tabular-nums font-bold">{v.yes}<span className="font-normal text-stone-400">/{v.needed}</span></span>
          </div>
        );
      })}
    </div>
  );
}

function EventModal({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const ev = sc.events.find((e) => e.id === s.currentEventId);
  const side = s.playerSide;
  return (
    <Modal open={s.phase === 'morning' && !!ev}>
      {ev && (
        <>
          <p className="text-xs font-bold tracking-widest text-stone-500">DAY {s.day} · 아침 브리핑</p>
          <h2 className="mt-1 text-2xl font-black text-stone-900">{ev.title}</h2>
          <p className="mt-3 leading-relaxed text-stone-700">{ev.body[side]}</p>
          <div className="mt-5 space-y-2">
            {(ev.choices[side] ?? []).map((c, i) => (
              <button
                key={i}
                onClick={() => dispatch({ type: 'chooseEvent', index: i })}
                className="min-h-11 w-full rounded-xl border-2 border-stone-200 bg-white p-3 text-left font-semibold text-stone-800 transition hover:border-stone-900"
              >
                {c.label}
              </button>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}

function EveningModal({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const last = s.day >= sc.days;
  const lastVote = [...s.votes].reverse().find((v) => v.day === s.day);
  return (
    <Modal open={s.phase === 'evening'} wide>
      <p className="text-xs font-bold tracking-widest text-stone-500">DAY {s.day} · 저녁 뉴스</p>
      <h2 className="mt-1 text-2xl font-black text-stone-900">{s.headlines[0] ?? '조용한 하루'}</h2>
      <ul className="mt-2 space-y-1 text-sm text-stone-700">
        {s.headlines.slice(1).map((h) => <li key={h}>· {h}</li>)}
      </ul>
      {lastVote && (
        <div className="mx-auto mt-4 max-w-xs">
          <Hemicycle groups={seatGroups(sc, s)} thresholds={thresholds(sc.totalSeats)} highlightYes={lastVote.yes} />
          <p className="text-center text-xs text-stone-500">
            마지막 표결: {sc.bills.find((b) => b.id === lastVote.billId)!.title} {lastVote.kind === 'cloture' ? '종결' : ''} —
            찬성 {lastVote.yes} (기준 {lastVote.needed}){lastVote.breakdown.defectors > 0 ? ` · 여당 이탈 ${lastVote.breakdown.defectors}` : ''}
          </p>
        </div>
      )}
      <div className="mt-4"><VoteBoard sc={sc} s={s} /></div>
      <Button className="mt-6 w-full" onClick={() => dispatch({ type: 'nextDay' })}>
        {last ? '회기 종료 — 결과 보기' : `DAY ${s.day + 1}로`}
      </Button>
    </Modal>
  );
}

export function Main() {
  const { game: s, scenarioId, dispatch, goTitle } = useGame();
  const [tab, setTab] = useState<'situation' | 'bills' | 'actions'>('situation');
  if (!s) return null;
  const sc = getScenario(scenarioId);
  const me = s.parties[s.playerSide];
  const today = s.log.filter((l) => l.day === s.day);

  const situation = (
    <div className="space-y-3">
      <div className="rounded-xl bg-white p-3">
        <Hemicycle className="mx-auto block max-w-md" groups={seatGroups(sc, s)} thresholds={thresholds(sc.totalSeats)} />
        <div className="mt-1 flex flex-wrap justify-center gap-x-3 text-[11px] text-stone-600">
          {(['ruling', 'ally', 'independent', 'opposition'] as const).map((r) => (
            <span key={r} className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.parties[r].color }} />
              {s.parties[r].name} {s.parties[r].seats}
            </span>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-lg bg-stone-100 p-2">
            <div className="text-stone-500">협력정당 관계</div>
            <div className={`text-lg font-black tabular-nums ${s.world.allyRelation < 50 ? 'text-rose-700' : ''}`}>{s.world.allyRelation}</div>
          </div>
          <div className="rounded-lg bg-stone-100 p-2">
            <div className="text-stone-500">필버 토큰</div>
            <div className="text-lg font-black tabular-nums">{s.world.filibusterTokens}</div>
          </div>
          <div className="rounded-lg bg-stone-100 p-2">
            <div className="text-stone-500">오늘 상정</div>
            <div className="text-lg font-black tabular-nums">{s.agenda.length}/{sc.floorSlotsPerDay}</div>
          </div>
        </div>
      </div>
      <PartyGauges s={s} side={s.playerSide} />
      <PartyGauges s={s} side={otherSide(s.playerSide)} dim />
      <div className="rounded-xl bg-white p-3">
        <div className="mb-1 text-xs font-bold text-stone-500">오늘의 기록</div>
        <ul className="space-y-1 text-xs text-stone-700">
          {today.length === 0 && <li className="text-stone-400">아직 없음</li>}
          {today.map((l, i) => <li key={i}>· {l.text}</li>)}
        </ul>
      </div>
    </div>
  );

  const endTurn = (
    <Button className="w-full" color={me.color} disabled={s.phase !== 'strategy'} onClick={() => dispatch({ type: 'endStrategy' })}>
      전략 회의 마치고 본회의 열기 →
    </Button>
  );

  return (
    <div className="min-h-screen pb-24 lg:pb-6">
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-[#F5F3EE]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2">
          <button className="min-h-11 text-sm font-black text-stone-900" onClick={() => window.confirm('처음 화면으로 갈까요? (진행 상황은 저장됩니다)') && goTitle()}>정족수</button>
          <span className="hidden truncate text-sm text-stone-500 sm:inline">{sc.title}</span>
          <div className="ml-auto flex items-center gap-3">
            <span className="rounded-full bg-stone-900 px-3 py-1 text-xs font-bold text-white">DAY {s.day}/{sc.days}</span>
            <span className="flex items-center gap-1 text-xs font-semibold text-stone-600">
              AP
              {Array.from({ length: sc.apPerDay }).map((_, i) => (
                <span key={i} className="h-3 w-3 rounded-full border-2" style={{ borderColor: me.color, backgroundColor: i < s.ap ? me.color : 'transparent' }} />
              ))}
            </span>
          </div>
        </div>
      </header>

      {/* 모바일·아이패드 세로: 탭 */}
      <div className="mx-auto max-w-7xl px-4 pt-3 lg:hidden">
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-stone-200 p-1">
          {([['situation', '상황'], ['bills', '법안'], ['actions', '행동']] as const).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`min-h-11 rounded-lg text-sm font-bold ${tab === k ? 'bg-white shadow' : 'text-stone-600'}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="mt-3">
          {tab === 'situation' && situation}
          {tab === 'bills' && <BillList sc={sc} s={s} />}
          {tab === 'actions' && <ActionPanel sc={sc} s={s} />}
        </div>
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-[#F5F3EE]/95 p-3 backdrop-blur">{endTurn}</div>
      </div>

      {/* PC: 3단 */}
      <div className="mx-auto hidden max-w-7xl grid-cols-[1fr_1.25fr_1fr] gap-4 px-4 pt-4 lg:grid">
        <section>
          <h2 className="mb-2 text-sm font-bold text-stone-500">법안</h2>
          <BillList sc={sc} s={s} />
        </section>
        <section>{situation}</section>
        <section className="space-y-3">
          <h2 className="mb-2 text-sm font-bold text-stone-500">전략 회의 — {me.name}</h2>
          <ActionPanel sc={sc} s={s} />
          {endTurn}
        </section>
      </div>

      <EventModal sc={sc} s={s} />
      <EveningModal sc={sc} s={s} />
    </div>
  );
}
