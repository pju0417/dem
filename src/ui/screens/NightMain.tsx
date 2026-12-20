import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { getScenario } from '../../data/scenarios';
import { beatBody, beatChoices, clockLabel, nightEnd, playerRole, nightActions, nightCooling, waitLabel, nightWaitMinutes, nightLevers, nightOdds, nightPickChips, optionOpen, optionScale, presentOf, type Effect, type NightAction, type NightChip, type NightConfig } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { identity, roleColor } from '../identity';
import { Hemicycle } from '../components/Hemicycle';
import { Button, ConfirmModal, Modal, Panel, SectionTitle } from '../components/common';
import { GlossaryButton, GlossaryModal } from '../components/Modes';
import { SavesButton } from '../components/Saves';
import { HelpModal } from '../components/Guide';
import { BgmToggle } from '../audio/Bgm';
import { markShown, nightShot, notShown, VoteScene } from '../components/VoteScene';

type Tab = 'act' | 'status';

/** 시계 모드 메인 — 시계가 흐르는 하룻밤 */
export function NightMain() {
  const { game: s, scenarioId, mode, dispatch, goTitle, openTutorial, tutorialOpen } = useGame();
  const sc = getScenario(scenarioId, mode);
  const cfg = sc.night!;
  const [tab, setTab] = useState<Tab>('act');
  const [confirm, setConfirm] = useState<NightAction | null>(null);
  const [pick, setPick] = useState<NightAction | null>(null);
  const [quit, setQuit] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  // 방금 한 행동 이후 쌓인 기록·고른 것 — 「방금 한 일」
  const since = useRef(0);
  const sincePick = useRef(0);
  // 해제 결의안 표결 장면 — 표결이 성립한 순간 한 번(불러온 판이 이미 표결 뒤면 다시 틀지 않는다)
  const [voteSeen, setVoteSeen] = useState(() => !!s?.night?.vote);
  if (!s?.night) return null;
  const n = s.night;
  const color = roleColor(sc, playerRole(sc, s), s.playerSide);
  const who = identity(sc, s);
  const place = cfg.places.find((p) => p.id === n.place)!;
  const actions = nightActions(sc, s);
  const cooling = nightCooling(sc, s);
  const pendingBeat = n.pending.length ? cfg.beats.find((b) => b.id === n.pending[0]) : undefined;
  const fog = !!sc.difficulty?.nightFog;
  const justPicked = (n.picks ?? []).slice(sincePick.current);
  // 내 선택의 결과는 위 카드가 보여 주니, 여기엔 그 사이 바깥에서 일어난 일만
  const recent = s.log.slice(since.current).filter((l) => l.at !== undefined && l.side !== s.playerSide);
  const deadline = nightEnd(cfg, s);

  const run = (fn: () => void) => {
    since.current = s.log.length;
    sincePick.current = n.picks?.length ?? 0;
    fn();
    setTab('act');
  };
  const act = (a: NightAction) => (a.outOfProcedure ? setConfirm(a) : a.options ? setPick(a) : run(() => dispatch({ type: 'nightAct', actionId: a.id })));

  const tabs: { id: Tab; label: string }[] = [
    { id: 'act', label: '🕯 행동' },
    { id: 'status', label: '🏛 상황' },
  ];

  const voteShots = voteSeen ? [] : notShown(s, [nightShot(sc, s)]);
  return (
    <div className="relative flex h-[100dvh] flex-col overflow-hidden">
      <AnimatePresence>
        {voteShots.length > 0 && (
          <VoteScene
            shots={voteShots}
            onDone={() => {
              markShown(s, voteShots);
              setVoteSeen(true);
            }}
          />
        )}
      </AnimatePresence>
      {/* 머리 — 시계 */}
      <header className="z-30 shrink-0 border-b border-white/10 bg-ink-950">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
          <button className="btn-ghost min-h-11 min-w-11 shrink-0 px-3 text-sm" aria-label="나가기" onClick={() => setQuit(true)}>←<span className="hidden sm:inline"> 나가기</span></button>
          <div className="min-w-0 flex-1">
            <div className="hidden truncate text-xs font-black tracking-[0.2em] text-lamp-dim sm:block">{sc.title}</div>
            <div className="line-clamp-2 text-[13px] font-bold leading-snug sm:truncate sm:text-sm" style={{ color: color }}>
              {who.title}{who.name ? ` ${who.name}` : ''}
            </div>
          </div>
          <div className="text-right">
            <motion.div
              key={n.clock}
              initial={{ opacity: 0.4, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="font-mono text-2xl font-black tabular-nums text-lamp min-[375px]:text-3xl sm:text-4xl"
              data-testid="night-clock"
              style={{ textShadow: '0 0 18px rgb(242 223 167 / 0.35)' }}
            >
              {clockLabel(cfg, n.clock)}
            </motion.div>
            <div className="text-[12px] font-bold text-ink-400">마감 {deadline}</div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <GlossaryButton sc={sc} className="hidden sm:flex" />
            <button onClick={() => setLogOpen(true)} aria-label="오늘 밤의 기록" data-testid="night-log-open" className="hidden h-11 sm:flex min-w-11 items-center justify-center gap-1 rounded-full border border-white/15 bg-black/40 px-3 text-sm font-black text-lamp hover:border-lamp/60">🕰<span>기록</span></button>
            <BgmToggle className="hidden h-11 w-11 sm:flex" />
            <SavesButton className="flex" />
            {sc.tutorial && (
              <button onClick={openTutorial} aria-label="도움말" data-testid="help" className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/40 text-lg font-black text-lamp hover:border-lamp/60">?</button>
            )}
          </div>
        </div>
        {/* 태블릿·폰: 탭 */}
        <div className="mx-auto flex max-w-6xl gap-1 px-3 pb-2 lg:hidden">
        <nav className="grid flex-1 grid-cols-2 gap-1" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`min-h-11 rounded-lg text-sm font-black transition ${tab === t.id ? 'bg-lamp/15 text-lamp' : 'text-ink-400'}`}
            >
              {t.label}
            </button>
          ))}
        </nav>
          {/* 폰에서는 머리가 좁아 기록 단추를 탭 줄에 둔다 */}
          <BgmToggle className="flex min-h-11 min-w-11 rounded-lg border-0 bg-transparent sm:hidden" />
          <button onClick={() => setLogOpen(true)} aria-label="오늘 밤의 기록" data-testid="night-log-open-tab" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-sm font-black text-ink-400 hover:text-lamp sm:hidden">🕰</button>
        </div>
      </header>

      <div className="mx-auto grid min-h-0 w-full max-w-6xl flex-1 grid-rows-[minmax(0,1fr)] gap-4 px-4 lg:grid-cols-[19rem_1fr]">
        {/* 왼쪽 — 상황 */}
        <aside className={`${tab === 'status' ? 'block' : 'hidden'} min-h-0 space-y-4 overflow-y-auto overscroll-contain py-4 lg:block`} data-testid="col-status">
          <StatusPanel />
        </aside>

        {/* 가운데 — 장소와 행동 */}
        <main className={`${tab === 'act' ? 'block' : 'hidden'} min-h-0 min-w-0 space-y-4 overflow-y-auto overscroll-contain py-4 lg:block`} data-testid="col-act">
          <Panel className="overflow-hidden">
            <Art id={`${sc.id}/place-${place.id}`} tint={color} glyph={place.glyph} size="1200×500" className="aspect-[2/1] w-full min-[375px]:aspect-[5/2] sm:aspect-[3/1] lg:aspect-[4/1]">
              <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-ink-900/30 to-transparent" />
              <div className="absolute bottom-3 left-4 right-4">
                <div className="text-xs font-black tracking-[0.25em] text-lamp-dim">지금 있는 곳</div>
                <h1 className="text-2xl font-black text-paper sm:text-3xl" style={{ textShadow: '0 2px 10px rgb(0 0 0 / 0.8)' }}>
                  {place.glyph} {place.label}
                </h1>
                <p className="mt-0.5 line-clamp-3 text-sm leading-snug text-ink-300 sm:line-clamp-2">{place.blurb}</p>
              </div>
            </Art>
          </Panel>

          {/* 방금 한 일 — 내가 고른 것이 무엇을 움직였는지, 그리고 그 사이 바깥에서 일어난 일 */}
          {(justPicked.length > 0 || recent.length > 0) && (
            <div data-testid="night-recent"><Panel className="p-4">
              <SectionTitle>방금</SectionTitle>
              <ul className="mt-2 space-y-2">
                {justPicked.map((p, i) => {
                  const chips = nightPickChips(cfg, s, p.deltas);
                  return (
                    <motion.li key={`p${sincePick.current}-${i}`} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} data-testid="night-pick">
                      <div className={`text-sm font-bold ${p.line ? 'text-bad' : 'text-paper'}`}>
                        <span className="mr-2 font-mono text-xs font-black text-lamp-dim">{clockLabel(cfg, p.at)}</span>
                        {p.label.replace(/^\[[^\]]*\] /, '')}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1 pl-12">
                        {!p.ok ? (
                          <span className="rounded-md border border-bad/30 bg-bad/10 px-1.5 py-0.5 text-[12px] font-bold text-bad">뜻대로 되지 않음</span>
                        ) : chips.length ? (
                          <PickChips chips={chips} fog={fog} />
                        ) : (
                          <span className="text-[12px] font-bold text-ink-400">눈에 띄는 변화 없음</span>
                        )}
                      </div>
                    </motion.li>
                  );
                })}
                {recent.slice(-3).map((l, i) => (
                  <motion.li
                    key={`${since.current}-${i}`}
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.1 + i * 0.05 }}
                    className={`text-sm ${l.tone === 'bad' ? 'text-bad' : l.tone === 'good' ? 'text-good' : 'text-ink-300'}`}
                  >
                    <span className="mr-2 font-mono text-xs font-black text-lamp-dim">{clockLabel(cfg, l.at!)}</span>{l.text}
                  </motion.li>
                ))}
              </ul>
            </Panel></div>
          )}

          <section>
            <SectionTitle>무엇을 하겠습니까?</SectionTitle>
            <div className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="night-actions">
              {actions.map((a) => (
                <ActionCard key={a.id} a={a} odds={nightOdds(a, n)} color={color} onPick={() => act(a)} chips={sc.forceEffects ? trackChips(cfg, a.effects) : undefined} fog={fog} />
              ))}
            </div>
            {cooling.length > 0 && (
              <p className="mt-3 text-xs leading-relaxed text-ink-400" data-testid="night-cooling">
                <b className="text-ink-300">잠시 뒤 다시</b>{' '}
                {cooling.map(({ action: a, at }) => `${a.label} ${clockLabel(cfg, at)}`).join(' · ')}
              </p>
            )}
            <Button variant="ghost" className="mt-3 w-full" data-testid="night-wait" onClick={() => run(() => dispatch({ type: 'nightWait' }))}>
              ⏳ {waitLabel(cfg, n)} <span className="ml-1 text-ink-400">({nightWaitMinutes(sc, s)}분)</span>
            </Button>
          </section>
        </main>

      </div>

      {/* 오늘 밤의 기록 — 한 화면에 늘 띄우지 않고 필요할 때 연다 */}
      <Modal open={logOpen} flush>
        <div className="p-5 sm:p-6" data-testid="night-log">
          <SectionTitle>오늘 밤의 기록</SectionTitle>
          <ol className="mt-3 max-h-[60vh] space-y-1.5 overflow-y-auto border-l-2 border-lamp/30 pl-3 text-sm">
            {[...s.log].reverse().filter((l) => l.at !== undefined).map((l, i) => (
              <li key={i} className={l.tone === 'bad' ? 'text-bad' : l.tone === 'good' ? 'text-good' : l.side === s.playerSide ? 'text-paper' : 'text-ink-300'}>
                <span className="mr-2 font-mono text-xs font-black text-lamp-dim">{clockLabel(cfg, l.at!)}</span>{l.text}
              </li>
            ))}
          </ol>
          <Button variant="ghost" className="mt-3 w-full" onClick={() => setLogOpen(false)}>닫기</Button>
        </div>
      </Modal>

      {/* 장면 — 시계가 멈추고 묻는다 */}
      {/* 학생용 첫 도움말이 떠 있으면 장면은 그 뒤에 — 두 창이 포개지지 않게 */}
      <Modal open={!!pendingBeat && !tutorialOpen} wide flush>
        {pendingBeat && (
          <div data-testid="night-beat">
            <Art id={`${sc.id}/beat-${pendingBeat.id}`} tint={pendingBeat.breaking ? '#8a2f3d' : color} size="1200×600" className="aspect-[2/1] w-full">
              <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-ink-900/20 to-transparent" />
              <div className="absolute left-4 top-3 rounded-full bg-black/70 px-2.5 py-1 font-mono text-sm font-black text-lamp">
                {clockLabel(cfg, n.clock)}
              </div>
            </Art>
            <div className="p-5 sm:p-6">
              {pendingBeat.breaking && <p className="text-xs font-black tracking-[0.25em] text-bad">속보</p>}
              <h2 className="text-2xl font-black text-paper">{pendingBeat.title}</h2>
              <p className="mt-2 whitespace-pre-line leading-relaxed text-ink-300">{beatBody(pendingBeat, s.playerSide, s.playerRole)}</p>
              <div className="mt-5 grid gap-2">
                {beatChoices(pendingBeat, s).map((c, i) => (
                  <button
                    key={i}
                    data-testid={`beat-choice-${i}`}
                    onClick={() => run(() => dispatch({ type: 'nightChoose', index: i }))}
                    className={`flex min-h-12 items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left font-bold transition hover:-translate-y-0.5 ${
                      c.outOfProcedure ? 'border-bad/60 bg-bad/10 text-bad' : 'border-white/15 bg-white/5 text-paper hover:border-lamp/50'
                    }`}
                  >
                    <span>
                      {c.label}
                      {sc.forceEffects && <Chips chips={trackChips(cfg, c.effects)} />}
                    </span>
                    {!!c.minutes && <span className="shrink-0 text-xs font-black text-ink-400">⏱ {c.minutes}분</span>}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* 고를 거리 — 예: SNS에 무엇을 올릴까 */}
      <Modal open={!!pick}>
        {pick && (
          <div className="p-5 sm:p-6" data-testid="night-options">
            <h2 className="text-xl font-black text-paper">{pick.label}</h2>
            <p className="mt-1 text-sm text-ink-300">{pick.description}</p>
            <div className="mt-4 grid gap-2">
              {pick.options!.map((o, i) => {
                if (!optionOpen(pick, i, s)) return null;
                const odds = nightOdds(o, n);
                const faded = optionScale(pick, i, n) < 1;
                // S04와 같은 말 — 이 말을 지금 여론이 반기는지(여론 트랙이 보이는 역할만)
                const voiceTrack = cfg.reaction && cfg.tracks.find((t) => t.id === cfg.reaction!.track);
                const voice = !sc.difficulty?.nightFog && voiceTrack && !voiceTrack.hidden && (!voiceTrack.roles || (!!s.playerRole && voiceTrack.roles.includes(s.playerRole))) ? o.effects.find((e) => e.path === `night.tracks.${cfg.reaction!.track}`)?.delta : undefined;
                return (
                  <button
                    key={i}
                    data-testid={`night-option-${i}`}
                    onClick={() => {
                      setPick(null);
                      run(() => dispatch({ type: 'nightAct', actionId: pick.id, option: i }));
                    }}
                    className="flex min-h-12 flex-col gap-0.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-left transition hover:-translate-y-0.5 hover:border-lamp/50"
                  >
                    <span className="font-bold text-paper">{o.label}</span>
                    {o.description && <span className="text-xs text-ink-300">{o.description}</span>}
                    {typeof voice === 'number' && voice !== 0 && (
                      <span className={`mt-1 w-fit rounded-md border px-1.5 py-0.5 text-[12px] font-bold ${voice > 0 ? 'border-good/30 bg-good/10 text-good' : 'border-bad/30 bg-bad/10 text-bad'}`} data-testid="night-option-mood">
                        🧭 {voice > 0 ? '지금 여론이 반긴다' : '지금 여론이 꺼린다'}
                      </span>
                    )}
                    {sc.forceEffects && <Chips chips={trackChips(cfg, o.effects)} />}
                    {(o.odds !== undefined || faded) && (
                      <span className="text-xs font-bold text-ink-400">
                        {o.odds !== undefined && <>반응을 얻을 가능성 <b className={oddsLabel(odds).cls}>{oddsLabel(odds).text}</b> {!sc.difficulty?.nightFog && <span className="tabular-nums">({Math.round(odds * 100)}%)</span>}</>}
                        {faded && <span className="text-lamp-dim">{o.odds !== undefined ? ' · ' : ''}또 같은 말 — 반응이 덜하다</span>}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <Button variant="ghost" className="mt-3 w-full" onClick={() => setPick(null)}>그만둔다</Button>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={!!confirm}
        danger
        title={confirm?.label.replace('⚠ ', '') ?? ''}
        body={<>절차 밖의 길입니다. 어느 편이든 같은 무게로 기록에 남고, 쓰는 순간 결말이 달라집니다. 그래도 하시겠습니까?</>}
        confirmLabel="그래도 한다"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const a = confirm;
          setConfirm(null);
          if (a) run(() => dispatch({ type: 'nightAct', actionId: a.id }));
        }}
      />
      {/* 저장·나가기는 머리 줄에 늘 있으니 도움말 창에서는 뺀다 — 좁은 폰에서 창이 넘치지 않게 */}
      {sc.tutorial && <HelpModal sc={sc} s={s} />}
      <GlossaryModal sc={sc} />
      <ConfirmModal
        open={quit}
        title="첫 화면으로 나갈까요?"
        body="진행 상황은 저장되어 「이어하기」로 돌아올 수 있습니다."
        confirmLabel="나가기"
        onCancel={() => setQuit(false)}
        onConfirm={goTitle}
      />
    </div>
  );
}

function oddsLabel(p: number) {
  if (p >= 0.85) return { text: '거의 확실', cls: 'text-good' };
  if (p >= 0.6) return { text: '해볼 만함', cls: 'text-paper' };
  if (p >= 0.4) return { text: '반반', cls: 'text-lamp' };
  return { text: '어려움', cls: 'text-bad' };
}

/** 학생용 — 행동·선택이 밤의 흐름을 어떻게 바꾸는지 (숨긴 트랙은 빼고) */
type TrackChip = { label: string; delta: number; good: boolean };
function trackChips(cfg: NightConfig, effects: Effect[]): TrackChip[] {
  const out: TrackChip[] = [];
  for (const e of effects) {
    const m = /^night\.tracks\.(\w+)$/.exec(e.path);
    const t = m && cfg.tracks.find((x) => x.id === m[1]);
    if (!t || t.hidden || !e.delta) continue;
    out.push({ label: t.label.replace(/^본회의장 — /, ''), delta: e.delta, good: (e.delta > 0) !== !!t.bad });
  }
  return out;
}

function Chips({ chips }: { chips: TrackChip[] }) {
  if (!chips.length) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {chips.map((c, i) => (
        <span key={i} className={`rounded-md border px-1.5 py-0.5 text-[12px] font-bold ${c.good ? 'border-good/30 bg-good/10 text-good' : 'border-bad/30 bg-bad/10 text-bad'}`}>
          {c.label} <b className="tabular-nums">{c.delta > 0 ? `+${c.delta}` : `−${-c.delta}`}</b>
        </span>
      ))}
    </span>
  );
}

/** 방금 고른 것이 움직인 것 — 심화(fog)에서는 숫자 대신 ▲▼ */
function PickChips({ chips, fog }: { chips: NightChip[]; fog?: boolean }) {
  return (
    <>
      {chips.map((c) => (
        <span key={c.id} className={`rounded-md border px-1.5 py-0.5 text-[12px] font-bold ${c.good ? 'border-good/30 bg-good/10 text-good' : 'border-bad/30 bg-bad/10 text-bad'}`}>
          {c.label}{' '}
          <b className="tabular-nums">{fog ? (c.delta > 0 ? '▲' : '▼') : `${c.delta > 0 ? '+' : '−'}${Math.abs(c.delta)}${c.unit === '명' ? '명' : ''}`}</b>
        </span>
      ))}
    </>
  );
}

/** 심화(nightFog) — 숫자 대신 말로 */
function fogWord(pct: number) {
  return pct < 15 ? '거의 없음' : pct < 35 ? '낮음' : pct < 60 ? '중간' : pct < 85 ? '높음' : '아주 높음';
}

function ActionCard({ a, odds, color, onPick, chips, fog }: { a: NightAction; odds: number; color: string; onPick: () => void; chips?: TrackChip[]; fog?: boolean }) {
  const risky = a.odds !== undefined;
  const o = oddsLabel(odds);
  return (
    // 자리 이동(layout) 애니메이션은 쓰지 않는다 — 카드 목록이 바뀔 때 옛 자리에서 미끄러져 와 서로 겹쳐 보였다.
    // 새 카드는 제자리에서 흐려졌다 나타나기만 한다. 떠오르는 효과는 CSS transform과 부딪히지 않게 motion으로.
    <motion.button
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
      whileHover={{ y: -2 }}
      data-action={a.id}
      onClick={onPick}
      className={`panel flex min-h-16 flex-col gap-1 p-4 text-left transition-colors ${a.outOfProcedure ? 'border-bad/50' : ''}`}
      style={a.outOfProcedure ? { background: 'linear-gradient(180deg, rgb(224 87 107 / 0.12), transparent)' } : { boxShadow: `inset 3px 0 0 ${color}` }}
    >
      <div className="flex items-start justify-between gap-2">
        <span className={`font-black leading-snug ${a.outOfProcedure ? 'text-bad' : 'text-paper'}`}>{a.label}</span>
        <span className="shrink-0 rounded-md bg-black/40 px-1.5 py-0.5 font-mono text-xs font-black text-lamp">⏱ {a.minutes}분</span>
      </div>
      {/* 카드에는 한 줄만 — 긴 설명은 고를 거리 창에서 */}
      <p className="line-clamp-1 text-xs leading-relaxed text-ink-300" title={a.description}>{a.brief ?? a.description}</p>
      {chips && <Chips chips={chips} />}
      {risky && (
        <p className="mt-auto pt-1 text-xs font-bold text-ink-400">
          성공 가능성 <b className={o.cls}>{o.text}</b> {!fog && <span className="tabular-nums">({Math.round(odds * 100)}%)</span>}
        </p>
      )}
    </motion.button>
  );
}

/** 왼쪽 — 본회의장 의석과 밤의 흐름 */
function StatusPanel() {
  const { game: s, scenarioId, mode } = useGame();
  const sc = getScenario(scenarioId, mode);
  const cfg = sc.night!;
  const n = s!.night!;
  const fog = !!sc.difficulty?.nightFog;
  const present = presentOf(cfg, n);
  const ruling = s!.parties.ruling;
  const opp = s!.parties.opposition;
  // 범례 이름은 트랙 이름에서 — 학생용은 「야당 쪽」「여당」, 기본은 「야권」「새솔당」
  const seatName = (id: string, fallback: string) => cfg.tracks.find((t) => t.id === id)?.label.replace(/^본회의장 — /, '').replace(/ 의원$/, '') ?? fallback;
  const oppName = seatName('members', '야권');
  const rulingName = seatName('rulingIn', ruling.name);
  const groups = useMemo(() => {
    const r = Math.floor(n.tracks.rulingIn ?? 0);
    const m = Math.floor(n.tracks.members ?? 0);
    return [
      { key: 'r', color: ruling.color, seats: r, label: rulingName },
      { key: 'e', color: '#2a303b', seats: Math.max(0, sc.totalSeats - r - m), label: '빈자리' },
      { key: 'm', color: opp.color, seats: m, label: oppName },
    ];
  }, [n.tracks.rulingIn, n.tracks.members, ruling, opp, sc.totalSeats, rulingName, oppName]);
  const bars = cfg.tracks.filter((t) => !t.hidden && !cfg.vote.present.includes(t.id) && (!t.roles || (!!s!.playerRole && t.roles.includes(s!.playerRole))));
  // 내 행동·선택으로 움직일 수 있는 흐름은 설명까지, 나머지는 막대만 작게 — 역할마다 손에 쥔 것이 다르다
  const levers = nightLevers(sc, s!);
  const mine = bars.filter((t) => levers.has(t.id));
  const watch = bars.filter((t) => !levers.has(t.id));
  const tone = (t: (typeof bars)[number]) => {
    const pct = Math.round(((n.tracks[t.id] ?? 0) / t.max) * 100);
    return { pct, color: t.bad ? (pct >= 70 ? '#e0576b' : '#f0a35e') : '#4fbf8f' };
  };

  return (
    <>
      <Panel ornate className="p-4">
        <SectionTitle>본회의장</SectionTitle>
        <Hemicycle
          groups={groups}
          thresholds={[{ at: cfg.vote.needed, label: `${cfg.vote.needed}` }]}
          center={{ value: present, caption: `재석 / 필요 ${cfg.vote.needed}`, color: present >= cfg.vote.needed ? '#4fbf8f' : undefined }}
          className="mt-2"
        />
        <p className="text-center text-sm font-bold text-ink-300" data-testid="night-present">
          {n.vote ? `${clockLabel(cfg, n.votedAt!)} 가결 — 재석 ${n.vote.yes}` : present >= cfg.vote.needed ? '과반이 모였다' : `과반까지 ${cfg.vote.needed - present}명`}
        </p>
        <div className="mt-2 flex justify-center gap-4 text-xs text-ink-300">
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: opp.color }} />{oppName} {Math.floor(n.tracks.members ?? 0)}</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: ruling.color }} />{rulingName} {Math.floor(n.tracks.rulingIn ?? 0)}</span>
        </div>
      </Panel>
      <Panel className="space-y-3 p-4">
        <SectionTitle>밤의 흐름</SectionTitle>
        {mine.map((t) => {
          const v = n.tracks[t.id] ?? 0;
          const { pct, color } = tone(t);
          return (
            <div key={t.id} data-track={t.id}>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-bold text-paper">{t.label}</span>
                <span className="font-mono text-xs font-black tabular-nums" style={{ color }}>{fog ? fogWord(pct) : `${Math.floor(v)}${t.unit ?? ''}`}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10">
                <motion.div className="h-full rounded-full" style={{ background: color }} animate={{ width: `${pct}%` }} transition={{ type: 'spring', stiffness: 80, damping: 20 }} />
              </div>
            </div>
          );
        })}
        {/* 설명과 내 손 밖의 흐름은 접어 둔다 — 늘 보이는 건 내가 움직일 수 있는 막대만 */}
        <details className="group border-t border-white/10 pt-2.5" data-testid="night-more">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-xs font-black text-ink-400 hover:text-lamp">
            <span>막대 설명{watch.length ? ` · 내 손 밖의 흐름 ${watch.length}개` : ''}</span>
            <span className="transition group-open:rotate-180">▾</span>
          </summary>
          <ul className="mt-1 space-y-1.5 text-[12px] leading-snug text-ink-400">
            {mine.map((t) => (
              <li key={t.id}><b className="text-ink-300">{t.label}</b> — {t.desc}</li>
            ))}
          </ul>
        {watch.length > 0 && (
          <div className="mt-3 space-y-1.5" data-testid="night-watch">
            <div className="text-[11px] font-black tracking-[0.14em] text-ink-400">지켜볼 흐름 — 내 손 밖</div>
            {watch.map((t) => {
              const { pct, color } = tone(t);
              return (
                <div key={t.id} className="flex items-center gap-2 text-xs" data-track={t.id} title={t.desc}>
                  <span className="w-24 shrink-0 truncate font-bold text-ink-300">{t.label}</span>
                  <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/10">
                    <motion.div className="h-full rounded-full" style={{ background: color }} animate={{ width: `${pct}%` }} transition={{ type: 'spring', stiffness: 80, damping: 20 }} />
                  </div>
                  <span className={`${fog ? 'w-14' : 'w-8'} shrink-0 text-right font-mono font-black tabular-nums`} style={{ color }}>{fog ? fogWord(pct) : `${Math.floor(n.tracks[t.id] ?? 0)}${t.unit ?? ''}`}</span>
                </div>
              );
            })}
          </div>
        )}
        </details>
      </Panel>
    </>
  );
}
