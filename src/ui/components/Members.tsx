/** 의원 명부 — 표를 숫자가 아니라 사람으로. 찾아가서 설득하고, 약속은 장부에 남는다 */
import { useState, type CSSProperties } from 'react';
import {
  annexFloors, annexOn, callsLeft, canAskAide, canWalk, hhmm, walkCost, whereKnown, askTargets, budgetCovers, canAskOn, canKeep, canVisit, crossesChapter, dueLabel, keepCost, promiseDueDay, memberById, memberPlace, membersOn, openPromises, placeOf, playerRole, playerVisits, promiseKindsFor, promiseKindsOn, reachMember,
  seniorityLabel, regionName, visitChance, visitCost, wantOn, isOurs, leanOn, CASE,
  type BillCategoryKey, type GameState, type MemberApproach, type MemberConfig, type MemberStance, type Scenario,
} from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { Button, ConfirmModal, Modal } from './common';
import { CostTag, TimeWarnings } from './Clock';
import { josa } from '../../engine/josa';

export const STANCE_LABEL: Record<MemberStance, string> = { line: '당론', yes: '찬성', no: '반대', undecided: '고민 중' };
const STANCE_COLOR: Record<MemberStance, string> = { line: '#6b7385', yes: '#4fb286', no: '#e0576b', undecided: '#d9a404' };
const WANT_LABEL = { region: '🗺 지역을 챙겨 주길', stage: '🎤 자리·이름이 서길', leader: '👑 입지 — 다음 자리' } as const;
const CAT_LABEL: Record<BillCategoryKey, string> = { judicial: '사법', economic: '경제', welfare: '복지', procedural: '절차' };

/** 확률은 말로만 — 사람 마음은 숫자로 딱 떨어지지 않는다 */
export const oddsWord = (p: number) => (p >= 0.7 ? '가능성 높음' : p >= 0.45 ? '반반' : p >= 0.25 ? '어려움' : '희박');

const partyOf = (s: GameState, m: MemberConfig) => s.parties[m.party];

function Portrait({ sc, s, m, className = '' }: { sc: Scenario; s: GameState; m: MemberConfig; className?: string }) {
  const c = partyOf(s, m).color;
  return (
    <Art id={`${sc.id}/member-${m.id}`} tint={c} glyph="🧑‍💼" size="512²" className={`shrink-0 rounded-full ring-2 ${className}`} style={{ '--tw-ring-color': c } as CSSProperties} />
  );
}

/** 지금 어디 있나 — 「🏢 의원회관」 / 「🚗 이동 중」 / 「❔ 어디 계신지 모름」(의원회관 장치에서 아직 모를 때) */
function whereNow(sc: Scenario, s: GameState, m: MemberConfig): { glyph: string; name: string; unknown?: boolean } | undefined {
  if (!sc.clock) return undefined; // AP 모드: 자리는 따지지 않는다
  if (!whereKnown(sc, s, m)) return { glyph: '❔', name: '어디 계신지 모름', unknown: true };
  const p = memberPlace(sc, s, m, s.clock?.now ?? sc.clock.start);
  const seen = s.members?.[m.id]?.seen;
  const till = annexOn(sc) && seen && seen.day === s.day && p !== s.clock?.place ? ` · ${hhmm(seen.until)}까지` : '';
  return p === 'transit' ? { glyph: '🚗', name: `이동 중${till}` } : { ...placeOf(sc, s, p), name: `${placeOf(sc, s, p).name}${till}` };
}

/** 의원회관 — 층별 방. 의원회관에 있을 때만 불 켜진 방(지금 방에 있는 의원)이 보인다 */
function AnnexFloors({ sc, s, color }: { sc: Scenario; s: GameState; color: string }) {
  const open = useGame((x) => x.openMember);
  const dispatch = useGame((x) => x.dispatch);
  const a = sc.memberRules!.annex!;
  const inside = s.clock?.place === a.place;
  const floors = annexFloors(sc, s);
  const lit = floors.flatMap((f) => f.rooms).filter((r) => r.lit).length;
  return (
    <div className="mt-2" data-testid="annex">
      <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-black/40 px-2.5 py-2 text-xs">
        {inside ? (
          <span className="font-bold text-paper">🏢 지금 의원회관 — 불 켜진 방 <b className="text-lamp">{lit}곳</b>. 방에 있는 의원은 바로 만날 수 있다.</span>
        ) : (
          <>
            <span className="min-w-0 flex-1 text-ink-300">어느 방에 불이 켜져 있는지는 의원회관에 가야 보인다. 다른 곳의 의원은 보좌진에게 물어보자.</span>
            <button
              disabled={!canWalk(sc, s, a.place)}
              onClick={() => dispatch({ type: 'walk', place: a.place })}
              data-testid="walk-annex"
              className="btn-game flex min-h-11 items-center gap-1.5 px-2.5 text-xs font-black disabled:opacity-40"
            >
              의원회관으로 <CostTag sc={sc} s={s} apCost={0} cost={walkCost(sc, s, a.place)} color={color} />
            </button>
          </>
        )}
      </div>
      <div className="space-y-1.5">
        {floors.map((f) => (
          <div key={f.floor} className="flex items-stretch gap-1.5">
            <span className="flex w-9 shrink-0 items-center justify-center rounded-md bg-black/50 text-xs font-black text-ink-300">{f.floor}층</span>
            <div className="grid flex-1 grid-cols-2 gap-1.5 sm:grid-cols-4">
              {f.rooms.map(({ m, lit: on }) => {
                const p = partyOf(s, m);
                const met = s.members![m.id].metToday.includes(s.playerSide);
                return (
                  <button
                    key={m.id}
                    onClick={() => open(m.id)}
                    data-room={m.room}
                    aria-label={`${m.room}호 ${p.name} ${seniorityLabel(m.seniority)} · ${regionName(sc, m.region)}${on ? ' — 방에 있음' : on === false ? ' — 비어 있음' : ''}`}
                    className="min-h-11 rounded-lg border px-1.5 py-1 text-left transition hover:brightness-125"
                    style={{
                      borderColor: on ? '#E8B04A' : `color-mix(in srgb, ${p.color} 35%, transparent)`,
                      background: on ? `linear-gradient(180deg, rgb(232 176 74 / 0.22), color-mix(in srgb, ${p.color} 12%, #14181e))` : '#101318',
                      opacity: on === false ? 0.45 : met ? 0.6 : 1,
                      boxShadow: on ? '0 0 10px rgb(232 176 74 / 0.35)' : undefined,
                    }}
                  >
                    <span className="flex items-center gap-1 text-[12px] font-black tabular-nums text-ink-300">
                      {on ? '💡' : on === false ? '·' : ''}{m.room}호
                      <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
                    </span>
                    <span className="block truncate text-[12px] font-bold text-paper">{seniorityLabel(m.seniority)} · {regionName(sc, m.region)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 이 진영이 바라는 쪽으로 움직일 거리가 있는 의원인가 */
const movable = (sc: Scenario, s: GameState, m: MemberConfig) => askTargets(sc, s).some((x) => canAskOn(sc, s, s.playerSide, m.id, x.id));

/** 명부의 「우리 편」 — 탄핵 정국은 같은 당만 */
const oursIn = (sc: Scenario, side: GameState['playerSide'], m: MemberConfig) => (sc.impeachCase ? m.party === side : isOurs(side, m.party));

function RelBar({ v, color }: { v: number; color: string }) {
  return (
    <span className="inline-flex items-center gap-1" title={`관계 ${v}`}>
      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-black/50">
        <span className="block h-full rounded-full" style={{ width: `${v}%`, background: color }} />
      </span>
      <span className="text-[12px] font-black tabular-nums text-ink-300">{v}</span>
    </span>
  );
}

/** 전략 회의 화면의 의원 명부 */
export function MemberRoster({ sc, s, color }: { sc: Scenario; s: GameState; color: string }) {
  const open = useGame((x) => x.openMember);
  const [filter, setFilter] = useState<'target' | 'ours' | 'all'>('target');
  const [fold, setFold] = useState(true);
  const [view, setView] = useState<'list' | 'annex'>('list');
  if (!membersOn(sc) || !s.members || s.phase !== 'strategy') return null;
  const side = s.playerSide;
  const list = sc.members!.filter((m) =>
    filter === 'all' ? true : filter === 'ours' ? oursIn(sc, side, m) : movable(sc, s, m),
  );
  const live = askTargets(sc, s);
  const self = playerVisits(sc, s);
  // 의원을 찾아가지 않는 역할(동료가 대신 찾아감)에게는 명부를 열어 두지 않는다
  if (!self) return null;
  // 지금 설득할 의원도, 지킬 약속도 없으면 칸을 열어 둘 까닭이 없다
  const movableN = sc.members!.filter((m) => movable(sc, s, m)).length;
  if (movableN === 0 && !(s.promises ?? []).some((p) => p.side === side)) return null;
  return (
    <section className="panel p-3" data-testid="roster" aria-label="의원 명부">
      <button onClick={() => setFold(!fold)} aria-expanded={!fold} className="flex min-h-11 w-full items-center justify-between gap-2 text-left">
        <span>
          <span className="block text-[12px] font-black tracking-[0.14em] text-lamp-dim">👥 의원 명부 — 표를 사람으로</span>
          <span className="block text-xs text-ink-300">
            {fold
              ? <>지금 설득할 수 있는 의원 <b className="text-paper">{movableN}명</b> · 펼쳐서 찾아가기</>
              : `찾아가 설득하면 ${sc.impeachCase ? '소추안·법안' : '그 법안'} 표가 움직인다. 같은 의원은 하루 한 번${sc.clock ? '' : ' · 1AP'}.`}
          </span>
        </span>
        <span className={`text-ink-300 transition ${fold ? '' : 'rotate-180'}`}>▾</span>
      </button>
      <PromiseLedger sc={sc} s={s} />
      {!fold && annexOn(sc) && (
        <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-black/40 p-1 text-xs font-black" role="tablist" aria-label="명부 보기">
          {([['list', '👥 명부'], ['annex', '🏢 의원회관']] as const).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)} data-testid={`view-${k}`} className={`min-h-11 rounded-md transition ${view === k ? 'bg-white/15 text-paper' : 'text-ink-400'}`}>
              {label}
            </button>
          ))}
        </div>
      )}
      {!fold && annexOn(sc) && view === 'annex' && <AnnexFloors sc={sc} s={s} color={color} />}
      {!fold && !(annexOn(sc) && view === 'annex') && (
        <>
          <div className="my-2 grid grid-cols-3 gap-1 rounded-lg bg-black/40 p-1 text-xs font-black" role="tablist">
            {([['target', '설득할 의원'], ['ours', '우리 편'], ['all', `전체 ${sc.members!.length}명`]] as const).map(([k, label]) => (
              <button
                key={k}
                role="tab"
                aria-selected={filter === k}
                onClick={() => setFilter(k)}
                className={`min-h-11 rounded-md transition ${filter === k ? 'text-white' : 'text-ink-400'}`}
                style={filter === k ? { background: color } : undefined}
              >
                {label === '전체 24명' ? `전체 ${sc.members!.length}명` : label}
              </button>
            ))}
          </div>
          <ul className="space-y-1.5">
            {list.length === 0 && <li className="py-2 text-center text-xs text-ink-400">지금 움직일 의원이 없다</li>}
            {list.map((m) => {
              const ms = s.members![m.id];
              const p = partyOf(s, m);
              const here = whereNow(sc, s, m);
              const met = ms.metToday.includes(side);
              const rival = ms.metToday.includes(side === 'ruling' ? 'opposition' : 'ruling');
              const shown = live.filter((b) => (ms.stance[b.id] ?? 'line') !== 'line');
              const stanceKey = (b: { id: string }) => ms.stance[b.id];
              return (
                <li key={m.id}>
                  <button
                    onClick={() => open(m.id)}
                    data-member={m.id}
                    className="flex min-h-14 w-full items-center gap-2.5 rounded-xl border p-2 text-left transition hover:brightness-125"
                    style={{
                      borderColor: `color-mix(in srgb, ${p.color} 45%, transparent)`,
                      background: `linear-gradient(90deg, color-mix(in srgb, ${p.color} 14%, #1d222b), #14181e 60%)`,
                      opacity: met ? 0.6 : 1,
                    }}
                  >
                    <Portrait sc={sc} s={s} m={m} className="h-10 w-10" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1 text-xs font-black">
                        <span className="rounded px-1 text-white" style={{ background: p.color }}>{p.name}</span>
                        <span className="text-paper">{seniorityLabel(m.seniority)} · {regionName(sc, m.region)}</span>
                        <span className="text-ink-400">{m.committee}</span>
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] font-bold text-ink-300">
                        {here && <span className={here.unknown ? 'text-ink-500' : ''}>{here.glyph} {here.name}</span>}
                        <RelBar v={ms.rel[side]} color={color} />
                        {met && <span className="text-lamp-dim">✔ 오늘 만남</span>}
                        {rival && <span className="text-bad">상대가 다녀감</span>}
                      </span>
                      {shown.length > 0 && (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {shown.map((b) => {
                            const st = stanceKey(b);
                            return (
                              <span key={b.id} className="rounded px-1 text-[12px] font-black" style={{ color: STANCE_COLOR[st], background: `color-mix(in srgb, ${STANCE_COLOR[st]} 15%, transparent)` }}>
                                {b.title} {STANCE_LABEL[st]}
                              </span>
                            );
                          })}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

/** 약속 장부 — 내가 한 약속, 기한, 지키기 */
export function PromiseLedger({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const mine = (s.promises ?? []).filter((p) => p.side === s.playerSide);
  if (!mine.length) return null;
  const kinds = promiseKindsFor(sc, s.playerSide);
  return (
    <div className="mt-2 rounded-xl border border-lamp/30 bg-black/40 p-2.5" data-testid="ledger">
      <div className="mb-1.5 text-xs font-black tracking-widest text-lamp">📒 약속 장부</div>
      <ul className="space-y-1.5">
        {mine.map((p) => {
          const k = kinds.find((x) => x.id === p.kind)!;
          const m = memberById(sc, p.memberId)!;
          const left = p.dueDay - s.day;
          const long = crossesChapter(sc, s, p);
          // 예산으로 지키는 약속: 우리 요구에 그 권역 사업이 있나
          const ask = k.keptBy === 'budget' && p.state === 'open' ? sc.budget?.asks.find((a) => a.owner === p.side && a.region === m.region) : undefined;
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="min-w-0 flex-1">
                <b className="text-paper">「{k.label}」</b>
                <span className="text-ink-300"> → {partyOf(s, m).name} {seniorityLabel(m.seniority)} · {regionName(sc, m.region)}</span>
                {p.state === 'open' && <span className={`ml-1 font-black ${left <= 0 ? 'text-bad' : 'text-lamp-dim'}`}>{left <= 0 ? '오늘까지!' : dueLabel(sc, k, p.dueDay)}</span>}
                {p.state === 'open' && long && <span className="ml-1 rounded bg-lamp/15 px-1 text-[12px] font-black text-lamp">장을 넘는 약속</span>}
                {k.keptBy === 'budget' && p.state === 'open' && (
                  <span className="block text-[12px] text-ink-400">
                    {budgetCovers(sc, s, p.side, m.region)
                      ? '✔ 지금 예산안에 이 권역 사업이 들어 있음 — 표결 밤에 처리되면 지킨 셈'
                      : ask
                        ? `예산 협상에서 「${ask.label}」을 넣어 처리하면 저절로 지킴`
                        : '우리 예산 요구에 이 권역 사업이 없음 — 쪽지 예산이나 직접 지키기로'}
                  </span>
                )}
                {p.state === 'kept' && <span className="ml-1 font-black text-good">✔ 지킴</span>}
                {p.state === 'broken' && <span className="ml-1 font-black text-bad">✖ 깨짐</span>}
              </span>
              {p.state === 'open' && (
                <button
                  disabled={!canKeep(sc, s, p.id)}
                  onClick={() => dispatch({ type: 'keepPromise', promiseId: p.id })}
                  data-testid={`keep-${p.id}`}
                  className="flex min-h-11 items-center gap-1.5 rounded-lg border border-lamp/50 px-2.5 font-black text-lamp transition enabled:hover:bg-lamp/10 disabled:opacity-40"
                >
                  지키기 <CostTag sc={sc} s={s} apCost={0} cost={keepCost(sc, s, k)} color="#E8B04A" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {openPromises(s, s.playerSide).length > 0 && <p className="mt-1.5 text-[12px] text-ink-400">기한을 넘기면 관계가 크게 무너지고 그 의원의 표가 돌아선다. 장을 넘는 약속도 장부에 그대로 남는다.</p>}
    </div>
  );
}

/** 찾아가기 창 */
export function MemberModal({ sc, s }: { sc: Scenario; s: GameState }) {
  const id = useGame((x) => x.memberOpen);
  const open = useGame((x) => x.openMember);
  const dispatch = useGame((x) => x.dispatch);
  const [billId, setBillId] = useState<string>();
  const [kindId, setKindId] = useState<string>();
  const [from, setFrom] = useState<number>();
  const [confirm, setConfirm] = useState<MemberApproach>();
  const m = id ? memberById(sc, id) : undefined;
  const close = () => {
    open(undefined);
    setBillId(undefined);
    setKindId(undefined);
    setFrom(undefined);
  };
  if (!m || !s.members) return <Modal open={false}>{null}</Modal>;
  const side = s.playerSide;
  const ms = s.members[m.id];
  const p = partyOf(s, m);
  const reach = reachMember(sc, s, m);
  const here = whereNow(sc, s, m);
  const met = ms.metToday.includes(side);
  const torn = !!sc.memberRules?.contested && ms.metToday.includes(side === 'ruling' ? 'opposition' : 'ruling');
  const askable = askTargets(sc, s).filter((b) => canAskOn(sc, s, side, m.id, b.id));
  const bill = askable.find((b) => b.id === billId) ?? askable[0];
  const self = playerVisits(sc, s);
  // 이 의원에게 건넬 수 있는 약속만 — 같은 당 안에서만 말이 되는 약속(당 보직·지도부 선거)은 다른 당 의원에게 꺼내지 않는다
  const kinds = promiseKindsOn(sc, s, side, m);
  const kind = kinds.find((k) => k.id === kindId) ?? kinds.find((k) => k.want === m.wants) ?? kinds[0];
  const line = m.lines[(s.day + m.id.length) % m.lines.length];
  const result = from !== undefined ? s.log.slice(from) : [];
  const go = (a: MemberApproach) => {
    setFrom(s.log.length);
    dispatch({ type: 'visit', memberId: m.id, approach: a.id, billId: a.kind === 'chat' ? undefined : bill?.id, promiseKind: a.kind === 'promise' ? kind?.id : undefined });
  };
  const ph = sc.memberRules?.phone;
  const phoneApproaches = ph ? sc.memberRules!.approaches.filter((a) => a.remote) : [];
  const called = !!ms.calledToday?.includes(side);
  const calls = callsLeft(sc, s, side);
  const noCalls = !called && calls <= 0;
  const knownPlace = sc.clock && !here?.unknown ? memberPlace(sc, s, m, s.clock?.now ?? 0) : undefined;
  const phoneHint = !ph
    ? undefined
    : ms.rel[side] < ph.minRel
      ? `관계 ${ms.rel[side]} — ${ph.minRel} 아래라 보좌진이 메모만 받을 것 같다.`
      : knownPlace && ph.busyPlaces.includes(knownPlace)
        ? '지금 회의·일정 중이라 전화를 못 받을 것 같다.'
        : here?.unknown
          ? '어디 계신지는 모른다 — 회의 중이면 못 받는다.'
          : undefined;
  const card = (a: MemberApproach) => {
    const needsBill = a.kind !== 'chat';
    if (needsBill && !bill) return null;
    if (a.kind === 'promise' && kinds.length === 0) return null;
    const ok = canVisit(sc, s, m.id, a.id, needsBill ? bill!.id : undefined, a.kind === 'promise' ? kind?.id : undefined);
    const cost = sc.clock ? visitCost(sc, s, m, a) : undefined;
    const chance = needsBill ? visitChance(sc, s, side, m, a, bill!.id, a.kind === 'promise' ? kind?.id : undefined) : 1;
    return (
      <div key={a.id} className={`rounded-xl border p-2.5 ${a.outOfProcedure ? 'border-bad/50 bg-bad/5' : 'border-white/10 bg-black/40'}`}>
        {a.kind === 'promise' && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {kinds.map((k) => (
              <button
                key={k.id}
                onClick={() => setKindId(k.id)}
                aria-pressed={kind?.id === k.id}
                title={k.desc}
                className={`min-h-11 rounded-lg border px-2.5 text-xs font-black transition ${kind?.id === k.id ? 'border-lamp text-lamp' : 'border-white/15 text-ink-300'}`}
              >
                {k.label}{k.want === m.wants && ' ★'}
              </button>
            ))}
          </div>
        )}
        <button
          disabled={!ok}
          data-testid={`approach-${a.id}`}
          onClick={() => (a.outOfProcedure ? setConfirm(a) : go(a))}
          className="flex min-h-11 w-full items-center gap-2 text-left disabled:opacity-40"
        >
          <span className="min-w-0 flex-1">
            <span className={`block text-sm font-black ${a.outOfProcedure ? 'text-bad' : 'text-paper'}`}>{a.label}</span>
            <span className="block text-xs leading-snug text-ink-300">{a.kind === 'promise' && kind ? `${kind.desc} ${dueLabel(sc, kind, promiseDueDay(sc, s, kind) ?? s.day + kind.due)} 지켜야 한다.` : a.desc}</span>
            {needsBill && torn && <span className="block text-xs font-bold leading-snug text-bad">오늘 상대 진영이 먼저 다녀갔다 — 말이 먹혀도 오늘은 「고민 중」까지.</span>}
            <TimeWarnings sc={sc} s={s} cost={cost} />
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1">
            <CostTag sc={sc} s={s} apCost={sc.clock ? 0 : a.ap ?? 1} cost={cost} color={p.color} />
            {needsBill && <span className="text-[12px] font-black text-lamp-dim">{oddsWord(chance)}</span>}
          </span>
        </button>
      </div>
    );
  };
  const live = askTargets(sc, s);
  const leanOf = (id: string) => (id === CASE ? m.caseLean ?? 0 : leanOn(m, sc.bills.find((b) => b.id === id)!));

  return (
    <Modal open wide>
      <div data-testid="member-modal">
        <div className="flex items-start gap-3">
          <Portrait sc={sc} s={s} m={m} className="h-20 w-20 sm:h-24 sm:w-24" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-sm font-black">
              <span className="rounded px-1.5 text-white" style={{ background: p.color }}>{p.name}</span>
              <span className="text-paper">{seniorityLabel(m.seniority)} 의원</span>
            </div>
            <div className="mt-0.5 text-xs font-bold text-ink-300">{regionName(sc, m.region)} · {m.committee}{m.room && annexOn(sc) ? ` · 의원회관 ${m.room}호` : ''} · {WANT_LABEL[m.wants]}</div>
            <p className="mt-2 rounded-lg border-l-2 bg-black/40 px-3 py-2 text-sm italic leading-relaxed text-paper" style={{ borderColor: p.color }}>"{line}"</p>
          </div>
        </div>

        {sc.impeachCase && (
          <div className="mt-3 rounded-lg bg-black/40 px-2 py-1.5 text-xs">
            <span className="font-black text-ink-300">소추안 성향 </span>
            <span className="font-bold" style={{ color: (m.caseLean ?? 0) > 0 ? s.parties[sc.impeachCase.prosecutor].color : (m.caseLean ?? 0) < 0 ? s.parties[sc.impeachCase.prosecutor === 'ruling' ? 'opposition' : 'ruling'].color : '#8A8A8A' }}>
              {!m.caseLean ? '중간' : `${m.caseLean > 0 ? '찬성' : '반대'} 쪽 ${'●'.repeat(Math.abs(m.caseLean))}`}
            </span>
          </div>
        )}
        {!sc.impeachCase && <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          {(Object.keys(CAT_LABEL) as BillCategoryKey[]).map((c) => {
            const v = m.lean[c] ?? 0;
            return (
              <div key={c} className="rounded-lg bg-black/40 px-2 py-1.5">
                <div className="font-black text-ink-300">{CAT_LABEL[c]} 법안</div>
                <div className="font-bold" style={{ color: v > 0 ? s.parties.ruling.color : v < 0 ? s.parties.opposition.color : '#8A8A8A' }}>
                  {v === 0 ? '중간' : `${v > 0 ? '여당' : '야당'} 쪽 ${'●'.repeat(Math.abs(v))}`}
                </div>
              </div>
            );
          })}
        </div>}

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-ink-300">
          {here && <span>지금: {here.glyph} {here.name}{reach.ok && reach.travel > 0 && ` (가는 데 ${reach.travel}분)`}</span>}
          <span className="flex items-center gap-1">관계 <RelBar v={ms.rel[side]} color={s.parties[side].color} /></span>
          {ms.metToday.includes(side === 'ruling' ? 'opposition' : 'ruling') && <span className="text-bad">오늘 상대 진영이 먼저 다녀감</span>}
        </div>

        {live.length > 0 && (
          <div className="mt-3">
            <div className="mb-1 text-[12px] font-black tracking-widest text-lamp-dim">{sc.impeachCase ? '입장' : '법안별 입장'}</div>
            <div className="flex flex-wrap gap-1">
              {live.map((b) => {
                const st = ms.stance[b.id] ?? 'line';
                const want = wantOn(sc, side, m.party, b.id);
                return (
                  <span key={b.id} className="rounded-md px-1.5 py-0.5 text-[12px] font-bold" style={{ color: STANCE_COLOR[st], background: `color-mix(in srgb, ${STANCE_COLOR[st]} 14%, #12151b)` }}>
                    {b.title} · {STANCE_LABEL[st]}{st === want && st !== 'line' && ' ✔'}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {result.length > 0 ? (
          <div className="mt-4 space-y-1.5" data-testid="visit-result">
            {result.map((l, i) => (
              <p key={i} className={`rounded-lg px-3 py-2 text-sm font-bold ${l.tone === 'good' ? 'bg-good/15 text-good' : l.tone === 'bad' ? 'bg-bad/15 text-bad' : 'bg-black/40 text-paper'}`}>{l.text}</p>
            ))}
            <Button className="mt-2 w-full" onClick={close}>명부로 돌아가기</Button>
          </div>
        ) : !self ? (
          <p className="mt-4 rounded-lg bg-black/40 px-3 py-2 text-sm text-ink-300">의원 찾아가기는 {josa(playerRole(sc, s)?.teammate ?? '동료', '가')} 합니다. 당신은 다른 무대에서 표를 움직이세요.</p>
        ) : met ? (
          <p className="mt-4 rounded-lg bg-black/40 px-3 py-2 text-sm text-ink-300">오늘은 이미 만났다. 내일 다시.</p>
        ) : (
          <div className="mt-4 space-y-2">
            {here?.unknown ? (
            <div className="space-y-2" data-testid="member-unknown">
            <p className="rounded-lg bg-black/40 px-3 py-2 text-sm text-ink-300">
              {s.clock?.place === sc.memberRules!.annex!.place
                ? `${m.room}호는 불이 꺼져 있다. 보좌진에게 어디 가셨는지 물어보자.`
                : `지금 어디 계신지 모른다. 의원실 보좌진에게 전화해 보거나, 의원회관 ${m.room}호로 직접 가 볼 수 있다.`}
            </p>
            <div className={`grid gap-2 ${s.clock?.place === sc.memberRules!.annex!.place ? '' : 'sm:grid-cols-2'}`}>
              <button
                disabled={!canAskAide(sc, s, m.id)}
                onClick={() => dispatch({ type: 'askAide', memberId: m.id })}
                data-testid="ask-aide"
                className="btn-game flex min-h-11 items-center justify-between gap-2 px-3 text-sm font-black disabled:opacity-40"
              >
                🔎 보좌진에게 어디 계신지 묻기
                <CostTag sc={sc} s={s} apCost={0} cost={{ work: sc.memberRules!.annex!.askMinutes, travel: 0, total: sc.memberRules!.annex!.askMinutes }} color={p.color} />
              </button>
              {s.clock?.place !== sc.memberRules!.annex!.place && <button
                disabled={!canWalk(sc, s, sc.memberRules!.annex!.place)}
                onClick={() => dispatch({ type: 'walk', place: sc.memberRules!.annex!.place })}
                className="btn-game flex min-h-11 items-center justify-between gap-2 px-3 text-sm font-black disabled:opacity-40"
              >
                🏢 의원실로 가 보기
                <CostTag sc={sc} s={s} apCost={0} cost={walkCost(sc, s, sc.memberRules!.annex!.place)} color={p.color} />
              </button>}
            </div>
          </div>
            ) : !reach.ok ? (
              <p className="rounded-lg bg-black/40 px-3 py-2 text-sm text-ink-300">지금은 찾아가 만날 수 없다 — {reach.why}</p>
            ) : null}
            {askable.length > 0 && (reach.ok || (phoneApproaches.length > 0 && !called && !noCalls)) && (
              <div>
                <div className="mb-1 text-[12px] font-black tracking-widest text-lamp-dim">{sc.impeachCase ? '무엇으로?' : '무슨 법안으로?'}</div>
                <div className="flex flex-wrap gap-1.5">
                  {askable.map((b) => (
                    <button
                      key={b.id}
                      onClick={() => setBillId(b.id)}
                      aria-pressed={bill?.id === b.id}
                      className={`min-h-11 rounded-lg border px-2.5 text-xs font-black transition ${bill?.id === b.id ? 'border-lamp text-lamp' : 'border-white/15 text-ink-300'}`}
                    >
                      {b.title}{b.id !== CASE && <span className="font-bold text-ink-400"> ({CAT_LABEL[sc.bills.find((x) => x.id === b.id)!.category as BillCategoryKey]} {leanOf(b.id) > 0 ? '+' : ''}{leanOf(b.id)})</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {reach.ok && phoneApproaches.length > 0 && <div className="pt-1 text-[12px] font-black tracking-widest text-lamp-dim">🚶 찾아가기</div>}
            {reach.ok && sc.memberRules!.approaches.filter((a) => !a.remote).map(card)}
            {phoneApproaches.length > 0 && (
              <>
                <div className="pt-1 text-[12px] font-black tracking-widest text-lamp-dim" data-testid="phone-section">📞 전화 — 이동 없이, 어디 있든{Number.isFinite(calls) ? ` · 오늘 ${calls}통 남음` : ''}</div>
                {called ? (
                  <p className="rounded-lg bg-black/40 px-3 py-2 text-xs text-ink-300">오늘은 이미 전화했다. 직접 찾아가는 건 된다.</p>
                ) : noCalls ? (
                  <p className="rounded-lg bg-black/40 px-3 py-2 text-xs text-ink-300">오늘 걸 수 있는 전화는 다 걸었다 — 전화로는 마음을 다 얻지 못한다. 직접 찾아가는 건 된다.</p>
                ) : (
                  <>
                    {phoneHint && <p className="rounded-lg bg-black/40 px-3 py-1.5 text-xs font-bold text-lamp-dim">{phoneHint}</p>}
                    {phoneApproaches.map(card)}
                  </>
                )}
              </>
            )}
          </div>
        )}
        {result.length === 0 && <button onClick={close} className="mt-3 min-h-11 w-full rounded-xl text-sm font-black text-ink-300 hover:text-paper">닫기</button>}
      </div>
      <ConfirmModal
        open={!!confirm}
        title={confirm?.label ?? ''}
        body={`${confirm?.desc ?? ''} 정당성과 중도층 신뢰를 크게 잃는다.`}
        confirmLabel="그래도 한다"
        onCancel={() => setConfirm(undefined)}
        onConfirm={() => { const a = confirm!; setConfirm(undefined); go(a); }}
      />
    </Modal>
  );
}

/** 법안 설명 창: 이 법안에서 흔들리는 의원 */
export function WaveringMembers({ sc, s, billId }: { sc: Scenario; s: GameState; billId: string }) {
  const open = useGame((x) => x.openMember);
  if (!membersOn(sc) || !s.members) return null;
  const rows = sc.members!.map((m) => ({ m, st: s.members![m.id].stance[billId] ?? 'line' })).filter((x) => x.st !== 'line');
  if (!rows.length) return null;
  return (
    <div className="mt-3" data-testid="wavering">
      <div className="mb-1 text-[12px] font-black tracking-widest text-lamp-dim">👥 이 법안에서 흔들리는 의원</div>
      <div className="flex flex-wrap gap-1.5">
        {rows.map(({ m, st }) => (
          <button
            key={m.id}
            onClick={() => s.phase === 'strategy' && open(m.id)}
            className="min-h-11 rounded-lg border px-2 text-xs font-bold"
            style={{ borderColor: `color-mix(in srgb, ${partyOf(s, m).color} 50%, transparent)` }}
          >
            <span className="text-paper">{partyOf(s, m).name} {seniorityLabel(m.seniority)} · {regionName(sc, m.region)}</span>{' '}
            <span style={{ color: STANCE_COLOR[st] }}>{STANCE_LABEL[st]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
