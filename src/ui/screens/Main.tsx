import { motion } from 'framer-motion';
import { useState, type CSSProperties } from 'react';
import { getScenario } from '../../data/scenarios';
import { approvalPreview, issueById, otherSide, playerRole, type GameState, type Phase, type Scenario, type Side } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { identity } from '../identity';
import { ActionPanel } from '../components/ActionPanel';
import { MediaMeter } from '../components/IssueBoard';
import { BillList } from '../components/BillList';
import { BillInfo } from '../components/BillInfo';
import { TalkModal } from '../components/Talk';
import { GaugeBar } from '../components/GaugeBar';
import { Hemicycle } from '../components/Hemicycle';
import { AdvisorBar, ApprovalBoard, ChangeRows, WhoLines, EffectChips, HelpModal, ObjectivePanel, ResultModal } from '../components/Guide';
import { diffRows, effectChips, metrics, toneFor, whoDid } from '../feedback';
import { ApGem, Button, ConfirmModal, Modal, Panel, Stamp, PartyChip, SIDE_LABEL, SectionTitle, seatGroups, thresholds } from '../components/common';

const GAUGES = [
  { key: 'approval', label: '지지율', icon: '📊', hint: '전체 여론' },
  { key: 'centrist', label: '중도 신뢰', icon: '⚖', hint: '무당층·중도층의 평가 — 엔딩 정당성 축' },
  { key: 'base', label: '지지층 결집', icon: '🔥', hint: '핵심 지지층의 열기' },
  { key: 'unity', label: '당내 결속', icon: '🔗', hint: '60 미만이면 쟁점 법안에서 이탈표 발생' },
] as const;

const PHASES: { key: Phase; label: string }[] = [
  { key: 'morning', label: '아침 브리핑' },
  { key: 'strategy', label: '전략 회의' },
  { key: 'evening', label: '본회의 · 뉴스' },
];

function PhaseTrack({ phase, color }: { phase: Phase; color: string }) {
  const idx = PHASES.findIndex((p) => p.key === phase);
  return (
    <ol className="flex items-center gap-1 text-[11px] font-bold">
      {PHASES.map((p, i) => (
        <li key={p.key} className="flex items-center gap-1">
          <span
            className={`rounded-full px-2.5 py-1 transition ${i === idx ? 'text-white' : i < idx ? 'text-ink-300' : 'text-ink-400'}`}
            style={i === idx ? { background: color, boxShadow: `0 0 14px -2px ${color}` } : { background: 'rgb(255 255 255 / 0.05)' }}
          >
            {p.label}
          </span>
          {i < PHASES.length - 1 && <span className="text-ink-600">›</span>}
        </li>
      ))}
    </ol>
  );
}

function DayTiles({ day, days, color }: { day: number; days: number; color: string }) {
  return (
    <div className="flex items-center gap-1" aria-label={`DAY ${day}/${days}`}>
      {Array.from({ length: days }).map((_, i) => {
        const d = i + 1;
        const cur = d === day;
        return (
          <span
            key={d}
            className={`flex h-8 w-7 flex-col items-center justify-center rounded-md border text-[9px] font-black leading-none transition ${cur ? 'scale-110 text-white' : d < day ? 'border-white/10 text-ink-400 line-through' : 'border-white/10 text-ink-300'}`}
            style={cur ? { background: color, borderColor: color, boxShadow: `0 0 12px ${color}` } : undefined}
          >
            <span className="opacity-70">DAY</span>
            <span className="text-sm">{d}</span>
          </span>
        );
      })}
    </div>
  );
}

function PartyGauges({ s, side, dim }: { s: GameState; side: Side; dim?: boolean }) {
  const p = s.parties[side];
  const mine = side === s.playerSide;
  const base = useGame((x) => x.dayBaseline);
  const pre = mine ? 'me.' : 'op.';
  const np = !!playerRole(getScenario(s.scenarioId), s)?.nonpartisan;
  const baseOf = (k: string) => (k === 'approval' ? base?.[mine ? 'approval' : 'opApproval']?.value : base?.[pre + k]?.value);
  return (
    <Panel className="p-3" style={mine ? { borderColor: `color-mix(in srgb, ${p.color} 45%, transparent)` } : undefined}>
      <div className="mb-2.5 flex items-center justify-between">
        <PartyChip name={p.name} color={p.color} />
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${mine ? 'bg-lamp text-ink-950' : 'bg-white/5 text-ink-400'}`}>
          {SIDE_LABEL[side]}{np ? '' : mine ? ' · 나' : ' · 상대'}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        {GAUGES.map((g) => (
          <GaugeBar
            key={g.key}
            label={g.label}
            icon={g.icon}
            hint={g.key === 'approval' ? '오늘 밤 예상 지지율 — 중도 신뢰·지지층 결집이 오르면 함께 오르고, 저녁 뉴스에서 확정' : g.hint}
            tag={g.key === 'approval' && s.phase !== 'evening' ? '오늘 밤 예상' : undefined}
            value={g.key === 'approval' ? approvalPreview(s, side) : p.gauges[g.key]}
            base={baseOf(g.key)}
            color={p.color}
            dim={dim}
          />
        ))}
      </div>
    </Panel>
  );
}

/** 의석 — 한 줄짜리 띠 (의석은 회기 내내 거의 변하지 않으므로 작게) */
function SeatBar({ sc, s }: { sc: Scenario; s: GameState }) {
  const groups = seatGroups(sc, s);
  const marks = thresholds(sc.totalSeats).slice(0, 2);
  const pct = (n: number) => `${(n / sc.totalSeats) * 100}%`;
  return (
    <div data-testid="seat-bar">
      <div className="flex items-center justify-between text-[10px] font-black tracking-widest text-ink-400">
        <span>의석 {sc.totalSeats}</span>
        <span>과반 {marks[0].at} · 필버 종결 {marks[1].at}</span>
      </div>
      <div className="relative mt-1.5 h-2.5">
        <div className="flex h-full overflow-hidden rounded-full">
          {groups.map((g) => <span key={g.key} style={{ width: pct(g.seats), background: g.color }} title={`${g.label} ${g.seats}`} />)}
        </div>
        {marks.map((m) => <span key={m.at} className="absolute -inset-y-1 w-0.5 rounded bg-lamp" style={{ left: pct(m.at) }} title={`${m.label} ${m.at}`} />)}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 text-[11px] text-ink-300">
        {groups.map((g) => (
          <span key={g.key} className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: g.color }} />
            {g.label} <b className="text-paper">{g.seats}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

function VoteBoard({ sc, s }: { sc: Scenario; s: GameState }) {
  const today = s.votes.filter((v) => v.day === s.day);
  const stalled = sc.bills.filter((b) => s.bills[b.id].status === 'filibuster' && !today.some((v) => v.billId === b.id));
  if (today.length === 0 && stalled.length === 0) {
    return <p className="rounded-lg bg-black/25 px-3 py-2 text-xs text-ink-400">🏛 오늘 본회의 표결 없음 — 상정된 법안이 없었습니다.</p>;
  }
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-black tracking-[0.18em] text-lamp-dim">🏛 오늘의 본회의</div>
      {stalled.map((b) => (
        <div key={b.id} className="flex items-center gap-2 rounded-lg bg-black/25 px-2 py-1.5 text-xs">
          <span className="stamp w-12 justify-center" style={{ color: '#f2dfa7' }}>필버</span>
          <span className="flex-1 text-ink-300">
            <b className="text-paper">{b.title}</b> — 무제한 토론으로 표결 멈춤. 다음 본회의에서 종결 표결({thresholds(sc.totalSeats)[1].at}표)이 먼저 열립니다.
          </span>
        </div>
      ))}
      {today.map((v, i) => {
        const bill = sc.bills.find((b) => b.id === v.billId)!;
        return (
          <motion.div
            key={i}
            initial={{ x: -12, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ delay: 0.4 + i * 0.15 }}
            className="flex items-center gap-2 rounded-lg bg-black/25 px-2 py-1.5 text-xs"
          >
            <span className="stamp w-12 justify-center" style={{ color: v.passed ? '#4fbf8f' : '#E0576B' }}>{v.passed ? '통과' : '실패'}</span>
            <span className="flex-1 truncate text-ink-300">{v.kind === 'cloture' ? '종결 표결' : '법안 표결'} · <b className="text-paper">{bill.title}</b></span>
            <span className="font-black tabular-nums">{v.yes}<span className="font-normal text-ink-400">/{v.needed}</span></span>
          </motion.div>
        );
      })}
    </div>
  );
}

function EventModal({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const ev = sc.events.find((e) => e.id === s.currentEventId);
  const side = s.playerSide;
  const color = s.parties[side].color;
  const tutorialOpen = useGame((x) => x.tutorialOpen);
  return (
    <Modal open={s.phase === 'morning' && !!ev && !tutorialOpen} flush>
      {ev && (
        <>
          <Art id={`${sc.id}/event-${ev.id}`} tint={color} glyph="📰" size="1200×675" className="aspect-video w-full">
            <div className="absolute inset-0 bg-gradient-to-t from-[#1d222b] via-[#1d222b]/30 to-transparent" />
            <div className="absolute left-4 top-4 rounded-md bg-black/60 px-2.5 py-1 text-[11px] font-black tracking-[0.2em] text-lamp backdrop-blur">
              DAY {s.day} · 아침 브리핑
            </div>
            <h2 className="absolute inset-x-5 bottom-3 text-2xl font-black leading-tight text-white drop-shadow-[0_2px_6px_rgb(0_0_0/0.8)] sm:text-3xl">{ev.title}</h2>
          </Art>
          <div className="p-5 pt-3 sm:p-7 sm:pt-4">
            <div className="flex gap-3">
              <Art
                id={`aide-${side}`}
                tint={color}
                glyph="🕴"
                size="512²"
                className="h-14 w-14 shrink-0 rounded-full ring-2"
                style={{ '--tw-ring-color': color } as CSSProperties}
              />
              <div className="relative flex-1 rounded-xl rounded-tl-sm bg-black/30 p-3 text-[15px] leading-relaxed text-paper">
                <div className="mb-0.5 text-[10px] font-black tracking-widest" style={{ color }}>{identity(sc, s).aide}</div>
                <span className="font-bold" style={{ color }}>{identity(sc, s).honorific}, </span>
                {ev.body[side]}
              </div>
            </div>
            <div className="mt-5 space-y-2.5">
              {(ev.choices[side] ?? []).map((c, i) => (
                <motion.button
                  key={i}
                  data-choice={i}
                  initial={{ y: 10, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: 0.35 + i * 0.1 }}
                  onClick={() => dispatch({ type: 'chooseEvent', index: i })}
                  className="group flex min-h-12 w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left font-bold text-paper transition hover:translate-x-1 hover:border-lamp/60 hover:bg-white/[0.07]"
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-sm font-black text-white"
                    style={{ background: color }}
                  >
                    {i + 1}
                  </span>
                  <span className="flex-1">
                    <span className="block">{c.label}</span>
                    <EffectChips chips={effectChips(c.effects, side, side)} className="mt-1.5" />
                  </span>
                  <span className="text-lamp opacity-0 transition group-hover:opacity-100">▶</span>
                </motion.button>
              ))}
            </div>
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
  const baseline = useGame((x) => x.dayBaseline);
  const summary = baseline ? diffRows(baseline, metrics(sc, s)) : [];
  const [reportDay, setReportDay] = useState(0);
  const report = reportDay === s.day;
  const color = s.parties[s.playerSide].color;
  return (
    <Modal open={s.phase === 'evening'} wide flush>
      {report ? (
        <DayReport sc={sc} s={s} rows={summary} color={color} onBack={() => setReportDay(0)} onNext={() => dispatch({ type: 'nextDay' })} last={last} />
      ) : (
      <>
      <Art id="bg-newsroom" tint="#4a5262" glyph="📺" size="1600×900" className="aspect-[16/7] w-full">
        <div className="absolute inset-0 bg-gradient-to-t from-[#1d222b] via-transparent to-transparent" />
        <div className="absolute left-4 top-4 flex items-center gap-2">
          <span className="flex items-center gap-1.5 rounded bg-bad px-2 py-0.5 text-[11px] font-black text-white">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />LIVE
          </span>
          <span className="rounded bg-black/60 px-2 py-0.5 text-[11px] font-black tracking-widest text-lamp">DAY {s.day} · 저녁 뉴스</span>
        </div>
        <div className="absolute inset-x-0 bottom-0 border-l-4 border-lamp bg-black/70 px-5 py-3 backdrop-blur">
          <h2 className="text-xl font-black leading-snug text-white sm:text-2xl">{s.headlines[0] ?? '조용한 하루'}</h2>
        </div>
      </Art>
      <div className="p-5 sm:p-7">
        {s.headlines.length > 1 && (
          <ul className="space-y-1 text-sm text-ink-300">
            {s.headlines.slice(1).map((h) => <li key={h}>▸ {h}</li>)}
          </ul>
        )}
        {lastVote && (
          <Art id="bg-plenary" tint="#2a303b" size="1600×900" className="mt-4 rounded-xl">
            <div className="relative bg-ink-900/80 p-3">
              <div className="mx-auto max-w-sm">
                <Hemicycle groups={seatGroups(sc, s)} thresholds={thresholds(sc.totalSeats)} highlightYes={lastVote.yes} />
              </div>
              <p className="text-center text-xs text-ink-300">
                마지막 표결: <b className="text-paper">{sc.bills.find((b) => b.id === lastVote.billId)!.title}</b> {lastVote.kind === 'cloture' ? '종결' : ''} —
                찬성 {lastVote.yes} (기준 {lastVote.needed}){lastVote.breakdown.defectors > 0 ? ` · 여당 이탈 ${lastVote.breakdown.defectors}` : ''}
              </p>
            </div>
          </Art>
        )}
        <div className="mt-4"><VoteBoard sc={sc} s={s} /></div>
        {s.world.media && <div className="mt-4 rounded-xl bg-black/25 p-3"><MediaMeter s={s} /></div>}
        <Button className="mt-6 w-full text-base" shine color={color} data-testid="to-report" onClick={() => setReportDay(s.day)}>
          📋 DAY {s.day} 결산 보기 ▶
        </Button>
      </div>
      </>
      )}
    </Modal>
  );
}

/** 하루가 끝나면: 회기가 어디까지 왔는지 + 오늘 무슨 일이 있었나 + 내일 */
function DayReport({ sc, s, rows, color, onBack, onNext, last }: {
  sc: Scenario; s: GameState; rows: ReturnType<typeof diffRows>; color: string; onBack: () => void; onNext: () => void; last: boolean;
}) {
  const scored = rows.filter((r) => r.key !== 'perf' && r.key !== 'legit');
  const good = scored.filter((r) => r.good).length;
  const bad = scored.length - good;
  const verdict = good > bad * 1.5 ? { t: '좋은 하루', c: '#4fbf8f' } : bad > good * 1.5 ? { t: '힘든 하루', c: '#e0576b' } : { t: '팽팽한 하루', c: '#f2dfa7' };
  // 상대 행동까지 포함한 오늘의 굵직한 기록 — 수치가 왜 바뀌었는지
  const events = s.log.filter((l) => l.day === s.day && !l.text.startsWith('[속보]')).slice(-8);
  const rival = s.parties[otherSide(s.playerSide)].color;
  const group = (pred: (k: string) => boolean) => scored.filter((r) => !r.big && pred(r.key));
  const groups = [
    { title: `${identity(sc, s).nonpartisan ? SIDE_LABEL[s.playerSide] : '우리'} 쪽`, rows: group((k) => k.startsWith('me.') || k === 'media') },
    { title: `상대(${s.parties[otherSide(s.playerSide)].name}) 쪽`, rows: group((k) => k.startsWith('op')) },
    { title: '판세', rows: group((k) => k === 'ally' || k === 'tokens' || k.startsWith('swing.')) },
  ].filter((g) => g.rows.length > 0);
  const bigRows = scored.filter((r) => r.big);
  return (
    <div className="p-5 sm:p-7" data-testid="day-summary">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-black tracking-[0.2em] text-lamp-dim">📋 DAY {s.day} 결산</span>
        <DayTrack day={s.day} days={sc.days} color={color} />
      </div>
      <motion.div initial={{ scale: 1.4, opacity: 0, rotate: -6 }} animate={{ scale: 1, opacity: 1, rotate: -2 }} transition={{ type: 'spring', stiffness: 220, damping: 14 }} className="stamp mt-3 inline-flex px-3 py-1" style={{ color: verdict.c, fontSize: '1.5rem' }}>
        {verdict.t}
      </motion.div>
      <span className="ml-3 text-[11px] font-bold text-ink-400">오늘 나에게 <span className="text-good">유리 {good}</span> · <span className="text-bad">불리 {bad}</span></span>

      <SessionProgress sc={sc} s={s} color={color} />

      {events.length > 0 && (
        <section className="mt-5">
          <ReportHead>📰 오늘 무슨 일이 있었나</ReportHead>
          <WhoLines sc={sc} s={s} lines={events} useSide={false} />
        </section>
      )}

      <section className="mt-5">
        <ReportHead>📊 오늘 아침과 비교</ReportHead>
        {scored.length === 0 && <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-sm text-ink-400">큰 변화 없는 하루였습니다.</p>}
        {bigRows.length > 0 && <ChangeRows rows={bigRows} color={color} rival={rival} />}
        {groups.map((g) => (
          <div key={g.title} className="mt-3">
            <div className="mb-1.5 text-[11px] font-black text-ink-400">{g.title}</div>
            <ChangeRows rows={g.rows} color={color} rival={rival} />
          </div>
        ))}
      </section>

      <Tomorrow sc={sc} s={s} last={last} />

      <div className="mt-6 flex gap-2">
        <Button variant="ghost" className="flex-1" onClick={onBack}>◀ 뉴스</Button>
        <Button className="flex-[2] text-base" shine color={color} data-testid="next-day" onClick={onNext}>
          {last ? '회기 종료 — 결과 보기' : `DAY ${s.day + 1}로 ▶`}
        </Button>
      </div>
    </div>
  );
}

function ReportHead({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-[12px] font-black tracking-[0.14em] text-lamp-dim">{children}</h3>;
}

/** 회기 날짜 — 지난 날 ✓, 오늘, 남은 날 */
function DayTrack({ day, days, color }: { day: number; days: number; color: string }) {
  return (
    <span className="flex items-center gap-1" aria-label={`회기 ${day}/${days}일`}>
      {Array.from({ length: days }).map((_, i) => {
        const d = i + 1;
        return (
          <span key={d} className="flex items-center gap-1">
            <span
              className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[10px] font-black ${d === day ? 'text-white' : d < day ? 'bg-white/10 text-ink-300' : 'border border-white/15 text-ink-400'}`}
              style={d === day ? { background: color, boxShadow: `0 0 10px ${color}` } : undefined}
            >
              {d < day ? '✓' : d}
            </span>
            {d < days && <span className={`h-0.5 w-3 ${d < day ? 'bg-white/30' : 'bg-white/10'}`} />}
          </span>
        );
      })}
    </span>
  );
}

/** 회기 진행판 — 법안이 어디까지 왔나, 점수가 목표선(50)까지 얼마나 */
function SessionProgress({ sc, s, color }: { sc: Scenario; s: GameState; color: string }) {
  const base = useGame((x) => x.dayBaseline);
  const m = metrics(sc, s);
  const ruling = s.playerSide === 'ruling';
  const count = (st: string) => sc.bills.filter((b) => s.bills[b.id].status === st && !(st === 'passed' && s.bills[b.id].struck)).length;
  const passed = count('passed');
  const left = sc.days - s.day;
  // 오늘 본회의에서 움직인 법안 (표결·가결·필버 돌입·보류)
  const today = (id: string) => {
    const t = `「${sc.bills.find((b) => b.id === id)!.title}」`;
    return s.votes.some((v) => v.day === s.day && v.billId === id) || s.bills[id].passedDay === s.day
      || s.log.some((l) => l.day === s.day && l.text.includes(t) && /무제한 토론 돌입|가결|부결|종결|무산/.test(l.text));
  };
  const summary = ruling
    ? `통과 ${passed} · 필버에 묶임 ${count('filibuster')} · 아직 ${count('pending') + count('scheduled')} · 보류 ${count('withheld')}`
    : `여당이 통과시킨 법안 ${passed} · 필버로 묶은 법안 ${count('filibuster')} · 아직 안 올라온 법안 ${count('pending') + count('scheduled')}`;
  return (
    <section className="mt-5 rounded-xl border border-lamp/25 bg-black/30 p-3" data-testid="session-progress">
      <ReportHead>🏁 회기 진행 — {left > 0 ? `남은 날 ${left}일` : '오늘이 마지막 날'}</ReportHead>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {sc.bills.map((b) => {
          const st = s.bills[b.id];
          return (
            <div key={b.id} className={`flex min-h-9 items-center gap-2 rounded-lg px-2 py-1 text-xs ${today(b.id) ? 'bg-lamp/10 ring-1 ring-lamp/40' : 'bg-white/[0.03]'}`}>
              <span className="text-[11px] text-lamp-dim">{'★'.repeat(b.weight[s.playerSide])}<span className="opacity-25">{'★'.repeat(3 - b.weight[s.playerSide])}</span></span>
              <span className={`min-w-0 flex-1 truncate font-bold ${st.status === 'pending' ? 'text-ink-300' : 'text-paper'}`}>{b.title}</span>
              {today(b.id) && <span className="text-[10px] font-black text-lamp">오늘</span>}
              <Stamp status={st.status} />
            </div>
          );
        })}
      </div>
      <p className="mt-1.5 text-[11px] text-ink-400">{summary}</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <ScoreLine label="성과" from={base?.perf?.value ?? m.perf.value} to={m.perf.value} color={color} />
        <ScoreLine label="정당성" from={base?.legit?.value ?? m.legit.value} to={m.legit.value} color={color} />
      </div>
      <p className="mt-1.5 text-[10px] text-ink-400">회기가 끝날 때 두 점수가 모두 50을 넘으면 최선의 결말입니다. 흐린 막대는 오늘 아침 점수입니다.</p>
    </section>
  );
}

function ScoreLine({ label, from, to, color }: { label: string; from: number; to: number; color: string }) {
  const d = to - from;
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-black text-paper">{label}</span>
        <span className="tabular-nums">
          <b className={to >= 50 ? 'text-good' : 'text-bad'}>{to}</b>
          {d !== 0 && <span className={`ml-1 text-[11px] font-black ${d > 0 ? 'text-good' : 'text-bad'}`}>{d > 0 ? '▲' : '▼'}{Math.abs(d)}</span>}
        </span>
      </div>
      <div className="relative mt-1 h-2.5 overflow-hidden rounded-full bg-white/5">
        <span className="absolute inset-y-0 left-0 rounded-full bg-white/15" style={{ width: `${from}%` }} />
        <motion.span className="absolute inset-y-0 left-0 rounded-full" style={{ background: color }} initial={{ width: `${from}%` }} animate={{ width: `${to}%` }} transition={{ delay: 0.3, duration: 0.8 }} />
        <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-lamp" title="50 — 목표선" />
      </div>
    </div>
  );
}

/** 내일 무엇이 기다리나 */
function Tomorrow({ sc, s, last }: { sc: Scenario; s: GameState; last: boolean }) {
  const ruling = s.playerSide === 'ruling';
  const items: string[] = [];
  if (last) items.push('회기가 끝났습니다. 다음 화면에서 헌법재판소 판단과 회기 결과가 발표됩니다.');
  else {
    for (const b of sc.bills.filter((x) => s.bills[x.id].status === 'filibuster'))
      items.push(`「${b.title}」 필리버스터 중 — 내일 본회의에서 종결 표결(${thresholds(sc.totalSeats)[1].at}표)이 먼저 열립니다.`);
    const pending = sc.bills.filter((b) => s.bills[b.id].status === 'pending');
    if (pending.length)
      items.push(ruling
        ? `아직 올리지 않은 법안 ${pending.length}건 — 남은 ${sc.days - s.day}일, 하루 ${sc.floorSlotsPerDay}건까지 상정할 수 있습니다.`
        : `여당이 아직 올릴 수 있는 법안 ${pending.length}건 — 남은 필버 토큰 ${s.world.filibusterTokens}개.`);
    if (ruling && s.world.allyRelation < 50) items.push(`협력정당 관계 ${s.world.allyRelation} — 이대로면 종결 표결에서 바른길당 표가 절반만 옵니다.`);
    if (!ruling && s.world.allyRelation >= 50) items.push(`협력정당 관계 ${s.world.allyRelation} — 아직 여당이 종결선을 넘길 수 있습니다.`);
    const against = s.issues.filter((i) => issueById(sc, i.id)?.against === s.playerSide).length;
    if (against) items.push(`나를 겨냥한 뉴스 이슈 ${against}건이 내일도 이어집니다.`);
  }
  if (items.length === 0) return null;
  return (
    <section className="mt-5 rounded-xl border border-white/10 bg-black/25 p-3" data-testid="tomorrow">
      <ReportHead>{last ? '⚖ 이제 결과 발표' : `🌅 DAY ${s.day + 1} — 내일 기다리는 일`}</ReportHead>
      <ul className="space-y-1 text-[13px] text-ink-300">{items.map((t) => <li key={t}>▸ {t}</li>)}</ul>
    </section>
  );
}

const WHO_TAG: Record<string, string> = { me: '나', mate: '동료', ally: '협력정당', rival: '상대', none: '' };
/** 당적 없는 대통령: 동료·상대 대신 여당·야당 */
const whoTag = (w: string, np: boolean, side: Side) =>
  np && w === 'mate' ? SIDE_LABEL[side] : np && w === 'rival' ? SIDE_LABEL[otherSide(side)] : WHO_TAG[w];

/** 헤더의 '나' — 맡은 인물 */
function WhoChip({ sc, s }: { sc: Scenario; s: GameState }) {
  const who = identity(sc, s);
  const color = s.parties[s.playerSide].color;
  return (
    <span className="flex min-w-0 items-center gap-2 rounded-full border border-white/10 bg-black/40 py-1 pl-1 pr-3" data-testid="who" title={who.role?.summary}>
      <Art id={who.portrait} tint={color} glyph="🕴" size="512²" className="h-8 w-8 shrink-0 rounded-full ring-2" style={{ '--tw-ring-color': color } as CSSProperties} />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[10px] font-bold" style={{ color }}>{who.title}</span>
        <span className="block truncate text-sm font-black text-paper">{who.name ?? who.role?.title ?? '지도부'}</span>
      </span>
    </span>
  );
}


function NewsTicker({ s }: { s: GameState }) {
  const items = [...s.headlines, ...s.log.slice(-6).map((l) => l.text)].filter(Boolean);
  if (items.length === 0) items.push('국회 본회의장 — 쟁점 법안을 둘러싼 긴장이 이어지고 있습니다');
  const row = items.map((t, i) => (
    <span key={i} className="inline-flex items-center gap-3">
      <span className="text-lamp">◆</span>{t}
    </span>
  ));
  return (
    <div className="flex h-9 items-center overflow-hidden border-t border-white/10 bg-black/70 text-xs text-ink-300 backdrop-blur">
      <span className="z-10 flex h-full shrink-0 items-center bg-bad px-3 text-[11px] font-black tracking-widest text-white">속보</span>
      <div className="relative flex-1 overflow-hidden">
        <div className="ticker-track pl-6">{row}{row}</div>
      </div>
    </div>
  );
}

export function Main() {
  const { game: s, scenarioId, dispatch, goTitle, openTutorial } = useGame();
  const [tab, setTab] = useState<'situation' | 'bills' | 'actions'>('situation');
  const [leaving, setLeaving] = useState(false);
  if (!s) return null;
  const sc = getScenario(scenarioId);
  const me = s.parties[s.playerSide];
  const today = s.log.filter((l) => l.day === s.day);
  const issuesAgainstMe = s.issues.filter((i) => issueById(sc, i.id)?.against === s.playerSide).length;

  const situation = (
    <div className="space-y-3">
      <ObjectivePanel sc={sc} s={s} />
      <Panel className="p-3">
        <SeatBar sc={sc} s={s} />
        {s.world.media && <div className="mt-3 rounded-lg border border-white/5 bg-black/30 p-2.5"><MediaMeter s={s} /></div>}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            { label: '협력정당 관계', icon: '🤝', value: s.world.allyRelation, warn: s.world.allyRelation < 50 },
            { label: '필버 토큰', icon: '🎙', value: s.world.filibusterTokens },
            { label: '오늘 상정', icon: '📜', value: `${s.agenda.length}/${sc.floorSlotsPerDay}` },
          ].map((t) => (
            <div key={t.label} className="rounded-lg border border-white/5 bg-black/30 p-2">
              <div className="text-[10px] font-bold text-ink-400">{t.icon} {t.label}</div>
              <div className={`text-xl font-black tabular-nums ${t.warn ? 'text-bad' : 'text-paper'}`}>{t.value}</div>
            </div>
          ))}
        </div>
      </Panel>
      <PartyGauges s={s} side={s.playerSide} />
      <PartyGauges s={s} side={otherSide(s.playerSide)} dim />
      <Panel className="p-3">
        <SectionTitle className="mb-2">오늘의 기록</SectionTitle>
        <ul className="space-y-1 text-xs text-ink-300">
          {today.length === 0 && <li className="text-ink-400">아직 없음</li>}
          {today.map((l, i) => {
            const w = whoDid(s, l, false);
            const tag = whoTag(w.who, identity(sc, s).nonpartisan, s.playerSide);
            const c = w.who === 'rival' ? s.parties[otherSide(s.playerSide)].color : w.who === 'ally' ? s.parties.ally.color : w.who === 'none' ? undefined : me.color;
            return (
              <li key={i}>
                {tag && <span className="mr-1 rounded px-1 text-[10px] font-black text-white" style={{ background: c }}>{tag}</span>}
                {w.text}
                {toneFor(s, l) === 'good' && <span className="ml-1 text-[10px] font-black text-good" title="나에게 유리">👍</span>}
                {toneFor(s, l) === 'bad' && <span className="ml-1 text-[10px] font-black text-bad" title="나에게 불리">👎</span>}
              </li>
            );
          })}
        </ul>
      </Panel>
    </div>
  );

  const endTurn = (
    <Button className="w-full text-base" shine color={me.color} disabled={s.phase !== 'strategy'} onClick={() => dispatch({ type: 'endStrategy' })}>
      전략 회의 마치고 본회의 열기 ▶
    </Button>
  );

  return (
    <div className="relative min-h-screen pb-32 lg:pb-14">
      {/* 배경: 본회의장 */}
      <div className="pointer-events-none fixed inset-0 -z-10">
        <Art id="bg-chamber" tint={me.color} size="1920×1080" className="h-full w-full opacity-35" />
        <div className="game-vignette absolute inset-0" />
      </div>

      <header className="sticky top-0 z-40 border-b border-white/10 bg-ink-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
          <button className="min-h-11 text-lg font-black tracking-tight text-lamp" onClick={() => setLeaving(true)}>정족수</button>
          <WhoChip sc={sc} s={s} />
          <div className="hidden md:block"><PhaseTrack phase={s.phase} color={me.color} /></div>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2 sm:gap-4">
            <button
              onClick={openTutorial}
              aria-label="도움말"
              data-testid="help"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/40 text-lg font-black text-lamp transition hover:border-lamp/60"
            >
              ?
            </button>
            <ApprovalBoard sc={sc} s={s} />
            <span className="hidden sm:block"><DayTiles day={s.day} days={sc.days} color={me.color} /></span>
            <span className="rounded-md px-2 py-1 text-xs font-black text-white sm:hidden" style={{ background: me.color }}>DAY {s.day}/{sc.days}</span>
            <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-black/40 px-2.5 py-1.5 sm:gap-2 sm:px-3" aria-label={`행동력 ${s.ap}/${sc.apPerDay}`}>
              <span className="text-[10px] font-black tracking-widest text-ink-300">AP</span>
              {Array.from({ length: Math.max(sc.apPerDay, s.ap) }).map((_, i) => <ApGem key={i} filled={i < s.ap} color={i >= sc.apPerDay ? '#8B7FA8' : me.color} size={12} />)}
            </span>
          </div>
        </div>
      </header>

      {/* 모바일·아이패드 세로: 탭 */}
      <div className="mx-auto max-w-7xl px-4 pt-3 lg:hidden">
        <div className="mb-3 md:hidden"><PhaseTrack phase={s.phase} color={me.color} /></div>
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-black/40 p-1">
          {([['situation', '🏛 상황'], ['bills', '📜 법안'], ['actions', '🃏 행동']] as const).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`min-h-11 rounded-lg text-sm font-black transition ${tab === k ? 'text-white' : 'text-ink-400'}`}
              style={tab === k ? { background: me.color, boxShadow: `0 0 14px -4px ${me.color}` } : undefined}
            >
              {label}
              {k === 'actions' && s.phase === 'strategy' && s.ap > 0 && <span className="ml-1 rounded-full bg-lamp px-1.5 text-[10px] text-ink-950">{s.ap}</span>}
              {k === 'actions' && issuesAgainstMe > 0 && <span className="ml-1 rounded-full bg-bad px-1.5 text-[10px] text-white">📰{issuesAgainstMe}</span>}
            </button>
          ))}
        </div>
        <div className="mt-3"><AdvisorBar sc={sc} s={s} /></div>
        <div className="mt-3">
          {tab === 'situation' && situation}
          {tab === 'bills' && <BillList sc={sc} s={s} />}
          {tab === 'actions' && <ActionPanel sc={sc} s={s} />}
        </div>
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-ink-950/90 backdrop-blur">
          <div className="p-3">{endTurn}</div>
          <NewsTicker s={s} />
        </div>
      </div>

      {/* PC: 3단 */}
      <div className="mx-auto hidden max-w-7xl grid-cols-[1fr_1.2fr_1.05fr] gap-4 px-4 pt-4 lg:grid">
        <section>
          <SectionTitle className="mb-2">법안 서류철</SectionTitle>
          <BillList sc={sc} s={s} />
        </section>
        <section>{situation}</section>
        <section className="space-y-3">
          <SectionTitle className="mb-2">전략 회의 — {identity(sc, s).nonpartisan ? identity(sc, s).role?.home?.label ?? identity(sc, s).title : me.name}</SectionTitle>
          <AdvisorBar sc={sc} s={s} />
          <ActionPanel sc={sc} s={s} />
          <div className="sticky bottom-12 pt-1">{endTurn}</div>
        </section>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30 hidden lg:block"><NewsTicker s={s} /></div>

      <EventModal sc={sc} s={s} />
      <EveningModal sc={sc} s={s} />
      <HelpModal sc={sc} s={s} />
      <ResultModal sc={sc} s={s} />
      <TalkModal sc={sc} s={s} />
      <BillInfo sc={sc} s={s} />
      <ConfirmModal
        open={leaving}
        title="처음 화면으로 갈까요?"
        body="진행 상황은 자동 저장됩니다. 타이틀에서 「이어하기」로 돌아올 수 있습니다."
        confirmLabel="나가기"
        onCancel={() => setLeaving(false)}
        onConfirm={() => { setLeaving(false); goTitle(); }}
      />
    </div>
  );
}
