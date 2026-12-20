import { describe, expect, it } from 'vitest';
import { actionLock, canUse, allyYesVotes, availableTalks, eventChoices, billVote, briefEffects, buildEpilogue, epilogueOutcome, projectSeats, startSeats, quorum, reduce, rulingDefectors, stanceAllows, strikeChance, type GameState, type Scenario , performanceOf } from '../src/engine';
import { createGame } from './start';
import { Rng } from '../src/engine/rng';
import { clotureVote } from '../src/engine/rules';
import { fadeDelta, fatigue } from '../src/engine/actions';
import { applyEffect, getAt } from '../src/engine/paths';
import { getScenario } from '../src/data/scenarios';

const sc: Scenario = getScenario('s01-majority');

/** 아침 이벤트·법안 보고가 있으면 첫 선택지로 넘김 */
function toStrategy(s: GameState, scen: Scenario = sc): GameState {
  for (let i = 0; i < 10 && s.phase === 'morning'; i++) {
    s = s.currentEventId
      ? reduce(scen, s, { type: 'chooseEvent', index: 0 })
      : reduce(scen, s, { type: 'brief', billId: s.briefs![0], index: 0 });
  }
  return s;
}

describe('정족수', () => {
  it('재적 300 기준 151 / 180 / 200', () => {
    expect(quorum.majority(300)).toBe(151);
    expect(quorum.threeFifths(300)).toBe(180);
    expect(quorum.twoThirds(300)).toBe(200);
    expect(quorum.threeFifths(296)).toBe(178);
  });
  it('이탈표: 결속 60 미만 5포인트당 1명', () => {
    expect(rulingDefectors(75)).toBe(0);
    expect(rulingDefectors(60)).toBe(0);
    expect(rulingDefectors(55)).toBe(1);
    expect(rulingDefectors(40)).toBe(4);
  });
  it('협력정당 표: 50↑ 전원 / 30–49 절반 / 30↓ 0', () => {
    expect(allyYesVotes(60, 14)).toBe(14);
    expect(allyYesVotes(40, 14)).toBe(7);
    expect(allyYesVotes(20, 14)).toBe(0);
  });
  it('협력정당 전원 + 여당 전원이면 종결선 통과, 협력정당 이탈 시 무소속 없이는 실패', () => {
    const s = createGame(sc, 'ruling', 1);
    s.parties.independent.seats = 0;
    expect(clotureVote(s, 300, new Rng(1)).passed).toBe(true);
    s.world.allyRelation = 40;
    expect(clotureVote(s, 300, new Rng(1)).passed).toBe(false);
  });
});

describe('경로와 효과', () => {
  it('self/other 별칭과 클램프', () => {
    const s = createGame(sc, 'ruling', 1);
    applyEffect(s, { path: 'self.gauges.base', delta: 100 }, 'opposition');
    expect(s.parties.opposition.gauges.base).toBe(100);
    applyEffect(s, { path: 'other.gauges.unity', delta: -500 }, 'opposition');
    expect(s.parties.ruling.gauges.unity).toBe(0);
    const legit0 = s.world.legitimacy.ruling;
    applyEffect(s, { path: 'world.legitimacy.self', delta: 5 }, 'ruling');
    expect(getAt(s, 'world.legitimacy.ruling', 'ruling')).toBe(legit0 + 5);
  });
});

describe('턴 진행', () => {
  it('reduce는 이전 상태를 바꾸지 않는다', () => {
    const s0 = createGame(sc, 'ruling', 7);
    const snap = JSON.stringify(s0);
    toStrategy(s0);
    expect(JSON.stringify(s0)).toBe(snap);
  });

  it('같은 시드면 같은 결과 (결정적)', () => {
    const play = (seed: number) => {
      let s = toStrategy(createGame(sc, 'ruling', seed));
      s = reduce(sc, s, { type: 'act', actionId: 'r_schedule', billId: 'B1' });
      s = reduce(sc, s, { type: 'endStrategy' });
      return JSON.stringify(s);
    };
    expect(play(42)).toBe(play(42));
  });

  it('필버 없는 법안은 하루 2건까지 처리', () => {
    let s = toStrategy(createGame(sc, 'ruling', 3));
    s.world.filibusterTokens = 0;
    for (const id of ['B4', 'B5', 'B6']) s.bills[id].known = true; // 보고가 들어온 뒤라고 가정
    s = reduce(sc, s, { type: 'act', actionId: 'r_schedule', billId: 'B6' });
    s = reduce(sc, s, { type: 'act', actionId: 'r_schedule', billId: 'B5' });
    s = reduce(sc, s, { type: 'act', actionId: 'r_schedule', billId: 'B4' }); // 3번째는 거부
    expect(s.agenda).toEqual(['B6', 'B5']);
    s = reduce(sc, s, { type: 'endStrategy' });
    expect(s.bills.B6.status).toBe('passed');
    expect(s.bills.B5.status).toBe('passed');
  });

  it('필버가 걸리면 그날 처리 중단, 다음 날 종결 표결 후 처리', () => {
    let s = toStrategy(createGame(sc, 'opposition', 5));
    // 여당 AI가 상정한 첫 법안에 필버
    const target = s.agenda[0];
    expect(target).toBeDefined();
    s = reduce(sc, s, { type: 'act', actionId: 'o_filibuster', billId: target });
    s = reduce(sc, s, { type: 'endStrategy' });
    expect(s.bills[target].status).toBe('filibuster');
    if (s.agenda.length === 0) {
      // 같은 날 두 번째 법안은 처리되지 않음
      expect(Object.values(s.bills).filter((b) => b.status === 'passed').length).toBe(0);
    }
    s = reduce(sc, s, { type: 'nextDay' });
    s = toStrategy(s);
    s = reduce(sc, s, { type: 'endStrategy' });
    expect(['passed', 'filibuster']).toContain(s.bills[target].status);
  });

  it('필버 약화 법안 통과 후: 하루 멈춤 대신 당일 종결 표결로 기록', () => {
    let s = toStrategy(createGame(sc, 'opposition', 5));
    s.flags.filibusterWeakened = true;
    const target = s.agenda[0];
    s = reduce(sc, s, { type: 'act', actionId: 'o_filibuster', billId: target });
    s = reduce(sc, s, { type: 'endStrategy' });
    const today = s.log.filter((l) => l.day === 1).map((l) => l.text);
    expect(today.some((t) => t.includes('하루 멈춰'))).toBe(false);
    expect(today.some((t) => t.includes('오늘 바로 종결 표결'))).toBe(true);
    expect(s.votes.some((v) => v.day === 1 && v.kind === 'cloture' && v.billId === target)).toBe(true);
  });

  it('협력정당 설득 실패 기록은 설득한 진영 이름으로 시작', () => {
    for (let seed = 1; seed < 40; seed++) {
      let s = toStrategy(createGame(sc, 'opposition', seed));
      s = reduce(sc, s, { type: 'act', actionId: 'o_persuade' });
      const l = s.log.find((x) => x.text.includes('설득 실패'));
      if (!l) continue;
      expect(l.text.startsWith(s.parties.opposition.name)).toBe(true);
      expect(l.side).toBe('opposition');
      return;
    }
    throw new Error('설득 실패 사례를 찾지 못함');
  });

  it('AP가 모자라면 행동 거부', () => {
    let s = toStrategy(createGame(sc, 'ruling', 9));
    s = reduce(sc, s, { type: 'act', actionId: 'r_amend', billId: 'B1' });
    const ap = s.ap;
    s = reduce(sc, s, { type: 'act', actionId: 'r_amend', billId: 'B2' });
    if (ap < 2) expect(s.ap).toBe(ap);
  });

  it('절차 밖 행동은 특수 엔딩으로', () => {
    let s = toStrategy(createGame(sc, 'opposition', 11));
    s = reduce(sc, s, { type: 'act', actionId: 'o_occupy' });
    expect(s.flags.occupyUsed).toBe(true);
    for (let i = 0; i < 20 && s.phase !== 'ended'; i++) {
      s = toStrategy(s);
      if (s.phase === 'strategy') s = reduce(sc, s, { type: 'endStrategy' });
      if (s.phase === 'evening') s = reduce(sc, s, { type: 'nextDay' });
    }
    expect(s.phase).toBe('ended');
    expect(s.ending?.endingId).toBe('O_OCCUPY');
  });

  it('여당·야당 모두 회기 종료 후 엔딩에 도달', () => {
    for (const side of ['ruling', 'opposition'] as const) {
      let s = createGame(sc, side, 21);
      for (let i = 0; i < 30 && s.phase !== 'ended'; i++) {
        s = toStrategy(s);
        if (s.phase === 'strategy') s = reduce(sc, s, { type: 'endStrategy' });
        if (s.phase === 'evening') s = reduce(sc, s, { type: 'nextDay' });
      }
      expect(s.phase).toBe('ended');
      expect(s.day).toBe(sc.days);
      expect(s.ending).toBeDefined();
    }
  });
});

describe('미디어·장외', () => {
  it('아침마다 이슈가 보드에 오르고, 사이클이 지나면 사라짐', () => {
    let s = createGame(sc, 'ruling', 4);
    expect(s.issues.length).toBe(1);
    const id = s.issues[0].id;
    s = toStrategy(s);
    s = reduce(sc, s, { type: 'endStrategy' });
    for (let d = 0; d < sc.media!.lifetime + 1 && s.phase !== 'ended'; d++) {
      s = reduce(sc, s, { type: 'nextDay' });
      s = toStrategy(s);
      if (s.phase === 'strategy') s = reduce(sc, s, { type: 'endStrategy' });
    }
    expect(s.issues.some((i) => i.id === id)).toBe(false);
  });

  it('해명으로 이슈를 진화하면 보드에서 사라지고 AP를 쓴다', () => {
    let s = toStrategy(createGame(sc, 'ruling', 4));
    s.issues = [{ id: 'I1', heat: 2, age: 0 }];
    const ap = s.ap;
    s = reduce(sc, s, { type: 'respondIssue', issueId: 'I1', index: 0 });
    expect(s.issues.length).toBe(0);
    expect(s.ap).toBe(ap - 1);
    // 같은 이슈에 하루 한 번만
    s.issues = [{ id: 'I1', heat: 2, age: 0 }];
    expect(reduce(sc, s, { type: 'respondIssue', issueId: 'I1', index: 1 })).toBe(s);
  });

  it('방치한 이슈는 저녁에 겨냥한 진영의 중도 신뢰를 깎는다', () => {
    let s = toStrategy(createGame(sc, 'ruling', 4));
    s.issues = [{ id: 'I1', heat: 3, age: 0 }]; // 여당 겨냥
    s.world.media = { ruling: 50, opposition: 50 };
    const noIssue = reduce(sc, { ...s, issues: [] }, { type: 'endStrategy' });
    const withIssue = reduce(sc, s, { type: 'endStrategy' });
    expect(withIssue.parties.ruling.gauges.centrist).toBeLessThan(noIssue.parties.ruling.gauges.centrist);
  });

  it('언론 주도권 차이만큼 저녁에 중도 신뢰가 움직이고, 50으로 돌아간다', () => {
    let s = toStrategy(createGame(sc, 'ruling', 4));
    s.issues = [];
    s.world.media = { ruling: 80, opposition: 50 };
    const r0 = s.parties.ruling.gauges.centrist;
    s = reduce(sc, s, { type: 'endStrategy' });
    expect(s.parties.ruling.gauges.centrist).toBeGreaterThanOrEqual(r0 + 1);
    expect(s.world.media!.ruling).toBeLessThan(80);
  });

  it('가짜뉴스는 상대에게 이슈를 띄우고, 발각되면 스캔들 + 특수 엔딩', () => {
    let s = toStrategy(createGame(sc, 'opposition', 4));
    s.issues = [];
    s = reduce(sc, s, { type: 'act', actionId: 'o_fake' });
    expect(s.issues.some((i) => i.id === 'F_vs_R')).toBe(true);
    const mine = (x: typeof s) => x.covertOps.filter((o) => o.side === 'opposition');
    expect(mine(s).length).toBe(1);
    // 반드시 발각되도록 위험 100%로 바꾼 시나리오
    const risky = { ...sc, actions: sc.actions.map((a) => (a.id === 'o_fake' ? { ...a, covert: { ...a.covert!, risk: 1 } } : a)) };
    s = reduce(risky, s, { type: 'endStrategy' });
    expect(s.flags.scandal_opposition).toBe(1);
    expect(mine(s).length).toBe(0);
    expect(s.issues.some((i) => i.id === 'S_FAKE_O')).toBe(true);
    for (let i = 0; i < 20 && s.phase !== 'ended'; i++) {
      if (s.phase === 'evening') s = reduce(risky, s, { type: 'nextDay' });
      if (s.phase === 'morning') s = toStrategy(s, risky);
      if (s.phase === 'strategy') s = reduce(risky, s, { type: 'endStrategy' });
    }
    expect(s.ending?.endingId).toBe('O_SCANDAL');
  });

  it('뒷돈 후원금은 오늘 AP를 늘린다', () => {
    let s = toStrategy(createGame(sc, 'ruling', 4));
    const ap = s.ap;
    s = reduce(sc, s, { type: 'act', actionId: 'r_fund' });
    expect(s.ap).toBe(ap - 1 + 3);
  });

  it('물타기는 나를 겨냥한 이슈 열기를 낮춘다', () => {
    let s = toStrategy(createGame(sc, 'ruling', 4));
    s.issues = [{ id: 'I1', heat: 1, age: 0 }, { id: 'I5', heat: 2, age: 0 }];
    s = reduce(sc, s, { type: 'act', actionId: 'r_smoke' });
    expect(s.issues.map((i) => i.id)).toEqual(['I5']);
  });
});

describe('역할(인물) 플레이', () => {
  const start = (side: 'ruling' | 'opposition', role: string, seed = 11) => toStrategy(createGame(sc, side, seed, { role, name: '  홍길동 ' }));

  it('역할·이름이 상태에 남고, 다른 진영 역할은 고를 수 없다', () => {
    const s = start('ruling', 'r_leader');
    expect(s.playerRole).toBe('r_leader');
    expect(s.playerName).toBe('홍길동');
    expect(() => createGame(sc, 'ruling', 1, { role: 'o_hopeful' })).toThrow();
  });

  it('맡지 않은 무대의 행동은 직접 못 하고, 역할 전용 행동은 할 수 있다', () => {
    const s = start('ruling', 'r_president');
    const bill = sc.bills.find((b) => s.bills[b.id].status === 'pending' && s.bills[b.id].known)!.id;
    expect(reduce(sc, s, { type: 'act', actionId: 'r_schedule', billId: bill })).toBe(s); // 국회는 원내 몫
    expect(reduce(sc, s, { type: 'act', actionId: 'r_tv' })).toBe(s); // 언론도 지도부 몫
    const after = reduce(sc, s, { type: 'act', actionId: 'r_address' });
    expect(after.ap).toBe(s.ap - 2);
    expect(reduce(sc, s, { type: 'act', actionId: 'r_order', billId: bill })).toBe(s); // 원내 지시는 당 대표 몫
    const asked = reduce(sc, s, { type: 'act', actionId: 'r_ask', billId: bill }); // 대통령은 요청
    expect(asked.bills[bill].status).toBe('scheduled');
  });

  it('동료(AI)가 플레이어가 맡지 않은 무대를 움직이고, 기록에 동료 표시가 남는다', () => {
    let any = false;
    for (let seed = 1; seed <= 20 && !any; seed++) {
      const s = start('ruling', 'r_leader', seed);
      any = s.log.some((l) => l.byTeammate && /상정/.test(l.text));
    }
    expect(any).toBe(true); // 당 대표를 맡으면 원내대표(동료)가 법안을 상정한다
  });

  it('언론을 맡지 않은 역할은 이슈에 직접 대응하지 않는다', () => {
    const s = start('opposition', 'o_hopeful');
    for (const live of s.issues) expect(reduce(sc, s, { type: 'respondIssue', issueId: live.id, index: 0 })).toBe(s);
  });

  it('역할 전용 사건은 그 역할에게만 나온다', () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (const [side, role] of [['ruling', 'r_floor'], ['opposition', 'o_floor']] as const) {
        let s = createGame(sc, side, seed, { role });
        for (let d = 0; d < 12 && s.phase !== 'ended'; d++) {
          if (s.phase === 'morning') {
            expect(sc.events.find((e) => e.id === s.currentEventId)?.roles).toBeUndefined();
            s = toStrategy(s);
          } else if (s.phase === 'strategy') s = reduce(sc, s, { type: 'endStrategy' });
          else s = reduce(sc, s, { type: 'nextDay' });
        }
      }
    }
  });
});

describe('면담·법안별 표', () => {
  const startRole = (side: 'ruling' | 'opposition', role: string, seed = 5) => toStrategy(createGame(sc, side, seed, { role }));

  it('면담은 AP를 쓰고, 효과를 적용하고, 한 판에 한 번만', () => {
    const s = startRole('ruling', 'r_floor');
    const t = availableTalks(sc, s).find((x) => x.id === 'TR_ally')!;
    expect(t).toBeTruthy();
    const next = reduce(sc, s, { type: 'talk', talkId: t.id, path: [0] });
    expect(next.ap).toBe(s.ap - t.apCost);
    expect(next.world.allyRelation).toBe(Math.min(100, s.world.allyRelation + 12));
    expect(next.talksDone).toContain('TR_ally');
    expect(next.lastTalk).toEqual({ id: 'TR_ally', path: [0], ok: true });
    expect(next.log.at(-1)!.text).toMatch(/^\[면담 · /);
    expect(reduce(sc, next, { type: 'talk', talkId: t.id, path: [0] })).toBe(next);
  });

  it('대화가 이어지는 선택은 끝까지 골라야 하고, 맡지 않은 무대·다른 역할의 면담은 못 한다', () => {
    const s = startRole('ruling', 'r_floor');
    expect(reduce(sc, s, { type: 'talk', talkId: 'TR_indep', path: [0] })).toBe(s); // 이어지는 대화에서 멈춤
    expect(reduce(sc, s, { type: 'talk', talkId: 'TR_anchor', path: [1] })).toBe(s); // 언론은 당 대표 몫
    expect(reduce(sc, s, { type: 'talk', talkId: 'TP_court', path: [0] })).toBe(s); // 대통령 전용
    const ok = reduce(sc, s, { type: 'talk', talkId: 'TR_indep', path: [1] });
    expect(ok.bills.B1.support).toBe((s.bills.B1.support ?? 0) - 1);
  });

  it('대통령은 협력정당 면담이 없고, 대통령실 면담이 있다', () => {
    const s = startRole('ruling', 'r_president');
    const ids = availableTalks(sc, s).map((t) => t.id);
    expect(ids.some((id) => id.startsWith('TP_'))).toBe(true);
    expect(ids).not.toContain('TR_ally');
    expect(sc.roles!.find((r) => r.id === 'r_president')!.nonpartisan).toBe(true);
  });

  it('법안별 표 이동은 종결 표결에 더해지고, 음수도 된다', () => {
    const s = createGame(sc, 'ruling', 3);
    s.world.allyRelation = 60;
    s.parties.ruling.gauges.unity = 80;
    const base = clotureVote(s, 300, undefined, 'B1').yes;
    applyEffect(s, { path: 'bills.B1.support', delta: -5 }, 'ruling');
    expect(s.bills.B1.support).toBe(-5);
    expect(clotureVote(s, 300, undefined, 'B1').yes).toBe(base - 5);
    expect(clotureVote(s, 300, undefined, 'B2').yes).toBe(base);
  });

  it('보류된 법안은 상정할 수 없다', () => {
    let s = startRole('ruling', 'r_floor');
    s = structuredClone(s);
    s.bills.B3.status = 'withheld';
    expect(reduce(sc, s, { type: 'act', actionId: 'r_schedule', billId: 'B3' })).toBe(s);
  });
});

describe('에필로그 (다음 총선 장면)', () => {
  const withEnding = (side: 'ruling' | 'opposition', ruling: number, opposition: number, quadrant: 'HH' | 'HL' | 'LH' | 'LL' = 'HH', role?: string): GameState => {
    const s = createGame(sc, side, 1);
    return { ...s, playerRole: role ?? s.playerRole, ending: { endingId: 'x', performance: 60, legitimacy: 60, quadrant, projectedSeats: { ruling, opposition, others: 300 - ruling - opposition } } };
  };

  it('결과 해석: 1당·등급·접전', () => {
    expect(epilogueOutcome({ ruling: 205, opposition: 65, others: 30 })).toMatchObject({ winner: 'ruling', tier: 'twoThirds', close: false });
    expect(epilogueOutcome({ ruling: 90, opposition: 180, others: 30 })).toMatchObject({ winner: 'opposition', tier: 'threeFifths' });
    expect(epilogueOutcome({ ruling: 160, opposition: 110, others: 30 }).tier).toBe('majority');
    expect(epilogueOutcome({ ruling: 140, opposition: 130, others: 30 })).toMatchObject({ tier: 'plurality', close: true, margin: 10 });
  });

  it('내 의석이 늘면 환호, 줄면 침묵, 그대로면 1당 여부로 — 양 진영 대칭', () => {
    const cases: [side: 'ruling' | 'opposition', r: number, o: number, cut: string][] = [
      ['ruling', 180, 90, 'win'], ['ruling', 150, 120, 'lose'], ['ruling', 169, 101, 'hold'],
      ['opposition', 150, 125, 'win'], ['opposition', 170, 95, 'lose'], ['opposition', 170, 108, 'stall'],
      ['ruling', 136, 134, 'close'], ['opposition', 136, 134, 'close'],
    ];
    for (const [side, r, o, cut] of cases) {
      const cuts = buildEpilogue(sc, withEnding(side, r, o));
      expect(cuts.map((c) => c.id), `${side} ${r}/${o}`).toContain(cut);
      expect(cuts.filter((c) => c.reveal)).toHaveLength(1);
      for (const c of cuts) {
        expect(c.lines.length).toBeGreaterThan(0);
        for (const l of c.lines) expect(l).not.toMatch(/[{}]/);
      }
    }
    expect(buildEpilogue(sc, withEnding('opposition', 150, 125)).find((c) => c.id === 'win')!.art).toBe(`${sc.id}/epilogue-win-opposition`);
    expect(buildEpilogue(sc, withEnding('opposition', 170, 108)).find((c) => c.id === 'stall')!.art).toBe(`${sc.id}/epilogue-lose-opposition`);
  });

  it('조사·이름·의석 변화 치환', () => {
    const up = buildEpilogue(sc, withEnding('opposition', 100, 170)).flatMap((c) => c.lines).join('\n');
    expect(up).toContain('새솔당과 한결당의 유세차');
    expect(up).toContain('새솔당 170석. 지금보다 63석 늘었다.');
    expect(up).toContain('단독 과반이다.');
    const down = buildEpilogue(sc, withEnding('ruling', 120, 150)).flatMap((c) => c.lines).join('\n');
    expect(down).toContain('한결당 120석. 지금보다 48석 줄었다.');
    expect(down).toContain('새솔당이 150석으로 제1당이 됐다.');
  });

  it('다음 총선 의석은 정당성 축과 같은 방향 — 정당성 낮으면 늘지 않고, 높으면 줄지 않음', () => {
    for (const side of ['ruling', 'opposition'] as const) {
      const s = createGame(sc, side, 1);
      const now = startSeats(sc)[side];
      // 지지율은 크게 올랐지만 중도·정당성은 무너진 경우
      s.parties[side].gauges.approval = 70; s.parties[side].gauges.centrist = 20; s.world.legitimacy[side] = 25;
      expect(projectSeats(sc, s)[side]).toBeLessThanOrEqual(now);
      // 지지율은 떨어졌지만 중도·정당성은 높은 경우
      s.parties[side].gauges.approval = 20; s.parties[side].gauges.centrist = 75; s.world.legitimacy[side] = 80;
      expect(projectSeats(sc, s)[side]).toBeGreaterThanOrEqual(now);
      const p = projectSeats(sc, s);
      expect(p.ruling + p.opposition + p.others).toBe(sc.totalSeats);
      expect(p.others).toBeGreaterThanOrEqual(5);
    }
  });

  it('대통령(당적 없음)은 정부 시점 자막', () => {
    const cuts = buildEpilogue(sc, withEnding('ruling', 100, 170, 'HL', 'r_president'));
    const all = cuts.flatMap((c) => c.lines).join('\n');
    expect(all).toContain('정부는 해낸 일을');
    expect(all).toContain('여소야대');
    expect(all).not.toContain('한결당과 새솔당의 유세차');
  });
});

describe('법안 보고 (하루에 1~2건씩 들어오는 법안)', () => {
  const answer = (s: GameState, pick: (billId: string) => number) => {
    if (s.currentEventId) s = reduce(sc, s, { type: 'chooseEvent', index: 0 });
    while (s.phase === 'morning' && s.briefs?.length) s = reduce(sc, s, { type: 'brief', billId: s.briefs[0], index: pick(s.briefs[0]) });
    return s;
  };

  it('첫날엔 보고된 법안만 서류철에 있고, 보고를 마쳐야 전략 회의가 열린다', () => {
    for (const side of ['ruling', 'opposition'] as const) {
      let s = createGame(sc, side, 3);
      const day1 = sc.bills.filter((b) => b.arrives === 1).map((b) => b.id);
      expect(s.briefs).toEqual(day1);
      expect(sc.bills.filter((b) => s.bills[b.id].known).map((b) => b.id)).toEqual(day1);
      if (s.currentEventId) s = reduce(sc, s, { type: 'chooseEvent', index: 0 });
      expect(s.phase).toBe('morning');
      // 서류철에 없는 법안 보고는 거부
      expect(reduce(sc, s, { type: 'brief', billId: 'B6', index: 0 })).toBe(s);
      s = answer(s, () => 0);
      expect(s.phase).toBe('strategy');
      expect(s.bills[day1[0]].stance).toBe(side === 'ruling' ? 'push' : 'block');
      expect(s.log.some((l) => /^\[법안 보고 · /.test(l.text))).toBe(true);
    }
  });

  it('보고 안 된 법안은 행동·면담 대상이 아니다', () => {
    const s = toStrategy(createGame(sc, 'ruling', 3));
    expect(s.bills.B6.known).toBe(false);
    expect(reduce(sc, s, { type: 'act', actionId: 'r_schedule', billId: 'B6' })).toBe(s);
    const hidden = sc.talks!.filter((t) => t.bill && !s.bills[t.bill].known).map((t) => t.id);
    expect(hidden.length).toBeGreaterThan(0);
    for (const t of availableTalks(sc, s)) expect(hidden).not.toContain(t.id);
  });

  it('보고 선택지는 진영별로 셋, 법안 지지 효과는 서로 반대 방향', () => {
    const r = sc.briefing!.ruling.choices;
    const o = sc.briefing!.opposition.choices;
    expect(r.length).toBe(o.length);
    const sup = (c: typeof r[number]) => c.effects.find((e) => e.path === 'bills.$bill.support')?.delta ?? 0;
    expect(sup(r[0])).toBe(-sup(o[0]));
  });

  it('날마다 새 법안이 들어오고, 마지막엔 모두 보고된다', () => {
    let s = createGame(sc, 'ruling', 9);
    for (let i = 0; i < 40 && s.phase !== 'ended'; i++) {
      if (s.phase === 'morning') s = answer(s, () => 0);
      else if (s.phase === 'strategy') s = reduce(sc, s, { type: 'endStrategy' });
      else s = reduce(sc, s, { type: 'nextDay' });
      if (s.phase === 'strategy') for (const b of sc.bills) expect(s.bills[b.id].known).toBe((b.arrives ?? 1) <= s.day);
    }
    expect(Object.values(s.bills).every((b) => b.known)).toBe(true);
  });

  it('방침이 동료를 묶는다: 「지켜보자」면 동료가 상정하지 않고, 「밀자」면 보고하고 올린다 — 양 진영', () => {
    const cases = [
      { side: 'ruling', role: 'r_leader', act: /상정/, hold: 2 },
      { side: 'opposition', role: 'o_leader', act: /필리버스터|무제한 토론/, hold: 2 },
    ] as const;
    for (const c of cases) {
      let pushed = false;
      for (let seed = 1; seed <= 30; seed++) {
        let held = answer(createGame(sc, c.side, seed, { role: c.role }), () => c.hold);
        for (let d = 0; d < 6 && held.phase !== 'ended'; d++) {
          expect(held.log.filter((l) => l.byTeammate && c.act.test(l.text)).length, `${c.role} seed ${seed}`).toBe(0);
          held = reduce(sc, held, { type: 'endStrategy' });
          if (held.phase === 'evening') held = reduce(sc, held, { type: 'nextDay' });
          if (held.phase === 'morning') held = answer(held, () => c.hold);
        }
        let go = answer(createGame(sc, c.side, seed, { role: c.role }), () => 0);
        for (let d = 0; d < 6 && go.phase !== 'ended' && !pushed; d++) {
          pushed = go.log.some((l) => l.byTeammate && /지시하신 「/.test(l.text));
          go = reduce(sc, go, { type: 'endStrategy' });
          if (go.phase === 'evening') go = reduce(sc, go, { type: 'nextDay' });
          if (go.phase === 'morning') go = answer(go, () => 0);
        }
      }
      expect(pushed, c.role).toBe(true);
    }
  });
});

describe('야당 표결 — 법안마다 갈리는 표', () => {
  const vote = (side: 'ruling' | 'opposition', billId: string, stance?: 'block' | 'amend' | 'watch') => {
    const s = createGame(sc, side, 4);
    if (stance) s.bills[billId].stance = stance;
    return billVote(s, sc.bills.find((b) => b.id === billId)!, sc.totalSeats, false).breakdown.opposition;
  };

  it('상대 야당 AI: 사법 쟁점 법안엔 반대, 민생 법안엔 상당수 찬성', () => {
    expect(vote('ruling', 'B1')).toBe(0);
    expect(vote('ruling', 'B6')).toBeGreaterThan(sc.parties.find((p) => p.role === 'opposition')!.seats * 0.5);
    expect(vote('ruling', 'B5')).toBeGreaterThan(vote('ruling', 'B4'));
  });

  it('야당 플레이어의 방침이 표를 바꾼다: 저지 < 수정 < 지켜보기', () => {
    for (const id of ['B4', 'B5', 'B6']) {
      expect(vote('opposition', id, 'block')).toBeLessThan(vote('opposition', id, 'amend'));
      expect(vote('opposition', id, 'amend')).toBeLessThan(vote('opposition', id, 'watch'));
    }
  });

  it('보고 방침의 중도 반응: 인기 법안을 저지하면 중도 신뢰가 깎이고, 인기 없는 법안을 밀면 깎인다', () => {
    const r = sc.briefing!.ruling.choices.find((c) => c.stance === 'push')!;
    const o = sc.briefing!.opposition.choices.find((c) => c.stance === 'block')!;
    const centrist = (effs: { path: string; delta?: number }[]) => effs.filter((e) => e.path === 'self.gauges.centrist').reduce((a, e) => a + (e.delta ?? 0), 0);
    const bill = (id: string) => sc.bills.find((b) => b.id === id)!;
    expect(centrist(briefEffects(o, bill('B6')))).toBeLessThan(0);
    expect(centrist(briefEffects(o, bill('B1')))).toBeGreaterThan(0);
    expect(centrist(briefEffects(r, bill('B1')))).toBeLessThan(0);
    expect(centrist(briefEffects(r, bill('B6')))).toBeGreaterThan(0);
  });

  it('여야 함께 가결이면 양쪽 정당성↑, 인기 법안에 야당이 거의 다 반대하면 「반대를 위한 반대」', () => {
    const play = (stance: 'block' | 'watch' | 'support') => {
      let s = toStrategy(createGame(sc, 'opposition', 2, { role: 'o_floor' }));
      s.bills.B6.known = true;
      s.bills.B6.stance = stance;
      s.bills.B6.status = 'scheduled';
      s.agenda = ['B6'];
      s.world.filibusterTokens = 0;
      const before = { r: s.world.legitimacy.ruling, o: s.world.legitimacy.opposition };
      s = reduce(sc, s, { type: 'endStrategy' });
      return { s, before };
    };
    const w = play('watch');
    expect(w.s.bills.B6.status).toBe('passed');
    expect(w.s.log.some((l) => /여야 함께 (가결|처리)/.test(l.text))).toBe(true);
    const b = play('block');
    expect(b.s.log.some((l) => /반대를 위한 반대/.test(l.text))).toBe(true);
    expect(b.s.log.some((l) => /여야 함께 (가결|처리)/.test(l.text))).toBe(false);
  });

  it('민생 법안을 야당 당론 찬성으로 함께 처리하면 공을 나눈다 — 중도 신뢰는 양쪽이 같은 만큼, 야당 성과도 깎이지 않는다', () => {
    let s = toStrategy(createGame(sc, 'opposition', 2, { role: 'o_floor' }));
    s.bills.B5.known = true;
    s.bills.B5.stance = 'support';
    s.bills.B5.status = 'scheduled';
    s.agenda = ['B5'];
    s.world.filibusterTokens = 0;
    const o0 = s.parties.opposition.gauges.centrist;
    const perf0 = performanceOf(sc, s, 'opposition');
    s = reduce(sc, s, { type: 'endStrategy' });
    expect(s.bills.B5.status).toBe('passed');
    expect(s.bills.B5.coPassed).toBe(true);
    expect(s.log.some((l) => /여야 함께 처리/.test(l.text))).toBe(true);
    expect(performanceOf(sc, s, 'opposition')).toBe(perf0);
    // 같은 날을 「반대」로 치른 경우와 비교 — 그날 다른 변동(언론 등)은 같다
    let t = toStrategy(createGame(sc, 'opposition', 2, { role: 'o_floor' }));
    t.bills.B5.known = true;
    t.bills.B5.stance = 'block';
    t.bills.B5.status = 'scheduled';
    t.agenda = ['B5'];
    t.world.filibusterTokens = 0;
    t = reduce(sc, t, { type: 'endStrategy' });
    const bill = sc.bills.find((b) => b.id === 'B5')!;
    expect(s.parties.opposition.gauges.centrist - o0).toBeGreaterThan(t.parties.opposition.gauges.centrist - o0 + bill.centristStance * 2);
  });

  it('「함께 처리」 보고 선택지는 민생 법안(중도 반응 +)에만 열린다', () => {
    const o = sc.briefing!.opposition.choices;
    const i = o.findIndex((c) => c.stance === 'support');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(o[i].minStance).toBe(1);
    expect(sc.briefing!.ruling.choices.some((c) => c.minStance === 1)).toBe(true);
  });
});

describe('되풀이 제한 — cooldown·maxUses', () => {
  const withLimits = (limits: { cooldown?: number; maxUses?: number }): Scenario => ({
    ...sc,
    actions: sc.actions.map((a) => (a.id === 'r_caucus' ? { ...a, ...limits } : a)),
  });
  it('cooldown 2면 쓴 다음 두 날은 못 쓰고 사흘째 다시 — 까닭이 붙는다', () => {
    const on = withLimits({ cooldown: 2 });
    let s = toStrategy(createGame(on, 'ruling', 6, { role: 'r_floor' }));
    const day = s.day;
    s = reduce(on, s, { type: 'act', actionId: 'r_caucus' });
    expect(s.lastUsed?.r_caucus).toBe(day);
    const a = on.actions.find((x) => x.id === 'r_caucus')!;
    for (const d of [1, 2]) {
      const t = { ...s, day: day + d, usedToday: [] };
      expect(actionLock(t, a)).toMatchObject({ kind: 'cooldown', day: day + 3 });
      expect(canUse(on, t, a, 'ruling')).toBe(false);
    }
    expect(actionLock({ ...s, day: day + 3, usedToday: [] }, a)).toBeUndefined();
  });
  it('maxUses 1이면 한 판에 한 번 — 상대 AI·동료도 같은 판정(canUse)', () => {
    const on = withLimits({ maxUses: 1 });
    let s = toStrategy(createGame(on, 'ruling', 6, { role: 'r_floor' }));
    s = reduce(on, s, { type: 'act', actionId: 'r_caucus' });
    const a = on.actions.find((x) => x.id === 'r_caucus')!;
    const later = { ...s, day: s.day + 5, usedToday: [] };
    expect(actionLock(later, a)).toMatchObject({ kind: 'spent' });
    expect(canUse(on, later, a, 'ruling')).toBe(false);
    expect(reduce(on, later, { type: 'act', actionId: 'r_caucus' })).toBe(later);
  });
});

describe('역풍·되풀이 피로', () => {
  it('같은 일반 행동을 다음 날 또 쓰면 효과가 줄고 기록이 남는다', () => {
    const a = sc.actions.find((x) => x.id === 'r_caucus')!;
    let s = toStrategy(createGame(sc, 'ruling', 6, { role: 'r_floor' }));
    s.parties.ruling.gauges.unity = 40;
    s.usedCount = {};
    const once = reduce(sc, s, { type: 'act', actionId: a.id });
    const first = once.parties.ruling.gauges.unity - 40;
    s.usedCount = { r_caucus: 2 };
    const again = reduce(sc, s, { type: 'act', actionId: a.id });
    const third = again.parties.ruling.gauges.unity - 40;
    expect(third).toBeLessThan(first);
    expect(again.log.some((l) => /되풀이에 반응이 시들하다/.test(l.text))).toBe(true);
  });

  it('피로는 이득과 손해를 같은 방식으로 줄인다 — 많이 되풀이해도 손해만 사라지지 않는다', () => {
    for (let used = 0; used <= 12; used++) {
      const k = fatigue(used);
      for (const d of [1, 2, 3, 4, 5, 8]) expect(fadeDelta(-d, k)).toBe(-fadeDelta(d, k) || 0);
    }
    expect(fadeDelta(-2, fatigue(6))).toBe(-1);
    expect(Object.is(fadeDelta(-1, fatigue(11)), -0)).toBe(false);
  });

  it('역풍은 확률로 터지고 기록에 남는다 — 양 진영 같은 크기', () => {
    let hit = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = toStrategy(createGame(sc, 'ruling', seed, { role: 'r_president' }));
      const next = reduce(sc, s, { type: 'act', actionId: 'r_address' });
      if (next.log.some((l) => /역풍 —/.test(l.text))) hit++;
    }
    expect(hit).toBeGreaterThan(3);
    expect(hit).toBeLessThan(40);
    const shape = (side: 'ruling' | 'opposition') => sc.actions.filter((a) => a.side === side && a.backfire)
      .map((a) => `${a.backfire!.chance}:${a.backfire!.effects.map((e) => `${e.path}${e.path === 'world.allyRelation' && side === 'opposition' ? -(e.delta ?? 0) : e.delta}`).join(',')}`).sort();
    // 협력정당 관계는 여당에게 +, 야당에게 −가 이득이라 부호를 맞춰 비교한다
    expect(shape('opposition')).toEqual(shape('ruling'));
  });
});

describe('수정안은 법안마다 진영별 한 번', () => {
  it('거부된 수정안은 같은 진영이 다시 낼 수 없다 — 양 진영', () => {
    for (const [side, role, id] of [['ruling', 'r_floor', 'r_amend'], ['opposition', 'o_floor', 'o_amend']] as const) {
      let tried = false;
      for (let seed = 1; seed <= 40 && !tried; seed++) {
        let s = toStrategy(createGame(sc, side, seed, { role }));
        s.ap = 6;
        s = reduce(sc, s, { type: 'act', actionId: id, billId: 'B1' });
        if (s.bills.B1.amended) continue;
        tried = true;
        expect(s.bills.B1.amendTried).toContain(side);
        expect(reduce(sc, s, { type: 'act', actionId: id, billId: 'B1' })).toBe(s);
      }
      expect(tried, role).toBe(true);
    }
  });
});

describe('당 대표 밸런스 — 수정안·헌재', () => {
  it('수정 합의안은 헌재에서 뒤집힐 확률이 절반', () => {
    const b1 = sc.bills.find((b) => b.id === 'B1')!;
    expect(strikeChance(b1, true)).toBeCloseTo(strikeChance(b1, false) / 2);
  });
  it('수정안이 거부되면 「수정」 방침은 정면 대응으로 — 여당은 원안 상정, 야당은 저지', () => {
    expect(stanceAllows('amend', 'schedule', 'ruling', false, false)).toBe(false);
    expect(stanceAllows('amend', 'schedule', 'ruling', false, true)).toBe(true);
    expect(stanceAllows('amend', 'filibuster', 'opposition', false, false)).toBe(false);
    expect(stanceAllows('amend', 'filibuster', 'opposition', false, true)).toBe(true);
  });
});

describe('대통령·대권주자 밸런스', () => {
  it('동료가 수정안을 낼 행동력이 없으면 「수정」 방침 법안도 원안으로 상정한다', () => {
    let s = createGame(sc, 'ruling', 3, { role: 'r_president' });
    for (let i = 0; i < 10 && s.phase === 'morning'; i++) {
      s = s.currentEventId
        ? reduce(sc, s, { type: 'chooseEvent', index: 0 })
        : reduce(sc, s, { type: 'brief', billId: s.briefs![0], index: s.briefs![0] === 'B1' ? 1 : 2 });
    }
    expect(s.bills.B1.stance).toBe('amend');
    expect(s.bills.B1.status).toBe('scheduled');
  });
  it('협력정당 카드는 양 진영 짝이 있다 — 입각 제안 ↔ 연대 제안, 쇄신 인사 ↔ 캠프 쇄신', () => {
    const ids = sc.actions.map((a) => a.id);
    for (const id of ['r_cabinetseat', 'o_coalition', 'r_reshuffle', 'o_recruit']) expect(ids).toContain(id);
  });
});

describe('역할별 글 — 같은 사건·장을 그 인물의 자리에서', () => {
  const s4 = getScenario('s04-impeachment');
  it('대통령은 「유감 표명을 건의」가 아니라 직접 말하고, 효과는 원래 선택지 그대로', () => {
    const s = createGame(s4, 'ruling', 1, { role: 'r_president' });
    s.phase = 'morning';
    s.currentEventId = 'E2';
    const after = reduce(s4, s, { type: 'chooseEvent', index: 0 });
    expect(after.log.some((l) => l.text.includes('「선관위 결정에 유감」'))).toBe(true);
    const base = createGame(s4, 'ruling', 1, { role: 'r_floor' });
    base.phase = 'morning';
    base.currentEventId = 'E2';
    const b = reduce(s4, base, { type: 'chooseEvent', index: 0 });
    expect(b.log.some((l) => l.text.includes('「유감 표명은 하시라」'))).toBe(true);
    const ev = s4.events.find((e) => e.id === 'E2')!;
    expect(eventChoices(ev, 'ruling', 'r_president').map((c) => c.effects)).toEqual(ev.choices.ruling!.map((c) => c.effects));
  });
  it('바른길당 대표의 막간 선택지는 「새솔당과 공조」로 보이고, 고르면 그 이름으로 남는다', async () => {
    const { chapterTransition } = await import('../src/engine');
    const ch = s4.chapters![0];
    expect(chapterTransition(ch, 'opposition', 'a_leader')!.choices[0].label).toBe('새솔당과 공조 굳히기');
    expect(chapterTransition(ch, 'opposition', 'o_floor')!.choices[0].label).toBe('바른길당과 공조 굳히기');
    expect(chapterTransition(ch, 'opposition', 'a_leader')!.choices[0].effects).toEqual(ch.transition!.opposition.choices[0].effects);
  });
});
