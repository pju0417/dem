/** 인사청문회(검증 → 청문회 → 보고서·임명) + 공직자 탄핵소추 */
import { useState } from 'react';
import {
  canDecide, canFocus, canImpeach, canInquire, canProbe, canRally, canReport, hearingCost, hearingOn, hearingStep, impeachForecast, impeachOpen, impeachTargets, knownTruth, verdictWord,
  HEARING_ATTACKER, HEARING_TARGET, type GameState, type Nominee, type Scenario,
} from '../../engine';
import { useGame } from '../../store/gameStore';
import { ConfirmModal } from './common';
import { CostTag } from './Clock';
import { josa } from '../../engine/josa';

const STAGE: Record<string, string> = { nominated: '청문 대기', heard: '청문 끝', appointed: '임명', withdrawn: '물러남' };

type Ask = { title: string; body: string; label: string; run: () => void };

export function HearingPanel({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const [ask, setAsk] = useState<Ask>();
  const [open, setOpen] = useState(false);
  if (!hearingOn(sc, s)) return null;
  const h = sc.hearing!;
  const step = hearingStep(sc, s);
  const imp = s.hearing!.impeach;
  const showImpeach = !!h.impeachment && (impeachOpen(sc, s) || !!imp);
  if (step === 'closed' && !showImpeach) return null;
  const me = s.playerSide;
  const attacker = me === HEARING_ATTACKER;
  // 임명권은 대통령에게 — 다른 여당 인물은 건의한다
  const isDecider = !attacker && !!h.decider && s.playerRole === h.decider;
  const ask_ = (x: string) => (!attacker && h.decider && s.playerRole && !isDecider ? `${x} 건의` : x);
  const color = s.parties[me].color;
  const office = (n: Nominee) => n.office.replace(' 후보자', '');
  const tag = (minutes: number) => <CostTag sc={sc} s={s} apCost={1} cost={hearingCost(sc, s, minutes)} color={color} />;
  const header =
    step === 'probe' ? `검증 기간 — 청문회까지 ${h.hearingDay - s.day}일`
      : step === 'focus' ? '오늘 인사청문회'
        : step === 'decide' ? '경과보고서·임명 결정 — 오늘 밤'
          : '탄핵소추 정국';
  const guide =
    step === 'probe' ? (attacker
      ? '의혹을 하나씩 사실 확인하세요(자료 요구·현장 확인). 확인한 결과는 우리만 압니다. 청문회 날 몰아붙일 의혹을 고르는 데 씁니다.'
      : `${isDecider ? '참모들과' : '대통령실과'} 사전 검증을 하세요. 사실인 의혹을 알면 청문회 날 해명 준비를 할 수 있고, 흠이 크면 미리 지명 철회${isDecider ? '를 결정할' : '를 건의할'} 수도 있습니다.`)
      : step === 'focus' ? (attacker
        ? `후보자마다 의혹 ${h.maxFocus}건에 질의를 집중합니다. 사실이면 흠이 드러나지만, 사실무근을 몰아붙이면 「신상털기」 역풍을 맞습니다.`
        : `후보자마다 의혹 ${h.maxFocus}건에 해명 자료를 준비합니다. 야당이 그 의혹을 물으면 흠이 1점 줄고, 사실무근이면 깔끔히 정리됩니다.`)
        : step === 'decide' ? (attacker
          ? '청문 경과보고서를 채택할지 정합니다. 흠이 큰데 채택하면 지지층이 실망하고, 흠이 없는데 거부하면 「발목 잡기」가 됩니다.'
          : `보고서가 없어도 대통령은 임명할 수 있습니다(인사청문회법). 대신 흠 점수만큼 중도 신뢰를 잃습니다. 흠이 크면 지명 철회${isDecider || !h.decider ? '' : ' 건의'}도 방법입니다.`)
          : attacker
            ? `임명된 장관에게 탄핵소추안을 낼 수 있습니다(재적 1/3 발의, 과반 ${h.impeachment!.passSeats}표로 의결, 다음 날 밤 무기명 표결). 의석이 모자라 여당 이탈표가 있어야 합니다 — 흠이 작으면 「탄핵 남용」 역풍.${h.inquiry ? ` 과반이 어렵다면 국정조사 요구(재적 1/4) — 조사계획서는 다음 날 본회의에서 여당이 처리한다.` : ''}`
            : `야당이 장관 탄핵소추안을 낼 수 있습니다. 표를 단속하거나, 흠이 큰 장관은 경질${isDecider || !h.decider ? '해' : '을 건의해'} 소추안을 폐기시킬 수 있습니다.${h.inquiry ? ' 야당이 국정조사를 요구하면 다음 날 조사계획서를 승인할지 정합니다.' : ''}`;
  // 청문이 끝나고 더 할 일(탄핵 발의·표결)이 없으면 한 줄로 접어 둔다
  const settled = step === 'closed' && (imp ? !!imp.result : impeachTargets(sc, s).length === 0);
  if (settled && !open) {
    return (
      <section className="panel p-3" data-testid="hearing" aria-label="인사청문회">
        <button onClick={() => setOpen(true)} aria-expanded={false} data-testid="hearing-fold" className="flex min-h-11 w-full items-center justify-between gap-2 text-left">
          <span>
            <span className="block text-[12px] font-black tracking-[0.14em] text-lamp-dim">🪑 인사청문회 — 끝남</span>
            <span className="block text-xs text-ink-300">
              {h.nominees.map((n) => `${office(n)} ${STAGE[s.hearing!.nominees[n.id].stage]}`).join(' · ')}
              {imp?.result && ` · 탄핵소추 ${imp.result === 'passed' ? '가결' : imp.result === 'failed' ? '부결' : '폐기'}`} · 펼쳐 보기
            </span>
          </span>
          <span className="text-ink-300">▾</span>
        </button>
      </section>
    );
  }
  return (
    <section className="panel p-3" data-testid="hearing" aria-label="인사청문회">
      <h3 className="mb-1 flex items-center justify-between gap-2 text-[12px] font-black tracking-[0.14em] text-lamp-dim">
        <span>🪑 인사청문회 — {header}</span>
        {settled && <button onClick={() => setOpen(false)} className="flex min-h-11 min-w-11 items-center justify-center text-ink-300" aria-label="접기">▴</button>}
      </h3>
      <p className="mb-2 text-xs leading-relaxed text-ink-300">{guide}</p>
      <ul className="space-y-2">
        {h.nominees.map((n) => {
          const st = s.hearing!.nominees[n.id];
          const out = st.stage === 'withdrawn';
          return (
            <li key={n.id} className="rounded-xl border border-white/10 bg-black/40 p-2" data-nominee={n.id}>
              <div className="flex items-baseline justify-between gap-2">
                <div className={`text-sm font-black ${out ? 'text-ink-400 line-through' : 'text-paper'}`}>{st.stage === 'appointed' ? office(n) : n.office}</div>
                <span className="shrink-0 text-[11px] font-bold text-ink-300">
                  {STAGE[st.stage]}
                  {st.verdict !== undefined && ` · ${verdictWord(st.verdict)}${st.verdict ? ` (흠 ${st.verdict})` : ''}`}
                  {st.report && ` · 보고서 ${st.report === 'adopted' ? '채택' : '거부'}`}
                  {st.forced && ' · 보고서 없이 임명'}
                </span>
              </div>
              <div className="mb-1.5 text-[11px] text-ink-400">{n.blurb}</div>
              {!out && st.stage !== 'appointed' && (
                <ul className="space-y-1">
                  {n.doubts.map((d) => {
                    const ds = st.doubts[d.id];
                    const known = knownTruth(s, me, n.id, d.id);
                    const mark = attacker ? ds.pressed : ds.defended;
                    const can = step === 'probe' ? canProbe(sc, s, n.id, d.id) : step === 'focus' ? canFocus(sc, s, n.id, d.id) : false;
                    const verb = step === 'probe' ? '사실 확인' : attacker ? '질의 집중' : '해명 준비';
                    return (
                      <li key={d.id} className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2 py-1" data-doubt={d.id}>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-paper">
                            {d.label} <span className="text-bad" aria-label={`무게 ${d.severity}`}>{'●'.repeat(d.severity)}</span>
                          </div>
                          <div className="text-[11px] text-ink-400">
                            {known === undefined ? '사실 여부 모름' : known ? '사실로 보인다' : '근거가 약하다'}
                            {ds.pressed && ' · 야당 질의'}
                            {!attacker && ds.defended && ' · 해명 준비함'}
                            {ds.exposed === true && ' · 청문회에서 확인됨'}
                            {ds.exposed === false && ' · 사실무근으로 정리'}
                          </div>
                        </div>
                        {(step === 'probe' || step === 'focus') && st.stage === 'nominated' && !mark && (
                          <button
                            disabled={!can}
                            onClick={() => dispatch({ type: step === 'probe' ? 'hearingProbe' : 'hearingFocus', nomineeId: n.id, doubtId: d.id })}
                            data-testid={`hearing-${n.id}-${d.id}`}
                            className="btn-game flex min-h-11 shrink-0 flex-col items-end justify-center px-2.5 py-1 text-xs font-black disabled:opacity-40"
                          >
                            {verb}
                            {tag(step === 'probe' ? h.probeMinutes : h.focusMinutes)}
                          </button>
                        )}
                        {step === 'focus' && mark && <span className="shrink-0 text-[11px] font-black text-lamp">✓ {verb}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {attacker && step === 'decide' && st.stage === 'heard' && !st.report && (
                  <>
                    <button disabled={!canReport(sc, s, n.id)} onClick={() => dispatch({ type: 'hearingReport', nomineeId: n.id, adopt: true })} data-testid={`report-${n.id}-adopt`} className="btn-game min-h-11 px-3 text-xs font-black disabled:opacity-40">보고서 채택 {tag(h.decideMinutes)}</button>
                    <button disabled={!canReport(sc, s, n.id)} onClick={() => dispatch({ type: 'hearingReport', nomineeId: n.id, adopt: false })} data-testid={`report-${n.id}-refuse`} className="btn-game min-h-11 px-3 text-xs font-black disabled:opacity-40">채택 거부 {tag(h.decideMinutes)}</button>
                  </>
                )}
                {!attacker && step === 'decide' && st.stage === 'heard' && !st.decision && (
                  <button disabled={!canDecide(sc, s, n.id, true)} onClick={() => dispatch({ type: 'hearingDecide', nomineeId: n.id, appoint: true })} data-testid={`decide-${n.id}-appoint`} className="btn-game min-h-11 px-3 text-xs font-black disabled:opacity-40">
                    {ask_(st.report === 'refused' ? '보고서 없이 임명' : '임명')} {tag(h.decideMinutes)}
                  </button>
                )}
                {!attacker && st.decision === 'appoint' && st.stage === 'heard' && <span className="self-center text-[11px] font-black text-lamp">✓ 오늘 밤 임명</span>}
                {!attacker && canDecide(sc, s, n.id, false) && (
                  <button
                    onClick={() => setAsk({
                      title: st.stage === 'appointed' ? `${josa(office(n), '을')} ${ask_('경질') === '경질' ? '경질할까요?' : '경질하자고 건의할까요?'}` : `${n.office} 지명을 ${ask_('지명 철회') === '지명 철회' ? '철회할까요?' : '철회하자고 건의할까요?'}`,
                      body: st.stage === 'appointed'
                        ? '「인사 검증 실패」 책임론으로 당내 결속과 지지층이 흔들립니다. 진행 중인 탄핵소추안은 폐기됩니다.'
                        : '「인사 검증 실패」 책임론으로 당내 결속과 지지층이 흔들립니다. 대신 흠이 큰 후보를 끝까지 끌고 가는 비용은 피합니다.',
                      label: ask_(st.stage === 'appointed' ? '경질' : '지명 철회'),
                      run: () => dispatch({ type: 'hearingDecide', nomineeId: n.id, appoint: false }),
                    })}
                    data-testid={`decide-${n.id}-withdraw`}
                    className="btn-game min-h-11 px-3 text-xs font-black"
                  >
                    {ask_(st.stage === 'appointed' ? '경질' : '지명 철회')} {tag(h.decideMinutes)}
                  </button>
                )}
                {attacker && st.stage === 'appointed' && canImpeach(sc, s, n.id) && (
                  <button
                    onClick={() => setAsk({
                      title: `${office(n)} 탄핵소추안을 낼까요?`,
                      body: `내일 밤 무기명 표결, 재적 과반(${h.impeachment!.passSeats}표)이 있어야 가결됩니다. 우리 의석만으로는 모자라 여당 이탈표가 필요합니다. 부결되면 흠이 작을수록 「탄핵 남용」 역풍이 큽니다. 한 판에 한 번.`,
                      label: '소추안 발의',
                      run: () => dispatch({ type: 'impeach', nomineeId: n.id }),
                    })}
                    data-testid={`impeach-${n.id}`}
                    className="btn-game min-h-11 px-3 text-xs font-black text-bad"
                  >
                    탄핵소추안 발의 {tag(h.impeachment!.minutes)}
                  </button>
                )}
                {attacker && st.stage === 'appointed' && canInquire(sc, s, n.id) && (
                  <button
                    onClick={() => setAsk({
                      title: `${office(n)} 의혹 국정조사를 요구할까요?`,
                      body: `재적 4분의 1(${h.inquiry!.proposeSeats}석)이면 요구가 성립합니다. 내일 본회의에 조사계획서가 올라가는데, 승인 여부는 과반을 가진 여당 손에 있습니다 — 받으면 조사가 열리고, 부결하면 여당이 「방탄」 역풍을 맞습니다. 한 판에 한 번.`,
                      label: '국정조사 요구',
                      run: () => dispatch({ type: 'inquiry', nomineeId: n.id }),
                    })}
                    data-testid={`inquiry-${n.id}`}
                    className="btn-game min-h-11 px-3 text-xs font-black"
                  >
                    🔎 국정조사 요구 {tag(h.inquiry!.minutes)}
                  </button>
                )}
                {s.hearing!.inquiry?.nomineeId === n.id && (
                  <span className="self-center text-[11px] font-black text-lamp">🔎 국정조사 요구 — {s.hearing!.inquiry.day === s.day ? '내일 조사계획서' : '조사계획서 처리됨'}</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {imp && <ImpeachBox sc={sc} s={s} attacker={attacker} />}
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

function ImpeachBox({ sc, s, attacker }: { sc: Scenario; s: GameState; attacker: boolean }) {
  const dispatch = useGame((x) => x.dispatch);
  const imp = s.hearing!.impeach!;
  const n = sc.hearing!.nominees.find((x) => x.id === imp.nomineeId)!;
  const office = n.office.replace(' 후보자', '');
  const i = sc.hearing!.impeachment!;
  const color = s.parties[s.playerSide].color;
  if (imp.result) {
    const text = imp.result === 'void' ? '대상이 물러나 소추안 폐기' : imp.result === 'passed' ? `가결 (찬성 ${imp.yes}) — 직무 정지, 헌재 심판은 회기 뒤` : `부결 (찬성 ${imp.yes} / 필요 ${i.passSeats})`;
    return <p className="mt-2 rounded-lg bg-black/40 px-2 py-1.5 text-xs font-bold text-paper" data-testid="impeach-result">🔨 {office} 탄핵소추안 — {text}</p>;
  }
  const f = impeachForecast(sc, s);
  const used = attacker ? imp.appeal : imp.whip;
  const pct = Math.min(100, Math.round((f.yes / sc.totalSeats) * 100));
  return (
    <div className="mt-2 rounded-xl border border-bad/40 bg-black/40 p-2" data-testid="impeach">
      <div className="text-xs font-black text-paper">🔨 {office} 탄핵소추안 — {imp.day === s.day ? '내일 밤' : '오늘 밤'} 무기명 표결</div>
      <div className="relative my-1.5 h-2.5 rounded bg-white/10" aria-label={`찬성 예상 약 ${f.yes}표, 필요 ${f.needed}표`}>
        <span className="absolute inset-y-0 left-0 rounded" style={{ width: `${pct}%`, background: s.parties[HEARING_ATTACKER].color }} />
        <span className="absolute inset-y-[-3px] w-0.5 bg-paper" style={{ left: `${(f.needed / sc.totalSeats) * 100}%` }} />
      </div>
      <div className="text-[11px] text-ink-300">
        찬성 예상 약 {f.yes}표 / 필요 {f.needed}표 — {s.parties[HEARING_TARGET].name} 이탈 예상 {f.defect}표 (무기명이라 ±3 흔들림)
      </div>
      {!used && (
        <button
          disabled={!canRally(sc, s)}
          onClick={() => dispatch({ type: 'impeachRally' })}
          data-testid="impeach-rally"
          className="btn-game mt-1.5 flex min-h-11 items-center gap-2 px-3 text-xs font-black disabled:opacity-40"
        >
          {attacker ? '여당 의원들에게 이탈표 호소' : '반대 당론 — 표 단속'} (±{attacker ? i.defect.appeal : i.defect.whip}표)
          <CostTag sc={sc} s={s} apCost={1} cost={hearingCost(sc, s, i.rallyMinutes)} color={color} />
        </button>
      )}
      {used && <div className="mt-1 text-[11px] font-black text-lamp">✓ {attacker ? '이탈표 호소함' : '표 단속함'}</div>}
    </div>
  );
}
