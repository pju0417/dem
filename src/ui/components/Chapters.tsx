import { motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { apPerDay, dayLabel, chapterEndDay, dayEnd, duration, dueLabel, hhmm, memberById, openPromises, otherSide, previewEnding, promiseKindsFor, regionName, seniorityLabel, chapterIntro, chapterTransition, type GameState, type Scenario, chapterGoals } from '../../engine';
import { useGame } from '../../store/gameStore';
import { chapterStart } from '../../store/saves';
import { diffRows, metrics, QUADRANT_LABEL } from '../feedback';
import { Button, Modal } from './common';
import { ChangeRows } from './Guide';
import { ChapterChoices } from './Choices';
import { ElectionBox } from './ImpeachCase';
import { josa } from '../../engine/josa';

/** 헤더용: 「1장」 */
export function ChapterTag({ sc, s }: { sc: Scenario; s: GameState }) {
  if (!s.chapter || !sc.chapters) return null;
  const ch = sc.chapters[s.chapter.index];
  return (
    <span className="hidden shrink-0 rounded-full border border-lamp/40 bg-black/40 px-2.5 py-1.5 text-xs font-black text-lamp md:inline" data-testid="chapter-tag" title={ch.title}>
      {ch.title.split('·')[0].trim()}
    </span>
  );
}

/** 장이 시작되는 아침 — 제목·상황·이번 장 목표 */
export function ChapterCard({ sc, s }: { sc: Scenario; s: GameState }) {
  const card = useGame((x) => x.chapterCard);
  const tutorialOpen = useGame((x) => x.tutorialOpen);
  const close = useGame((x) => x.closeChapterCard);
  const idx = s.chapter?.index;
  const ch = idx !== undefined ? sc.chapters?.[idx] : undefined;
  const open = !!ch && card === idx && !tutorialOpen && (s.phase === 'morning' || s.phase === 'strategy');
  const side = s.playerSide;
  const color = s.parties[side].color;
  const goals = ch ? chapterGoals(ch, side, s.playerRole) : [];
  const ap = apPerDay(sc, s);
  const [title, sub] = (ch?.title ?? '').split('·').map((x) => x.trim());
  return (
    <Modal open={open}>
      {ch && (
        <div className="relative overflow-hidden p-6 sm:p-8" data-testid="chapter-card">
          <span className="pointer-events-none absolute -right-4 -top-10 select-none font-serif text-[10rem] font-black leading-none text-white/[0.04]">{idx! + 1}</span>
          <div className="text-xs font-black tracking-[0.3em] text-lamp-dim">
            {s.day}일째 – {chapterEndDay(sc, idx!)}일째{dayLabel(sc, s.day) ? ` (${dayLabel(sc, s.day)} – ${dayLabel(sc, chapterEndDay(sc, idx!))})` : ''} · 전체 {sc.chapters!.length}장 중
          </div>
          <motion.h2 initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-2 text-3xl font-black text-paper sm:text-4xl">
            {title}{sub && <span className="block text-xl text-lamp sm:inline sm:text-3xl"> {sub}</span>}
          </motion.h2>
          <p className="mt-4 text-[15px] leading-relaxed text-ink-200">{chapterIntro(ch, side, s.playerRole)}</p>
          {goals.length > 0 && (
            <section className="mt-5">
              <h3 className="mb-2 text-[12px] font-black tracking-[0.14em] text-lamp-dim">🎯 이번 장 목표</h3>
              <ul className="space-y-1.5">
                {goals.map((g) => (
                  <li key={g.text} className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-lg bg-black/30 px-3 py-2 text-sm">
                    <span className="font-bold text-paper">{g.text}</span>
                    {g.rewardText && <span className="text-xs text-good">달성하면 {g.rewardText}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!sc.clock && ap !== sc.apPerDay && <p className="mt-3 text-xs font-bold text-lamp">이번 장 하루 행동 {ap}개</p>}
          {sc.clock && !!s.chapter?.rules?.extraMinutes && (
            <p className="mt-3 text-xs font-bold text-lamp">이번 장은 매일 {duration(s.chapter.rules.extraMinutes)} 더 일합니다 — {hhmm(dayEnd(sc, s))}까지</p>
          )}
          <Button className="mt-6 w-full text-base" shine color={color} data-testid="chapter-start" onClick={close}>
            {title} 시작 ▶
          </Button>
        </div>
      )}
    </Modal>
  );
}

/** 장 사이 막간 — 장 결산(목표·변화·판세)과 다음 장 방향 고르기 */
export function ChapterInterlude({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const [pick, setPick] = useState<number>();
  const open = s.phase === 'interlude' && !!s.chapter?.report;
  const idx = s.chapter?.index ?? 0;
  const ch = sc.chapters?.[idx];
  const next = sc.chapters?.[idx + 1];
  const side = s.playerSide;
  const op = otherSide(side);
  const color = s.parties[side].color;
  const rival = s.parties[op].color;
  const rows = useMemo(() => {
    if (!open) return [];
    const start = chapterStart(s, idx);
    return start ? diffRows(metrics(sc, start), metrics(sc, s)).filter((r) => r.key !== 'perf' && r.key !== 'legit' && !r.key.startsWith('swing.')) : [];
  }, [open, s, sc, idx]);
  const pv = open ? previewEnding(sc, s) : undefined;
  const report = s.chapter?.report;
  const tr = ch ? chapterTransition(ch, side, s.playerRole) : undefined;
  // 다음 장으로 넘어가는 약속
  const carried = open ? openPromises(s, side) : [];
  return (
    <Modal open={open} wide>
      {open && ch && report && (
        <div className="p-5 sm:p-7" data-testid="chapter-report">
          <span className="text-xs font-black tracking-[0.2em] text-lamp-dim">📕 {ch.title} 결산</span>
          <h2 className="mt-1 text-2xl font-black text-paper">{josa(ch.title.split('·')[0].trim(), '이')} 끝났습니다</h2>

          <section className="mt-5 grid gap-3 sm:grid-cols-2">
            {[side, op].map((who) => (
              <div key={who} className="rounded-xl border border-white/10 bg-black/25 p-3">
                <div className="mb-2 text-xs font-black" style={{ color: s.parties[who].color }}>{who === side ? '우리 목표' : `${s.parties[who].name}의 목표`}</div>
                <ul className="space-y-1.5 text-sm">
                  {report.goals[who].map((g) => (
                    <li key={g.text} className="flex items-baseline gap-2">
                      <span className={g.met ? 'text-good' : 'text-ink-500'} aria-label={g.met ? '달성' : '못 이룸'}>{g.met ? '✔' : '✖'}</span>
                      <span className={g.met ? 'text-paper' : 'text-ink-400'}>
                        {g.text}
                        {g.met && g.rewardText && <span className="ml-1 text-xs text-good">({g.rewardText})</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>

          {/* 이 장의 마지막 밤에 총선이 있었으면 그 결과를 장 결산 맨 위 가까이에 (S04 3장) */}
          {sc.election && s.election && chapterEndDay(sc, idx) === sc.election.day && <div className="mt-5"><ElectionBox sc={sc} s={s} /></div>}

          <ChapterChoices sc={sc} s={s} fromDay={idx > 0 ? chapterEndDay(sc, idx - 1) + 1 : 1} />

          {rows.length > 0 && (
            <section className="mt-5">
              <h3 className="mb-2 text-[12px] font-black tracking-[0.14em] text-lamp-dim">📊 장 첫날 아침과 비교</h3>
              <ChangeRows rows={rows} color={color} rival={rival} limit={5} />
            </section>
          )}

          {carried.length > 0 && (
            <section className="mt-5 rounded-xl border border-lamp/30 bg-black/30 p-3" data-testid="carried-promises">
              <h3 className="mb-1.5 text-[12px] font-black tracking-[0.14em] text-lamp">📒 다음 장으로 넘어가는 약속 {carried.length}건</h3>
              <ul className="space-y-1 text-sm">
                {carried.map((p) => {
                  const k = promiseKindsFor(sc, side).find((x) => x.id === p.kind);
                  const m = memberById(sc, p.memberId);
                  return (
                    <li key={p.id} className="text-ink-300">
                      <b className="text-paper">「{k?.label ?? p.kind}」</b>
                      {m && <> → {s.parties[m.party].name} {seniorityLabel(m.seniority)} · {regionName(sc, m.region)}</>}
                      <span className="ml-1 font-black text-lamp-dim">{dueLabel(sc, k, p.dueDay)}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-1.5 text-xs text-ink-400">장이 바뀌어도 의원들은 잊지 않습니다. 기한을 넘기면 관계가 무너지고 표가 돌아섭니다.</p>
            </section>
          )}

          {pv && (
            <p className="mt-4 rounded-xl bg-black/30 px-4 py-3 text-sm text-ink-300">
              지금 회기가 끝난다면 — <b className="text-paper">「{pv.ending.title}」</b> <span className="text-ink-400">({QUADRANT_LABEL[pv.quadrant]})</span>
            </p>
          )}

          {tr && next && (
            <section className="mt-6">
              <h3 className="text-[12px] font-black tracking-[0.14em] text-lamp-dim">🧭 다음 장: {next.title}</h3>
              <p className="mt-1 text-[15px] font-bold text-paper">{tr.prompt}</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {tr.choices.map((c, i) => (
                  <button
                    key={c.id}
                    type="button"
                    data-testid={`transition-${i}`}
                    aria-pressed={pick === i}
                    onClick={() => setPick(i)}
                    className="min-h-[44px] rounded-xl border p-3 text-left transition-colors"
                    style={pick === i ? { borderColor: color, background: `color-mix(in srgb, ${color} 18%, transparent)` } : { borderColor: 'rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.25)' }}
                  >
                    <div className="font-black text-paper">{c.label}</div>
                    <div className="mt-1 text-xs leading-relaxed text-ink-300">{c.desc}</div>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-ink-400">{s.parties[op].name}도 방향을 정합니다 — 무엇을 골랐는지는 다음 장 첫 기록에 나옵니다.</p>
              <Button
                className="mt-4 w-full text-base"
                shine
                color={color}
                disabled={pick === undefined}
                data-testid="transition-go"
                onClick={() => { if (pick !== undefined) { dispatch({ type: 'chooseTransition', index: pick }); setPick(undefined); } }}
              >
                {pick === undefined ? '방향을 고르세요' : `「${tr.choices[pick].label}」 방향으로 ${next.title.split('·')[0].trim()} 시작 ▶`}
              </Button>
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}
