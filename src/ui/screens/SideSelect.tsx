import { motion } from 'framer-motion';
import { getScenario } from '../../data/scenarios';
import type { Side } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { Hemicycle } from '../components/Hemicycle';
import { Button, Panel, SIDE_LABEL, seatGroups, thresholds } from '../components/common';

export function SideSelect() {
  const { scenarioId, pickSide, goTitle } = useGame();
  const sc = getScenario(scenarioId);
  const night = !!sc.night;

  return (
    <div className="relative min-h-screen">
      {/* 상단 표지 */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[56vh] min-h-80">
        <Art id={`cover-${sc.id}`} tint="#2f3a4a" size="1200×675" className="h-full w-full">
          <div className="absolute inset-0 bg-gradient-to-b from-ink-950/40 via-ink-950/70 to-ink-950" />
        </Art>
      </div>

      <div className="relative mx-auto max-w-5xl px-5 py-6">
        <button className="btn-ghost min-h-11 px-3 text-sm" onClick={goTitle}>← 연대기로</button>
        <motion.div initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
          <p className="mt-6 text-xs font-black tracking-[0.3em] text-lamp">{sc.era}</p>
          <h1 className="mt-1 text-3xl font-black text-paper sm:text-5xl" style={{ textShadow: '0 3px 0 rgb(0 0 0 / 0.5)' }}>{sc.title}</h1>
          <p className="mt-3 max-w-3xl leading-relaxed text-ink-300">{sc.summary}</p>
          <p className="mt-1 text-xs text-ink-400">모티프: {sc.motif}</p>
        </motion.div>

        <div className="mx-auto mt-6 max-w-sm">
          <Hemicycle groups={seatGroups(sc)} thresholds={thresholds(sc.totalSeats)} />
          <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-ink-300">
            {sc.parties.map((p) => (
              <span key={p.role} className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                {p.name} <b className="text-paper">{p.seats}</b>
              </span>
            ))}
          </div>
        </div>

        <div className="relative mt-8 grid gap-5 md:grid-cols-2">
          {/* VS 배지 — 시계 모드는 서로 겨루는 판이 아니다 */}
          {!night && <div className="pointer-events-none absolute left-1/2 top-[7.5rem] z-10 hidden h-16 w-16 -translate-x-1/2 items-center justify-center rounded-full border-2 border-lamp bg-ink-950 text-xl font-black text-lamp shadow-[0_0_30px_rgb(242_223_167/0.4)] md:flex">
            VS
          </div>}
          {sc.playableSides.map((side: Side, i) => {
            const party = sc.parties.find((p) => p.role === side)!;
            const intro = sc.sideIntro[side];
            return (
              <motion.div
                key={side}
                initial={{ x: i === 0 ? -30 : 30, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                transition={{ delay: 0.15, type: 'spring', stiffness: 120, damping: 18 }}
              >
                <Panel
                  className="flex h-full flex-col overflow-hidden"
                  style={{ borderColor: `color-mix(in srgb, ${party.color} 55%, transparent)`, boxShadow: `0 20px 50px -24px color-mix(in srgb, ${party.color} 60%, transparent)` }}
                >
                  <Art id={`${sc.id}/side-${side}`} tint={party.color} size="1200×675" className="aspect-[16/9] w-full">
                    <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-ink-900/20 to-transparent" />
                    <div className="absolute inset-x-0 top-0 h-1.5" style={{ background: party.color }} />
                    <div className="absolute bottom-3 left-5 right-5 flex items-end justify-between">
                      <h2 className="text-4xl font-black" style={{ color: party.color, textShadow: '0 2px 10px rgb(0 0 0 / 0.8)' }}>{party.name}</h2>
                      <span className="rounded-full bg-black/70 px-2.5 py-1 text-sm font-black text-paper">
                        {SIDE_LABEL[side]} · {party.seats}석
                      </span>
                    </div>
                  </Art>
                  <div className="flex flex-1 flex-col p-5 pt-3">
                    <p className="font-bold text-paper">🎯 {intro.goal}</p>
                    <h3 className="mt-4 text-xs font-black tracking-widest text-good">강점</h3>
                    <ul className="mt-1 space-y-1 text-sm text-ink-300">
                      {intro.strengths.map((t) => <li key={t}>＋ {t}</li>)}
                    </ul>
                    <h3 className="mt-3 text-xs font-black tracking-widest text-bad">위험</h3>
                    <ul className="mt-1 space-y-1 text-sm text-ink-300">
                      {intro.risks.map((t) => <li key={t}>－ {t}</li>)}
                    </ul>
                    <div className="flex-1" />
                    <Button className="mt-5 text-base" shine color={party.color} onClick={() => pickSide(side)}>
                      {night ? `${party.name} 의원의 밤 ▶` : `${party.name}${sc.roles ? ' — 인물 고르기 ▶' : '으로 시작'}`}
                    </Button>
                  </div>
                </Panel>
              </motion.div>
            );
          })}
        </div>

        {night ? (
          <Panel ornate className="mt-8 p-5 text-sm leading-relaxed text-ink-300">
            <b className="text-lamp">이 밤은 이기는 판이 아닙니다.</b> 두 진영 모두 같은 국회의원 한 사람입니다. 시계가 흐르고, 행동마다 몇 분이 듭니다.
            결말은 <b className="text-paper">결과</b>(국회가 해제를 요구했는가)와 <b className="text-paper">나의 밤</b>(그동안 당신이 어디에 서서 무엇을 했는가)로 정해집니다.
            절차 밖의 선택(⚠)은 어느 편이 쓰든 같은 무게로 기록됩니다.
          </Panel>
        ) : (
        <Panel ornate className="mt-8 p-5 text-sm leading-relaxed text-ink-300">
          <b className="text-lamp">어떻게 이기나요?</b> 엔딩은 두 축으로 평가됩니다. <b className="text-paper">성과</b>(법안을 통과시켰는가 / 막거나 고쳤는가)와
          <b className="text-paper"> 정당성</b>(절차를 지켰는가, 중도층이 신뢰하는가). 숫자로 이겨도 정당성을 잃으면 다음 선거에서 심판받습니다.
          각 진영에는 절차 밖의 선택(⚠)이 하나씩 있으며, 쓰는 순간 특수 엔딩으로 이어집니다.
        </Panel>
        )}
      </div>
    </div>
  );
}
