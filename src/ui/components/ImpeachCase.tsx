/** 탄핵 정국 — 소추 사유·발의·표결·헌재 변론, 그리고 장 중간 총선 결과 */
import { useState } from 'react';
import {
  canArgue, canCall, canCaseProbe, casePlayerDoes, draftedGrounds, playerParty, playerRole, canDelay, delayOdds, canDraft, canFile, caseForecast, caseOn, caseStrength, caseTruth, defenderOf, lastVoteNight, prosecutorOf, seatTotal, STAGE_WORD, voteWindow,
  type GameState, type PartyRole, type Scenario,
} from '../../engine';
import { useGame } from '../../store/gameStore';
import { ConfirmModal } from './common';
import { CostTag } from './Clock';
import { ALLY_LINE } from '../feedback';
import { josa } from '../../engine/josa';

type Ask = { title: string; body: string; label: string; run: () => void };

export function CasePanel({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const [ask, setAsk] = useState<Ask>();
  const [showGrounds, setShowGrounds] = useState<boolean>();
  const [showDetail, setShowDetail] = useState(false);
  if (!caseOn(sc, s)) return null;
  const cfg = sc.impeachCase!;
  const st = s.impeachCase!;
  const me = s.playerSide;
  const P = prosecutorOf(cfg);
  const D = defenderOf(cfg);
  const prosecutor = me === P;
  const color = s.parties[me].color;
  const ap = (n: number) => <CostTag sc={sc} s={s} apCost={n} color={color} />;
  const f = caseForecast(sc, s);
  const total = seatTotal(sc, s);
  const showVote = st.stage === 'draft' || st.stage === 'filed';
  const swing = sc.election?.caseSwing;
  const wind = swing?.passed ? ` 가결하면 총선에 「탄핵 역풍」이 붙습니다 — 줄일 수는 있어도 없앨 수는 없습니다${swing.relief?.some((r) => r.by > 0) ? `(줄이는 것: ${swing.relief.filter((r) => r.by > 0).map((r) => r.label).join(' · ')})` : ''}.` : '';
  const lastNight = lastVoteNight(sc, s);
  const nightsLeft = lastNight !== undefined ? lastNight - s.day : undefined;
  const does = (op: Parameters<typeof casePlayerDoes>[2]) => casePlayerDoes(sc, s, op);
  const mate = playerRole(sc, s)?.teammate ?? '동료';
  // 소추 절차를 직접 만지는 역할(원내대표)인가 — 아니면 표 내역 같은 세부는 접어 둔다
  const stageOps = { draft: ['draft', 'probe', 'file'], filed: ['call', 'delay'], passed: ['argue'] } as const;
  const handsOn = ((stageOps as Record<string, readonly Parameters<typeof does>[0][]>)[st.stage] ?? []).some((op) => does(op));
  const floorDelegated = !does('file') && (st.stage === 'draft' || st.stage === 'filed');
  // 지금 사유 칸에서 할 일이 있나 — 없으면(다른 역할 몫이면) 접어 둔다
  const actOnGrounds = cfg.grounds.some((g) => {
    const gs = st.grounds[g.id];
    const mine = prosecutor ? gs.evidence : gs.defense;
    return (prosecutor && st.stage === 'draft' && does('draft'))
      || (prosecutor && caseTruth(s, g.id, me) === undefined && canCaseProbe(sc, s, g.id))
      || (st.stage === 'passed' && !st.court && !!gs.drafted && g.judiciable && mine < 2 && does('argue'));
  });
  const groundsOpen = actOnGrounds || (showGrounds ?? false);

  const guide =
    playerParty(sc, s) === 'ally' && (st.stage === 'draft' || st.stage === 'filed')
      ? `${josa(s.parties[P].name, '은')} ${s.parties.ally.name} 없이 의결선 ${cfg.passSeats}에 닿지 못합니다. 소추 쪽이 확인한 사유가 사실인지, 헌재가 판단할 사유인지 보고 당론을 정하세요. 당론은 표결 전까지 바꿀 수 있지만, 바꿀 때마다 대가가 따릅니다.`
      : st.stage === 'draft'
      ? prosecutor
        ? `소추 사유를 고르고 ${cfg.fileFrom}~${cfg.fileTo}일째에 발의하세요(재적 과반 ${cfg.proposeSeats}명 서명). 사유를 넣을수록 명분이 쌓여 표가 모이지만, 헌재가 판단하지 않는 사유는 「무리한 소추」로 정당성을 깎습니다. 사실 여부는 「사실 확인」으로 미리 알 수 있습니다.${wind}`
        : `${josa(s.parties[P].name, '이')} 소추 사유를 고르는 중입니다(${cfg.fileTo}일째까지 발의). 우리는 사유가 사실인지 압니다. 발의 전에 바른길당 관계를 되살리고, 상대 의원을 흔들어 예상 찬성을 ${cfg.passSeats} 아래로 끌어내리세요.`
      : st.stage === 'filed'
        ? prosecutor
          ? `발의됐습니다. ${st.filedDay! + 1}일째부터 ${lastNight}일째 밤까지 표결해야 하고, 넘기면 폐기입니다. 「오늘 밤 표결 요구」를 누르면 그날 밤 표결합니다 — 상대가 의사진행발언으로 하룻밤 늦출 수 있으니 마지막 밤까지 미루지 마세요.`
          : `발의됐습니다. ${lastNight}일째 밤까지 표결이 없으면 폐기됩니다. 「합법 지연」은 상대가 표결을 부른 밤에 ${Math.round(delayOdds(sc, s) * 100)}% 확률로 하룻밤을 법니다${cfg.delayChances || cfg.delayLastNight !== undefined ? ' — 통할수록 의장이 참지 않고, 마지막 밤에는 경호권으로 표결을 강행합니다' : ''}. 그사이 예상 찬성을 ${cfg.passSeats} 아래로 끌어내리세요.`
        : st.stage === 'passed' && !st.court
          ? `가결 — ${cfg.office} 직무 정지. 헌재가 ${cfg.court.day}일째 밤 선고합니다. 재판관은 사유가 사실인지와 중대성만 봅니다(지지율·집회·총선은 보지 않음). ${!does('argue') ? `변론은 ${josa(mate, '가')} 맡습니다. 당신은 총선까지 당과 민심을 챙기세요.` : prosecutor ? '사실인 사유에 증거를 내세요. 사실이 아닌 사유에 증거를 밀면 역풍입니다.' : '사실인 사유는 해명으로 인정 가능성을 줄이고, 사실이 아닌 사유는 반박 자료로 정리하세요.'}`
          : st.stage === 'passed'
            ? '헌재 결정이 나왔습니다.'
            : st.stage === 'failed' ? '소추안이 부결됐습니다.' : st.stage === 'lapsed' ? '표결 기한을 넘겨 소추안이 폐기됐습니다.' : '소추안은 발의되지 않았습니다.';

  const leadsAlly = playerParty(sc, s) === 'ally';
  const delegatedNote = leadsAlly
    ? st.stage === 'draft' || st.stage === 'filed'
      ? `당신은 ${s.parties.ally.name}(${s.parties.ally.seats}석)을 이끕니다. ${playerRole(sc, s)?.home?.label ?? '대표실'}에서 당론을 정하세요 — 찬성이면 우리 표 대부분이 찬성, 불참이면 대부분 빠집니다.${st.allyLine ? ` 지금 당론: ${ALLY_LINE[st.allyLine]}.` : ' 아직 당론이 없습니다.'}`
      : `당론: ${st.allyLine ? ALLY_LINE[st.allyLine] : '정하지 않음'}. 이제 결과를 감당하며 총선까지 당을 지키세요.`
    : floorDelegated
    ? prosecutor
      ? `사유 고르기·발의·표결 요구는 ${josa(mate, '가')} 합니다. 당신은 ${playerRole(sc, s)?.home?.label ?? '집무실'}에서 당의 방향(당론·출구)을 정해 표를 움직이세요.`
      : `표결 지연 같은 국회 일은 ${josa(mate, '가')} 합니다. 당신은 ${playerRole(sc, s)?.home?.label ?? '집무실'}에서 사과할지 맞설지 정해 표를 움직이세요.`
    : undefined;

  return (
    <section className="space-y-3" data-testid="case" aria-label="탄핵소추">
      <div className="panel p-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[12px] font-black tracking-[0.14em] text-lamp-dim">⚖ {cfg.office} 탄핵소추안</h3>
          <span className="text-xs font-black text-paper" data-testid="case-stage">{STAGE_WORD[st.stage]}{st.court && ` → ${st.court === 'upheld' ? '인용(파면)' : '기각'}`}</span>
        </div>
        <CaseSteps sc={sc} s={s} />
        {!delegatedNote && <p className="mt-2 text-xs leading-relaxed text-ink-300">{guide}</p>}
        {delegatedNote && <p className="mt-1.5 rounded-lg border border-lamp/25 bg-lamp/[0.06] px-2 py-1.5 text-xs font-bold leading-relaxed text-paper" data-testid="case-delegated">🤝 {delegatedNote}</p>}

        {showVote && (
          <div className="mt-2 rounded-xl border border-white/10 bg-black/40 p-2" data-testid="case-forecast">
            <div className="flex items-baseline justify-between text-xs font-black text-paper">
              <span>예상 찬성 {f.yes}표</span>
              <span className="text-ink-300">의결선 {f.needed}{st.stage === 'draft' && handsOn ? ` · 발의 ${f.propose}` : ''}</span>
            </div>
            <div className="relative my-1.5 h-2.5 rounded bg-white/10" aria-label={`찬성 예상 약 ${f.yes}표, 필요 ${f.needed}표`}>
              <span className="absolute inset-y-0 left-0 rounded" style={{ width: `${Math.min(100, (f.yes / total) * 100)}%`, background: s.parties[P].color }} />
              <span className="absolute inset-y-[-3px] w-0.5 bg-paper" style={{ left: `${(f.needed / total) * 100}%` }} />
              {st.stage === 'draft' && handsOn && <span className="absolute inset-y-[-3px] w-0.5 bg-lamp" style={{ left: `${(f.propose / total) * 100}%` }} />}
            </div>
            {!handsOn && (
              <button onClick={() => setShowDetail(!showDetail)} aria-expanded={showDetail} data-testid="case-parts" className="flex min-h-11 w-full items-center justify-between gap-2 text-left text-[11px] text-ink-400">
                <span>{leadsAlly ? <>{s.parties.ally.name} 찬성 약 <b className="text-paper">{f.parts.ally}</b>표{st.allyLine ? ` (당론: ${ALLY_LINE[st.allyLine]})` : ''} · </> : ''}표 내역 {showDetail ? '접기' : '보기'}</span>
                <span className={`transition ${showDetail ? 'rotate-180' : ''}`}>▾</span>
              </button>
            )}
            {(handsOn || showDetail) && <div className="text-[11px] leading-relaxed text-ink-300">
              {s.parties[P].name} {f.parts.prosecutor}{f.parts.defect > 0 && ` (이탈 ${f.parts.defect})`} · {s.parties.ally.name} {f.parts.ally}{st.allyLine && <b className="text-paper" data-testid="case-ally-line">{` (당론: ${ALLY_LINE[st.allyLine]})`}</b>} · 무소속·기타 약 {f.parts.independent}
              {f.parts.push !== 0 && ` · 설득 ${f.parts.push > 0 ? '+' : ''}${f.parts.push}`}
              {cfg.vote.pushCap !== undefined && (st.push.yes >= cfg.vote.pushCap || st.push.no >= cfg.vote.pushCap) && <b className="text-lamp">{` (설득은 한쪽에 ${cfg.vote.pushCap}표까지 — 더 움직이지 않음)`}</b>}
              {f.parts.members !== 0 && ` · 의원 명부 ${f.parts.members > 0 ? '+' : ''}${f.parts.members}`} · 명분 {caseStrength(sc, s)} — 무기명이라 ±{cfg.vote.noise} 흔들림
            </div>}
            {st.stage === 'filed' && nightsLeft !== undefined && (
              <div className="mt-1 text-[11px] font-black text-lamp">
                {voteWindow(sc, s) ? (nightsLeft === 0 ? '오늘 밤이 마지막 표결 기회' : `표결 기한까지 ${nightsLeft + 1}일 밤`) : '내일부터 표결할 수 있다'}
                {st.callTonight && ' · 오늘 밤 표결 요구됨'}
                {st.delayTonight && ' · 오늘 밤 지연 시도'}
              </div>
            )}
          </div>
        )}
        {st.yes !== undefined && (
          <p className="mt-2 rounded-lg bg-black/40 px-2 py-1.5 text-xs font-bold text-paper" data-testid="case-vote">
            🔨 {st.voteDay}일째 밤 표결 — 찬성 {st.yes} / 의결선 {cfg.passSeats} → {st.stage === 'failed' ? '부결' : '가결'}
          </p>
        )}
        {st.court && (
          <p className="mt-2 rounded-lg bg-black/40 px-2 py-1.5 text-xs font-bold text-paper" data-testid="case-court">
            ⚖ 헌재 {st.court === 'upheld' ? '인용 — 파면 (게임 속 결과)' : '기각 — 직무 복귀'} · 파면 의견 {st.courtVotes}/{cfg.court.judges} (필요 {cfg.court.needed})
          </p>
        )}

        <div className="mt-2 flex flex-wrap gap-1.5">
          {prosecutor && st.stage === 'draft' && does('file') && (
            <button
              disabled={!canFile(sc, s)}
              onClick={() => setAsk({
                title: '탄핵소추안을 발의할까요?',
                body: `사유 ${cfg.grounds.filter((g) => st.grounds[g.id].drafted).length}가지로 발의합니다. 발의 뒤에는 사유를 바꿀 수 없습니다. 내일부터 ${cfg.voteNights}일 밤 안에 표결하지 않으면 폐기됩니다.`,
                label: '발의',
                run: () => dispatch({ type: 'caseFile' }),
              })}
              data-testid="case-file"
              className="btn-game flex min-h-11 items-center gap-2 px-3 text-xs font-black text-bad disabled:opacity-40"
            >
              소추안 발의 {ap(cfg.ap.file)}
            </button>
          )}
          {prosecutor && st.stage === 'filed' && !st.callTonight && does('call') && (
            <button disabled={!canCall(sc, s)} onClick={() => dispatch({ type: 'caseCall' })} data-testid="case-call" className="btn-game flex min-h-11 items-center gap-2 px-3 text-xs font-black disabled:opacity-40">
              오늘 밤 표결 요구 {ap(cfg.ap.call)}
            </button>
          )}
          {!prosecutor && st.stage === 'filed' && !st.delayTonight && does('delay') && (
            <button disabled={!canDelay(sc, s)} onClick={() => dispatch({ type: 'caseDelay' })} data-testid="case-delay" className="btn-game flex min-h-11 items-center gap-2 px-3 text-xs font-black disabled:opacity-40">
              합법 지연 — 의사진행발언 {ap(cfg.ap.delay)}
            </button>
          )}
        </div>
      </div>

      <div className="panel p-3">
        {groundsOpen ? (
          <button onClick={() => setShowGrounds(false)} aria-expanded className="mb-2 flex min-h-11 w-full items-center justify-between text-left" disabled={actOnGrounds}>
            <h3 className="text-[12px] font-black tracking-[0.14em] text-lamp-dim">소추 사유</h3>
            {!actOnGrounds && <span className="text-ink-300">▴</span>}
          </button>
        ) : (
          <button onClick={() => setShowGrounds(true)} aria-expanded={false} className="flex min-h-11 w-full items-center justify-between gap-2 text-left" data-testid="grounds-fold">
            <span>
              <span className="block text-[12px] font-black tracking-[0.14em] text-lamp-dim">소추 사유</span>
              <span className="block text-xs text-ink-300">
                {cfg.grounds.length}개 중 넣은 사유 <b className="text-paper">{draftedGrounds(sc, s).length}개</b>
                {draftedGrounds(sc, s).length > 0 && ` — ${draftedGrounds(sc, s).map((g) => g.label).join(' · ')}`} · 펼쳐 보기
              </span>
            </span>
            <span className="text-ink-300">▾</span>
          </button>
        )}
        {groundsOpen && <ul className="space-y-1.5">
          {cfg.grounds.map((g) => {
            const gs = st.grounds[g.id];
            const known = caseTruth(s, g.id, me);
            const mine = prosecutor ? gs.evidence : gs.defense;
            const drafted = !!gs.drafted;
            return (
              <li key={g.id} className={`rounded-xl border p-2 ${drafted ? 'border-lamp/40 bg-lamp/[0.06]' : 'border-white/10 bg-black/40'}`} data-ground={g.id}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-black text-paper">
                      {drafted && <span className="mr-1 text-lamp">✓</span>}
                      {g.label}{' '}
                      {g.severity > 0 && <span className="text-bad" aria-label={`중대성 ${g.severity}`}>{'●'.repeat(g.severity)}</span>}
                    </div>
                    <div className="text-[11px] text-ink-400">{g.blurb}</div>
                    <div className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] font-bold text-ink-300">
                      <span>명분 +{g.pull}</span>
                      {!g.judiciable ? <span className="text-bad">헌재 판단 대상 아님</span> : <span>{known === undefined ? '사실 여부 모름' : known ? '사실로 보인다' : '근거가 약하다'}</span>}
                      {gs.evidence > 0 && <span>증거 {gs.evidence}</span>}
                      {gs.defense > 0 && <span>해명 {gs.defense}</span>}
                      {gs.recognized !== undefined && <span className={gs.recognized ? 'text-bad' : 'text-good'}>{gs.recognized ? '헌재: 위반 인정' : '헌재: 인정 안 함'}</span>}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    {prosecutor && st.stage === 'draft' && does('draft') && (
                      <button disabled={!canDraft(sc, s, g.id, !drafted)} onClick={() => dispatch({ type: 'caseDraft', groundId: g.id, on: !drafted })} data-testid={`case-draft-${g.id}`} className="btn-game flex min-h-11 items-center gap-1.5 px-2.5 text-xs font-black disabled:opacity-40">
                        {drafted ? '빼기' : '넣기'} {ap(cfg.ap.draft)}
                      </button>
                    )}
                    {prosecutor && known === undefined && canCaseProbe(sc, s, g.id) && (
                      <button onClick={() => dispatch({ type: 'caseProbe', groundId: g.id })} data-testid={`case-probe-${g.id}`} className="btn-game flex min-h-11 items-center gap-1.5 px-2.5 text-xs font-black">
                        사실 확인 {ap(cfg.ap.probe)}
                      </button>
                    )}
                    {st.stage === 'passed' && !st.court && drafted && g.judiciable && mine < 2 && does('argue') && (
                      <button disabled={!canArgue(sc, s, g.id)} onClick={() => dispatch({ type: 'caseArgue', groundId: g.id })} data-testid={`case-argue-${g.id}`} className="btn-game flex min-h-11 items-center gap-1.5 px-2.5 text-xs font-black disabled:opacity-40">
                        {prosecutor ? '증거 제출' : '해명·반론'} {ap(cfg.ap.argue)}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>}
        {groundsOpen && !prosecutor && st.stage === 'draft' && <p className="mt-2 text-[11px] text-ink-400">사유는 {josa(s.parties[P].name, '이')} 고릅니다. ✓ 표시가 지금 넣은 사유입니다.</p>}
        {groundsOpen && st.stage !== 'draft' && <p className="mt-2 text-[11px] text-ink-400">{josa(s.parties[D].name, '은')} 자기 쪽 일이라 사유가 사실인지 처음부터 압니다.</p>}
      </div>

      <ElectionBox sc={sc} s={s} />

      <ConfirmModal
        open={!!ask}
        title={ask?.title ?? ''}
        body={ask?.body ?? ''}
        confirmLabel={ask?.label ?? ''}
        danger
        onConfirm={() => {
          ask?.run();
          setAsk(undefined);
        }}
        onCancel={() => setAsk(undefined)}
      />
    </section>
  );
}

const ROLES: PartyRole[] = ['ruling', 'opposition', 'ally', 'independent'];

/** 장 중간 총선 결과 — 개표 전에는 날짜만 */
/** 탄핵 일정 네 칸 — 발의·표결·총선·헌재 (지금 단계는 밝게). 서류철과 하루 결산이 같이 쓴다 */
export function CaseSteps({ sc, s }: { sc: Scenario; s: GameState }) {
  const cfg = sc.impeachCase;
  const st = s.impeachCase;
  if (!cfg || !st) return null;
  const lastNight = lastVoteNight(sc, s);
  const steps = [
    { k: '발의', d: st.filedDay ? `${st.filedDay}일째` : `~${cfg.fileTo}일째`, on: st.stage === 'draft' },
    { k: '표결', d: st.voteDay ? `${st.voteDay}일째` : st.filedDay ? `~${lastNight}일째` : '보고+3일', on: st.stage === 'filed' },
    { k: '총선', d: `${sc.election?.day ?? '-'}일째`, on: !!sc.election && s.day <= sc.election.day && !['draft', 'filed'].includes(st.stage) },
    { k: '헌재', d: `${cfg.court.day}일째`, on: st.stage === 'passed' && !st.court },
  ];
  return (
    <ol className="mt-2 grid grid-cols-4 gap-1 text-center text-[11px] font-bold" data-testid="case-steps">
      {steps.map((x) => (
        <li key={x.k} className={`rounded-lg px-1 py-1.5 ${x.on ? 'bg-lamp/15 text-lamp' : 'bg-white/[0.03] text-ink-400'}`}>
          <div className="font-black">{x.k}</div>
          <div>{x.d}</div>
        </li>
      ))}
    </ol>
  );
}

export function ElectionBox({ sc, s }: { sc: Scenario; s: GameState }) {
  if (!sc.election) return null;
  const e = s.election;
  if (!e) {
    return (
      <div className="panel px-3 py-2 text-xs text-ink-400" data-testid="election">
        <b className="text-paper">🗳 총선 {sc.election.day}일째 밤</b>{s.day < sc.election.day ? ` · ${sc.election.day - s.day}일 남음` : ' · 오늘 밤 개표'} — 지지율·정당성으로 갈림(헌재와 무관)
      </div>
    );
  }
  return (
    <div className="panel p-3" data-testid="election">
      <h3 className="mb-2 text-[12px] font-black tracking-[0.14em] text-lamp-dim">🗳 총선 결과 — 재적 {e.totalBefore} → {sc.election.totalSeats}</h3>
      <ul className="space-y-1">
        {ROLES.map((r) => {
          const p = s.parties[r];
          const d = e.after[r] - e.before[r];
          return (
            <li key={r} className="flex items-center gap-2 text-xs">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
              <span className="flex-1 font-bold text-paper">{p.name}</span>
              <span className="tabular-nums text-ink-400">{e.before[r]} →</span>
              <b className="w-10 text-right tabular-nums text-paper">{e.after[r]}</b>
              <span className={`w-10 text-right text-[11px] font-black tabular-nums ${d > 0 ? 'text-good' : d < 0 ? 'text-bad' : 'text-ink-400'}`}>{d > 0 ? `+${d}` : d}</span>
              <span className="w-12 text-right text-[11px] tabular-nums text-ink-400">{Math.round(e.share[r] * 100)}%</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
