/** 면담 — 사람을 만나 말로 주고받는 장면 */
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { availableTalks, choiceOpen, otherSide, playerCanTalk, talkById, type GameState, type Scenario, type TalkCard, type TalkChoice, type Venue, talkCost, hhmm, duration } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { effectChips, type Chip } from '../feedback';
import { identity } from '../identity';
import { Button, Modal } from './common';
import { CostTag } from './Clock';
import { ChangeRows, EffectChips } from './Guide';

const ORG_GLYPH: Record<string, string> = { 정부: '🏛', 사법부: '⚖', 방송사: '🎥', 시민: '🧺', 시민사회: '📣', 학계: '📚' };
const NEUTRAL = '#6b7385';

/** 만나는 사람의 소속 이름·색 */
export function whoOf(s: GameState, t: TalkCard) {
  const p = t.who.party ? s.parties[t.who.party] : undefined;
  return {
    org: p?.name ?? t.who.org ?? '',
    color: p?.color ?? NEUTRAL,
    glyph: t.who.party ? '🕴' : ORG_GLYPH[t.who.org ?? ''] ?? '🕴',
  };
}

/** {호칭} 자리에 플레이어를 부르는 말 */
const fill = (text: string, honorific: string) => text.replaceAll('{호칭}', honorific);

function Portrait({ sc, t, s, className = '' }: { sc: Scenario; t: TalkCard; s: GameState; className?: string }) {
  const w = whoOf(s, t);
  return (
    <Art
      id={`${sc.id}/talk-${t.id}`}
      tint={w.color}
      glyph={w.glyph}
      size="512²"
      className={`shrink-0 rounded-full ring-2 ${className}`}
      style={{ '--tw-ring-color': w.color } as CSSProperties}
    />
  );
}

/** 무대 탭 안의 면담 요청 목록 */
export function TalkList({ sc, s, venue }: { sc: Scenario; s: GameState; venue: Venue }) {
  const open = useGame((x) => x.openTalk);
  const talks = availableTalks(sc, s).filter((t) => t.venue === venue);
  if (talks.length === 0 || s.phase !== 'strategy') return null;
  return (
    <div className="mt-2.5" data-testid="talk-list">
      <div className="mb-1.5 inline-block rounded-md bg-ink-900 px-2 py-1 text-xs font-black tracking-widest text-lamp-dim">🗣 면담 요청 · 만나서 말로 풀기</div>
      <div className="space-y-2">
        {talks.map((t) => {
          const w = whoOf(s, t);
          const ok = playerCanTalk(sc, s, t.id);
          const bill = t.bill ? sc.bills.find((b) => b.id === t.bill) : undefined;
          return (
            <button
              key={t.id}
              data-talk={t.id}
              disabled={!ok}
              onClick={() => open(t.id)}
              className="flex min-h-14 w-full items-center gap-3 rounded-xl border p-2.5 text-left shadow-lg shadow-black/40 transition enabled:hover:translate-x-1 enabled:hover:brightness-125 disabled:opacity-60"
              // 배경 그림이 비치지 않도록 불투명 패널 + 소속 색 띠
              style={{
                borderColor: `color-mix(in srgb, ${w.color} 55%, transparent)`,
                background: `linear-gradient(90deg, color-mix(in srgb, ${w.color} 18%, #1d222b), #171b22 45%, #12151b)`,
              }}
            >
              <Portrait sc={sc} t={t} s={s} className="h-12 w-12" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-xs font-black">
                  <span className="rounded px-1 text-white" style={{ background: w.color }}>{w.org}</span>
                  <span className="text-paper">{t.who.title}</span>
                </span>
                <span className="mt-0.5 block text-[13px] font-bold leading-snug text-paper">{t.topic}</span>
                {bill && <span className="mt-0.5 block text-xs text-lamp-dim">📜 {bill.title}</span>}
                {sc.clock && t.at !== undefined && <span className="mt-0.5 block text-xs font-bold text-lamp">🕘 약속 {hhmm(t.at)} · {t.atLabel ?? t.who.title}</span>}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <CostTag sc={sc} s={s} apCost={t.apCost} cost={sc.clock && s.clock ? talkCost(sc, s, t) : undefined} color={w.color} />
                <span className="text-xs font-black text-lamp">만나기 ▶</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 법안 설명 창에서 — 이 법안으로 만날 수 있는 사람 */
export function TalkLink({ sc, s, billId }: { sc: Scenario; s: GameState; billId: string }) {
  const open = useGame((x) => x.openTalk);
  const talks = availableTalks(sc, s).filter((t) => t.bill === billId);
  if (talks.length === 0 || s.phase !== 'strategy') return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {talks.map((t) => (
        <button
          key={t.id}
          disabled={!playerCanTalk(sc, s, t.id)}
          onClick={() => open(t.id)}
          className="min-h-11 rounded-lg border border-lamp/40 bg-lamp/10 px-3 text-xs font-black text-lamp transition hover:bg-lamp/20 disabled:opacity-40"
        >
          🗣 {t.who.title} 만나기
        </button>
      ))}
    </div>
  );
}

function choiceChips(sc: Scenario, s: GameState, c: TalkChoice): { ok: Chip[]; fail?: Chip[] } {
  const me = s.playerSide;
  return {
    ok: effectChips(c.effects, me, me, sc),
    fail: c.odds !== undefined ? effectChips(c.failEffects, me, me, sc) : undefined,
  };
}

type Bubble = { from: 'npc' | 'me'; text: string; tone?: 'good' | 'bad' };

/** 면담 창 — 상대의 말 / 내 대답이 차례로 쌓인다 */
export function TalkModal({ sc, s }: { sc: Scenario; s: GameState }) {
  const id = useGame((x) => x.talkOpen);
  const t = id ? talkById(sc, id) : undefined;
  return <Modal open={!!t} flush>{t && <Conversation key={t.id} sc={sc} s={s} t={t} />}</Modal>;
}

function Conversation({ sc, s, t }: { sc: Scenario; s: GameState; t: TalkCard }) {
  const dispatch = useGame((x) => x.dispatch);
  const close = useGame((x) => x.openTalk);
  const result = useGame((x) => x.talkResult);
  const [path, setPath] = useState<number[]>([]);
  const me = identity(sc, s);
  const w = whoOf(s, t);
  const myColor = s.parties[s.playerSide].color;
  const bill = t.bill ? sc.bills.find((b) => b.id === t.bill) : undefined;
  const done = result?.talkId === t.id && s.lastTalk?.id === t.id;
  const booked = !!sc.clock && t.at !== undefined;
  const scroller = useRef<HTMLDivElement>(null);

  // 지금까지 고른 길을 따라 말풍선을 쌓는다
  const bubbles: Bubble[] = t.opening.map((x) => ({ from: 'npc', text: fill(x, me.honorific) }));
  let choices: TalkChoice[] | undefined = t.choices;
  for (const i of path) {
    const c: TalkChoice = choices![i];
    bubbles.push({ from: 'me', text: c.label });
    if (c.next) {
      bubbles.push({ from: 'npc', text: fill(c.reply, me.honorific) });
      bubbles.push({ from: 'npc', text: fill(c.next.line, me.honorific) });
      choices = c.next.choices;
    } else {
      choices = undefined;
      if (done && booked) {
        // 약속 시각 면담 — 결과는 그 시각에 가야 난다
        bubbles.push({ from: 'npc', text: `좋습니다. 그럼 ${hhmm(t.at!)}에 뵙겠습니다. 일정표에 「${t.atLabel ?? t.who.title}」을 넣어 두었어요 — 결과는 그 자리에 가야 나옵니다. 제시각에 못 오시면 펑크입니다.` });
      } else if (done) {
        const ok = s.lastTalk!.ok;
        bubbles.push({ from: 'npc', text: fill(ok ? c.reply : c.failReply ?? c.reply, me.honorific), tone: c.odds === undefined ? undefined : ok ? 'good' : 'bad' });
      }
    }
  }
  const open = (choices ?? []).map((c, i) => ({ c, i })).filter(({ c }) => choiceOpen(s, c));

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [path.length, done]);

  const pick = (i: number) => {
    const c = choices![i];
    const next = [...path, i];
    setPath(next);
    if (!c.next) dispatch({ type: 'talk', talkId: t.id, path: next });
  };

  return (
    <div data-testid="talk">
      <div className="flex items-center gap-3 border-b border-white/10 p-4" style={{ background: `linear-gradient(90deg, color-mix(in srgb, ${w.color} 22%, transparent), transparent)` }}>
        <Portrait sc={sc} t={t} s={s} className="h-16 w-16" />
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-black tracking-[0.2em] text-lamp-dim">🗣 면담 · DAY {s.day}</div>
          <div className="flex items-center gap-1.5">
            <span className="rounded px-1 text-xs font-black text-white" style={{ background: w.color }}>{w.org}</span>
            <b className="text-lg text-paper">{t.who.title}</b>
          </div>
          <div className="text-xs text-ink-300">{t.topic}</div>
        </div>
      </div>
      {bill && (
        <button onClick={() => useGame.getState().openBill(bill.id)} className="flex min-h-11 w-full items-center gap-2 border-b border-white/5 bg-black/30 px-4 text-left text-xs text-ink-300 hover:text-paper" data-testid="talk-bill">
          📖 <b className="text-paper">{bill.title}</b> — 무슨 법안인지 설명 보기 ▸
        </button>
      )}
      <div ref={scroller} className="max-h-[46vh] space-y-2.5 overflow-y-auto p-4">
        <AnimatePresence initial={false}>
          {bubbles.map((b, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: b.from === 'npc' ? 0.15 + (i % 3) * 0.25 : 0 }}
              className={`flex ${b.from === 'me' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-[15px] leading-relaxed ${b.from === 'me' ? 'rounded-br-sm text-white' : 'rounded-bl-sm bg-black/40 text-paper'} ${b.tone === 'good' ? 'ring-1 ring-good/60' : b.tone === 'bad' ? 'ring-1 ring-bad/60' : ''}`}
                style={b.from === 'me' ? { background: `color-mix(in srgb, ${myColor} 70%, #000)` } : undefined}
              >
                <div className="mb-0.5 text-[12px] font-black opacity-70">{b.from === 'me' ? `나 · ${me.role?.title ?? me.title}` : t.who.title}</div>
                {b.text}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <div className="border-t border-white/10 bg-black/20 p-4">
        {done ? (
          <>
            {result.rows.length > 0 ? (
              <ChangeRows rows={result.rows} color={myColor} rival={s.parties[otherSide(s.playerSide)].color} />
            ) : (
              <p className="text-center text-sm text-ink-400">당장 바뀐 수치는 없습니다.</p>
            )}
            <Button className="mt-4 w-full" shine color={myColor} data-testid="talk-done" onClick={() => close(undefined)}>대화 마치기 ▶</Button>
          </>
        ) : (
          <>
            <div className="mb-2 text-xs font-black text-ink-400">💬 뭐라고 답할까요?</div>
            <div className="space-y-2">
              {open.map(({ c, i }) => {
                const chips = choiceChips(sc, s, c);
                return (
                  <motion.button
                    key={`${path.length}-${i}`}
                    data-say={i}
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.5 + i * 0.08 }}
                    onClick={() => pick(i)}
                    className="flex min-h-12 w-full flex-col items-start gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:-translate-x-1 hover:border-lamp/60 hover:bg-white/[0.07]"
                  >
                    <span className="font-bold text-paper">“{c.label}”</span>
                    {c.next ? (
                      <span className="text-xs font-bold text-lamp-dim">… 대화가 이어집니다</span>
                    ) : (
                      <>
                        {c.odds !== undefined && <span className="text-xs font-black text-lamp">성공 확률 {Math.round(c.odds * 100)}%</span>}
                        <EffectChips chips={chips.ok} />
                        {chips.fail && chips.fail.length > 0 && (
                          <span className="flex flex-wrap items-center gap-1 text-[12px] text-ink-400">실패하면 <EffectChips chips={chips.fail} /></span>
                        )}
                      </>
                    )}
                  </motion.button>
                );
              })}
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 text-xs text-ink-400">
              <span className="flex items-center gap-1">{sc.clock ? '시간' : '행동력'} <CostTag sc={sc} s={s} apCost={t.apCost} cost={sc.clock && s.clock ? talkCost(sc, s, t) : undefined} color={myColor} /> — {booked ? `마지막 대답을 고를 때 섭외 통화에 씁니다. 본 약속은 ${hhmm(t.at!)}부터 ${duration(t.atMinutes ?? 60)}` : '마지막 대답을 고를 때 씁니다'}</span>
              <button className="min-h-11 rounded-lg px-3 font-bold text-ink-300 hover:text-paper" onClick={() => close(undefined)}>나중에 ✕</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
