import { motion } from 'framer-motion';
import { useState, type CSSProperties } from 'react';
import { getScenario } from '../../data/scenarios';
import { approvalPreview, issueById, otherSide, playerRole, previewEnding, type GameState, type Phase, type Scenario, type Side } from '../../engine';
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
import { ApGem, Button, ConfirmModal, Modal, Panel, PartyChip, SIDE_LABEL, SectionTitle, seatGroups, thresholds } from '../components/common';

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

/** 하루가 끝나면: 아침과 비교한 결과 보고서 */
function DayReport({ sc, s, rows, color, onBack, onNext, last }: {
  sc: Scenario; s: GameState; rows: ReturnType<typeof diffRows>; color: string; onBack: () => void; onNext: () => void; last: boolean;
}) {
  const good = rows.filter((r) => r.good).length;
  const bad = rows.length - good;
  const verdict = good > bad * 1.5 ? { t: '좋은 하루', c: '#4fbf8f' } : bad > good * 1.5 ? { t: '힘든 하루', c: '#e0576b' } : { t: '팽팽한 하루', c: '#f2dfa7' };
  const votes = s.votes.filter((v) => v.day === s.day);
  // 상대 행동까지 포함한 오늘의 굵직한 기록 — 수치가 왜 바뀌었는지
  const events = s.log.filter((l) => l.day === s.day && !l.text.startsWith('[속보]')).slice(-7);
  return (
    <div className="p-5 sm:p-7" data-testid="day-summary">
      <div className="flex items-center justify-between">
        <span className="text-xs font-black tracking-[0.2em] text-lamp-dim">📋 DAY {s.day} 결산 — 아침과 비교</span>
        <span className="text-[11px] font-bold"><span className="text-good">이득 {good}</span> · <span className="text-bad">손해 {bad}</span></span>
      </div>
      <motion.div initial={{ scale: 1.4, opacity: 0, rotate: -6 }} animate={{ scale: 1, opacity: 1, rotate: -2 }} transition={{ type: 'spring', stiffness: 220, damping: 14 }} className="stamp mt-3 inline-flex px-3 py-1" style={{ color: verdict.c, fontSize: '1.5rem' }}>
        {verdict.t}
      </motion.div>
      {votes.length > 0 && (
        <p className="mt-3 text-sm text-ink-300">
          🏛 {votes.map((v) => `${sc.bills.find((b) => b.id === v.billId)!.title} ${v.kind === 'cloture' ? '종결 ' : ''}${v.passed ? '통과' : '부결'}`).join(' · ')}
        </p>
      )}
      {events.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-[11px] font-black text-ink-400">오늘 무슨 일이 있었나</div>
          <WhoLines sc={sc} s={s} lines={events} useSide={false} />
        </div>
      )}
      <div className="mt-4">
        {rows.length > 0 ? <ChangeRows rows={rows} color={color} rival={s.parties[otherSide(s.playerSide)].color} /> : <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-sm text-ink-400">큰 변화 없는 하루였습니다.</p>}
      </div>
      <div className="mt-4 rounded-xl border border-lamp/25 bg-black/30 p-3">
        <ObjectiveLine sc={sc} s={s} />
      </div>
      <div className="mt-6 flex gap-2">
        <Button variant="ghost" className="flex-1" onClick={onBack}>◀ 뉴스</Button>
        <Button className="flex-[2] text-base" shine color={color} data-testid="next-day" onClick={onNext}>
          {last ? '회기 종료 — 결과 보기' : `DAY ${s.day + 1}로 ▶`}
        </Button>
      </div>
    </div>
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

function ObjectiveLine({ sc, s }: { sc: Scenario; s: GameState }) {
  const pv = previewEnding(sc, s);
  return (
    <p className="mt-2 text-xs text-ink-300">
      🎯 지금 기준 예상 엔딩 <b className="text-paper">「{pv.ending.title}」</b> · 성과 <b className={pv.performance >= 50 ? 'text-good' : 'text-bad'}>{pv.performance}</b> · 정당성 <b className={pv.legitimacy >= 50 ? 'text-good' : 'text-bad'}>{pv.legitimacy}</b>
    </p>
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
              <li key={i} className={toneFor(s, l) === 'bad' ? 'text-bad' : toneFor(s, l) === 'good' ? 'text-good' : ''}>
                {tag && <span className="mr-1 rounded px-1 text-[10px] font-black text-white" style={{ background: c }}>{tag}</span>}
                {w.text}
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
