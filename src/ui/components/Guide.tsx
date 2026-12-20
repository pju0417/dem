/**
 * 플레이 안내·피드백 UI — 목표(성과·정당성), 효과 미리보기, 결과 카드, 보좌관 조언, 첫 플레이 안내.
 */
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState, type CSSProperties } from 'react';
import { hhmm, otherSide, playerParty, previewEnding, prosecutorOf, type Side, type GameState, type JournalEntry, type Scenario } from '../../engine';
import { useGame, useShowEffects, type DecisionResult } from '../../store/gameStore';
import { GlossaryButton, Rich } from './Modes';
import { Art } from '../art/Art';
import { advise, metrics, toneFor, whoDid, type Change, type Chip, type Who } from '../feedback';
import { Button, InfoButton, InfoText, Modal, Panel, SIDE_LABEL, thresholds } from './common';
import { identity, roleColor } from '../identity';

/** 효과 칩 — 초록은 나에게 좋은 변화, 빨강은 나쁜 변화 */
/**
 * 효과 칩. 선택지 미리보기에서는 설정(「효과 미리보기」)이 꺼져 있으면 수치 칩을 숨기고
 * 규칙 안내(역풍 위험·발각 위험·표결 일정 등 수치 없는 칩)만 보인다. always면 늘 보인다(법안 통과 효과 등 규칙 설명).
 */
export function EffectChips({ chips: all, className = '', size = 'sm', always }: { chips: Chip[]; className?: string; size?: 'sm' | 'md'; always?: boolean }) {
  const show = useShowEffects();
  const chips = always || show ? all : all.filter((c) => c.delta === undefined);
  if (chips.length === 0) return null;
  return (
    <span className={`flex flex-wrap gap-1 ${className}`}>
      {chips.map((c, i) => (
        <span
          key={i}
          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-bold leading-tight ${size === 'md' ? 'text-xs' : 'text-[12px]'} ${c.good ? 'border-good/30 bg-good/10 text-good' : 'border-bad/30 bg-bad/10 text-bad'}`}
        >
          {c.label}
          {c.delta !== undefined && <b className="tabular-nums">{c.delta > 0 ? `+${c.delta}` : c.delta}</b>}
        </span>
      ))}
    </span>
  );
}

function AxisBar({ label, value, color }: { label: string; value: number; color: string }) {
  const high = value >= 50;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <span className="shrink-0 text-xs font-black text-paper">{label}</span>
      <div className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white/5">
        <motion.div className="absolute inset-y-0 left-0 rounded-full" style={{ background: color }} animate={{ width: `${value}%` }} transition={{ type: 'spring', stiffness: 90, damping: 18 }} />
        <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-lamp" title="50 — 이 선을 넘어야 '높음'" />
      </div>
      <span className={`shrink-0 text-lg font-black tabular-nums ${high ? 'text-good' : 'text-bad'}`}>{value}</span>
    </div>
  );
}

export function ObjectivePanel({ sc, s }: { sc: Scenario; s: GameState }) {
  const side = s.playerSide;
  const party = playerParty(sc, s);
  const color = s.parties[party].color;
  const pv = previewEnding(sc, s);
  const left = sc.days - s.day + (s.phase === 'evening' ? 0 : 1);
  const [info, setInfo] = useState(false);
  return (
    <Panel className="px-3 py-1.5">
      {/* 점수는 늘 보이되 한 줄로 — 설명은 ⓘ 안에 */}
      <div className="flex items-center gap-3" data-testid="objective">
        <span className="shrink-0 text-sm" aria-label="목표">🎯</span>
        <AxisBar label="성과" value={pv.performance} color={color} />
        <AxisBar label="정당성" value={pv.legitimacy} color={color} />
        <InfoButton open={info} onClick={() => setInfo(!info)} label="목표 설명" />
      </div>
      <InfoText open={info}>
        <p><b className="text-paper">목표</b> — 남은 날 {left}일 동안 두 점수를 끌어올리세요.</p>
        <p><b className="text-paper">성과</b> — {sc.impeachCase && party !== side ? '당론이 옳았다고 판명될수록(인용되면 찬성, 저지·기각되면 불참이 옳음 · 자유 투표는 조금), 그리고 총선 의석으로 쌓입니다.' : sc.impeachCase ? (side === prosecutorOf(sc.impeachCase) ? '소추안 가결·헌재 인용·인정된 사유·총선 의석으로 쌓입니다.' : '소추를 부결·폐기로 막거나 헌재에서 기각되면, 그리고 총선 의석으로 쌓입니다.') : side === 'ruling' ? '★법안을 통과시키면 오릅니다 (수정안 통과는 60%).' : '여당 ★법안이 통과될 때마다 깎입니다 (수정안은 덜 깎임).'}</p>
        <p><b className="text-paper">정당성</b> — 정당성 점수와 {party !== side ? `${s.parties[party].name} ` : ''}중도 신뢰의 평균. 무리수·스캔들에 깎입니다.</p>
        <p>회기가 끝나면 두 점수로 결말이 갈립니다. 둘 다 50(가운데 선)을 넘기는 것이 최선.{sc.impeachCase ? " 헌재 결정과 총선 결과가 반영됩니다." : " 헌재 판단·회기 후 수사는 아직 반영 전입니다."}</p>
      </InfoText>
    </Panel>
  );
}

/** 보좌관 한마디 — 지금 할 만한 일 */
export function AdvisorBar({ sc, s }: { sc: Scenario; s: GameState }) {
  const list = advise(sc, s);
  if (list.length === 0) return null;
  const side = s.playerSide;
  const color = s.parties[side].color;
  const who = identity(sc, s);
  return (
    <div className="flex gap-2.5 rounded-xl border border-lamp/25 bg-ink-850 p-2.5 shadow-lg shadow-black/40" data-testid="advisor">
      <Art id={who.aidePortrait} tint={color} glyph="🕴" size="512²" className="h-10 w-10 shrink-0 rounded-full ring-2" style={{ '--tw-ring-color': color } as CSSProperties} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="text-[12px] font-black tracking-widest" style={{ color }}>{who.role?.aide ?? '보좌관'}</div>
        {list.map((a, i) => (
          <p key={i} className={`text-xs leading-snug ${a.tone === 'urgent' ? 'text-paper' : 'text-ink-300'}`}>
            {a.tone === 'urgent' ? '❗ ' : a.tone === 'done' ? '✅ ' : '💡 '}
            {i === 0 ? `${who.honorific}, ` : ''}
            {a.text}
          </p>
        ))}
      </div>
    </div>
  );
}

/** 숫자가 from → to 로 굴러가는 효과 */
export function CountUp({ from, to, ms = 700, delay = 0 }: { from: number; to: number; ms?: number; delay?: number }) {
  const [v, setV] = useState(from);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms));
      setV(Math.round(from + (to - from) * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [from, to, ms, delay]);
  return <>{v}</>;
}

function Delta({ d, good, className = '' }: { d: number; good: boolean; className?: string }) {
  return (
    <span className={`font-black tabular-nums ${good ? 'text-good' : 'text-bad'} ${className}`}>
      {d > 0 ? '▲' : '▼'}{Math.abs(d)}
    </span>
  );
}

/** 지지율처럼 가장 중요한 수치 — 크게 */
function BigChange({ c, color, i }: { c: Change; color: string; i: number }) {
  const d = c.to - c.from;
  return (
    <motion.div
      initial={{ scale: 0.9, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ delay: 0.15 + i * 0.12 }}
      className={`flex-1 rounded-xl border p-3 text-center ${c.good ? 'border-good/40 bg-good/10' : 'border-bad/40 bg-bad/10'}`}
    >
      <div className="text-xs font-black text-ink-300">{c.label}</div>
      <div className="mt-0.5 flex items-baseline justify-center gap-2">
        <span className="text-sm text-ink-400 tabular-nums">{c.from}</span>
        <span className="text-ink-400">→</span>
        <span className="text-4xl font-black tabular-nums text-paper" style={c.key === 'approval' ? { color } : undefined}>
          <CountUp from={c.from} to={c.to} delay={250 + i * 120} />
        </span>
      </div>
      <Delta d={d} good={c.good} className="text-lg" />
    </motion.div>
  );
}

/** 바뀐 수치를 막대로: 회색 = 이전, 색 = 지금 */
export function ChangeRows({ rows, color, rival, limit }: { rows: Change[]; color: string; rival?: string; limit?: number }) {
  const big = rows.filter((r) => r.big);
  const rest = rows.filter((r) => !r.big).slice(0, limit);
  return (
    <div className="space-y-3">
      {big.length > 0 && (
        <div className="flex gap-2">
          {big.map((c, i) => <BigChange key={c.key} c={c} color={color} i={i} />)}
        </div>
      )}
      {rest.length > 0 && (
        <ul className="space-y-2">
          {rest.map((c, i) => {
            const d = c.to - c.from;
            const pct = (v: number) => `${Math.max(0, Math.min(100, (v / c.max) * 100))}%`;
            const tone = c.good ? '#4fbf8f' : '#e0576b';
            return (
              <li key={c.key} className="grid grid-cols-[7.5rem_1fr_4.5rem] items-center gap-2 text-xs">
                <span className="flex min-w-0 items-center gap-1.5 font-bold text-ink-300">
                  {rival && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.key.startsWith('op') ? rival : /^(approval|perf|legit|media|me\.)/.test(c.key) ? color : '#8A8A8A' }} />}
                  <span className="truncate">{c.label}</span>
                </span>
                <span className="relative h-2.5 overflow-hidden rounded-full bg-white/5">
                  <span className="absolute inset-y-0 left-0 rounded-full bg-white/15" style={{ width: pct(c.from) }} />
                  <motion.span
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{ background: tone }}
                    initial={{ width: pct(c.from) }}
                    animate={{ width: pct(c.to) }}
                    transition={{ delay: 0.35 + i * 0.07, duration: 0.6, ease: 'easeOut' }}
                  />
                </span>
                <span className="text-right tabular-nums">
                  <b className="text-paper">{c.to}</b> <Delta d={d} good={c.good} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** 누가 한 일인지 나눠서 — 나 / 동료 / 협력정당 / 상대 */
export function WhoLines({ sc, s, lines, skip, useSide = true, className = '' }: {
  sc: Scenario; s: GameState; lines: { text: string; tone?: 'good' | 'bad' | 'neutral'; byTeammate?: boolean; side?: Side }[];
  skip?: string; useSide?: boolean; className?: string;
}) {
  const who = identity(sc, s);
  const me = s.parties[s.playerSide];
  const rival = s.parties[otherSide(s.playerSide)];
  const ally = s.parties.ally;
  const np = who.nonpartisan;
  const HEAD: Record<Who, { label: string; sub?: string; color: string }> = {
    // 협력정당을 이끄는 인물(바른길당 대표)은 그 당 이름·색으로
    me: who.role?.party
      ? { label: '나', sub: `${who.role.title} · ${SIDE_LABEL[s.playerSide]} 편`, color: roleColor(sc, who.role, s.playerSide) }
      : { label: '나', sub: np ? who.title : `${me.name} · ${SIDE_LABEL[s.playerSide]}${who.role ? ` ${who.role.title}` : ''}`, color: me.color },
    // 당적 없는 대통령: 여당/야당과 당 이름으로만
    mate: np ? { label: SIDE_LABEL[s.playerSide], sub: `${me.name} 지도부`, color: me.color } : { label: '우리 편 동료', sub: `${me.name} ${who.teammate ?? ''}`, color: me.color },
    ally: { label: '협력정당', sub: ally.name, color: ally.color },
    rival: np ? { label: SIDE_LABEL[otherSide(s.playerSide)], sub: rival.name, color: rival.color } : { label: '상대', sub: `${rival.name} · ${SIDE_LABEL[otherSide(s.playerSide)]}`, color: rival.color },
    none: { label: '국회', color: '#a3aab7' },
  };
  const groups = new Map<Who, { text: string; tone?: string; badge?: string }[]>();
  for (const l of lines) {
    const w = whoDid(s, l, useSide);
    if (skip && w.who === 'me' && w.text === skip) continue; // 제목과 같은 내 선택은 생략
    if (!groups.has(w.who)) groups.set(w.who, []);
    groups.get(w.who)!.push({ text: w.text, tone: toneFor(s, l), badge: w.badge });
  }
  if (groups.size === 0) return null;
  const order: Who[] = ['me', 'mate', 'ally', 'rival', 'none'];
  let k = 0;
  return (
    <div className={`space-y-2 ${className}`} data-testid="who-lines">
      <p className="text-[12px] text-ink-400">
        <span className="font-black text-good">👍 유리</span> · <span className="font-black text-bad">👎 불리</span> — 어느 칸에 있든 <b className="text-ink-300">나({np ? who.title : me.name})</b>에게 좋은 일인지 나쁜 일인지입니다.
      </p>
      {order.filter((w) => groups.has(w)).map((w) => {
        const h = HEAD[w];
        return (
          <div key={w} className="overflow-hidden rounded-xl border bg-black/30" style={{ borderColor: `color-mix(in srgb, ${h.color} 45%, transparent)` }} data-who={w}>
            <div className="flex items-center gap-2 px-3 py-1.5 text-xs font-black" style={{ background: `color-mix(in srgb, ${h.color} 22%, transparent)` }}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: h.color }} />
              <span className="text-paper">{h.label}</span>
              {h.sub && <span className="font-bold text-ink-300">{h.sub}</span>}
            </div>
            <ul className="space-y-0.5 px-3 py-2 text-sm">
              {groups.get(w)!.map((l) => (
                <motion.li key={k} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + k++ * 0.08 }} className="flex items-start gap-1.5 text-ink-300">
                  {l.tone === 'good' ? <span className="mt-0.5 shrink-0 rounded bg-good/15 px-1 text-[12px] font-black text-good" data-tone="good">👍 유리</span>
                    : l.tone === 'bad' ? <span className="mt-0.5 shrink-0 rounded bg-bad/15 px-1 text-[12px] font-black text-bad" data-tone="bad">👎 불리</span>
                    : <span className="shrink-0 text-ink-400">▸</span>}
                  <span>{l.badge && <span className="mr-1 rounded bg-white/10 px-1 text-[12px] font-black text-lamp-dim">{l.badge}</span>}{l.text}</span>
                </motion.li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/** 결정의 무게 — 큰 수치(지지율 등)는 세 배로 */
export function journalWeight(e: JournalEntry): number {
  return e.deltas.reduce((a, d) => a + Math.abs(d.delta) * (d.big ? 3 : 1), 0);
}

/** 「내 선택 → 결과」 — 결정 하나에 한 줄, 그 결정으로 바로 바뀐 수치 몇 개 */
export function JournalList({ entries, showDay, limit = 4 }: { entries: JournalEntry[]; showDay?: boolean; limit?: number }) {
  return (
    <ul className="space-y-2" data-testid="journal">
      {entries.map((e, i) => {
        const top = [...e.deltas].sort((a, b) => Math.abs(b.delta) * (b.big ? 3 : 1) - Math.abs(a.delta) * (a.big ? 3 : 1)).slice(0, limit);
        const good = e.deltas.filter((d) => d.good).length;
        const bad = e.deltas.length - good;
        const mark = e.deltas.length === 0 ? '·' : good > bad ? '▲' : bad > good ? '▼' : '◆';
        const tone = e.deltas.length === 0 ? 'text-ink-400' : good > bad ? 'text-good' : bad > good ? 'text-bad' : 'text-lamp';
        return (
          <li key={i} className="rounded-lg bg-black/25 px-3 py-2">
            <div className="flex items-baseline gap-2 text-sm font-bold text-paper">
              <span className={`shrink-0 text-xs ${tone}`}>{mark}</span>
              {showDay && <span className="shrink-0 text-xs font-black text-lamp-dim">D{e.day}</span>}
              <span className="min-w-0 flex-1">{e.title}</span>
            </div>
            {top.length > 0
              ? <EffectChips always chips={top.map((d) => ({ label: d.label, delta: d.delta, good: d.good }))} className="mt-1.5 pl-5" />
              : <p className="mt-1 pl-5 text-xs text-ink-400">당장 바뀐 수치는 없음 — 결과는 나중에</p>}
          </li>
        );
      })}
    </ul>
  );
}

const RESULT_HEAD: Record<DecisionResult['kind'], string> = { event: '아침 결정의 결과', act: '행동의 결과', issue: '이슈 대응의 결과' };

/** 결정 하나하나의 결과 — 가운데 창 */
export function ResultModal({ sc, s }: { sc: Scenario; s: GameState }) {
  const r = useGame((x) => x.result);
  const dismiss = useGame((x) => x.dismissResult);
  const color = s.parties[s.playerSide].color;
  const good = r ? r.rows.filter((x) => x.good).length : 0;
  const bad = r ? r.rows.length - good : 0;
  return (
    <Modal open={!!r}>
      {r && (
        <div data-testid="result">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black tracking-[0.2em] text-lamp-dim">{RESULT_HEAD[r.kind]}</span>
            {r.rows.length > 0 && (
              <span className="text-xs font-bold">
                <span className="text-good">이득 {good}</span> · <span className="text-bad">손해 {bad}</span>
              </span>
            )}
          </div>
          <h2 className="mt-1 text-2xl font-black leading-tight">{r.title}</h2>
          <WhoLines sc={sc} s={s} lines={r.lines} skip={r.title} className="mt-3" />
          <div className="mt-4">
            {r.rows.length > 0 ? (
              <ChangeRows rows={r.rows} color={color} rival={s.parties[otherSide(s.playerSide)].color} />
            ) : (
              <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-sm text-ink-400">당장 바뀐 수치는 없습니다.</p>
            )}
          </div>
          {r.rows.some((x) => x.big) && <p className="mt-2 text-xs text-ink-400">지지율은 오늘 밤 예상치 — 저녁 뉴스에서 확정됩니다.</p>}
          {r.later && <p className="mt-3 rounded-lg border border-lamp/30 bg-lamp/5 px-3 py-2 text-sm text-lamp">⏳ {r.later}</p>}
          <Button className="mt-5 w-full" shine color={color} data-testid="result-ok" onClick={dismiss}>확인 ▶</Button>
        </div>
      )}
    </Modal>
  );
}

/** 헤더 점수판 — 지지율(오늘 밤 예상)과 오늘 아침 대비 변화 */
export function ApprovalBoard({ sc, s }: { sc: Scenario; s: GameState }) {
  const base = useGame((x) => x.dayBaseline);
  const m = metrics(sc, s);
  const me = s.parties[s.playerSide];
  const op = s.parties[otherSide(s.playerSide)];
  const cell = (key: 'approval' | 'opApproval', p: typeof me) => {
    const v = m[key].value;
    const d = base?.[key] ? v - base[key].value : 0;
    return (
      <span className="flex items-baseline gap-1">
        <span className="h-2 w-2 self-center rounded-full" style={{ background: p.color }} />
        <motion.b key={v} initial={{ scale: 1.6, color: '#f2dfa7' }} animate={{ scale: 1, color: '#f4efe4' }} transition={{ duration: 0.6 }} className="text-lg tabular-nums leading-none">
          {v}
        </motion.b>
        <span className="hidden text-[12px] text-ink-400 lg:inline">%</span>
        {d !== 0 && <Delta d={d} good={key === 'approval' ? d > 0 : d < 0} className="hidden text-xs lg:inline" />}
      </span>
    );
  };
  return (
    <span className="flex shrink-0 items-center gap-2 rounded-full border border-white/10 bg-black/40 px-2 py-1 min-[400px]:gap-2.5 min-[400px]:px-2.5 sm:gap-2 sm:px-3" aria-label="지지율" data-testid="approval-board" title="지지율 — 오늘 밤 예상치, ▲▼는 오늘 아침 대비">
      <span className="hidden text-[12px] font-black tracking-widest text-ink-300 lg:inline">지지율</span>
      {cell('approval', me)}
      <span className="hidden text-[12px] text-ink-400 lg:inline">vs</span>
      {cell('opApproval', op)}
    </span>
  );
}

/** 처음 하는 사람을 위한 4장짜리 안내. 헤더의 「?」로 다시 열 수 있다 */
export function HelpModal({ sc, s, onLeave }: { sc: Scenario; s: GameState; onLeave?: () => void }) {
  const open = useGame((x) => x.tutorialOpen);
  const close = useGame((x) => x.closeTutorial);
  const [page, setPage] = useState(0);
  const side = s.playerSide;
  const me = s.parties[side];
  const color = me.color;
  const who = identity(sc, s);
  const [majority, cloture] = thresholds(sc.totalSeats);

  const pages = sc.tutorial ? sc.tutorial.map((p) => ({
    glyph: p.glyph,
    title: p.title,
    body: <>{p.body.map((x, i) => <p key={i} className={i ? 'mt-2' : ''}><Rich text={x} /></p>)}</>,
  })) : [
    {
      glyph: '🎯',
      title: `당신은 ${who.title}${who.name ? ` ${who.name}` : ''}`,
      body: (
        <>
          <p>{sc.days}일짜리 회기 동안 {who.role?.party ? `${s.parties[who.role.party].name}을 이끌며 캐스팅보트를 쥡니다` : who.nonpartisan ? `국정을 이끌며 ${SIDE_LABEL[side]}을 뒷받침합니다` : `${SIDE_LABEL[side]}을 이끕니다`}. 회기가 끝나면 두 가지 점수로 엔딩이 갈립니다.</p>
          {who.role && <p className="mt-2 rounded-lg bg-black/30 p-2 text-ink-300">{who.role.playstyle}</p>}
          <ul className="mt-2 space-y-1.5">
            <li><b className="text-paper">성과</b> — {side === 'ruling' ? '★표시된 법안을 통과시킬수록 오릅니다. 처음엔 0에서 시작합니다.' : '지금은 높지만, 여당 ★법안이 통과될 때마다 깎입니다. 막거나 수정시켜 지키세요.'}</li>
            <li><b className="text-paper">정당성</b> — 국민이 보기에 정당했는가. 중도 신뢰와 정당성 점수의 평균입니다.</li>
          </ul>
          <p className="mt-2">화면 가운데 <b className="text-lamp">🎯 목표</b> 패널에 지금의 성과·정당성 점수가 늘 표시됩니다. 둘 다 50을 넘기면 최선입니다. 어떤 결말이 될지는 회기가 끝나야 알 수 있습니다.</p>
        </>
      ),
    },
    {
      glyph: '🌅',
      title: '하루는 세 단계',
      body: (
        <ol className="space-y-2">
          <li><b className="text-paper">① 아침 브리핑</b> — 사건이 터집니다. 선택지마다 무엇이 오르고 내리는지 표시됩니다.</li>
          {sc.clock ? (
            <>
              <li><b className="text-paper">② 하루 일과</b> — 행동력 대신 <b className="text-paper">시간</b>을 씁니다({hhmm(sc.clock.start)}~{hhmm(sc.clock.end)}). 행동·면담·이슈 대응마다 걸리는 시간과 이동 시간이 있고, 회의·본회의 같은 고정 일정은 제시각에 그 자리에 있어야 참석입니다. 상정·필리버스터는 본회의 시작({hhmm(sc.clock.deadlines?.schedule ?? 840)}) 전에 끝내야 합니다. 밤늦게까지 일하면 다음 날 늦게 시작합니다.</li>
              {sc.members?.length ? (
                <li><b className="text-paper">👥 의원 명부</b> — 표는 사람입니다. 의원 {sc.members.length}명마다 성향·원하는 것·하루 일정이 있어, 지금 있는 곳(의원회관·본관·지역 사무실…)으로 찾아가 설득합니다. 원하는 것을 약속하면 잘 넘어오지만, 약속은 장부에 남고 기한을 넘기면 그 의원이 등을 돌립니다. 상대 진영도 아침마다 의원을 찾아다닙니다.</li>
              ) : null}
              <li><b className="text-paper">③ 본회의·뉴스</b> — 「오늘 일 마치기」를 누르면 상대가 움직이고, 상정된 법안이 표결되고, 하루 결산이 나옵니다.</li>
            </>
          ) : (
            <>
              <li><b className="text-paper">② 전략 회의</b> — 행동력(AP, 하루 {sc.apPerDay}개)으로 행동 카드를 씁니다. 국회·언론·광장·회동 네 무대가 있습니다.</li>
              <li><b className="text-paper">③ 본회의·뉴스</b> — 「본회의 열기」를 누르면 상대가 움직이고, 상정된 법안이 표결되고, 하루 결산이 나옵니다.</li>
            </>
          )}
        </ol>
      ),
    },
    {
      glyph: '🗳',
      title: '숫자 두 개만 기억하세요',
      body: (
        <>
          <p><b className="text-paper">{majority.at}석(과반)</b> — 법안 통과선. 여당 단독으로는 모자라 <b className="text-paper">협력정당</b>의 표가 필요합니다.</p>
          <p className="mt-2"><b className="text-paper">{cloture.at}석(3/5)</b> — 야당의 필리버스터를 끝내는 종결선. 협력정당 관계가 50 아래로 떨어지면 이 선이 무너집니다.</p>
          <p className="mt-2">그래서 <b className="text-lamp">🤝 협력정당 관계</b>가 승부처입니다. 여당은 지키고, 야당은 흔드세요. 당내 결속이 60 아래면 여당에서 이탈표도 나옵니다.</p>
        </>
      ),
    },
    {
      glyph: '🃏',
      title: '선택의 결과를 읽는 법',
      body: (
        <>
          <p>선택지의 효과는 <b className="text-paper">미리 보여 주지 않습니다</b>. 글을 읽고 판단하세요 — 고른 뒤 결과 창에서 무엇이 바뀌었는지 <span className="rounded border border-good/30 bg-good/10 px-1 text-good">초록</span>(이득)·<span className="rounded border border-bad/30 bg-bad/10 px-1 text-bad">빨강</span>(손해)으로 알려 줍니다. 큰 홍보 카드엔 <b className="text-bad">역풍</b>이 있을 수 있고, 같은 카드를 되풀이하면 반응이 시듭니다.</p>
          <p className="mt-2">행동을 쓰면 오른쪽 위에 <b className="text-paper">결과 카드</b>가 뜨고, 저녁 뉴스에서 <b className="text-paper">오늘의 결산</b>을 보여 줍니다. 면담 요청이 오면 <b className="text-paper">🗣 만나서 대화로</b> 법안 표를 움직일 수 있습니다. 막히면 <b className="text-paper">{who.role?.aide ?? '보좌관'}</b>의 조언을 보세요.</p>
          <p className="mt-2 text-ink-400">⚠ 절차 밖 행동과 🕶 비공개 거래는 효과가 크지만, 들키거나 역풍을 맞으면 특수 엔딩으로 갑니다.</p>
        </>
      ),
    },
  ];
  const p = pages[page];
  const last = page === pages.length - 1;
  const finish = () => { setPage(0); close(); };

  return (
    <Modal open={open}>
      <div data-testid="tutorial">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black tracking-[0.2em] text-lamp-dim">처음 하는 분께 · {page + 1}/{pages.length}</span>
          <button className="min-h-11 px-2 text-xs text-ink-400 hover:text-paper" onClick={finish}>건너뛰기</button>
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={page} initial={{ x: 30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -30, opacity: 0 }} transition={{ duration: 0.18 }}>
            <div className="mt-2 text-4xl">{p.glyph}</div>
            <h2 className="mt-1 text-2xl font-black">{p.title}</h2>
            <div className="mt-3 text-sm leading-relaxed text-ink-300">{p.body}</div>
          </motion.div>
        </AnimatePresence>
        <div className="mt-5 flex items-center gap-1.5">
          {pages.map((_, i) => <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: i <= page ? color : 'rgb(255 255 255 / 0.08)' }} />)}
        </div>
        <div className="mt-4 flex gap-2">
          {page > 0 && <Button variant="ghost" className="flex-1" onClick={() => setPage(page - 1)}>◀ 이전</Button>}
          <Button className="flex-[2]" shine color={color} data-testid="tutorial-next" onClick={() => (last ? finish() : setPage(page + 1))}>
            {last ? '시작하기 ▶' : '다음 ▶'}
          </Button>
        </div>
        {!sc.forceEffects && !sc.difficulty?.lockEffects && <EffectsToggle />}
        <GlossaryButton sc={sc} className="mt-3 flex w-full" />
        {onLeave && <SavesRow />}
        {onLeave && (
          <button className="mt-2 min-h-11 w-full text-xs text-ink-400 hover:text-paper" onClick={() => { finish(); onLeave(); }} data-testid="leave">
            처음 화면으로 나가기 (자동 저장)
          </button>
        )}
      </div>
    </Modal>
  );
}

/** 효과 미리보기 켜기/끄기 — 기본은 꺼짐(고른 뒤 결과 창에서 확인) */
export function EffectsToggle() {
  const show = useGame((x) => x.showEffects);
  const toggle = useGame((x) => x.toggleEffects);
  return (
    <button
      onClick={toggle}
      role="switch"
      aria-checked={show}
      data-testid="effects-toggle"
      className="mt-3 flex min-h-11 w-full items-center justify-between rounded-xl border border-white/10 bg-black/30 px-3 text-left text-xs text-ink-300 hover:text-paper"
    >
      <span>
        <b className="text-paper">선택지 효과 미리보기</b>
        <span className="block text-[12px] text-ink-400">{show ? '켜짐 — 고르기 전에 수치가 보입니다' : '꺼짐 — 무엇이 바뀌었는지는 고른 뒤 결과 창에서'}</span>
      </span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${show ? 'bg-lamp' : 'bg-white/15'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-ink-950 transition ${show ? 'left-[1.375rem]' : 'left-0.5'}`} />
      </span>
    </button>
  );
}

/** 도움말 창 안의 저장 버튼 (좁은 화면에서는 머리줄에 저장 버튼이 없다) */
function SavesRow() {
  const openSaves = useGame((x) => x.openSaves);
  return (
    <button className="btn-ghost mt-2 flex min-h-11 w-full items-center justify-center gap-1.5 text-sm font-black" onClick={() => openSaves(true)} data-testid="help-saves">
      💾 저장 · 불러오기
    </button>
  );
}
