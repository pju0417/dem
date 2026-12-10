/**
 * 밸런스 시뮬레이터 — npm run simulate [판수]
 * 진영 × 정책(random / greedy)별 엔딩 분포를 출력한다.
 */
import { createGame, playerCanUse, reduce, type GameState, type Scenario, type Side } from '../src/engine';
import { Rng } from '../src/engine/rng';
import { scenarios } from '../src/data/scenarios';

type Policy = 'random' | 'greedy';
const N = Number(process.argv[2] ?? 1000);

function legalMoves(sc: Scenario, s: GameState): { actionId: string; billId?: string }[] {
  const moves: { actionId: string; billId?: string }[] = [];
  for (const a of sc.actions) {
    if (a.side !== s.playerSide || a.outOfProcedure) continue;
    if (a.target) {
      for (const b of sc.bills) if (playerCanUse(sc, s, a.id, b.id)) moves.push({ actionId: a.id, billId: b.id });
    } else if (playerCanUse(sc, s, a.id)) moves.push({ actionId: a.id });
  }
  return moves;
}

function greedyPick(sc: Scenario, s: GameState, moves: { actionId: string; billId?: string }[], rng: Rng) {
  const side = s.playerSide;
  const score = (m: { actionId: string; billId?: string }) => {
    const a = sc.actions.find((x) => x.id === m.actionId)!;
    const bill = m.billId ? sc.bills.find((b) => b.id === m.billId) : undefined;
    let v = rng.next();
    if (side === 'ruling') {
      if (a.kind === 'schedule') v += 5 + (bill?.weight.ruling ?? 0) + (bill?.centristStance ?? 0) - (bill?.id === 'B3' ? 6 : 0);
      if (a.id === 'r_ally' && s.world.allyRelation < 60) v += 7;
      if (a.id === 'r_briefing' && s.parties.ruling.gauges.centrist < 50) v += 4;
      if (a.kind === 'amend' && bill && bill.centristStance < 0) v += 5 + bill.weight.ruling;
    } else {
      if (a.kind === 'filibuster') v += 5 + (bill?.weight.opposition ?? 0) + (bill?.id === 'B3' ? 4 : 0) - (bill && bill.centristStance > 0 ? 6 : 0);
      if (a.kind === 'persuadeAlly' && s.world.allyRelation >= 45) v += 7;
      if (a.kind === 'amend' && bill && s.bills[bill.id].status !== 'pending') v += 4 + bill.weight.opposition;
      if (a.id === 'o_briefing' && s.parties.opposition.gauges.centrist < 50) v += 4;
      if (a.kind === 'challenge') v += 3;
    }
    return v;
  };
  return moves.sort((x, y) => score(y) - score(x))[0];
}

function playOnce(sc: Scenario, side: Side, policy: Policy, seed: number) {
  const rng = new Rng(seed * 7919);
  let s = createGame(sc, side, seed);
  for (let guard = 0; guard < 200 && s.phase !== 'ended'; guard++) {
    if (s.phase === 'morning') {
      const ev = sc.events.find((e) => e.id === s.currentEventId)!;
      const n = ev.choices[side]!.length;
      s = reduce(sc, s, { type: 'chooseEvent', index: Math.floor(rng.next() * n) });
    } else if (s.phase === 'strategy') {
      const moves = legalMoves(sc, s);
      if (moves.length === 0 || (policy === 'random' && rng.chance(0.15))) {
        s = reduce(sc, s, { type: 'endStrategy' });
        continue;
      }
      const m = policy === 'random' ? moves[Math.floor(rng.next() * moves.length)] : greedyPick(sc, s, moves, rng);
      s = reduce(sc, s, { type: 'act', ...m });
    } else if (s.phase === 'evening') {
      s = reduce(sc, s, { type: 'nextDay' });
    }
  }
  return s;
}

for (const sc of scenarios) {
  console.log(`\n=== ${sc.title} (${N}판씩) ===`);
  const hh: Record<string, number> = {};
  for (const side of sc.playableSides) {
    for (const policy of ['random', 'greedy'] as Policy[]) {
      const dist: Record<string, number> = {};
      let perf = 0;
      let legit = 0;
      let passed = 0;
      for (let i = 1; i <= N; i++) {
        const s = playOnce(sc, side, policy, i);
        const e = s.ending!;
        const title = sc.endings.find((x) => x.id === e.endingId)!.title;
        dist[`${e.quadrant} ${title}`] = (dist[`${e.quadrant} ${title}`] ?? 0) + 1;
        perf += e.performance;
        legit += e.legitimacy;
        passed += Object.values(s.bills).filter((b) => b.status === 'passed' && !b.struck).length;
      }
      if (policy === 'greedy') hh[side] = Object.entries(dist).filter(([k]) => k.startsWith('HH')).reduce((a, [, v]) => a + v, 0) / N;
      console.log(`\n[${side} / ${policy}] 평균 성과 ${(perf / N).toFixed(1)} · 정당성 ${(legit / N).toFixed(1)} · 통과 법안 ${(passed / N).toFixed(2)}개`);
      for (const [k, v] of Object.entries(dist).sort((a, b) => b[1] - a[1])) {
        console.log(`  ${k.padEnd(20)} ${((v / N) * 100).toFixed(1)}%`);
      }
    }
  }
  const [a, b] = [hh.ruling ?? 0, hh.opposition ?? 0];
  const ratio = Math.max(a, b) / Math.max(0.001, Math.min(a, b));
  console.log(`\nHH 도달률(greedy) 여당 ${(a * 100).toFixed(1)}% / 야당 ${(b * 100).toFixed(1)}% → ${ratio > 2 ? '⚠ 불균형 (2배 초과)' : '✓ 균형 범위'}`);
}
