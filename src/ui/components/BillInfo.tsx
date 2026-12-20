import { forecastBill, memberSwing, oppositionLine, strikeChance, walkoutOpen, type Bill, type GameState, type Scenario } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { effectChips } from '../feedback';
import { Button, Modal, SIDE_LABEL, Stamp } from './common';
import { CATEGORY, STANCE, STANCE_COLOR } from './BillList';
import { EffectChips } from './Guide';
import { TalkLink } from './Talk';
import { WaveringMembers } from './Members';

const LIVE = ['pending', 'scheduled', 'filibuster'];

/**
 * 예상 표 — 심화 모드(forecastFog)는 ±fog 범위로만 보여 준다.
 * 범위 전체가 기준을 넘으면 통과권, 전체가 못 미치면 부족, 걸치면 「안갯속」.
 */
export function fogged(yes: number, needed: number, fog: number) {
  if (!fog) return { text: `${yes}`, ok: yes >= needed, close: Math.abs(yes - needed) <= 3, lo: yes, hi: yes };
  const lo = yes - fog;
  const hi = yes + fog;
  return { text: `${lo}~${hi}`, ok: lo >= needed, close: lo < needed && hi >= needed, lo, hi };
}

/** 법안 한 줄 판세 — 지금 표결하면 몇 표인가 */
export function Forecast({ sc, s, bill, compact }: { sc: Scenario; s: GameState; bill: Bill; compact?: boolean }) {
  const st = s.bills[bill.id];
  if (!LIVE.includes(st.status)) return null;
  const f = forecastBill(s, bill, sc.totalSeats);
  const swing = st.support ?? 0;
  const people = memberSwing(s, bill.id);
  const fog = sc.difficulty?.forecastFog ?? 0;
  const cell = (label: string, yes: number, needed: number) => {
    const r = fogged(yes, needed, fog);
    return (
      <span className={`inline-flex items-baseline gap-1 rounded-md px-1.5 py-0.5 ${r.close ? 'bg-lamp/15' : 'bg-white/5'}`}>
        <span className="text-ink-400">{label}</span>
        <b className={`tabular-nums ${r.ok ? 'text-good' : r.close && fog ? 'text-lamp' : 'text-bad'}`}>{r.text}</b>
        <span className="text-ink-400">/{needed}</span>
        {r.close && <span className="font-black text-lamp">{fog ? '안갯속' : '아슬'}</span>}
      </span>
    );
  };
  return (
    <span className={`flex flex-wrap items-center gap-1.5 text-xs ${compact ? '' : 'mt-1'}`} data-testid="forecast">
      <span className="font-black text-lamp-dim">🗳 지금 표결하면</span>
      {cell('찬성', f.vote.yes, f.vote.needed)}
      {cell('필버 종결', f.cloture.yes, f.cloture.needed)}
      {swing !== 0 && (
        <span className={`rounded-md px-1.5 py-0.5 font-black ${swing * (s.playerSide === 'ruling' ? 1 : -1) > 0 ? 'bg-good/15 text-good' : 'bg-bad/15 text-bad'}`}>
          면담으로 움직인 표 {swing > 0 ? `+${swing}` : swing}
        </span>
      )}
      {people !== 0 && (
        <span className={`rounded-md px-1.5 py-0.5 font-black ${people * (s.playerSide === 'ruling' ? 1 : -1) > 0 ? 'bg-good/15 text-good' : 'bg-bad/15 text-bad'}`}>
          👥 의원 {people > 0 ? `+${people}` : people}
        </span>
      )}
    </span>
  );
}

/** 법안 자세히 보기 — 정책 설명·찬반·판세·표 계산 */
export function BillInfo({ sc, s }: { sc: Scenario; s: GameState }) {
  const id = useGame((x) => x.billInfo);
  const close = () => useGame.getState().openBill(undefined);
  const b = sc.bills.find((x) => x.id === id);
  const me = s.playerSide;
  const color = s.parties[me].color;
  return (
    <Modal open={!!b} wide>
      {b && <Body sc={sc} s={s} b={b} color={color} onClose={close} me={me} />}
    </Modal>
  );
}

function Body({ sc, s, b, color, onClose, me }: { sc: Scenario; s: GameState; b: Bill; color: string; onClose: () => void; me: GameState['playerSide'] }) {
  const st = s.bills[b.id];
  const cat = CATEGORY[b.category] ?? CATEGORY.procedural;
  const ex = b.explainer;
  const f = LIVE.includes(st.status) ? forecastBill(s, b, sc.totalSeats, sc.walkout?.leave ?? 0) : undefined;
  const canWalk = !!sc.walkout && me === 'opposition' && LIVE.includes(st.status) && walkoutOpen(s, b);
  const fog = sc.difficulty?.forecastFog ?? 0;
  const stars = (n: number) => (
    <span>{[0, 1, 2].map((i) => <span key={i} style={{ color: i < n ? '#f2dfa7' : 'rgb(255 255 255 / 0.15)' }}>★</span>)}</span>
  );
  const ruling = s.parties.ruling;
  const opp = s.parties.opposition;
  return (
    <div data-testid="bill-info">
      <div className="flex items-start gap-3">
        <Art id={`bill-${b.category}`} tint={cat.tint} glyph={cat.glyph} size="256²" className="h-16 w-16 shrink-0 rounded-xl ring-1 ring-white/10" />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-black tracking-widest text-lamp-dim">📖 정책 설명 · {cat.label}</div>
          <h2 className="text-2xl font-black leading-tight text-paper">{b.title}</h2>
          <p className="mt-1 text-sm text-ink-300">{b.summary}</p>
        </div>
        <Stamp status={st.status} struck={st.struck} />
      </div>

      {ex && (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {[
            ['🏠 지금은', ex.now],
            ['🔁 통과되면', ex.change],
            ['👥 누가 영향을 받나', ex.affected],
            ['🔥 왜 지금 쟁점인가', ex.why],
          ].map(([h, t]) => (
            <div key={h} className="rounded-xl border border-white/10 bg-black/25 p-3">
              <div className="mb-1 text-xs font-black text-paper">{h}</div>
              <p className="text-[13px] leading-relaxed text-ink-300">{t}</p>
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-good/20 bg-good/5 p-3">
          <div className="mb-1 text-xs font-black text-good">찬성하는 쪽의 논리</div>
          <ul className="space-y-1 text-[13px] text-ink-300">{b.argumentsFor.map((t) => <li key={t}>· {t}</li>)}</ul>
        </div>
        <div className="rounded-xl border border-bad/20 bg-bad/5 p-3">
          <div className="mb-1 text-xs font-black text-bad">반대하는 쪽의 논리</div>
          <ul className="space-y-1 text-[13px] text-ink-300">{b.argumentsAgainst.map((t) => <li key={t}>· {t}</li>)}</ul>
        </div>
      </div>
      {b.amendment && (
        <div className="mt-2 rounded-xl border border-violet-400/20 bg-violet-500/10 p-3 text-[13px] text-violet-100">
          <b>✍ 수정안 — {b.amendment.title}</b>: {b.amendment.summary}
          <div className="mt-0.5 text-xs text-violet-200/80">여야가 수정안에 합의하면 양쪽 정당성이 오르고, 성과는 60%만 인정됩니다.{st.amended ? ' · 이미 수정 합의됨' : ''}</div>
        </div>
      )}

      <div className="mt-3 rounded-xl border border-white/10 bg-black/25 p-3 text-[13px]">
        <div className="mb-2 text-xs font-black text-paper">⚖ 판세</div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-ink-300">
          <span><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: ruling.color }} />{ruling.name}({SIDE_LABEL.ruling})에게 {stars(b.weight.ruling)}</span>
          <span><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: opp.color }} />{opp.name}({SIDE_LABEL.opposition})에게 {stars(b.weight.opposition)}</span>
          <span>중도층 반응 <b style={{ color: STANCE_COLOR[b.centristStance + 2] }}>{STANCE[b.centristStance + 2]}</b></span>
          <span>헌재에서 뒤집힐 위험 <b className={strikeChance(b, st.amended) >= 0.375 ? 'text-bad' : 'text-paper'}>{Math.round(strikeChance(b, st.amended) * 100)}%</b> <span className="text-xs text-ink-400">(청구 시{st.amended ? ' · 수정안이라 절반' : ''})</span></span>
        </div>
        <p className="mt-1.5 text-xs text-ink-400">
          ★은 그 진영에게 이 법안이 얼마나 중요한지입니다. {me === 'ruling' ? '통과시키면 ★만큼 성과가 쌓입니다.' : '막아 내면 ★만큼 성과를 지킵니다.'}
        </p>
        {b.onPass && b.onPass.length > 0 && (
          <div className="mt-2">
            <div className="text-xs font-black text-ink-400">통과되면 추가로</div>
            <EffectChips chips={effectChips(b.onPass, 'ruling', me, sc)} className="mt-1" always />
            {b.onPass.some((e) => e.path === 'flags.filibusterWeakened') && <p className="mt-1 text-xs text-ink-400">이후 필리버스터는 걸린 날 바로 종결 표결로 이어집니다.</p>}
          </div>
        )}
      </div>

      {f && (
        <div className="mt-3 rounded-xl border border-lamp/25 bg-black/30 p-3 text-[13px]" data-testid="bill-forecast">
          <div className="mb-2 text-xs font-black text-paper">🗳 지금 표결하면 — 예상 표 계산</div>
          <VoteLine label={f.vote.walkedOut ? `법안 표결 (야당 퇴장 — 재석 ${f.vote.present}, 출석 과반)` : "법안 표결 (재적 과반)"} r={f.vote} color={color} fog={fog} />
          <VoteLine label="필리버스터 종결 표결 (재적 5분의 3)" r={f.cloture} color={color} fog={fog} />
          {fog ? (
            <p className="mt-2 text-xs leading-relaxed text-ink-400">
              표 계산은 비공개입니다 — 원내 집계는 ±{fog}표 오차가 있습니다. 당내 결속·협력정당 관계·중도 신뢰·면담에 따라 표가 움직입니다.
            </p>
          ) : (
          <p className="mt-2 text-xs leading-relaxed text-ink-400">
            {ruling.name} {f.vote.breakdown.ruling}표{f.vote.breakdown.defectors ? `(이탈 ${f.vote.breakdown.defectors})` : ''} · {s.parties.ally.name} {f.vote.breakdown.ally} · 무소속 약 {f.vote.breakdown.independent}
            {` · ${opp.name} ${f.vote.breakdown.opposition}${s.bills[b.id].amended ? '' : { block: '(당론 반대)', watch: '(자유투표)', amend: '', support: '(당론 찬성)' }[oppositionLine(s, b)]}`}
            {f.vote.breakdown.swing ? ` · 면담·의원 설득으로 움직인 표 ${f.vote.breakdown.swing > 0 ? '+' : ''}${f.vote.breakdown.swing}` : ''}
            <br />무소속 표는 기댓값입니다. 당내 결속·협력정당 관계·중도 신뢰·면담에 따라 표가 움직입니다.
          </p>
          )}
          {canWalk && (
            <div className="mt-2 rounded-lg border border-white/10 bg-black/40 p-2" data-testid="walkout">
              <div className="mb-1.5 text-xs font-black text-paper">표결 때 우리 의원들은</div>
              <div className="grid grid-cols-2 gap-2">
                {[false, true].map((on) => (
                  <button
                    key={String(on)}
                    onClick={() => useGame.getState().dispatch({ type: 'walkout', billId: b.id, on })}
                    aria-pressed={!!st.walkout === on}
                    data-testid={`walkout-${on ? 'on' : 'off'}`}
                    className={`btn-game min-h-11 px-2 text-xs font-black ${!!st.walkout === on ? 'ring-2 ring-lamp text-lamp' : 'opacity-60'}`}
                  >
                    {!!st.walkout === on ? '✓ ' : ''}{on ? '🚪 퇴장으로 항의' : '✋ 남아서 반대 투표'}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[12px] leading-relaxed text-ink-400">
                퇴장하면 반대할 의원의 {Math.round(sc.walkout!.leave * 100)}%가 나가 재석이 줄고, 법안은 출석 과반으로 처리됩니다 — 막지는 못하고 「날치기」 항의만 남습니다(지지층은 결집, 중도는 「보이콧」으로 봅니다). 표가 아슬아슬한 법안이면 남아서 반대하는 편이 낫습니다.
              </p>
            </div>
          )}
          <TalkLink sc={sc} s={s} billId={b.id} />
          <WaveringMembers sc={sc} s={s} billId={b.id} />
        </div>
      )}
      <Button className="mt-5 w-full" variant="ghost" onClick={onClose}>닫기</Button>
    </div>
  );
}

function VoteLine({ label, r, color, fog = 0 }: { label: string; r: { yes: number; needed: number }; color: string; fog?: number }) {
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / 300) * 100))}%`;
  const f = fogged(r.yes, r.needed, fog);
  const verdict = f.ok ? '통과권' : f.close && fog ? '안갯속 — 열어 봐야 안다' : `${r.needed - f.hi}표 이상 부족`;
  return (
    <div className="mb-2">
      <div className="flex justify-between text-[12px]">
        <span className="text-ink-300">{label}</span>
        <span><b className={`tabular-nums ${f.ok ? 'text-good' : f.close && fog ? 'text-lamp' : 'text-bad'}`}>{f.text}</b><span className="text-ink-400"> / {r.needed} {fog ? verdict : f.ok ? '통과권' : `${r.needed - r.yes}표 부족`}</span></span>
      </div>
      <div className="relative mt-1 h-2 rounded-full bg-white/10">
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: pct(f.lo), background: color }} />
        {fog > 0 && <span className="absolute inset-y-0 rounded-full opacity-40" style={{ left: pct(f.lo), width: pct(f.hi - f.lo), background: color }} />}
        <span className="absolute -inset-y-1 w-0.5 bg-lamp" style={{ left: pct(r.needed) }} title={`기준 ${r.needed}`} />
      </div>
    </div>
  );
}
