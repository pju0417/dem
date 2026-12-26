/**
 * 장면 진행 화면 — 판세 한 줄과 지금 장면 하나만 보여 준다. 선택지를 고르면 묶인 행동이 실행된다.
 * 장면 글은 시나리오 JSON(`scenes`)에, 숫자를 끼우는 틀만 여기에.
 */
import { useState, type CSSProperties, type ReactNode } from 'react';
import { fillScene, menuDay, sceneFacts, sceneIntro, sceneMenu, sceneNow, sceneStep, STAGE_WORD, type GameState, type MenuScene, type Scenario, type SceneLine } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { identity } from '../identity';
import { CaseSteps } from './ImpeachCase';
import { ChangeRows } from './Guide';
import { Panel } from './common';

/** 탄핵소추 판세 한 줄 — 지금 단계와 모자란 표, 남은 시간 */
function CaseHeadline({ sc, s }: { sc: Scenario; s: GameState }) {
  const cfg = sc.impeachCase;
  const st = s.impeachCase;
  if (!cfg || !st) return null;
  const f = sceneFacts(sc, s) as Record<string, number | boolean>;
  const yes = f.yes as number;
  const needed = f.needed as number;
  const gap = f.gap as number;
  const voting = st.stage === 'draft' || st.stage === 'filed';
  const head =
    st.stage === 'draft' ? `발의 전 — 사유 ${f.grounds}가지`
      : st.stage === 'filed' ? (gap > 0 ? `가결까지 ${gap}표 부족` : `가결선을 ${f.over}표 넘김`)
      : `탄핵소추안 — ${STAGE_WORD[st.stage]}`;
  const sub =
    st.stage === 'draft' ? (s.day < cfg.fileFrom ? `발의는 ${cfg.fileFrom}일째부터 ${cfg.fileTo}일째까지` : s.day <= cfg.fileTo ? `발의 기한 ${cfg.fileTo}일째 — 오늘 포함 ${cfg.fileTo - s.day + 1}일 남음` : '발의 기한이 지났습니다')
      : st.stage === 'filed' ? (st.callTonight ? '오늘 밤 표결합니다 — 결과는 내일 아침' : f.window ? `표결 기한 — 오늘 포함 ${f.nights}일 밤 남음` : '표결은 내일 밤부터 할 수 있습니다')
      : sc.election && s.day <= sc.election.day ? `총선 ${sc.election.day}일째 밤 · 헌재 결정 ${cfg.court.day}일째 밤`
      : `헌재 결정 ${cfg.court.day}일째 밤`;
  const tone = st.stage === 'filed' ? (gap > 0 ? 'text-bad' : 'text-good') : 'text-lamp';
  const pct = (n: number) => `${Math.min(100, (n / sc.totalSeats) * 100)}%`;
  return (
    <Panel className="p-4" ornate>
      <div className="text-[12px] font-black tracking-[0.14em] text-lamp-dim">⚖ {cfg.office} 탄핵소추안</div>
      <div className={`mt-1 text-2xl font-black leading-tight ${tone}`} data-testid="scene-headline">{head}</div>
      <div className="mt-1 text-sm text-ink-300">{sub}</div>
      {voting && (
        <div className="mt-3">
          <div className="flex items-baseline justify-between text-xs font-bold text-ink-300">
            <span>예상 찬성 <b className="text-base tabular-nums text-paper">{yes}</b>표</span>
            <span>가결선 <b className="tabular-nums text-paper">{needed}</b>표</span>
          </div>
          <div className="relative mt-1 h-3 rounded-full bg-white/10">
            <div className={`h-3 rounded-full ${yes >= needed ? 'bg-good' : 'bg-lamp'}`} style={{ width: pct(yes) }} />
            <div className="absolute -top-1 h-5 w-0.5 bg-paper" style={{ left: pct(needed) }} />
          </div>
        </div>
      )}
      <CaseSteps sc={sc} s={s} />
    </Panel>
  );
}

/** 판세 한 줄 (역할극 화면) — 이야기를 가리지 않게 작게 */
function CaseLine({ sc, s }: { sc: Scenario; s: GameState }) {
  const st = s.impeachCase;
  if (!sc.impeachCase || !st) return null;
  const f = sceneFacts(sc, s) as Record<string, number | boolean>;
  const live = st.stage === 'draft' || st.stage === 'filed';
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full border border-white/10 bg-black/40 px-4 py-2 text-xs font-bold text-ink-300" data-testid="scene-headline">
      <span className="text-lamp">⚖ {st.stage === 'draft' ? `발의 전 · 사유 ${f.grounds}가지` : STAGE_WORD[st.stage]}</span>
      {live && <span>예상 찬성 <b className={`tabular-nums ${(f.gap as number) > 0 ? 'text-paper' : 'text-good'}`}>{f.yes as number}</b> / 가결선 <b className="tabular-nums text-paper">{f.needed as number}</b></span>}
      {st.stage === 'filed' && (st.callTonight ? <span>오늘 밤 표결</span> : f.window ? <span>남은 밤 {f.nights as number}</span> : null)}
    </div>
  );
}

/** 대화·지문 한 줄씩 */
function Lines({ lines, facts, color }: { lines: SceneLine[]; facts: Record<string, unknown>; color: string }) {
  return (
    <div className="space-y-3">
      {lines.map((l, i) => l.who ? (
        <p key={i} className="text-[15px] leading-relaxed text-paper">
          <b className="mr-1.5 text-sm" style={{ color }}>{l.who}</b>“{fillScene(l.text, facts as never)}”
        </p>
      ) : (
        <p key={i} className="text-sm italic leading-relaxed text-ink-300">{fillScene(l.text, facts as never)}</p>
      ))}
    </div>
  );
}

const tokens = (n: number) => (n > 0 ? '◆'.repeat(n) : '—');

/** 역할극 화면 — 하루의 지문, 갈 곳 고르기, 대화, 반응. 행동력이 남는 동안 여러 곳에 갈 수 있다. */
function RolePlay({ sc, s, end, onDetail }: { sc: Scenario; s: GameState; end: ReactNode; onDetail: () => void }) {
  const dispatch = useGame((x) => x.dispatch);
  const result = useGame((x) => x.result);
  const dismiss = useGame((x) => x.dismissResult);
  const [open, setOpen] = useState<MenuScene | undefined>();
  const color = s.parties[s.playerSide].color;
  const menu = sceneMenu(sc, s);
  const after = result?.inline ? result : undefined;
  const live = open && !after ? menu.find((m) => m.scene.id === open.scene.id) : undefined;
  const shown = after ? open : live;
  const back = () => { dismiss(); setOpen(undefined); };

  return (
    <div className="mx-auto w-full max-w-xl space-y-3 px-4 py-3" data-testid="scene-view">
      <CaseLine sc={sc} s={s} />
      {shown ? (
        <Panel className="p-4" ornate data-testid="scene">
          {shown.scene.place && <div className="text-[12px] font-black tracking-[0.14em] text-lamp-dim">{shown.scene.place}</div>}
          <h2 className="mt-0.5 text-xl font-black leading-tight">{fillScene(shown.scene.title, shown.facts)}</h2>
          <div className="mt-3"><Lines lines={shown.scene.lines ?? []} facts={shown.facts} color={color} /></div>
          {after ? (
            <div className="mt-4 space-y-3" data-testid="scene-reply">
              <p className="rounded-xl border border-lamp/40 bg-lamp/5 px-3.5 py-3 text-[15px] font-bold leading-relaxed text-paper">
                <b className="mr-1.5 text-sm text-lamp">나</b>“{after.title}”
              </p>
              <Lines lines={after.reply ?? []} facts={{}} color={color} />
              {after.rows.length > 0 && (
                <details className="rounded-xl border border-white/10 bg-black/20">
                  <summary className="flex min-h-11 cursor-pointer items-center px-3 text-xs font-bold text-ink-300">무엇이 달라졌나 {after.later ? `— ${after.later}` : ''}</summary>
                  <div className="px-3 pb-3"><ChangeRows rows={after.rows} color={color} limit={4} /></div>
                </details>
              )}
              {after.rows.length === 0 && after.later && <p className="text-xs font-bold text-ink-300">{after.later}</p>}
              <button onClick={back} data-testid="scene-continue" className="btn-game min-h-11 w-full">계속 ▶</button>
            </div>
          ) : (
            <div className="mt-4 space-y-2" data-testid="scene-options">
              {shown.options.map(({ index, option }) => (
                <button
                  key={index}
                  data-testid={`scene-option-${index}`}
                  onClick={() => { setOpen(shown); dispatch({ type: 'scene', sceneId: shown.scene.id, index }); }}
                  className={`block min-h-11 w-full rounded-xl border px-3.5 py-3 text-left transition hover:border-lamp/70 hover:bg-white/[0.04] ${option.risk ? 'border-bad/50 bg-bad/5' : 'border-white/15 bg-black/30'}`}
                >
                  <span className="block text-[15px] font-bold leading-snug text-paper">{option.risk && '⚠ '}“{fillScene(option.label, shown.facts)}”</span>
                  {option.hint && <span className={`mt-1 block text-xs leading-snug ${option.risk ? 'text-bad' : 'text-ink-300'}`}>{fillScene(option.hint, shown.facts)}</span>}
                </button>
              ))}
              <button onClick={() => setOpen(undefined)} data-testid="scene-leave" className="flex min-h-11 w-full items-center justify-center text-sm font-bold text-ink-300 hover:text-paper">◀ 돌아선다 — 다른 일을 먼저 한다</button>
            </div>
          )}
        </Panel>
      ) : (
        <Panel className="p-4" ornate data-testid="scene-hub">
          <div className="text-[12px] font-black tracking-[0.14em] text-lamp-dim">DAY {s.day} · {s.playerRole ? sc.roles?.find((r) => r.id === s.playerRole)?.title : ''}</div>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-200">
            {s.impeachCase?.callTonight ? '표결 요구서는 의장실에 올라가 있다. 오늘 밤 본회의장에서 결론이 난다.' : sceneIntro(sc, s)}
          </p>
          {menu.length > 0 ? (
            <>
              <div className="mt-4 flex items-baseline justify-between">
                <h2 className="text-base font-black">어디로 갈 것인가</h2>
                <span className="text-xs font-bold text-ink-300">남은 행동 <b className="text-lamp">{tokens(s.ap)}</b></span>
              </div>
              <div className="mt-2 space-y-2" data-testid="scene-menu">
                {menu.map((m) => (
                  <button
                    key={m.scene.id}
                    data-testid={`scene-go-${m.scene.id}`}
                    onClick={() => setOpen(m)}
                    className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-white/15 bg-black/30 px-3.5 py-3 text-left transition hover:border-lamp/70 hover:bg-white/[0.04]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-black leading-snug text-paper">{fillScene(m.scene.title, m.facts)}</span>
                      <span className="mt-0.5 block text-xs leading-snug text-ink-300">{fillScene(m.scene.blurb ?? '', m.facts)}</span>
                    </span>
                    <span className="shrink-0 text-xs font-black text-lamp" aria-label={`행동력 ${m.cost}`}>{tokens(m.cost)}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="mt-3 text-sm text-ink-300" data-testid="scene-done">오늘 할 수 있는 일은 다 했다.</p>
          )}
          <div className="mt-4">{end}</div>
        </Panel>
      )}
      <button
        onClick={onDetail}
        data-testid="scene-detail"
        className="flex min-h-11 w-full items-center justify-center rounded-xl border border-white/10 bg-black/40 px-3 text-sm font-black text-ink-300 transition hover:text-paper"
      >
        🔎 자세히 보기 — 상황·서류철·모든 카드
      </button>
    </div>
  );
}

/** 장면 진행 본문 — 판세, 지금 장면, 장면을 다 골랐으면 하루 마치기 */
export function SceneView(props: { sc: Scenario; s: GameState; end: ReactNode; onDetail: () => void }) {
  return menuDay(props.sc, props.s) && props.s.phase === 'strategy' ? <RolePlay {...props} /> : <SlotView {...props} />;
}

function SlotView({ sc, s, end, onDetail }: { sc: Scenario; s: GameState; end: ReactNode; onDetail: () => void }) {
  const dispatch = useGame((x) => x.dispatch);
  const who = identity(sc, s);
  const color = s.parties[s.playerSide].color;
  const now = sceneNow(sc, s);
  const slots = sc.scenes?.slots ?? 0;
  const step = sceneStep(s);
  return (
    <div className="mx-auto w-full max-w-xl space-y-3 px-4 py-3" data-testid="scene-view">
      <CaseHeadline sc={sc} s={s} />
      {s.phase === 'strategy' && (
        <div className="flex items-center justify-center gap-1.5" aria-label={`오늘의 장면 ${Math.min(step + 1, slots)}/${slots}`}>
          {Array.from({ length: slots }).map((_, i) => (
            <span key={i} className={`h-1.5 w-8 rounded-full ${i < step ? 'bg-lamp' : i === step && now ? 'bg-lamp/60' : 'bg-white/15'}`} />
          ))}
        </div>
      )}
      {now ? (
        <Panel className="p-4" data-testid="scene">
          <div className="flex items-center gap-2.5">
            <Art id={who.aidePortrait} tint={color} glyph="🕴" size="512²" className="h-11 w-11 shrink-0 rounded-full ring-2" style={{ '--tw-ring-color': color } as CSSProperties} />
            <div className="min-w-0">
              {now.scene.kicker && <div className="text-[12px] font-black tracking-[0.14em] text-lamp-dim">{now.scene.kicker}</div>}
              <h2 className="text-xl font-black leading-tight">{fillScene(now.scene.title, now.facts)}</h2>
            </div>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-ink-200">
            <b style={{ color }}>{who.role?.aide ?? '보좌관'}</b> — {fillScene(now.scene.text, now.facts)}
          </p>
          <div className="mt-4 space-y-2" data-testid="scene-options">
            {now.options.map(({ index, option }) => (
              <button
                key={index}
                data-testid={`scene-option-${index}`}
                onClick={() => dispatch({ type: 'scene', sceneId: now.scene.id, index })}
                className={`block min-h-11 w-full rounded-xl border px-3.5 py-3 text-left transition hover:border-lamp/70 hover:bg-white/[0.04] ${option.risk ? 'border-bad/50 bg-bad/5' : 'border-white/15 bg-black/30'}`}
              >
                <span className="block text-[15px] font-black leading-snug text-paper">{option.risk && '⚠ '}{fillScene(option.label, now.facts)}</span>
                {option.hint && <span className={`mt-1 block text-xs leading-snug ${option.risk ? 'text-bad' : 'text-ink-300'}`}>{fillScene(option.hint, now.facts)}</span>}
              </button>
            ))}
          </div>
        </Panel>
      ) : s.phase === 'strategy' ? (
        <Panel className="p-4 text-center" data-testid="scene-done">
          <p className="text-sm leading-relaxed text-ink-200">
            {s.impeachCase?.callTonight ? '오늘 밤 본회의에서 표결합니다. 결과는 내일 아침에 나옵니다.' : '오늘 정할 일은 다 정했습니다. 저녁 뉴스에서 오늘 하루가 어떻게 받아들여졌는지 봅니다.'}
          </p>
          <div className="mt-3">{end}</div>
        </Panel>
      ) : null}
      <button
        onClick={onDetail}
        data-testid="scene-detail"
        className="flex min-h-11 w-full items-center justify-center rounded-xl border border-white/10 bg-black/40 px-3 text-sm font-black text-ink-300 transition hover:text-paper"
      >
        🔎 자세히 보기 — 상황·서류철·모든 카드
      </button>
    </div>
  );
}
