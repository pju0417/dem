/** 의혹·스캔들 — 며칠에 걸쳐 넘어가는 이야기. 진실은 사실 확인을 해야 안다 */
import { useState } from 'react';
import {
  activeScandals, arcById, arcWho, canScandal, CHECK, optionsFor, optionText, roleIn, scandalCost, scandalsOn, STAGE_LABEL,
  type GameState, type ScandalOption, type ScandalState, type Scenario,
} from '../../engine';
import { useGame } from '../../store/gameStore';
import { ConfirmModal } from './common';
import { CostTag, TimeWarnings } from './Clock';

const STAGE_NOTE: Partial<Record<ScandalState['stage'], string>> = { report: '— 그리고 오늘 첫 보도가 나왔다.', spread: '— 후속 보도가 잇따르며 번지고 있다.' };
const STAGES: ScandalState['stage'][] = ['tip', 'report', 'spread', 'done'];

function ScandalCard({ sc, s, x }: { sc: Scenario; s: GameState; x: ScandalState }) {
  const dispatch = useGame((st) => st.dispatch);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<ScandalOption>();
  const arc = arcById(sc, x.id)!;
  const me = s.playerSide;
  const role = roleIn(x, me);
  const who = arcWho(sc, s, arc);
  const text = (role === 'defend' ? arc.text.target : arc.text.attacker).replaceAll('{who}', who);
  const known = x.checked.includes(me);
  const opts = optionsFor(sc, x, me).map((o) => optionText(o, s.playerRole));
  const picked = x.picks[me] ? opts.find((o) => o.id === x.picks[me]) : undefined;
  const r = sc.scandalRules!;
  const color = role === 'defend' ? '#e0576b' : s.parties[me].color;
  const go = (option: string) => dispatch({ type: 'scandal', arcId: x.id, option });
  const i = STAGES.indexOf(x.stage);
  const canAct = !picked && !x.covered && !(role === 'attack' && x.stage === 'tip');
  return (
    <li className="rounded-xl border bg-black/40 p-3" style={{ borderColor: `color-mix(in srgb, ${color} 45%, transparent)` }} data-scandal={x.id}>
      <div className="flex items-start gap-2">
        <span className="text-xl leading-none">{arc.glyph}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-black">
            <span className="rounded px-1.5 py-0.5 text-white" style={{ background: color }}>{role === 'defend' ? '우리 쪽 의혹' : '상대 의혹'}</span>
            <span className="text-paper">{arc.title}</span>
          </div>
          <div className="mt-0.5 text-[12px] font-bold text-ink-400">{who}</div>
        </div>
      </div>
      {/* 단계 */}
      <ol className="mt-2 grid grid-cols-4 gap-1 text-center text-[12px] font-black" aria-label={`단계: ${STAGE_LABEL[x.stage]}`}>
        {STAGES.map((st, k) => (
          <li key={st} className={`rounded py-1 ${k === i ? 'text-white' : k < i ? 'text-ink-300' : 'text-ink-400'}`} style={k === i ? { background: color } : { background: 'rgb(255 255 255 / 0.05)' }}>
            {STAGE_LABEL[st]}
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs leading-relaxed text-ink-300">
        {text}
        {STAGE_NOTE[x.stage] && <b className="ml-1 text-paper">{STAGE_NOTE[x.stage]}</b>}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] font-bold">
        {x.covered ? (
          <span className="text-bad">⚠ 덮어 둠 — 밤마다 드러날 수 있다</span>
        ) : (
          <span className="flex items-center gap-1 text-ink-300">
            열기
            <span className="h-1.5 w-16 overflow-hidden rounded-full bg-black/60"><span className="block h-full rounded-full bg-bad" style={{ width: `${x.heat}%` }} /></span>
            <b className="tabular-nums text-paper">{x.heat}</b>
          </span>
        )}
        <span className={known ? (x.truth ? 'text-bad' : 'text-good') : 'text-ink-400'}>
          {known ? `자체 조사: ${x.truth ? '사실로 보인다' : '사실이 아닌 것으로 보인다'}` : '진위: 모름'}
        </span>
        {x.stage !== 'done' && !x.covered && <span className="text-ink-400">내일 → {STAGE_LABEL[STAGES[i + 1]]}</span>}
      </div>
      {picked && <p className="mt-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs font-bold text-paper">우리 대응: {picked.label} <span className="text-ink-400">— 결말 때 진실에 따라 판가름</span></p>}
      {s.phase === 'strategy' && x.stage !== 'done' && !x.covered && (
        <div className="mt-2">
          {canScandal(sc, s, me, x.id, CHECK) && (
            <button
              onClick={() => go(CHECK)}
              data-testid={`scandal-check-${x.id}`}
              className="mb-1.5 flex min-h-11 w-full items-center gap-2 rounded-lg border border-lamp/40 px-2.5 text-left text-xs font-black text-lamp transition hover:bg-lamp/10"
            >
              <span className="min-w-0 flex-1">🔎 {r.check.label}<span className="block font-bold text-ink-300">{r.check.desc}</span></span>
              <CostTag sc={sc} s={s} apCost={0} cost={scandalCost(sc, r.check.minutes)} color="#E8B04A" />
            </button>
          )}
          {canAct && (
            <>
              <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-11 w-full items-center justify-between rounded-lg bg-white/5 px-2.5 text-xs font-black text-paper">
                <span>{role === 'defend' ? '대응하기' : '어떻게 다룰까'} {!known && <span className="font-bold text-ink-400">(진위를 모른 채)</span>}</span>
                <span className={`transition ${open ? 'rotate-180' : ''}`}>▾</span>
              </button>
              {open && (
                <ul className="mt-1.5 space-y-1.5">
                  {opts.map((o) => {
                    const ok = canScandal(sc, s, me, x.id, o.id);
                    const cost = scandalCost(sc, o.minutes);
                    return (
                      <li key={o.id}>
                        <button
                          disabled={!ok}
                          data-testid={`scandal-${x.id}-${o.id}`}
                          onClick={() => (o.outOfProcedure ? setConfirm(o) : go(o.id))}
                          className={`flex min-h-11 w-full items-center gap-2 rounded-lg border p-2 text-left transition disabled:opacity-40 ${o.outOfProcedure ? 'border-bad/50 bg-bad/5' : 'border-white/10 enabled:hover:border-lamp/50'}`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className={`block text-xs font-black ${o.outOfProcedure ? 'text-bad' : 'text-paper'}`}>{o.label}</span>
                            <span className="block text-[12px] leading-snug text-ink-300">{o.desc}</span>
                            <TimeWarnings sc={sc} s={s} cost={cost} />
                          </span>
                          {sc.clock && <CostTag sc={sc} s={s} apCost={0} cost={cost} color={color} />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
          {role === 'attack' && x.stage === 'tip' && <p className="text-[12px] text-ink-400">보도가 나오면(내일) 다룰 수 있다. 지금은 사실 확인만.</p>}
        </div>
      )}
      <ConfirmModal
        open={!!confirm}
        title={confirm?.label ?? ''}
        body={confirm?.desc ?? ''}
        confirmLabel="그래도 덮는다"
        danger
        onCancel={() => setConfirm(undefined)}
        onConfirm={() => { const o = confirm!; setConfirm(undefined); go(o.id); }}
      />
    </li>
  );
}

/** 의혹 보드 — 진행 중인 의혹만 */
export function ScandalBoard({ sc, s }: { sc: Scenario; s: GameState }) {
  if (!scandalsOn(sc) || !s.scandals) return null;
  const list = activeScandals(s).sort((a, b) => (a.target === s.playerSide ? -1 : 0) - (b.target === s.playerSide ? -1 : 0));
  if (!list.length) return null;
  return (
    <section className="panel p-3" data-testid="scandals" aria-label="의혹·스캔들">
      <h3 className="mb-2 text-[12px] font-black tracking-[0.14em] text-lamp-dim">🕵 의혹·스캔들 — 제보 → 보도 → 확산 → 결말</h3>
      <ul className="space-y-2">
        {list.map((x) => <ScandalCard key={x.id} sc={sc} s={s} x={x} />)}
      </ul>
    </section>
  );
}
