import { AnimatePresence, motion } from 'framer-motion';
import { useMemo, useState, type CSSProperties } from 'react';
import { scenarioOf } from '../../data/scenarios';
import { approvalPreview, scenesOn, dayLabel, STAGE_WORD, caseForecast, lastVoteNight, seatTotal, voteWindow, sessionClosed, sessionEndDay, atChapterBreak, issueById, otherSide, playerHandlesMedia, playerParty, playerRole, eventBody, eventChoices, type GameState, type Phase, type Scenario, type Side } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { identity } from '../identity';
import { ActionPanel } from '../components/ActionPanel';
import { MediaMeter } from '../components/IssueBoard';
import { BillList } from '../components/BillList';
import { AgendaHub, BriefModal } from '../components/Briefing';
import { TodayChoices } from '../components/Choices';
import { billShots, OvernightVoteScene, VoteScene } from '../components/VoteScene';
import { BillInfo } from '../components/BillInfo';
import { TalkModal } from '../components/Talk';
import { MeetingModal } from '../components/Meeting';
import { GaugeBar } from '../components/GaugeBar';
import { Hemicycle } from '../components/Hemicycle';
import { AdvisorBar, ApprovalBoard, ChangeRows, WhoLines, EffectChips, HelpModal, ObjectivePanel, ResultModal } from '../components/Guide';
import { diffRows, effectChips, metrics, toneFor, whoDid } from '../feedback';
import { ApGem, Button, ConfirmModal, InfoButton, InfoText, Modal, Panel, Stamp, PartyChip, SIDE_LABEL, SectionTitle, seatGroups, thresholds } from '../components/common';
import { GlossaryButton, GlossaryModal } from '../components/Modes';
import { SavesButton } from '../components/Saves';
import { ChapterCard, ChapterInterlude, ChapterTag } from '../components/Chapters';
import { ClockChip, DayPlan } from '../components/Clock';
import { MemberModal, MemberRoster } from '../components/Members';
import { SurpriseBanner, SurpriseModal } from '../components/Surprise';
import { ScandalBoard } from '../components/Scandals';
import { SceneView } from '../components/Scenes';
import { ByElectionPanel } from '../components/ByElection';
import { BudgetPanel } from '../components/Budget';
import { HearingPanel } from '../components/Hearing';
import { CasePanel, CaseSteps } from '../components/ImpeachCase';
import { CommitteePanel, PrologueModal } from '../components/Committee';
import { josa } from '../../engine/josa';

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

/** 오늘 — DAY n/N · 단계를 한 칩으로 */
function DayChip({ s, days, color, when }: { s: GameState; days: number; color: string; when?: string }) {
  const phase = PHASES.find((p) => p.key === s.phase)?.label ?? '';
  return (
    <span className="flex shrink-0 items-center gap-2 rounded-full px-2.5 py-1.5 text-sm font-black text-white sm:px-3" style={{ background: color, boxShadow: `0 0 14px -4px ${color}` }} data-testid="day-chip" aria-label={`DAY ${s.day}/${days}${when ? ` ${when}` : ''} ${phase}`} title={when}>
      {/* 폰: 날짜 아래 줄에 실제 시기(앞부분만) — 넓은 화면은 한 줄로 */}
      <span className="flex flex-col items-center leading-tight sm:block">
        <span className="tabular-nums"><span className="hidden min-[400px]:inline">DAY </span>{s.day}/{days}</span>
        {when && <span className="text-[12px] font-bold opacity-85 sm:hidden" data-testid="day-when-short">{when.split(' · ')[0]}</span>}
      </span>
      {when && <span className="hidden font-bold opacity-85 sm:inline">· {when}</span>}
      <span className="hidden font-bold opacity-85 lg:inline">· {phase}</span>
    </span>
  );
}

function PartyGauges({ s, side, dim, party }: { s: GameState; side: Side; dim?: boolean; party?: 'ally' }) {
  // party: 협력정당 대표가 이끄는 당 — 진영과 따로 보인다
  const p = party ? s.parties[party] : s.parties[side];
  const leadsParty = playerParty(scenarioOf(s), s) !== s.playerSide;
  const mine = party ? true : side === s.playerSide && !leadsParty;
  const base = useGame((x) => x.dayBaseline);
  // 상대 당은 지지율만 — 나머지 셋은 펼쳐서
  const [open, setOpen] = useState(false);
  const pre = mine ? 'me.' : 'op.';
  const np = !!playerRole(scenarioOf(s), s)?.nonpartisan;
  const baseOf = (k: string) => (k === 'approval' ? base?.[mine ? 'approval' : 'opApproval']?.value : base?.[pre + k]?.value);
  const full = mine || open;
  const shown = full ? GAUGES : GAUGES.filter((g) => g.key === 'approval');
  return (
    <Panel className="p-3" style={mine ? { borderColor: `color-mix(in srgb, ${p.color} 45%, transparent)` } : undefined}>
      <div className="mb-2.5 flex items-center gap-2">
        <PartyChip name={p.name} color={p.color} />
        <span className={`rounded-full px-2 py-0.5 text-xs font-black ${mine ? 'bg-lamp text-ink-950' : 'bg-white/5 text-ink-400'}`}>
          {party ? '캐스팅보트 · 나' : `${SIDE_LABEL[side]}${np ? '' : mine ? ' · 나' : ' · 상대'}`}
        </span>
        {!mine && (
          <button
            type="button"
            className="-my-2 ml-auto min-h-11 rounded-md px-2 text-xs font-bold text-ink-400 hover:text-paper"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            data-testid="rival-gauges-toggle"
          >
            {open ? '접기 ▴' : '나머지 보기 ▾'}
          </button>
        )}
      </div>
      <div className={`grid gap-x-4 gap-y-3 ${full ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {shown.map((g) => (
          <GaugeBar
            key={g.key}
            label={g.label}
            icon={g.icon}
            hint={party && g.key === 'approval' ? '당 지지율 — 총선 득표에 들어갑니다' : g.key === 'approval' ? '오늘 밤 예상 지지율 — 중도 신뢰·지지층 결집이 오르면 함께 오르고, 저녁 뉴스에서 확정' : g.hint}
            value={party ? p.gauges[g.key] : g.key === 'approval' ? approvalPreview(s, side) : p.gauges[g.key]}
            base={party ? base?.[`party.${g.key}`]?.value : baseOf(g.key)}
            color={p.color}
            dim={dim}
          />
        ))}
      </div>
    </Panel>
  );
}

/** 판세 — 의석·언론 주도권·협력정당·필버 토큰·오늘 상정을 한 카드에 */
function SituationCard({ sc, s }: { sc: Scenario; s: GameState }) {
  const [info, setInfo] = useState(false);
  const groups = seatGroups(sc, s);
  const total = seatTotal(sc, s);
  const caseMode = !!sc.impeachCase && !!s.impeachCase;
  const [majority, cloture, twoThirds] = thresholds(total);
  const pct = (n: number) => `${(n / total) * 100}%`;
  const m = s.world.media;
  const r = s.parties.ruling;
  const o = s.parties.opposition;
  const mediaPos = m ? Math.max(4, Math.min(96, 50 + (m.ruling - m.opposition) / 2)) : 50; // 왼쪽 = 여당 몫
  const stats = caseMode
    ? [
      { label: `${s.parties.ally.name}↔${r.name}`, icon: '🤝', value: s.world.allyRelation, warn: false },
      { label: '예상 찬성', icon: '⚖', value: caseForecast(sc, s).yes, warn: false },
      { label: '의결선', icon: '📏', value: sc.impeachCase!.passSeats, warn: false },
    ]
    : [
      { label: '협력정당', icon: '🤝', value: s.world.allyRelation, warn: s.world.allyRelation < 50 },
      { label: '필버 토큰', icon: '🎙', value: s.world.filibusterTokens },
      { label: '오늘 상정', icon: '📜', value: `${s.agenda.length}/${sc.floorSlotsPerDay}` },
    ];
  const lines = caseMode ? [majority, twoThirds] : [majority, cloture];
  return (
    <Panel className="p-3">
      <div className="flex items-center gap-2">
        <SectionTitle>판세</SectionTitle>
        <span className="ml-auto" />
        <InfoButton open={info} onClick={() => setInfo(!info)} label="판세 설명" />
      </div>
      <div className="mt-2 space-y-2.5">
        <div className="grid grid-cols-[3rem_1fr] items-center gap-2" data-testid="seat-bar">
          <span className="text-xs font-bold text-ink-400">의석</span>
          <div>
            <div className="relative h-3">
              <div className="flex h-full overflow-hidden rounded-full">
                {groups.map((g) => <span key={g.key} style={{ width: pct(g.seats), background: g.color }} title={`${g.label} ${g.seats}`} />)}
              </div>
              {lines.map((x) => <span key={x.at} className="absolute -inset-y-1 w-0.5 rounded bg-lamp" style={{ left: pct(x.at) }} title={`${x.label} ${x.at}`} />)}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-ink-300">
              {groups.map((g) => (
                <span key={g.key} className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: g.color }} />
                  {g.label} <b className="text-paper">{g.seats}</b>
                </span>
              ))}
            </div>
          </div>
        </div>
        {m && (
          <div className="grid grid-cols-[3rem_1fr] items-center gap-2">
            <span className="text-xs font-bold text-ink-400">언론</span>
            <div className="flex items-center gap-2 text-sm font-black tabular-nums">
              <span style={{ color: r.color }}>{m.ruling}</span>
              <div className="relative h-3 flex-1 overflow-hidden rounded-full bg-white/5" title={`언론 주도권 — ${r.name} ${m.ruling} : ${o.name} ${m.opposition}`}>
                <motion.div className="absolute inset-y-0 left-0" style={{ background: `linear-gradient(90deg, ${r.color}, color-mix(in srgb, ${r.color} 40%, transparent))` }} animate={{ width: `${mediaPos}%` }} transition={{ type: 'spring', stiffness: 80, damping: 16 }} />
                <motion.div className="absolute inset-y-0 right-0" style={{ background: `linear-gradient(270deg, ${o.color}, color-mix(in srgb, ${o.color} 40%, transparent))` }} animate={{ width: `${100 - mediaPos}%` }} transition={{ type: 'spring', stiffness: 80, damping: 16 }} />
                <motion.div className="absolute inset-y-0 w-1 -translate-x-1/2 bg-lamp shadow-[0_0_8px_#f2dfa7]" animate={{ left: `${mediaPos}%` }} transition={{ type: 'spring', stiffness: 80, damping: 16 }} />
              </div>
              <span style={{ color: o.color }}>{m.opposition}</span>
            </div>
          </div>
        )}
        <div className="grid grid-cols-3 gap-2 border-t border-white/5 pt-2.5 text-center">
          {stats.map((x) => (
            <div key={x.label}>
              <div className="text-xs font-bold text-ink-400">{x.icon} {x.label}</div>
              <div className={`text-xl font-black tabular-nums leading-tight ${x.warn ? 'text-bad' : 'text-paper'}`}>{x.value}</div>
            </div>
          ))}
        </div>
      </div>
      <InfoText open={info}>
        {caseMode ? (
          <>
            <p><b className="text-paper">의석</b> — 재적 {total}. 노란 선은 과반 {majority.at}, 재적 3분의 2 {twoThirds.at}(대통령 탄핵소추 의결선).</p>
            {m && <p><b className="text-paper">언론 주도권</b> — 우세한 쪽의 프레임이 저녁 뉴스를 장악하고, 차이만큼 중도 신뢰가 움직입니다.</p>}
            <p><b className="text-paper">{s.parties.ally.name}↔{r.name} 관계</b> — 높을수록 {s.parties.ally.name} 의원들이 소추에 찬성하지 않습니다. 대통령이 몸담았던 당에서 갈라져 나온 쪽입니다.</p>
            <p><b className="text-paper">예상 찬성</b> — 지금 표결하면 나올 찬성표(무기명이라 실제로는 흔들림). 의결선을 넘으면 가결.</p>
          </>
        ) : (
          <>
            <p><b className="text-paper">의석</b> — 재적 {sc.totalSeats}. 노란 선은 과반 {majority.at}, 필리버스터 종결 {cloture.at}.</p>
            {m && <p><b className="text-paper">언론 주도권</b> — 우세한 쪽의 프레임이 저녁 뉴스를 장악하고, 차이만큼 중도 신뢰가 움직입니다.</p>}
            <p><b className="text-paper">협력정당 관계</b> — {s.parties.ally.name}과의 관계. 50 이상이면 {s.parties.ally.seats}석 전부, 30–49면 절반만 여당 편에 섭니다.</p>
            <p><b className="text-paper">필버 토큰</b> — 야당이 이번 회기에 필리버스터를 걸 수 있는 남은 횟수.</p>
            <p><b className="text-paper">오늘 상정</b> — 오늘 본회의에 올린 법안 수 / 하루 최대.</p>
          </>
        )}
      </InfoText>
    </Panel>
  );
}

function VoteBoard({ sc, s }: { sc: Scenario; s: GameState }) {
  const today = s.votes.filter((v) => v.day === s.day);
  const stalled = sc.bills.filter((b) => s.bills[b.id].status === 'filibuster' && !today.some((v) => v.billId === b.id));
  if (today.length === 0 && stalled.length === 0) {
    // 법안이 없는 시나리오(탄핵소추) — 밤사이 표결이 잡혔으면 그것을 알리고, 아니면 줄을 비운다
    if (sc.bills.length === 0) {
      return s.impeachCase?.callTonight
        ? <p className="rounded-lg border border-lamp/30 bg-lamp/5 px-3 py-2 text-xs font-bold text-lamp">🏛 오늘 밤 본회의에서 {sc.impeachCase?.office} 탄핵소추안을 표결합니다 — 결과는 내일 아침에 나옵니다.</p>
        : null;
    }
    return <p className="rounded-lg bg-black/25 px-3 py-2 text-xs text-ink-400">🏛 오늘 본회의 표결 없음 — 상정된 법안이 없었습니다.</p>;
  }
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-black tracking-[0.18em] text-lamp-dim">🏛 오늘의 본회의</div>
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
  const chapterCard = useGame((x) => x.chapterCard);
  const who = identity(sc, s);
  return (
    <Modal open={s.phase === 'morning' && !!ev && !tutorialOpen && chapterCard === undefined} flush>
      {ev && (
        <>
          {/* 조간 1면 머리 — 어제 저녁 뉴스가 오늘 아침 신문이 된다 */}
          <Art id="bg-newspaper" tint="#6b6150" glyph="🗞" size="1600×900" className="w-full" position="center 33%">
            <div className="absolute inset-0 bg-[#1b1812]/75" />
            <div className="relative px-5 py-3" data-testid="newspaper">
              <div className="flex items-baseline justify-between border-b-2 border-double border-[#d8cbb0]/60 pb-1">
                <span className="font-serif text-xl font-black tracking-[0.25em] text-[#efe4cc]">조간 일보</span>
                <span className="text-xs font-bold text-[#d8cbb0]">{sc.newspaper?.session ? `${sc.newspaper.session} ` : ''}DAY {s.day}{dayLabel(sc, s.day) ? ` · ${dayLabel(sc, s.day)}` : ''} · 아침</span>
              </div>
              {s.day > 1 && s.headlines.length > 0 ? (
                <ul className="mt-1.5 space-y-0.5 font-serif text-[13px] leading-snug text-[#efe4cc]">
                  {s.headlines.slice(0, 3).map((h, i) => <li key={h} className={i === 0 ? 'text-[15px] font-black' : 'opacity-85'}>{i === 0 ? '' : '▸ '}{h}</li>)}
                </ul>
              ) : (
                <p className="mt-1.5 font-serif text-[13px] text-[#efe4cc]/85">{sc.newspaper?.opening ?? `${sc.title} — 첫날 아침`}</p>
              )}
            </div>
          </Art>
          <Art id={[`${sc.id}/event-${ev.id}`, 'bg-chamber']} tint={color} glyph="📰" size="1200×675" className="aspect-video w-full">
            <div className="absolute inset-0 bg-gradient-to-t from-[#1d222b] via-[#1d222b]/30 to-transparent" />
            <div className="absolute left-4 top-4 rounded-md bg-black/60 px-2.5 py-1 text-xs font-black tracking-[0.2em] text-lamp backdrop-blur">
              DAY {s.day}{dayLabel(sc, s.day) ? ` · ${dayLabel(sc, s.day)}` : ''} · 아침 브리핑
            </div>
            <h2 className="absolute inset-x-5 bottom-3 text-2xl font-black leading-tight text-white drop-shadow-[0_2px_6px_rgb(0_0_0/0.8)] sm:text-3xl">{ev.title}</h2>
          </Art>
          <div className="p-5 pt-3 sm:p-7 sm:pt-4">
            <div className="flex gap-3">
              <Art
                id={who.aidePortrait}
                tint={color}
                glyph="🕴"
                size="512²"
                className="h-14 w-14 shrink-0 rounded-full ring-2"
                style={{ '--tw-ring-color': color } as CSSProperties}
              />
              <div className="relative flex-1 rounded-xl rounded-tl-sm bg-black/30 p-3 text-[15px] leading-relaxed text-paper">
                <div className="mb-0.5 text-[12px] font-black tracking-widest" style={{ color }}>{who.aide}</div>
                <span className="font-bold" style={{ color }}>{who.honorific}, </span>
                {eventBody(ev, side, s.playerRole)}
              </div>
            </div>
            <div className="mt-5 space-y-2.5">
              {eventChoices(ev, side, s.playerRole).map((c, i) => (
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

/** 탄핵소추안 표결 장면 — 표결 결과가 새로 생긴 순간 한 번(불러온 판에 이미 있던 결과는 다시 틀지 않는다) */
function EveningModal({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const last = s.day >= sc.days;
  const lastVote = [...s.votes].reverse().find((v) => v.day === s.day);
  const baseline = useGame((x) => x.dayBaseline);
  const summary = baseline ? diffRows(baseline, metrics(sc, s)) : [];
  const [reportDay, setReportDay] = useState(0);
  const report = reportDay === s.day;
  const color = s.parties[s.playerSide].color;
  // 표결 장면 — 저녁 뉴스에 앞서 오늘 본회의 표결을 한 건씩. 불러온 판이 이미 저녁이면 다시 틀지 않는다
  const shots = useMemo(
    () => billShots(sc, s),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sc, s.day, s.phase, s.votes.length],
  );
  const [sceneDay, setSceneDay] = useState(() => (s.phase === 'evening' ? s.day : 0));
  const scene = s.phase === 'evening' && sceneDay !== s.day && shots.length > 0;
  return (
    <>
    <AnimatePresence>{scene && <VoteScene shots={shots} onDone={() => setSceneDay(s.day)} />}</AnimatePresence>
    <Modal open={s.phase === 'evening' && !scene} wide flush>
      {report ? (
        <DayReport sc={sc} s={s} rows={summary} color={color} onBack={() => setReportDay(0)} onNext={() => dispatch({ type: 'nextDay' })} last={last} />
      ) : (
      <>
      <Art id="bg-newsroom" tint="#4a5262" glyph="📺" size="1600×900" className="aspect-[16/7] w-full">
        <div className="absolute inset-0 bg-gradient-to-t from-[#1d222b] via-transparent to-transparent" />
        <div className="absolute left-4 top-4 flex items-center gap-2">
          <span className="flex items-center gap-1.5 rounded bg-bad px-2 py-0.5 text-xs font-black text-white">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />LIVE
          </span>
          <span className="rounded bg-black/60 px-2 py-0.5 text-xs font-black tracking-widest text-lamp">DAY {s.day}{dayLabel(sc, s.day) ? ` · ${dayLabel(sc, s.day)}` : ''} · 저녁 뉴스</span>
        </div>
        <div className="absolute inset-x-0 bottom-0 border-l-4 border-lamp bg-black/75 px-5 py-3">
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
    </>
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
        <span className="shrink-0 whitespace-nowrap text-xs font-black tracking-[0.2em] text-lamp-dim">📋 DAY {s.day} 결산</span>
        <DayTrack day={s.day} days={sc.days} color={color} />
      </div>
      <motion.div initial={{ scale: 1.4, opacity: 0, rotate: -6 }} animate={{ scale: 1, opacity: 1, rotate: -2 }} transition={{ type: 'spring', stiffness: 220, damping: 14 }} className="stamp mt-3 inline-flex px-3 py-1" style={{ color: verdict.c, fontSize: '1.5rem' }}>
        {verdict.t}
      </motion.div>
      <span className="ml-3 text-xs font-bold text-ink-400">오늘 나에게 <span className="text-good">유리 {good}</span> · <span className="text-bad">불리 {bad}</span></span>

      {/* 맨 위는 「내가 고른 것 → 무엇이 바뀌었나」. 남이 한 일·세부 수치는 접어 둔다 */}
      <TodayChoices sc={sc} s={s} />

      <SessionProgress sc={sc} s={s} color={color} />

      <section className="mt-5">
        <ReportHead>📊 오늘 아침과 비교</ReportHead>
        {scored.length === 0 && <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-sm text-ink-400">큰 변화 없는 하루였습니다.</p>}
        {bigRows.length > 0 && <ChangeRows rows={bigRows} color={color} rival={rival} />}
      </section>

      {(events.length > 0 || groups.length > 0) && (
        <details className="group mt-4 rounded-xl border border-white/10 bg-black/20" data-testid="day-details">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-xs font-black text-ink-300 hover:text-paper">
            <span>자세히 — 남이 한 일{groups.length > 0 ? ' · 수치 전부' : ''}</span>
            <span className="transition group-open:rotate-180">▾</span>
          </summary>
          <div className="px-3 pb-3">
            {events.length > 0 && <WhoLines sc={sc} s={s} lines={events} useSide={false} />}
            {groups.map((g) => (
              <div key={g.title} className="mt-3">
                <div className="mb-1.5 text-xs font-black text-ink-400">{g.title}</div>
                <ChangeRows rows={g.rows} color={color} rival={rival} />
              </div>
            ))}
          </div>
        </details>
      )}

      <Tomorrow sc={sc} s={s} last={last} />

      <div className="mt-6 flex gap-2">
        <Button variant="ghost" className="flex-1" onClick={onBack}>◀ 뉴스</Button>
        <Button className="flex-[2] text-base" shine color={color} data-testid="next-day" onClick={onNext}>
          {last ? '회기 종료 — 결과 보기' : atChapterBreak(sc, s) ? `📕 ${sc.chapters![s.chapter!.index].title.split('·')[0].trim()} 결산 보기 ▶` : `${josa(`DAY ${s.day + 1}`, '로')} ▶`}
        </Button>
      </div>
    </div>
  );
}

function ReportHead({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-[12px] font-black tracking-[0.14em] text-lamp-dim">{children}</h3>;
}

/** 회기 날짜 — 지난 날 ✓, 오늘, 남은 날. 7일 넘는 회기는 점으로 줄여 한 줄에 다 보이게 */
function DayTrack({ day, days, color }: { day: number; days: number; color: string }) {
  if (days > 7)
    return (
      <span className="flex min-w-0 items-center gap-[3px]" aria-label={`회기 ${day}/${days}일`}>
        {Array.from({ length: days }).map((_, i) => {
          const d = i + 1;
          return d === day ? (
            <span key={d} className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 text-[12px] font-black text-white" style={{ background: color, boxShadow: `0 0 10px ${color}` }}>{d}</span>
          ) : (
            <span key={d} className={`h-2 w-2 shrink-0 rounded-full ${d < day ? 'bg-white/40' : 'border border-white/25'}`} />
          );
        })}
      </span>
    );
  return (
    <span className="flex items-center gap-1" aria-label={`회기 ${day}/${days}일`}>
      {Array.from({ length: days }).map((_, i) => {
        const d = i + 1;
        return (
          <span key={d} className="flex items-center gap-1">
            <span
              className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[12px] font-black ${d === day ? 'text-white' : d < day ? 'bg-white/10 text-ink-300' : 'border border-white/15 text-ink-400'}`}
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
  const struck = sc.bills.filter((b) => s.bills[b.id].struck).length;
  const struckNote = struck ? ` · 헌재 무효 ${struck}` : '';
  const left = sc.days - s.day;
  // 오늘 본회의에서 움직인 법안 (표결·가결·필버 돌입·보류)
  const today = (id: string) => {
    const t = `「${sc.bills.find((b) => b.id === id)!.title}」`;
    return s.votes.some((v) => v.day === s.day && v.billId === id) || s.bills[id].passedDay === s.day
      || s.log.some((l) => l.day === s.day && l.text.includes(t) && /무제한 토론 돌입|가결|부결|종결|무산/.test(l.text));
  };
  const summary = ruling
    ? `통과 ${passed}${struckNote} · 필버에 묶임 ${count('filibuster')} · 아직 ${count('pending') + count('scheduled')} · 보류 ${count('withheld')}`
    : `여당이 통과시킨 법안 ${passed}${struckNote} · 필버로 묶은 법안 ${count('filibuster')} · 아직 안 올라온 법안 ${count('pending') + count('scheduled')}`;
  return (
    <section className="mt-5 rounded-xl border border-lamp/25 bg-black/30 p-3" data-testid="session-progress">
      <ReportHead>🏁 회기 진행 — {left > 0 ? `남은 날 ${left}일` : '오늘이 마지막 날'}</ReportHead>
      {/* 탄핵 판(S04)은 법안이 아니라 소추 일정으로 */}
      {s.impeachCase ? (
        <>
          <CaseSteps sc={sc} s={s} />
          <p className="mt-1.5 text-xs text-ink-400">탄핵소추안 — {STAGE_WORD[s.impeachCase.stage]}{s.impeachCase.court ? ` → ${s.impeachCase.court === 'upheld' ? '인용(파면)' : '기각'}` : ''}</p>
        </>
      ) : (<>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {sc.bills.map((b) => {
          const st = s.bills[b.id];
          return (
            <div key={b.id} className={`flex min-h-9 items-center gap-2 rounded-lg px-2 py-1 text-xs ${today(b.id) ? 'bg-lamp/10 ring-1 ring-lamp/40' : 'bg-white/[0.03]'}`}>
              <span className="text-xs text-lamp-dim">{'★'.repeat(b.weight[s.playerSide])}<span className="opacity-25">{'★'.repeat(3 - b.weight[s.playerSide])}</span></span>
              <span className={`min-w-0 flex-1 break-keep font-bold leading-snug ${st.status === 'pending' ? 'text-ink-300' : 'text-paper'}`}>{st.known === false ? '? 아직 보고 전' : b.title}</span>
              {today(b.id) && <span className="text-[12px] font-black text-lamp">오늘</span>}
              <Stamp status={st.status} struck={st.struck} against={!ruling && !st.coPassed} />
            </div>
          );
        })}
      </div>
      <p className="mt-1.5 text-xs text-ink-400">{summary}</p>
      </>)}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <ScoreLine label="성과" from={base?.perf?.value ?? m.perf.value} to={m.perf.value} color={color} />
        <ScoreLine label="정당성" from={base?.legit?.value ?? m.legit.value} to={m.legit.value} color={color} />
      </div>
      <p className="mt-1.5 text-[12px] text-ink-400">회기가 끝날 때 두 점수가 모두 50을 넘으면 최선의 결말입니다. 흐린 막대는 오늘 아침 점수입니다.</p>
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
          {d !== 0 && <span className={`ml-1 text-xs font-black ${d > 0 ? 'text-good' : 'text-bad'}`}>{d > 0 ? '▲' : '▼'}{Math.abs(d)}</span>}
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
  if (last) items.push(s.flags.courtDone || sc.impeachCase ? '판이 끝났습니다. 다음 화면에서 결과가 발표됩니다.' : '회기가 끝났습니다. 다음 화면에서 헌법재판소 판단과 회기 결과가 발표됩니다.');
  else if (sc.impeachCase && s.impeachCase) {
    const cfg = sc.impeachCase;
    const st = s.impeachCase;
    const pros = s.playerSide === cfg.prosecutor;
    if (st.stage === 'draft' && s.day + 1 >= cfg.fileFrom) items.push(s.day + 1 === cfg.fileTo ? `내일이 소추안 발의 마지막 날입니다.` : `소추안 발의는 ${cfg.fileTo}일째까지 — 예상 찬성 ${caseForecast(sc, s).yes} / 의결선 ${cfg.passSeats}.`);
    if (st.stage === 'filed') {
      const lastN = lastVoteNight(sc, s)!;
      items.push(voteWindow(sc, s) || s.day + 1 <= lastN
        ? `표결 기한 ${lastN}일째 밤 — ${pros ? '예상 찬성이 넉넉할 때 표결을 부르세요.' : '그때까지 표결이 없으면 폐기됩니다.'} (예상 찬성 ${caseForecast(sc, s).yes} / ${cfg.passSeats})`
        : '표결 기한이 지났습니다.');
    }
    if (sc.election && !s.election) {
      const left = sc.election.day - s.day;
      if (left === 0) items.unshift('오늘 밤 총선 개표 — 결과는 다음 화면에서 나옵니다.');
      if (left === 1) items.push('내일 밤 총선 개표 — 지지율과 정당성이 득표를 가릅니다.');
      else if (left > 1 && left <= 3) items.push(`총선 개표까지 ${left}일.`);
    }
    if (st.stage === 'passed' && !st.court) items.push(s.day + 1 === cfg.court.day ? '내일 밤 헌법재판소 선고.' : `헌재 선고는 ${cfg.court.day}일째 밤 — 변론(증거·해명)을 준비하세요.`);
    const against = s.issues.filter((i) => issueById(sc, i.id)?.against === s.playerSide).length;
    if (against) items.push(`나를 겨냥한 뉴스 이슈 ${against}건이 내일도 이어집니다.`);
  } else if (sessionClosed(s) || s.day >= sessionEndDay(sc)) {
    if (!sessionClosed(s)) items.push('오늘로 정기회 회기가 끝납니다 — 상정·필리버스터 중인 법안은 무산되고, 다음 장 첫날 아침 헌법재판소 결정이 나옵니다.');
    if (sc.hearing) {
      const h = sc.hearing;
      if (s.day + 1 === h.nominateDay) items.push('내일 대통령이 장관급 후보자를 지명합니다 — 인사청문회가 열립니다.');
      if (s.day + 1 === h.hearingDay) items.push('내일 인사청문회 — 질의 집중·해명 준비할 의혹을 고르는 날입니다.');
      if (s.day + 1 === h.decideDay) items.push('내일 밤 청문 경과보고서·임명이 정해집니다.');
      if (s.hearing?.impeach && !s.hearing.impeach.result && s.hearing.impeach.day === s.day) items.push('내일 밤 탄핵소추안 무기명 표결.');
    }
    if (sc.budget && !s.budget?.result && s.day + 1 >= sc.budget.fromDay) {
      const b = s.budget!;
      if (s.day === sc.budget.deadlineDay - 1 && !b.late) items.push(sc.budget.lateTalks ? '내일 밤이 예산안 법정 처리 기한입니다 — 넘기면 책임 공방, 협상은 표결 날까지 이어집니다.' : '내일 밤이 예산안 법정 처리 기한입니다 — 그때까지 합의안이 없으면 정부 원안이 자동 부의됩니다.');
      if (s.day + 1 === sc.budget.voteDay) items.push('내일 밤 예산안 본회의 표결 — 판의 마지막 장면입니다.');
    }
    if (sc.byElection && !s.byElection?.results) {
      const left = sc.byElection.day - s.day;
      if (left > 0) items.push(`재보궐 개표까지 ${left}일 — 접전 권역에 유세를 집중하세요.`);
    }
  } else {
    for (const b of sc.bills.filter((x) => s.bills[x.id].status === 'filibuster'))
      items.push(`「${b.title}」 필리버스터 중 — 내일 본회의에서 종결 표결(${thresholds(sc.totalSeats)[1].at}표)이 먼저 열립니다.`);
    const pending = sc.bills.filter((b) => s.bills[b.id].status === 'pending' && s.bills[b.id].known !== false);
    const coming = sc.bills.filter((b) => b.arrives === s.day + 1 && s.bills[b.id].known === false).length;
    if (coming) items.push(`내일 아침 새 법안 보고 ${coming}건이 들어옵니다.`);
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
    <span className="flex shrink-0 items-center gap-2 rounded-full border border-white/10 bg-black/40 p-1 max-[359px]:hidden lg:min-w-0 lg:shrink lg:pr-3" data-testid="who" title={who.role?.summary}>
      <Art id={who.portrait} tint={color} glyph="🕴" size="512²" className="h-8 w-8 shrink-0 rounded-full ring-2" style={{ '--tw-ring-color': color } as CSSProperties} />
      <span className="hidden min-w-0 leading-tight lg:block">
        <span className="block truncate text-[12px] font-bold" style={{ color }}>{who.title}</span>
        <span className="block truncate text-sm font-black text-paper">{who.name ?? who.role?.title ?? '지도부'}</span>
      </span>
    </span>
  );
}


export function Main() {
  const { game: s, dispatch, goTitle, openTutorial } = useGame();
  const [tab, setTab] = useState<'situation' | 'bills' | 'actions'>('actions');
  const [direct, setDirect] = useState(false);
  // 장면 진행(시나리오가 켰을 때) — 「자세히 보기」를 누르면 기존 화면으로
  const [detail, setDetail] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  if (!s) return null;
  const sc = scenarioOf(s);
  const guided = scenesOn(sc, s) && !detail;
  const me = s.parties[s.playerSide];
  const today = s.log.filter((l) => l.day === s.day);
  // 언론 대응을 맡은 역할에게만 「불리한 이슈」 알림 — 동료 몫이면 배지를 달지 않는다
  const issuesAgainstMe = playerHandlesMedia(sc, s) ? s.issues.filter((i) => issueById(sc, i.id)?.against === s.playerSide).length : 0;

  const situation = (
    <div className="space-y-3">
      <ObjectivePanel sc={sc} s={s} />
      <SituationCard sc={sc} s={s} />
      <BudgetPanel sc={sc} s={s} />
      <HearingPanel sc={sc} s={s} />
      <ByElectionPanel sc={sc} s={s} />
      <CommitteePanel sc={sc} s={s} />
      <ScandalBoard sc={sc} s={s} />
      {playerParty(sc, s) === 'ally' && <PartyGauges s={s} side={s.playerSide} party="ally" />}
      <PartyGauges s={s} side={s.playerSide} dim={playerParty(sc, s) !== s.playerSide} />
      <PartyGauges s={s} side={otherSide(s.playerSide)} dim />
      <Panel className="p-3">
        <button onClick={() => setLogOpen(!logOpen)} aria-expanded={logOpen} data-testid="today-log" className="flex min-h-11 w-full items-center justify-between gap-2 text-left">
          <span>
            <span className="block text-[12px] font-black tracking-[0.14em] text-lamp-dim">오늘의 기록</span>
            {!logOpen && (
              <span className="block text-xs text-ink-400">
                {today.length === 0 ? "아직 없음" : `${today.length}건 — 펼쳐 보기`}
              </span>
            )}
          </span>
          {today.length > 0 && <span className={`text-ink-300 transition ${logOpen ? 'rotate-180' : ''}`}>▾</span>}
        </button>
        <ul className="space-y-1 text-xs text-ink-300">
          {(logOpen ? today : []).map((l, i) => {
            const w = whoDid(s, l, false);
            const tag = whoTag(w.who, identity(sc, s).nonpartisan, s.playerSide);
            const c = w.who === 'rival' ? s.parties[otherSide(s.playerSide)].color : w.who === 'ally' ? s.parties.ally.color : w.who === 'none' ? undefined : me.color;
            return (
              <li key={i}>
                {tag && <span className="mr-1 rounded px-1 text-[12px] font-black text-white" style={{ background: c }}>{tag}</span>}
                {w.text}
                {toneFor(s, l) === 'good' && <span className="ml-1 text-[12px] font-black text-good" title="나에게 유리">👍</span>}
                {toneFor(s, l) === 'bad' && <span className="ml-1 text-[12px] font-black text-bad" title="나에게 불리">👎</span>}
              </li>
            );
          })}
        </ul>
      </Panel>
    </div>
  );

  const endTurn = (
    <Button className="w-full text-base" shine color={me.color} disabled={s.phase !== 'strategy'} onClick={() => dispatch({ type: 'endStrategy' })}>
      {sc.clock || guided ? '오늘 일 마치기 — 저녁 뉴스로 ▶' : '전략 회의 마치고 본회의 열기 ▶'}
    </Button>
  );

  // 오늘의 일정(측근 제안) + 직접 지시(모든 카드). 측근 설정이 없는 시나리오는 카드만.
  const agenda = sc.aides ? (
    <div className="space-y-3">
      <SurpriseBanner sc={sc} s={s} />
      <DayPlan sc={sc} s={s} color={me.color} />
      <MemberRoster sc={sc} s={s} color={me.color} />
      <SectionTitle>🗓 오늘의 일정</SectionTitle>
      <AgendaHub sc={sc} s={s} />
      <button
        onClick={() => setDirect(!direct)}
        aria-expanded={direct}
        data-testid="direct"
        className="flex min-h-11 w-full items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3 text-sm font-black text-ink-300 transition hover:text-paper"
      >
        <span>🃏 직접 지시 — 모든 카드 보기</span>
        <span className={`transition ${direct ? 'rotate-180' : ''}`}>▾</span>
      </button>
      {direct && <ActionPanel sc={sc} s={s} />}
    </div>
  ) : (
    <div className="space-y-3">
      <SurpriseBanner sc={sc} s={s} />
      <DayPlan sc={sc} s={s} color={me.color} />
      <MemberRoster sc={sc} s={s} color={me.color} />
      <ActionPanel sc={sc} s={s} />
    </div>
  );

  return (
    // 머리줄·탭·「마치기」는 고정하고, 단(PC)·탭(모바일)마다 따로 스크롤한다 — 페이지 전체가 내려가지 않게
    <div className="relative flex h-[100dvh] flex-col overflow-hidden">
      {/* 배경: 본회의장 */}
      <div className="pointer-events-none fixed inset-0 -z-10">
        <Art id="bg-chamber" tint={me.color} size="1920×1080" className="h-full w-full opacity-35" />
        <div className="game-vignette absolute inset-0" />
      </div>

      <header className="z-40 shrink-0 border-b border-white/10 bg-ink-950/95">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 py-2 sm:gap-4 sm:px-4">
          <button className="hidden min-h-11 text-lg font-black tracking-tight text-lamp lg:block" onClick={() => setLeaving(true)}>정족수</button>
          <WhoChip sc={sc} s={s} />
          <DayChip s={s} days={sc.days} color={me.color} when={dayLabel(sc, s.day)} />
          <ChapterTag sc={sc} s={s} />
          <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
            <ApprovalBoard sc={sc} s={s} />
            {sc.clock ? <ClockChip sc={sc} s={s} color={me.color} /> : <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-black/40 px-2.5 py-1.5 sm:gap-2 sm:px-3" aria-label={`행동력 ${s.ap}/${sc.apPerDay}`}>
              <span className="hidden text-xs font-black tracking-widest text-ink-300 sm:inline">AP</span>
              {Array.from({ length: Math.max(sc.apPerDay, s.ap) }).map((_, i) => <ApGem key={i} filled={i < s.ap} color={i >= sc.apPerDay ? '#8B7FA8' : me.color} size={12} />)}
            </span>}
            <GlossaryButton sc={sc} className="hidden sm:flex" />
            <SavesButton className="hidden sm:flex" />
            <button
              onClick={openTutorial}
              aria-label="도움말"
              data-testid="help"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/40 text-lg font-black text-lamp transition hover:border-lamp/60"
            >
              ?
            </button>
          </div>
        </div>
      </header>

      {/* 장면 진행: 판세 한 줄과 지금 장면 하나 */}
      {guided && (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <SceneView sc={sc} s={s} end={endTurn} onDetail={() => setDetail(true)} />
        </div>
      )}
      {scenesOn(sc, s) && detail && (
        <div className="mx-auto w-full max-w-7xl shrink-0 px-4 pt-3">
          <button onClick={() => setDetail(false)} data-testid="scene-back" className="flex min-h-11 w-full items-center justify-center rounded-xl border border-lamp/40 bg-lamp/10 px-3 text-sm font-black text-lamp">
            ◀ 장면으로 돌아가기
          </button>
        </div>
      )}

      {/* 모바일·아이패드 세로: 탭 — 탭마다 스크롤 위치를 따로 기억한다 */}
      <div className={`min-h-0 flex-1 flex-col lg:hidden ${guided ? 'hidden' : 'flex'}`}>
        <div className="mx-auto w-full max-w-7xl shrink-0 px-4 pt-3">
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-black/40 p-1" role="tablist">
            {([['situation', '🏛 상황'], ['bills', sc.impeachCase ? '⚖ 소추' : '📜 법안'], ['actions', sc.aides ? '🗓 일정' : '🃏 행동']] as const).map(([k, label]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={`min-h-11 rounded-lg text-sm font-black transition ${tab === k ? 'text-white' : 'text-ink-400'}`}
                style={tab === k ? { background: me.color, boxShadow: `0 0 14px -4px ${me.color}` } : undefined}
              >
                {label}
                {k === 'actions' && s.phase === 'strategy' && !sc.clock && s.ap > 0 && <span className="ml-1 rounded-full bg-lamp px-1.5 text-[12px] text-ink-950">{s.ap}</span>}
                {k === 'actions' && s.director?.live && s.phase === 'strategy' && <span className="ml-1 rounded-full bg-bad px-1.5 text-[12px] text-white">⚡</span>}
                {k === 'actions' && issuesAgainstMe > 0 && <span className="ml-1 rounded-full bg-bad px-1.5 text-[12px] text-white">📰{issuesAgainstMe}</span>}
              </button>
            ))}
          </div>
        </div>
        {(['situation', 'bills', 'actions'] as const).map((k) => (
          <div key={k} role="tabpanel" data-testid={`tabpanel-${k}`} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${tab === k ? '' : 'hidden'}`}>
            <div className="mx-auto max-w-7xl space-y-3 px-4 py-3">
              {/* 보좌관 한마디는 할 일을 고르는 탭에만 — 탭마다 되풀이하면 좁은 화면이 그만큼 밀린다 */}
              {k === 'actions' && <AdvisorBar sc={sc} s={s} />}
              {k === 'situation' && situation}
              {k === 'bills' && (sc.impeachCase ? <CasePanel sc={sc} s={s} /> : <BillList sc={sc} s={s} />)}
              {k === 'actions' && agenda}
            </div>
          </div>
        ))}
        <div className="shrink-0 border-t border-white/10 bg-ink-950/95 p-3">{endTurn}</div>
      </div>

      {/* PC: 3단 — 단마다 따로 스크롤 */}
      <div className={`mx-auto hidden min-h-0 w-full max-w-7xl flex-1 grid-cols-[1fr_1.2fr_1.05fr] gap-4 px-4 ${guided ? '' : 'lg:grid'}`}>
        <section className="min-h-0 overflow-y-auto overscroll-contain py-4 pr-1" data-testid="col-bills">
          <SectionTitle className="mb-2">{sc.impeachCase ? '탄핵소추 서류철' : '법안 서류철'}</SectionTitle>
          {sc.impeachCase ? <CasePanel sc={sc} s={s} /> : <BillList sc={sc} s={s} />}
        </section>
        <section className="min-h-0 overflow-y-auto overscroll-contain py-4 pr-1" data-testid="col-situation">{situation}</section>
        <section className="flex min-h-0 flex-col py-4">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-1" data-testid="col-actions">
            <SectionTitle className="mb-2">전략 회의 — {identity(sc, s).nonpartisan ? identity(sc, s).role?.home?.label ?? identity(sc, s).title : me.name}</SectionTitle>
            <AdvisorBar sc={sc} s={s} />
            {agenda}
          </div>
          <div className="shrink-0 pt-3">{endTurn}</div>
        </section>
      </div>

      <EventModal sc={sc} s={s} />
      <BriefModal sc={sc} s={s} />
      <EveningModal sc={sc} s={s} />
      <OvernightVoteScene sc={sc} s={s} />
      <ChapterCard sc={sc} s={s} />
      <ChapterInterlude sc={sc} s={s} />
      <PrologueModal sc={sc} s={s} />
      <HelpModal sc={sc} s={s} onLeave={() => setLeaving(true)} />
      <GlossaryModal sc={sc} />
      <ResultModal sc={sc} s={s} />
      <TalkModal sc={sc} s={s} />
      <MeetingModal sc={sc} s={s} />
      <MemberModal sc={sc} s={s} />
      <SurpriseModal sc={sc} s={s} />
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
