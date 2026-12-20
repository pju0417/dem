/**
 * 「하루의 장면」 — 법안 보고, 동료 보고, 오늘의 일정(측근)
 * 카드 격자를 직접 누르는 대신 사람이 찾아와 말을 걸고, 플레이어는 대답을 고른다.
 */
import { motion } from 'framer-motion';
import { useState, type CSSProperties, type MouseEvent } from 'react';
import {
  availableTalks, briefEffects, issueById, playerCanTalk, playerCanUse, playerHandlesMedia, playerRole, roleAllows, scoreGeneric, stanceAllows, committeeScore,
  actionCost, dayLabel, type Action, type GameState, type Scenario, type Venue } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { actionChips, effectChips } from '../feedback';
import { identity } from '../identity';
import { ApGem, Button, ConfirmModal, Modal } from './common';
import { CostTag, TimeWarnings } from './Clock';
import { CATEGORY, STANCE, STANCE_COLOR } from './BillList';
import { EffectChips } from './Guide';
import { IssueBoard } from './IssueBoard';
import { TalkList } from './Talk';
import { venueInfo, VENUES } from './ActionPanel';

const fill = (t: string, vars: Record<string, string>) => t.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);

/** 아침 법안 보고 — 정책위의장(대통령은 비서실장)이 법안을 들고 와 방침을 묻는다 */
export function BriefModal({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const tutorialOpen = useGame((x) => x.tutorialOpen);
  const chapterCard = useGame((x) => x.chapterCard);
  const openBill = useGame((x) => x.openBill);
  const side = s.playerSide;
  const cfg = sc.briefing?.[side];
  const billId = s.briefs?.[0];
  const bill = billId ? sc.bills.find((b) => b.id === billId) : undefined;
  const open = s.phase === 'morning' && !s.currentEventId && !!bill && !!cfg && !tutorialOpen && chapterCard === undefined;
  const color = s.parties[side].color;
  const me = identity(sc, s);
  const who = me.nonpartisan ? me.aide : cfg?.who.title ?? '';
  const today = sc.bills.filter((b) => b.arrives === s.day).length;
  const n = today - (s.briefs?.length ?? 0) + 1;
  const cat = bill ? CATEGORY[bill.category] ?? CATEGORY.procedural : undefined;
  return (
    <Modal open={open}>
      {bill && cfg && cat && (
        <div data-testid="brief">
          <p className="text-xs font-black tracking-[0.2em] text-lamp-dim">DAY {s.day}{dayLabel(sc, s.day) ? ` · ${dayLabel(sc, s.day)}` : ''} · 법안 보고 {today > 1 ? `${n}/${today}` : ''}</p>
          <div className="mt-3 flex gap-3">
            <Art
              id={me.nonpartisan ? me.aidePortrait : `${sc.id}/brief-${side}`}
              tint={color}
              glyph="🗂"
              size="512²"
              className="h-16 w-16 shrink-0 rounded-full ring-2"
              style={{ '--tw-ring-color': color } as CSSProperties}
            />
            <div className="flex-1 rounded-xl rounded-tl-sm bg-black/30 p-3 text-[15px] leading-relaxed text-paper">
              <div className="mb-0.5 text-[12px] font-black tracking-widest" style={{ color }}>{who}</div>
              {cfg.opening.map((line, i) => (
                <p key={i} className={i ? 'mt-1' : ''}>{fill(line, { honorific: me.honorific, bill: bill.title })}</p>
              ))}
            </div>
          </div>
          {/* 들고 온 서류 */}
          <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="flex gap-3">
              <Art id={`bill-${bill.category}`} tint={cat.tint} glyph={cat.glyph} size="256²" className="h-12 w-12 shrink-0 rounded-lg ring-1 ring-white/10" />
              <div className="min-w-0 flex-1">
                <div className="text-lg font-black leading-tight text-paper">{bill.title}</div>
                <p className="mt-0.5 text-sm leading-snug text-ink-300">{bill.summary}</p>
                <div className="mt-1 flex flex-wrap gap-x-3 text-xs">
                  <span title="내 진영에게 중요한 정도">
                    {[0, 1, 2].map((i) => <span key={i} style={{ color: i < bill.weight[side] ? '#f2dfa7' : 'rgb(255 255 255 / 0.15)' }}>★</span>)}
                  </span>
                  <span style={{ color: STANCE_COLOR[bill.centristStance + 2] }}>● {STANCE[bill.centristStance + 2]}</span>
                  {bill.amendment && <span className="text-violet-200">✍ 수정안 있음</span>}
                </div>
              </div>
            </div>
            <button onClick={() => openBill(bill.id)} className="mt-2 min-h-11 w-full rounded-lg border border-lamp/30 text-xs font-black text-lamp transition hover:bg-lamp/10">
              📖 찬반 논거 · 예상 표 보기
            </button>
          </div>
          <div className="mt-4 space-y-2.5">
            {cfg.choices.map((c, i) => ({ c, i })).filter(({ c }) => c.minStance === undefined || bill.centristStance >= c.minStance).map(({ c, i }, n) => (
              <motion.button
                key={i}
                data-brief={i}
                initial={{ y: 10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.2 + n * 0.08 }}
                onClick={() => dispatch({ type: 'brief', billId: bill.id, index: i })}
                className="group flex min-h-12 w-full items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left text-paper transition hover:translate-x-1 hover:border-lamp/60 hover:bg-white/[0.07]"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-sm font-black text-white" style={{ background: color }}>{n + 1}</span>
                <span className="flex-1">
                  <span className="block font-black">{c.label}</span>
                  {c.say && <span className="mt-0.5 block text-sm text-ink-300">“{c.say}”</span>}
                  {c.hint && <span className="mt-1 block text-xs font-bold text-lamp-dim">▸ {c.hint}</span>}
                  <EffectChips chips={effectChips(briefEffects(c, bill), side, side, sc)} className="mt-1.5" />
                </span>
              </motion.button>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}

/** 전략 회의 시작 — 동료가 아침에 한 일을 직접 보고 */
export function TeammateReport({ sc, s }: { sc: Scenario; s: GameState }) {
  const [seen, setSeen] = useState(0);
  const tutorialOpen = useGame((x) => x.tutorialOpen);
  const chapterCard = useGame((x) => x.chapterCard);
  const role = playerRole(sc, s);
  const done = s.log.filter((l) => l.day === s.day && l.byTeammate);
  const open = s.phase === 'strategy' && !!role && done.length > 0 && seen !== s.day && !tutorialOpen && chapterCard === undefined;
  const color = s.parties[s.playerSide].color;
  const me = identity(sc, s);
  const mate = sc.roles?.find((r) => r.side === s.playerSide && r.title === role?.teammate);
  return (
    <Modal open={open}>
      {role && (
        <div data-testid="teammate-report">
          <p className="text-xs font-black tracking-[0.2em] text-lamp-dim">DAY {s.day}{dayLabel(sc, s.day) ? ` · ${dayLabel(sc, s.day)}` : ''} · 아침 보고</p>
          <div className="mt-3 flex gap-3">
            <Art
              id={mate ? `${sc.id}/role-${mate.id}` : `${sc.id}/side-${s.playerSide}`}
              tint={color}
              glyph="🤝"
              size="512²"
              className="h-16 w-16 shrink-0 rounded-full ring-2"
              style={{ '--tw-ring-color': color } as CSSProperties}
            />
            <div className="flex-1 rounded-xl rounded-tl-sm bg-black/30 p-3 text-[15px] leading-relaxed text-paper">
              <div className="mb-1 text-[12px] font-black tracking-widest" style={{ color }}>{role.teammate}</div>
              <p><b style={{ color }}>{me.honorific}</b>, 아침에 이렇게 움직였습니다.</p>
              <ul className="mt-2 space-y-1 text-sm text-ink-300">
                {done.map((l, i) => <li key={i}>▸ {l.text}</li>)}
              </ul>
            </div>
          </div>
          <Button className="mt-5 w-full" color={color} onClick={() => setSeen(s.day)}>알겠습니다 — 오늘 일정 보기</Button>
        </div>
      )}
    </Modal>
  );
}

interface Proposal { a: Action; billId?: string; score: number }

/** 측근이 들고 오는 제안 — 이 무대에서 지금 쓸 수 있는 수 중 나은 것 셋 (절차 밖 행동은 제안하지 않음) */
export function aideProposals(sc: Scenario, s: GameState, venue: Venue, max = 3): Proposal[] {
  if (s.phase !== 'strategy') return [];
  const side = s.playerSide;
  const out: Proposal[] = [];
  for (const a of sc.actions) {
    if (a.side !== side || a.outOfProcedure || (a.venue ?? 'assembly') !== venue || !roleAllows(sc, s, a)) continue;
    if (a.target) {
      let best: Proposal | undefined;
      for (const b of sc.bills) {
        if (!playerCanUse(sc, s, a.id, b.id)) continue;
        const st = s.bills[b.id];
        const fits = st.stance ? (stanceAllows(st.stance, a.kind, side, st.amended, st.amendTried?.includes(side)) ? 3 : -2) : 0;
        const score = a.kind === 'advance' || a.kind === 'hold' ? 2 + committeeScore(sc, s, a, side, b.id) / 1.5 + fits : 3 + b.weight[side] + fits;
        if (!best || score > best.score) best = { a, billId: b.id, score };
      }
      if (best) out.push(best);
    } else if (playerCanUse(sc, s, a.id)) {
      const base = a.kind === 'generic' ? scoreGeneric(sc, s, a, side) : a.kind === 'persuadeAlly' ? 4 : 2;
      out.push({ a, score: base - (a.covert ? 3 : 0) });
    }
  }
  return out.sort((x, y) => y.score - x.score).slice(0, max);
}

const COVERT = '#8B7FA8';

/** 오늘의 일정 — 내가 맡은 무대마다 측근이 찾아와 제안한다 */
export function AgendaHub({ sc, s }: { sc: Scenario; s: GameState }) {
  const [venue, setVenue] = useState<Venue | null>(null);
  const side = s.playerSide;
  const role = playerRole(sc, s);
  const aides = sc.aides?.[side] ?? {};
  const color = s.parties[side].color;
  const order: Venue[] = ['office', ...VENUES.map((v) => v.key)];
  const venues = order.filter((v) => aides[v] && (role ? role.controls.includes(v) : v !== 'office'));
  const issuesAgainstMe = s.issues.filter((i) => issueById(sc, i.id)?.against === side).length;
  return (
    <div className="space-y-2" data-testid="agenda">
      {venues.map((v) => {
        const aide = aides[v]!;
        const info = venueInfo(v, role);
        const props = aideProposals(sc, s, v).length;
        const talks = availableTalks(sc, s).filter((t) => t.venue === v && playerCanTalk(sc, s, t.id)).length;
        const issues = v === 'media' && playerHandlesMedia(sc, s) ? issuesAgainstMe : 0;
        const idle = s.phase !== 'strategy' || props + talks + issues === 0;
        return (
          <button
            key={v}
            data-aide={v}
            onClick={() => setVenue(v)}
            disabled={s.phase !== 'strategy'}
            className={`flex min-h-16 w-full items-center gap-3 rounded-xl border p-2.5 text-left shadow-lg shadow-black/40 transition enabled:hover:translate-x-1 enabled:hover:brightness-125 ${idle ? 'opacity-55' : ''}`}
            style={{ borderColor: `color-mix(in srgb, ${color} 40%, transparent)`, background: `linear-gradient(90deg, color-mix(in srgb, ${color} 14%, #1d222b), #171b22 50%, #12151b)` }}
          >
            <Art
              id={`${sc.id}/aide-${side}-${v}`}
              tint={info.tint}
              glyph={info.glyph}
              size="512²"
              className="h-12 w-12 shrink-0 rounded-full ring-2"
              style={{ '--tw-ring-color': color } as CSSProperties}
            />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-xs font-black">
                <span className="rounded bg-black/50 px-1 text-ink-300">{info.glyph} {info.label}</span>
                <span className="text-paper">{aide.title}</span>
              </span>
              <span className="mt-0.5 block text-[13px] leading-snug text-ink-300">“{aide.greeting}”</span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1 text-[12px] font-black">
              {props > 0 && <span className="text-lamp">제안 {props}</span>}
              {talks > 0 && <span className="text-paper">면담 {talks}</span>}
              {issues > 0 && <span className="rounded-full bg-bad px-1.5 text-white">📰 {issues}</span>}
            </span>
          </button>
        );
      })}
      <AideModal sc={sc} s={s} venue={venue} onClose={() => setVenue(null)} />
    </div>
  );
}

function AideModal({ sc, s, venue, onClose }: { sc: Scenario; s: GameState; venue: Venue | null; onClose: () => void }) {
  const dispatch = useGame((x) => x.dispatch);
  const [confirm, setConfirm] = useState<Proposal | null>(null);
  const side = s.playerSide;
  const role = playerRole(sc, s);
  const aide = venue ? sc.aides?.[side]?.[venue] : undefined;
  const color = s.parties[side].color;
  const me = identity(sc, s);
  const props = venue ? aideProposals(sc, s, venue) : [];
  const info = venue ? venueInfo(venue, role) : undefined;
  const showIssues = venue === 'media' && playerHandlesMedia(sc, s) && s.issues.length > 0;
  const run = (p: Proposal) => {
    if (p.a.covert) return setConfirm(p);
    dispatch({ type: 'act', actionId: p.a.id, billId: p.billId });
    onClose();
  };
  // 면담·이슈 대응 버튼을 누르면 이 창은 닫고 그 장면으로
  const closeOnButton = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('button:not(:disabled)')) onClose();
  };
  return (
    <>
      <Modal open={!!aide && !!venue && s.phase === 'strategy' && !confirm}>
        {aide && venue && info && (
          <div data-testid="aide-modal">
            <p className="text-xs font-black tracking-[0.2em] text-lamp-dim">{info.glyph} {info.label} · 오늘의 일정</p>
            <div className="mt-3 flex gap-3">
              <Art
                id={`${sc.id}/aide-${side}-${venue}`}
                tint={info.tint}
                glyph={info.glyph}
                size="512²"
                className="h-16 w-16 shrink-0 rounded-full ring-2"
                style={{ '--tw-ring-color': color } as CSSProperties}
              />
              <div className="flex-1 rounded-xl rounded-tl-sm bg-black/30 p-3 text-[15px] leading-relaxed text-paper">
                <div className="mb-0.5 text-[12px] font-black tracking-widest" style={{ color }}>{aide.title}</div>
                <span className="font-bold" style={{ color }}>{me.honorific}, </span>{aide.greeting}
              </div>
            </div>
            <div className="mt-4 space-y-2.5">
              {props.length === 0 && (
                <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-sm text-ink-400">
                  {sc.clock ? '지금 시간으로는 여기서 더 할 수 있는 일이 없습니다.' : s.ap > 0 ? '오늘 여기서 더 할 수 있는 일은 없습니다.' : '오늘 행동력을 다 썼습니다.'}
                </p>
              )}
              {props.map((p, i) => {
                const bill = p.billId ? sc.bills.find((b) => b.id === p.billId) : undefined;
                const accent = p.a.covert ? COVERT : color;
                return (
                  <button
                    key={p.a.id}
                    data-propose={p.a.id}
                    onClick={() => run(p)}
                    className={`flex min-h-12 w-full items-start gap-3 rounded-xl border bg-white/[0.03] p-3 text-left text-paper transition hover:translate-x-1 hover:bg-white/[0.07] ${p.a.covert ? 'border-dashed' : 'border-white/10 hover:border-lamp/60'}`}
                    style={p.a.covert ? { borderColor: COVERT } : undefined}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-sm font-black text-white" style={{ background: accent }}>{i + 1}</span>
                    <span className="flex-1">
                      <span className="block font-black">
                        {p.a.covert && <span style={{ color: COVERT }}>🕶 </span>}
                        {p.a.label}{bill ? ` — 「${bill.title}」` : ''}
                      </span>
                      <span className="mt-0.5 block text-sm leading-snug text-ink-300">{p.a.description}</span>
                      <EffectChips chips={actionChips(sc, p.a, side, s)} className="mt-1.5" />
                      <TimeWarnings sc={sc} s={s} cost={sc.clock && s.clock ? actionCost(sc, s, p.a) : undefined} kind={p.a.kind} />
                    </span>
                    <span className="flex shrink-0 gap-1 pt-1"><CostTag sc={sc} s={s} apCost={p.a.apCost} cost={sc.clock && s.clock ? actionCost(sc, s, p.a) : undefined} color={accent} /></span>
                  </button>
                );
              })}
            </div>
            <div onClickCapture={closeOnButton}>
              <TalkList sc={sc} s={s} venue={venue} />
              {showIssues && (
                <div className="mt-3">
                  <div className="mb-1.5 text-xs font-black tracking-widest text-lamp-dim">📰 이슈 보드 — 해명할 일</div>
                  <IssueBoard sc={sc} s={s} />
                </div>
              )}
            </div>
            <p className="mt-4 text-center text-xs text-ink-400">다른 카드는 아래 「🃏 직접 지시」에서 고를 수 있습니다.</p>
            <Button variant="ghost" className="mt-2 w-full" onClick={onClose}>나중에</Button>
          </div>
        )}
      </Modal>
      <ConfirmModal
        open={!!confirm}
        danger
        title={confirm?.a.label ?? ''}
        body={confirm?.a.covert ? <>기록에 남지 않는 <b style={{ color: COVERT }}>비공개 행동</b>입니다. 저녁마다 <b className="text-bad">{Math.round(confirm.a.covert.risk * 100)}%</b> 확률로 발각되고, 발각되면 특수 엔딩으로 이어집니다.</> : ''}
        confirmLabel="은밀히 진행한다"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) dispatch({ type: 'act', actionId: confirm.a.id, billId: confirm.billId });
          setConfirm(null);
          onClose();
        }}
      />
    </>
  );
}
