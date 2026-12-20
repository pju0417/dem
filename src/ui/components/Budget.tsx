/** 예산 정국 — 증액 칸이 모자라는 협상 테이블, 법정 기한, 쪽지 예산 */
import { useState } from 'react';
import {
  askById, budgetAgreed, memberById, budgetCost, budgetAgreeShare, budgetOn, budgetOpen, budgetSatisfied, budgetShare, budgetUsed, canMoveBudget, canNote,
  type GameState, type Scenario, type Side,
} from '../../engine';
import { useGame } from '../../store/gameStore';
import { ConfirmModal } from './common';
import { CostTag, TimeWarnings } from './Clock';
import { REGIONS } from './RegionMap';

const OWNER_LABEL = { ruling: '여당·정부', opposition: '야당', ally: '협력정당 청구서' } as const;

export function BudgetPanel({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const [noteRegion, setNoteRegion] = useState<string>();
  if (!budgetOn(sc, s)) return null;
  const cfg = sc.budget!;
  const b = s.budget!;
  if (!b.result && !budgetOpen(sc, s)) return null;
  const me = s.playerSide;
  const used = budgetUsed(sc, s);
  const region = (id: string) => REGIONS.find((r) => r.id === id)?.name ?? id;
  const color = (owner: keyof typeof OWNER_LABEL) => (owner === 'ally' ? s.parties.ally.color : s.parties[owner].color);
  const name = (owner: keyof typeof OWNER_LABEL) => (owner === 'ally' ? s.parties.ally.name : s.parties[owner].name);
  const cost = budgetCost(sc, s, cfg.moveMinutes);
  // 예산으로 지키기로 한 약속이 걸린 권역
  const promised = new Set(
    (s.promises ?? [])
      .filter((p) => p.side === me && p.state === 'open' && sc.memberRules?.promiseKinds[me].find((k) => k.id === p.kind)?.keptBy === 'budget')
      .map((p) => memberById(sc, p.memberId)?.region),
  );
  const toDeadline = cfg.deadlineDay - s.day;
  const status = (side: Side) => {
    const { got, total } = budgetShare(sc, s, side);
    return { got, total, ok: budgetSatisfied(sc, s, side), need: Math.round(budgetAgreeShare(sc, s, side) * 100) };
  };
  const header = b.result
    ? b.result === 'agreed' ? (b.onTime ? '법정 기한 안 여야 합의 처리' : '기한 넘겨 여야 합의 처리') : b.result === 'solo' ? '여당 주도 처리' : '부결 — 준예산'
    : b.late ? (cfg.lateTalks ? '기한 넘김 — 정기국회 마지막 날까지 협상, 오늘 밤 표결' : `기한 넘김 — 정부 원안 자동 부의, 오늘 밤 표결`) : toDeadline > 0 ? `법정 기한까지 ${toDeadline}일` : '오늘 밤이 법정 처리 기한';
  return (
    <section className="panel p-3" data-testid="budget" aria-label="예산 정국">
      <h3 className="mb-1 text-[12px] font-black tracking-[0.14em] text-lamp-dim">💰 예산안 협상 — {header}</h3>
      {!b.result && (
        <p className="mb-2 text-xs leading-relaxed text-ink-300">
          증액할 수 있는 칸은 {cfg.pool}칸. 정부 원안이 대부분을 차지하고 있어, 무엇을 넣으려면 무엇을 빼야 합니다. 양쪽 다 <b>자기 요구가 {Math.round(cfg.agreeShare * 100)}% 이상</b>(칸 기준) 반영되면 합의합니다.
          {cfg.aiHoldout && !b.late && !b.onTime && ` 단, 기한 전에는 상대가 버팁니다 — 상대는 자기 요구가 ${Math.round((cfg.agreeShare + cfg.aiHoldout) * 100)}% 이상이어야 합의합니다. 기한 안 합의를 원하면 더 내줘야 합니다.`}
          {!b.late && (cfg.lateTalks
            ? ' 기한을 넘기면 책임 공방으로 양쪽이 조금씩 잃지만, 협상은 정기국회 마지막 날(표결 날)까지 이어집니다 — 실제로 가장 흔한 길.'
            : ' 기한 밤까지 합의하지 못하면 정부 원안이 그대로 본회의에 올라가고, 원안에 없던 항목은 사라집니다.')}
        </p>
      )}
      {/* 칸 막대 */}
      <div className="mb-2 flex gap-1" aria-label={`합의안 ${used}/${cfg.pool}칸`}>
        {Array.from({ length: cfg.pool }).map((_, i) => {
          let n = 0;
          const owner = b.table.map((id) => askById(sc, id)!).find((a) => (n += a.cost) > i)?.owner;
          return <span key={i} className="h-3 flex-1 rounded" style={{ background: owner ? color(owner) : 'rgb(255 255 255 / 0.08)' }} />;
        })}
      </div>
      <div className="mb-2 grid grid-cols-2 gap-2 text-xs font-bold">
        {(['ruling', 'opposition'] as Side[]).map((side) => {
          const x = status(side);
          return (
            <div key={side} className="rounded-lg bg-black/40 px-2 py-1.5" data-budget-side={side}>
              <span style={{ color: s.parties[side].color }}>{s.parties[side].name}</span> 요구 {x.got}/{x.total}칸 —{' '}
              <span className={x.ok ? 'text-good' : 'text-bad'}>{x.ok ? '합의 가능' : `불만 (${x.need}% 필요)`}</span>
            </div>
          );
        })}
      </div>
      {!b.result && budgetAgreed(sc, s) && b.late && <p className="mb-2 rounded-lg bg-good/15 px-2 py-1.5 text-xs font-bold text-good">지금 안이면 양쪽 다 합의합니다 — 기한은 넘겼지만 오늘 밤 합의 처리.</p>}
      {!b.result && budgetAgreed(sc, s) && !b.late && <p className="mb-2 rounded-lg bg-good/15 px-2 py-1.5 text-xs font-bold text-good">지금 안이면 양쪽 다 합의합니다 — 기한 밤까지 지키면 법정 기한 안 합의 처리.</p>}
      <ul className="space-y-1.5">
        {cfg.asks.map((a) => {
          const on = b.table.includes(a.id);
          const ok = canMoveBudget(sc, s, a.id, !on);
          return (
            <li key={a.id} className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 p-2" data-ask={a.id}>
              <span className="h-8 w-1.5 shrink-0 rounded" style={{ background: color(a.owner) }} />
              <div className="min-w-0 flex-1">
                <div className={`text-sm font-black ${on ? 'text-paper' : 'text-ink-400 line-through decoration-ink-400/50'}`}>
                  {a.label}
                  {a.owner === me && promised.has(a.region) && <span className="ml-1.5 inline-block rounded bg-lamp/15 px-1 text-[12px] font-black text-lamp">📒 약속한 권역</span>}
                </div>
                <div className="text-[12px] text-ink-400">
                  {a.owner === 'ally' ? name('ally') : OWNER_LABEL[a.owner]} · {region(a.region)} · {a.cost}칸{a.original ? ' · 정부 원안' : ''}
                </div>
              </div>
              {!b.result && !b.late && (
                <button
                  disabled={!ok}
                  onClick={() => dispatch({ type: 'budget', askId: a.id, put: !on })}
                  data-testid={`budget-${a.id}`}
                  className="btn-game flex min-h-11 shrink-0 flex-col items-end justify-center px-2.5 py-1 text-xs font-black disabled:opacity-40"
                >
                  {on ? '빼기' : '넣기'}
                  <CostTag sc={sc} s={s} apCost={1} cost={cost} color={s.parties[me].color} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {!b.result && <TimeWarnings sc={sc} s={s} cost={cost} />}
      {/* 쪽지 예산 */}
      {cfg.note && !b.result && (
        <details className="mt-3 rounded-xl border border-white/10 bg-black/30 p-2">
          <summary className="min-h-11 cursor-pointer py-2 text-xs font-black text-lamp">✉ 쪽지 예산 — 회색 지대 {b.notes[me].length ? '(넣음)' : ''}</summary>
          <p className="mb-2 text-xs leading-relaxed text-ink-300">
            예결위 막판에 비공식 쪽지로 지역 사업을 끼워 넣습니다. 그 권역 판세와 그 권역 의원 관계(+{cfg.note.rel})가 오르지만, 표결 밤에 {Math.round(cfg.note.exposeChance * 100)}% 확률로 드러나 「밀실 예산」 비판을 받습니다. 한 번만.
          </p>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {(sc.clock?.regions ?? []).map((r) => (
              <button key={r.id} disabled={!canNote(sc, s, r.id)} onClick={() => setNoteRegion(r.id)} data-testid={`note-${r.id}`} className="btn-game min-h-11 px-2 text-xs font-black disabled:opacity-40">
                {r.name}{promised.has(r.id) && ' 📒'}
              </button>
            ))}
          </div>
        </details>
      )}
      <ConfirmModal
        open={!!noteRegion}
        title="쪽지 예산을 넣을까요?"
        body={`${noteRegion ? region(noteRegion) : ''} 지역 사업을 쪽지로 끼워 넣습니다. 드러나면 정당성 −5·중도 신뢰 −3.`}
        confirmLabel="쪽지를 넣는다"
        danger
        onConfirm={() => {
          if (noteRegion) dispatch({ type: 'budgetNote', region: noteRegion });
          setNoteRegion(undefined);
        }}
        onCancel={() => setNoteRegion(undefined)}
      />
    </section>
  );
}
